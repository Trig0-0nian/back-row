import { aWeighted, BANDS, DECAY_60, lin, NB } from './bands.ts';
import { splitBands } from './fft.ts';
import { reverberation, wallsOf } from './scene.ts';
import { seating } from './layout.ts';
import type { Room } from './schema.ts';

export interface BandDecay {
  /** Reverberation time, or null when the recording is too noisy to tell. */
  T: number | null;
  /** Range of the decay used for the fit, dB. */
  range: number;
  /** Squared correlation of the straight-line fit. */
  r2: number;
  /** Schroeder curve in dB, every 5 ms. */
  curve: number[];
}

export type ClapResult =
  | { ok: true; bands: BandDecay[]; mid: number; onset: number; headroom: number }
  | { ok: false; reason: string };

function fit(y: ArrayLike<number>, from: number, to: number, dt: number): { slope: number; r2: number } {
  let n = 0;
  let sx = 0;
  let sy = 0;
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (let i = from; i <= to; i++) {
    const x = i * dt;
    n++;
    sx += x;
    sy += y[i];
    sxx += x * x;
    sxy += x * y[i];
    syy += y[i] * y[i];
  }
  const cxx = sxx - (sx * sx) / n;
  const cxy = sxy - (sx * sy) / n;
  const cyy = syy - (sy * sy) / n;
  return { slope: cxy / cxx, r2: cyy > 0 ? (cxy * cxy) / (cxx * cyy) : 0 };
}

/**
 * Reverberation time from a hand clap. Each octave band is squared,
 * integrated backwards from where the decay meets the noise (Schroeder,
 * 1965), and fitted from -5 dB down, following ISO 3382-2.
 */
export function analyseClap(signal: Float32Array, rate: number): ClapResult {
  if (signal.length < rate * 0.6) return { ok: false, reason: 'That recording is too short. Leave a second of silence after the clap.' };
  const hop = Math.round(rate * 0.005);
  const frames = Math.floor(signal.length / hop);
  const env = new Float64Array(frames);
  let peak = 0;
  let clipped = 0;
  for (let i = 0; i < frames; i++) {
    let e = 0;
    for (let k = i * hop; k < (i + 1) * hop; k++) {
      e += signal[k] * signal[k];
      if (Math.abs(signal[k]) > 0.995) clipped++;
    }
    env[i] = e / hop;
    if (env[i] > env[peak]) peak = i;
  }
  const sorted = Array.from(env).sort((a, b) => a - b);
  const quiet = Math.max(1e-12, sorted[Math.floor(frames * 0.15)]);
  const headroom = 10 * Math.log10(env[peak] / quiet);
  if (headroom < 20) return { ok: false, reason: 'No clear clap in that recording. Clap once, hard, and keep still for two seconds.' };
  if (clipped > rate * 0.004) return { ok: false, reason: 'The clap was too loud for the microphone. Step back two metres and try again.' };

  let start = peak;
  while (start > 0 && env[start - 1] > env[peak] * 0.05) start--;
  const s0 = Math.max(0, (start - 2) * hop);
  const s1 = Math.min(signal.length, s0 + rate * 5);
  const bands = splitBands(signal.subarray(s0, s1), rate, BANDS).map((x): BandDecay => {
    const n = Math.floor(x.length / hop);
    const e = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      let v = 0;
      for (let k = i * hop; k < (i + 1) * hop; k++) v += x[k] * x[k];
      e[i] = v;
    }
    const tail = Math.max(4, Math.floor(n * 0.12));
    let noise = 0;
    for (let i = n - tail; i < n; i++) noise += e[i] / tail;
    let top = 0;
    for (let i = 0; i < n; i++) if (e[i] > e[top]) top = i;
    // Stop where a 40 ms average first comes within 5 dB of the noise.
    let end = n - 1;
    for (let i = top; i < n - 8; i++) {
      let v = 0;
      for (let k = 0; k < 8; k++) v += e[i + k] / 8;
      if (v < noise * 3.2) {
        end = i;
        break;
      }
    }
    const acc = new Float64Array(end + 1);
    let sum = 0;
    for (let i = end; i >= 0; i--) {
      sum += Math.max(0, e[i] - noise);
      acc[i] = sum;
    }
    const y = Array.from(acc, (v) => 10 * Math.log10(Math.max(v, 1e-20) / Math.max(acc[top], 1e-20)));
    const range = 10 * Math.log10(Math.max(e[top], 1e-20) / Math.max(noise, 1e-20));
    const cross = (d: number): number => {
      for (let i = top; i <= end; i++) if (y[i] <= d) return i;
      return -1;
    };
    const from = cross(-5);
    let T: number | null = null;
    let r2 = 0;
    for (const span of [20, 15, 10]) {
      if (range < span + 12) continue;
      const to = cross(-5 - span);
      if (from < 0 || to < 0 || to - from < 4) continue;
      const f = fit(y, from, to, 0.005);
      if (f.slope < 0 && f.r2 > 0.9) {
        T = -60 / f.slope;
        r2 = f.r2;
        break;
      }
    }
    return { T, range, r2, curve: y.slice(top, end + 1) };
  });
  const mids = [bands[2].T, bands[3].T, bands[4].T].filter((t): t is number => t !== null);
  if (mids.length === 0) return { ok: false, reason: 'The room is too noisy to hear the clap fade. Close the door and try again.' };
  return { ok: true, bands, mid: mids.reduce((a, b) => a + b, 0) / mids.length, onset: s0 / rate, headroom };
}

