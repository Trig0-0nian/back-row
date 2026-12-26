import { aWeighted, lin } from './bands.ts';
import { experienced, IN_EARSHOT, wordsCaught } from './listeners.ts';
import { listen, type Point } from './evaluate.ts';
import { buildScene, SHAPES, type Scene } from './scene.ts';
import type { Need, Room } from './schema.ts';
import { sti } from './sti.ts';

export interface Moment {
  reached: number;
  /** Words caught per seat, 0 to 1. */
  words: number[];
  inEarshot: boolean[];
  mean: number;
}

/**
 * The same room, answered many times a second as the class gets louder.
 * Echo never changes with noise, so it is worked out once and kept.
 */
export class LiveRoom {
  readonly scene: Scene;
  private points: Point[];
  private speech: number[][];
  private needs: Need[];
  private room: Room;
  constructor(room: Room) {
    this.room = room;
    this.scene = buildScene(room);
    this.points = this.scene.seats.map((s) => listen(this.scene, s.x, s.y));
    this.speech = this.points.map((p) => p.earlyE.map((e, b) => e + p.lateE[b]));
    this.needs = this.scene.seats.map((s) => room.needs[String(s.index)] ?? 'typical');
  }

  /** Noise per band at a seat when the class has raised the level by `rise` dB. */
  noise(seat: number, rise: number): number[] {
    const base = this.points[seat].noiseE;
    const add = lin(aWeighted(base)) * Math.max(0, lin(rise) - 1);
    return base.map((n, b) => n + SHAPES.chatter[b] * add);
  }

  point(seat: number, rise: number): Point {
    const noiseE = this.noise(seat, rise);
    const p = this.points[seat];
    return { ...p, noiseE, noise: aWeighted(noiseE), sti: sti(p.arrival.mtf, this.speech[seat], noiseE).sti };
  }

  at(rise: number): Moment {
    const words: number[] = [];
    const inEarshot: boolean[] = [];
    for (let i = 0; i < this.points.length; i++) {
      const felt = experienced(sti(this.points[i].arrival.mtf, this.speech[i], this.noise(i, rise)).sti, this.needs[i]);
      words.push(wordsCaught(felt, this.room.age));
      inEarshot.push(felt >= IN_EARSHOT);
    }
    return { words, inEarshot, reached: inEarshot.filter(Boolean).length, mean: words.reduce((a, b) => a + b, 0) / Math.max(1, words.length) };
  }
}

/**
 * Background level under speech. A voice has gaps between syllables, so the
 * quiet tenth of the last few seconds follows the room and not the talker.
 */
export class Floor {
  private seen: number[] = [];
  private keep: number;
  constructor(keep: number) {
    this.keep = keep;
  }
  push(level: number): number {
    this.seen.push(level);
    if (this.seen.length > this.keep) this.seen.shift();
    const s = this.seen.slice().sort((a, b) => a - b);
    return s[Math.floor(s.length * 0.1)];
  }
  reset(): void {
    this.seen = [];
  }
}

/** A-weighted power of an FFT frame in dB, from an analyser's own dB values. */
export function frameLevel(bins: Float32Array, rate: number): number {
  const step = rate / 2 / bins.length;
  let sum = 0;
  for (let i = 2; i < bins.length; i++) {
    const f = i * step;
    if (f < 90 || f > 9000) continue;
    const f2 = f * f;
    const a = (12194 ** 2 * f2 * f2) / ((f2 + 20.6 ** 2) * Math.sqrt((f2 + 107.7 ** 2) * (f2 + 737.9 ** 2)) * (f2 + 12194 ** 2));
    sum += lin(Number.isFinite(bins[i]) ? bins[i] : -140) * a * a;
  }
  return 10 * Math.log10(Math.max(sum, 1e-14));
}

