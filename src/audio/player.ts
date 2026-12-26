import { A_WEIGHT, BANDS, lin, NB } from '../engine/bands.ts';
import { splitBands } from '../engine/fft.ts';
import type { Pair } from '../engine/ir.ts';
import { hash } from '../engine/rng.ts';
import { buildScene } from '../engine/scene.ts';
import type { Line, Room } from '../engine/schema.ts';
import { engine } from '../worker/client.ts';

/** Digital level of a 68 dBA voice at one metre; leaves room for the peaks. */
const REF_RMS = 0.07;
const REF_DBA = 68;

export interface Listening {
  room: Room;
  x: number;
  y: number;
  /** Noise energy per band at the ear. */
  noise: number[];
  /** Direction the listener looks, radians in the plan. */
  face?: number;
}

type Listener = (at: number | null) => void;

const noiseGain = (energy: number): number => REF_RMS * Math.pow(10, (10 * Math.log10(Math.max(energy, 1e-9)) - REF_DBA) / 20);
const voiceGain = (room: Room): number => Math.pow(10, (room.voice + (room.fixes.includes('amp') ? 8 : 0) - REF_DBA) / 20);

/**
 * Plays one line on a loop through the impulse response of wherever the ear
 * is, over noise at the level the model predicts there. Moving crossfades
 * between two convolvers, so the voice never drops out.
 */
class Player {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private dry = new Map<string, AudioBuffer>();
  private source: AudioBufferSourceNode | null = null;
  private wet: Array<{ node: ConvolverNode; gain: GainNode }> = [];
  private live = 0;
  private bands: GainNode[] = [];
  private loops: AudioBufferSourceNode[] = [];
  private startedAt = 0;
  private length = 1;
  private wanted: Listening | null = null;
  private busy = false;
  private lastKey = '';
  private onTick = new Set<Listener>();
  private frame = 0;
  private run = 0;

  subscribe(fn: Listener): () => void {
    this.onTick.add(fn);
    return () => this.onTick.delete(fn);
  }

  /** Seconds into the line, or null when silent. */
  position(): number | null {
    if (!this.ctx || !this.source) return null;
    const t = this.ctx.currentTime - this.startedAt;
    return t < 0 ? 0 : t % this.length;
  }

  /** Keep a recording made on this device. It never leaves memory. */
  addOwn(line: Line, signal: Float32Array, rate: number): void {
    const ctx = this.context();
    const buf = ctx.createBuffer(1, signal.length, rate);
    buf.copyToChannel(this.level(signal, rate) as Float32Array<ArrayBuffer>, 0);
    this.dry.set(line.id, buf);
  }