/**
 * Find, per band, how much more or less absorbing the real surfaces are than
 * the tables say, so that the modelled room rings exactly as long as the
 * measured one. Reverberation falls steadily with absorption, so bisection
 * always closes in on the only answer.
 */
export function absorbFromDecay(room: Room, T: ReadonlyArray<number | null>, people: number): number[] {
  const seats = seating(room, false).length;
  const at = (k: number): number[] => {
    const test: Room = {
      ...room, filled: seats ? Math.min(1, people / seats) : 0,
      measured: { ...room.measured, absorb: new Array<number>(NB).fill(k) },
    };
    return reverberation(room.L, room.W, room.H, wallsOf(test, new Set(), seats));
  };
  const out = new Array<number>(NB).fill(NaN);
  for (let b = 0; b < NB; b++) {
    const want = T[b];
    if (want === null) continue;
    let lo = Math.log(0.05);
    let hi = Math.log(20);
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      if (at(Math.exp(mid))[b] > want) lo = mid;
      else hi = mid;
    }
    out[b] = Math.exp((lo + hi) / 2);
  }
  // Bands the clap could not reach borrow from the nearest one it did.
  return out.map((v, b) => {
    if (Number.isFinite(v)) return v;
    for (let d = 1; d < NB; d++) {
      if (Number.isFinite(out[b - d])) return out[b - d];
      if (Number.isFinite(out[b + d])) return out[b + d];
    }
    return 1;
  });
}

export interface LevelResult {
  /** Speech over noise at the microphone, dBA. */
  snr: number;
  talk: number;
  quiet: number;
}

/** Band levels of a recording, using only its loud half when `active` is set. */
export function levels(signal: Float32Array, rate: number, active: boolean): number[] {
  const hop = Math.round(rate * 0.02);
  return splitBands(signal, rate, BANDS).map((x) => {
    const e: number[] = [];
    for (let i = 0; i + hop <= x.length; i += hop) {
      let v = 0;
      for (let k = i; k < i + hop; k++) v += x[k] * x[k];
      e.push(v / hop);
    }
    e.sort((a, b) => a - b);
    const from = active ? Math.floor(e.length * 0.4) : 0;
    const to = active ? e.length : Math.max(1, Math.floor(e.length * 0.9));
    let s = 0;
    for (let i = from; i < to; i++) s += e[i];
    return s / Math.max(1, to - from);
  });
}

/**
 * Speech-to-noise ratio from two recordings made with the same phone in the
 * same place. The microphone's unknown gain is in both and cancels.
 */
export function speechOverNoise(quiet: Float32Array, talk: Float32Array, rate: number): LevelResult | null {
  const q = levels(quiet, rate, false);
  const t = levels(talk, rate, true);
  const speech = t.map((v, b) => Math.max(v - q[b], v * 0.02));
  const lq = aWeighted(q);
  const lt = aWeighted(t);
  if (lt - lq < 1) return null;
  return { snr: aWeighted(speech) - lq, talk: lt, quiet: lq };
}

/** Synthetic clap in a room with known decay, for the sample button and the tests. */
export function syntheticClap(T: readonly number[], rate: number, snrDb: number, next: () => number, seconds = 3): Float32Array {
  const n = Math.round(rate * seconds);
  const white = new Float64Array(n);
  for (let i = 0; i < n; i++) white[i] = next() * 2 - 1;
  const parts = splitBands(white, rate, BANDS);
  const at = Math.round(rate * 0.35);
  const out = new Float32Array(n);
  const floor = Math.sqrt(lin(-snrDb));
  for (let b = 0; b < NB; b++) {
    const k = DECAY_60 / (2 * T[b] * rate);
    for (let i = at; i < n; i++) out[i] += parts[b][i] * Math.exp(-(i - at) * k);
  }
  for (let i = 0; i < n; i++) out[i] = out[i] * 0.7 + (next() * 2 - 1) * floor * 0.7;
  return out;
}
