import { ALPHA, BANDS, DECAY_60, NB, RECEPTION, lin } from './bands.ts';
import { splitBands } from './fft.ts';
import type { Line } from './schema.ts';

export const FRAME = 0.01;
const FLOOR = 60;
const CODE = 40;

/** Energy per 10 ms frame in each octave band, as dB below the band's peak. */
export function envelopeOf(signal: ArrayLike<number>, rate: number): string[] {
  const hop = Math.round(rate * FRAME);
  return splitBands(signal, rate, BANDS).map((x) => {
    const frames = Math.ceil(x.length / hop);
    const e = new Float64Array(frames);
    let peak = 1e-20;
    for (let i = 0; i < frames; i++) {
      let s = 0;
      for (let k = i * hop; k < Math.min(x.length, (i + 1) * hop); k++) s += x[k] * x[k];
      e[i] = s;
      if (s > peak) peak = s;
    }
    let out = '';
    for (let i = 0; i < frames; i++) {
      const d = Math.max(-FLOOR, 10 * Math.log10(Math.max(e[i], 1e-30) / peak));
      out += String.fromCharCode(CODE + Math.round(-d));
    }
    return out;
  });
}

const cache = new WeakMap<Line, Float64Array[]>();

/** Envelope energies scaled so that each band averages one over the line. */
export function envelope(line: Line): Float64Array[] {
  const hit = cache.get(line);
  if (hit) return hit;
  const out = line.envelope.map((s) => {
    const e = new Float64Array(s.length);
    let sum = 0;
    for (let i = 0; i < s.length; i++) {
      const d = s.charCodeAt(i) - CODE;
      e[i] = d >= FLOOR ? 0 : lin(-d);
      sum += e[i];
    }
    const mean = sum / Math.max(1, s.length) || 1;
    for (let i = 0; i < e.length; i++) e[i] /= mean;
    return e;
  });
  cache.set(line, out);
  return out;
}

export interface Heard {
  /** Useful energy per frame, summed over bands with speech weights, 0 to 1. */
  useful: Float32Array;
  /** Energy that belongs to earlier sounds and is still ringing. */
  ringing: Float32Array;
  /** Index per word, before anchoring to the seat. */
  index: number[];
}

/**
 * Word by word useful-to-detrimental ratio. Each frame of speech splits into
 * a part that arrives within 50 ms and a tail that decays into later frames.
 * A word is masked by noise and by the tails of the words before it.
 */
export function wordIndex(
  line: Line,
  early: ArrayLike<number>,
  late: ArrayLike<number>,
  T: ArrayLike<number>,
  noise: ArrayLike<number>,
): Heard {
  const env = envelope(line);
  const frames = env[0].length;
  const useful = new Float32Array(frames);
  const ringing = new Float32Array(frames);
  const acc = line.words.map(() => 0);
  const weight = ALPHA.reduce((a, b) => a + b, 0);
  for (let b = 0; b < NB; b++) {
    const a = Math.exp((-FRAME * DECAY_60) / Math.max(0.05, T[b]));
    const w = ALPHA[b] / weight;
    let tail = 0;
    const E = new Float64Array(frames);
    const R = new Float64Array(frames);
    for (let i = 0; i < frames; i++) {
      tail = a * tail + (1 - a) * (i >= 5 ? env[b][i - 5] : 0);
      E[i] = env[b][i] * early[b];
      R[i] = tail * late[b];
    }
    const scale = early[b] + late[b] + noise[b];
    for (let i = 0; i < frames; i++) {
      useful[i] += (w * E[i]) / scale;
      ringing[i] += (w * R[i]) / scale;
    }
    line.words.forEach((word, k) => {
      const i0 = Math.max(0, Math.floor(word.s / FRAME));
      const i1 = Math.min(frames, Math.max(i0 + 1, Math.ceil(word.e / FRAME)));
      let u = 0;
      let d = 0;
      for (let i = i0; i < i1; i++) {
        u += E[i];
        d += R[i] + noise[b] + lin(RECEPTION[b]);
      }
      const snr = 10 * Math.log10(Math.max(u, 1e-12) / Math.max(d, 1e-12));
      acc[k] += (w * (Math.max(-15, Math.min(15, snr)) + 15)) / 30;
    });
  }
  return { useful, ringing, index: acc };
}

/**
 * Shift the word indices so that their mean equals the index of the seat.
 * The seat's score then comes from the standard, and the envelope only says
 * which words pay for it.
 */
export function anchored(index: readonly number[], sti: number): number[] {
  const mean = index.reduce((a, b) => a + b, 0) / Math.max(1, index.length);
  return index.map((i) => Math.max(0, Math.min(1, sti + (i - mean))));
}

/** 0 for the first sounds to go, 3 for the last. Vowels carry the energy. */
export function letterClass(ch: string): 0 | 1 | 2 | 3 {
  const c = ch.toLowerCase().normalize('NFD')[0];
  if ('aeiou'.includes(c)) return 3;
  if ('lmnrwy'.includes(c)) return 2;
  if ('bdgvzj'.includes(c)) return 1;
  return /\p{L}/u.test(c) && !/[a-z]/.test(c) ? 2 : 0;
}

/** Ink left in one letter of a word that is caught with probability p. */
export function letterInk(p: number, cls: 0 | 1 | 2 | 3): number {
  const centre = [0.66, 0.54, 0.42, 0.2][cls];
  const v = 1 / (1 + Math.exp(-(p - centre) * 13));
  return 0.09 + 0.91 * v;
}