  private context(): AudioContext {
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) throw new Error('This browser cannot play audio');
      const ctx = new Ctor();
      this.ctx = ctx;
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -3;
      limiter.ratio.value = 12;
      limiter.attack.value = 0.002;
      limiter.release.value = 0.12;
      this.out = ctx.createGain();
      this.out.gain.value = 0;
      this.out.connect(limiter).connect(ctx.destination);
      for (let i = 0; i < 2; i++) {
        const node = ctx.createConvolver();
        node.normalize = false;
        const gain = ctx.createGain();
        gain.gain.value = 0;
        node.connect(gain).connect(this.out);
        this.wet.push({ node, gain });
      }
    }
    return this.ctx;
  }

  /** Scale a recording so its speaking parts sit at the reference level. */
  private level(x: Float32Array, rate: number): Float32Array {
    const hop = Math.round(rate * 0.02);
    const e: number[] = [];
    const parts = splitBands(x, rate, BANDS);
    for (let i = 0; i + hop <= x.length; i += hop) {
      let s = 0;
      for (let b = 0; b < NB; b++) {
        let v = 0;
        for (let k = i; k < i + hop; k++) v += parts[b][k] * parts[b][k];
        s += (v / hop) * lin(A_WEIGHT[b]);
      }
      e.push(s);
    }
    const top = Math.max(...e, 1e-12);
    const on = e.filter((v) => v > top * 1e-3);
    const g = REF_RMS / Math.sqrt(on.reduce((a, b) => a + b, 0) / Math.max(1, on.length));
    return x.map((v) => v * g);
  }

  private async load(line: Line): Promise<AudioBuffer> {
    const hit = this.dry.get(line.id);
    if (hit) return hit;
    if (!line.file) throw new Error('That recording is no longer in memory. Record it again.');
    const ctx = this.context();
    const res = await fetch(`${import.meta.env.BASE_URL}speech/${line.file}`);
    if (!res.ok) throw new Error('The recording did not load. Check the connection and try again.');
    const raw = await ctx.decodeAudioData(await res.arrayBuffer());
    const buf = ctx.createBuffer(1, raw.length, raw.sampleRate);
    buf.copyToChannel(this.level(raw.getChannelData(0), raw.sampleRate) as Float32Array<ArrayBuffer>, 0);
    this.dry.set(line.id, buf);
    return buf;
  }

  private async bed(): Promise<void> {
    if (this.loops.length || !this.ctx || !this.out) return;
    const pairs: Pair[] = await engine.beds(this.ctx.sampleRate);
    if (this.loops.length) return;
    for (const [l, r] of pairs) {
      const buf = this.ctx.createBuffer(2, l.length, this.ctx.sampleRate);
      buf.copyToChannel(l as Float32Array<ArrayBuffer>, 0);
      buf.copyToChannel(r as Float32Array<ArrayBuffer>, 1);
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const g = this.ctx.createGain();
      g.gain.value = 0;
      src.connect(g).connect(this.out);
      src.start();
      this.loops.push(src);
      this.bands.push(g);
    }
  }

  async play(line: Line, at: Listening): Promise<void> {
    const run = ++this.run;
    const ctx = this.context();
    await ctx.resume();
    const [buf] = await Promise.all([this.load(line), this.bed()]);
    if (run !== this.run) return;
    this.wanted = at;
    this.lastKey = '';
    await this.follow();
    if (run !== this.run || !this.out) return;
    this.halt();
    const gap = 1.1;
    const loop = ctx.createBuffer(1, buf.length + Math.round(gap * buf.sampleRate), buf.sampleRate);
    loop.copyToChannel(buf.getChannelData(0), 0);
    const src = ctx.createBufferSource();
    src.buffer = loop;
    src.loop = true;
    for (const w of this.wet) src.connect(w.node);
    this.source = src;
    this.length = loop.duration;
    this.startedAt = ctx.currentTime + 0.06;
    src.start(this.startedAt);
    this.out.gain.cancelScheduledValues(ctx.currentTime);
    this.out.gain.setTargetAtTime(1, ctx.currentTime, 0.05);
    this.tick();
  }

  private tick = (): void => {
    cancelAnimationFrame(this.frame);
    const p = this.position();
    for (const fn of this.onTick) fn(p);
    if (p !== null) this.frame = requestAnimationFrame(this.tick);
  };

  private halt(): void {
    if (this.source) {
      this.source.stop();
      this.source.disconnect();
      this.source = null;
    }
  }

  /** Fetch a set of short recordings kept in one file. */
  async sheet(id: string, file: string): Promise<AudioBuffer> {
    const line: Line = { id, text: '', lang: 'en', file, duration: 1, words: [{ t: '', s: 0, e: 1 }], envelope: Array(7).fill('') as string[] };
    return this.load(line);
  }

  /** Play one stretch of a recording once, from one place, over that place's noise. */
  async once(buf: AudioBuffer, from: number, length: number, at: Listening): Promise<void> {
    const run = ++this.run;
    const ctx = this.context();
    await ctx.resume();
    await this.bed();
    this.halt();
    this.wanted = at;
    this.lastKey = '';
    while (this.busy) await new Promise((ok) => setTimeout(ok, 20));
    await this.follow();
    if (run !== this.run || !this.out) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    for (const w of this.wet) src.connect(w.node);
    const t = ctx.currentTime;
    this.out.gain.cancelScheduledValues(t);
    this.out.gain.setTargetAtTime(1, t, 0.08);
    // Half a second of the room before the voice, as in a real class.
    src.start(t + 0.5, from, length);
    const tail = Math.min(1.4, Math.max(...sceneOfRoom(at.room)) * 0.6);
    await new Promise((ok) => setTimeout(ok, (0.5 + length + tail) * 1000));
    src.disconnect();
    if (run === this.run) this.out.gain.setTargetAtTime(0, ctx.currentTime, 0.12);
  }

  /** The same sound as a file: each place plays the line once, with a breath between. */
  async clip(line: Line, places: Listening[]): Promise<Blob> {
    this.context();
    const dry = await this.load(line);
    const rate = 44100;
    const beds = await engine.beds(rate);
    const each = line.duration + 1.5;
    const off = new OfflineAudioContext(2, Math.ceil(places.length * each * rate), rate);
    for (const [i, p] of places.entries()) {
      const t0 = i * each;
      const gate = off.createGain();
      gate.gain.setValueAtTime(0, 0);
      gate.gain.setValueAtTime(0, t0);
      gate.gain.linearRampToValueAtTime(1, t0 + 0.15);
      gate.gain.setValueAtTime(1, t0 + each - 0.3);
      gate.gain.linearRampToValueAtTime(0, t0 + each - 0.05);
      gate.connect(off.destination);
      beds.forEach(([l, r], b) => {
        const buf = off.createBuffer(2, l.length, rate);
        buf.copyToChannel(l as Float32Array<ArrayBuffer>, 0);
        buf.copyToChannel(r as Float32Array<ArrayBuffer>, 1);
        const src = off.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        const g = off.createGain();
        g.gain.value = noiseGain(p.noise[b]);
        src.connect(g).connect(gate);
        src.start(t0);
        src.stop(t0 + each);
      });
      const [l, r] = await engine.impulse({ room: p.room, x: p.x, y: p.y, rate, face: p.face });
      const ir = off.createBuffer(2, l.length, rate);
      const g = voiceGain(p.room);
      ir.copyToChannel(l.map((v) => v * g) as Float32Array<ArrayBuffer>, 0);
      ir.copyToChannel(r.map((v) => v * g) as Float32Array<ArrayBuffer>, 1);
      const wet = off.createConvolver();
      wet.normalize = false;
      wet.buffer = ir;
      const src = off.createBufferSource();
      src.buffer = dry;
      src.connect(wet).connect(gate);
      src.start(t0 + 0.35);
    }
    const out = await off.startRendering();
    return toWav(out.getChannelData(0), out.getChannelData(1), rate);
  }

  stop(): void {
    this.run++;
    if (this.ctx && this.out) this.out.gain.setTargetAtTime(0, this.ctx.currentTime, 0.06);
    const src = this.source;
    this.source = null;
    if (src && this.ctx) src.stop(this.ctx.currentTime + 0.35);
    for (const fn of this.onTick) fn(null);
  }

  /** The ear moved or the room changed. Only the latest place matters. */
  move(at: Listening): void {
    this.wanted = at;
    if (this.source) void this.follow();
  }

  private async follow(): Promise<void> {
    if (this.busy || !this.ctx) return;
    this.busy = true;
    try {
      while (this.wanted) {
        const w = this.wanted;
        this.wanted = null;
        const ctx = this.ctx;
        const now = ctx.currentTime;
        w.noise.forEach((e, b) => {
          this.bands[b]?.gain.setTargetAtTime(noiseGain(e), now, 0.05);
        });
        const turn = w.face === undefined ? undefined : Math.round(w.face * 24) / 24;
        const key = hash(JSON.stringify([w.room, Math.round(w.x * 50), Math.round(w.y * 50), turn]));
        if (key === this.lastKey) continue;
        this.lastKey = key;
        const [l, r] = await engine.impulse({ room: w.room, x: w.x, y: w.y, rate: ctx.sampleRate, face: turn });
        const buf = ctx.createBuffer(2, l.length, ctx.sampleRate);
        const g = voiceGain(w.room);
        buf.copyToChannel(l.map((v) => v * g) as Float32Array<ArrayBuffer>, 0);
        buf.copyToChannel(r.map((v) => v * g) as Float32Array<ArrayBuffer>, 1);
        const to = 1 - this.live;
        this.wet[to].node.buffer = buf;
        const t = ctx.currentTime;
        this.wet[to].gain.gain.setTargetAtTime(1, t, 0.03);
        this.wet[this.live].gain.gain.setTargetAtTime(0, t, 0.03);
        this.live = to;
        await new Promise((ok) => setTimeout(ok, 110));
      }
    } finally {
      this.busy = false;
    }
  }
}

const sceneOfRoom = (room: Room): number[] => buildScene(room).T;

/** 16-bit stereo WAV, turned down as a whole if any peak would clip. */
export function toWav(l: Float32Array, r: Float32Array, rate: number): Blob {
  let peak = 0;
  for (let i = 0; i < l.length; i++) peak = Math.max(peak, Math.abs(l[i]), Math.abs(r[i]));
  const g = peak > 0.97 ? 0.97 / peak : 1;
  const v = new DataView(new ArrayBuffer(44 + l.length * 4));
  const text = (at: number, s: string): void => Array.from(s).forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF');
  v.setUint32(4, 36 + l.length * 4, true);
  text(8, 'WAVEfmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 2, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 4, true);
  v.setUint16(32, 4, true);
  v.setUint16(34, 16, true);
  text(36, 'data');
  v.setUint32(40, l.length * 4, true);
  for (let i = 0; i < l.length; i++) {
    v.setInt16(44 + i * 4, Math.max(-1, Math.min(1, l[i] * g)) * 32767, true);
    v.setInt16(46 + i * 4, Math.max(-1, Math.min(1, r[i] * g)) * 32767, true);
  }
  return new Blob([v.buffer], { type: 'audio/wav' });
}

export const player = new Player();
