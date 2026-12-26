import { ALPHA, BETA, db, lin, NB, NF, RECEPTION } from './bands.ts';

/** Masking of a band by the one below it, dB, from the level of the lower band. */
export function maskingSlope(level: number): number {
  if (level < 63) return 0.5 * level - 65;
  if (level < 67) return 1.8 * level - 146.9;
  if (level < 100) return 0.5 * level - 59.8;
  return -10;
}

/** Modulation of one component as a transmission index between 0 and 1. */
export function transmission(m: number): number {
  const x = Math.min(0.99999, Math.max(0.00001, m));
  const snr = 10 * Math.log10(x / (1 - x));
  return (Math.max(-15, Math.min(15, snr)) + 15) / 30;
}

/** Combine seven band indices with the male weights and redundancy terms. */
export function combine(mti: ArrayLike<number>): number {
  let s = 0;
  for (let b = 0; b < NB; b++) {
    s += ALPHA[b] * mti[b];
    if (b < NB - 1) s -= BETA[b] * Math.sqrt(mti[b] * mti[b + 1]);
  }
  return Math.max(0, Math.min(1, s));
}

/**
 * Speech transmission index from the room's modulation transfer, the speech
 * energy and the noise energy at the ear (both per band, p^2 re 20 uPa).
 */
export function sti(mtf: ArrayLike<number>, speech: ArrayLike<number>, noise: ArrayLike<number>): { sti: number; mti: number[] } {
  const mti = new Array<number>(NB);
  let below = 0;
  for (let b = 0; b < NB; b++) {
    const total = speech[b] + noise[b];
    const mask = b === 0 || below <= 0 ? 0 : below * lin(maskingSlope(db(below)));
    const keep = speech[b] / (total + mask + lin(RECEPTION[b]));
    let sum = 0;
    for (let f = 0; f < NF; f++) sum += transmission(mtf[b * NF + f] * keep);
    mti[b] = sum / NF;
    below = total;
  }
  return { sti: combine(mti), mti };
}

export const RATING = ['Bad', 'Poor', 'Fair', 'Good', 'Excellent'] as const;
export const rating = (s: number): (typeof RATING)[number] =>
  s < 0.3 ? 'Bad' : s < 0.45 ? 'Poor' : s < 0.6 ? 'Fair' : s < 0.75 ? 'Good' : 'Excellent';
