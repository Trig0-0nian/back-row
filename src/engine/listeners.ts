import type { Age, Need } from './schema.ts';

/**
 * Annexes H and I of IEC 60268-16 list the index that a listener needs for
 * the same understanding as a first-language, typical-hearing adult. Reading
 * the table backwards turns a measured index into the one they experience.
 * The last pair respects the ceilings that the standard marks "impossible".
 */
const SAME_AS: Record<Exclude<Need, 'typical'>, ReadonlyArray<readonly [number, number]>> = {
  fluent: [[0, 0], [0.33, 0.3], [0.5, 0.45], [0.68, 0.6], [0.86, 0.75], [1, 0.87]],
  learning: [[0, 0], [0.38, 0.3], [0.6, 0.45], [0.86, 0.6], [1, 0.68]],
  hoh: [[0, 0], [0.42, 0.3], [0.57, 0.45], [0.72, 0.6], [1, 0.74]],
};

export const NEED_LABEL: Record<Need, string> = {
  typical: 'Typical listener',
  fluent: 'Fluent, second language',
  learning: 'Still learning the language',
  hoh: 'Slight hearing loss',
};

export const AGE_LABEL: Record<Age, string> = {
  early: 'Ages 7 to 8',
  middle: 'Ages 8 to 11',
  teen: 'Ages 12 and up',
};

export function experienced(sti: number, need: Need): number {
  if (need === 'typical') return sti;
  const t = SAME_AS[need];
  for (let i = 1; i < t.length; i++) {
    if (sti <= t[i][0]) {
      const [x0, y0] = t[i - 1];
      const [x1, y1] = t[i];
      return y0 + ((sti - x0) / (x1 - x0)) * (y1 - y0);
    }
  }
  return t[t.length - 1][1];
}

const clamp = (x: number): number => Math.max(0, Math.min(1, x));

/** Consonant articulation: 170.54 exp(-5.419 STI) percent is lost. */
const adult = (s: number): number => clamp(1 - 1.705405 * Math.exp(-5.419 * s));

/**
 * Rhyme test scores in three Italian primary schools (Astolfi et al., 2012):
 * score = a ln(STI) + b percent, two options per word. Guessing alone gives
 * 50, so the share actually recognised is twice the excess over 50.
 */
const child = (s: number, a: number, b: number): number => {
  const score = (a * Math.log(Math.max(s, 0.01)) + b) / 100;
  return clamp(2 * score - 1);
};

/** Share of single words caught without help from context, 0 to 1. */
export function wordsCaught(sti: number, age: Age): number {
  const grown = adult(sti);
  if (age === 'teen') return grown;
  const c = age === 'early' ? child(sti, 24.5, 99.9) : child(sti, 16.8, 99.4);
  return Math.min(grown, c);
}

/** A seat is in earshot when its index is at least "good" for whoever sits there. */
export const IN_EARSHOT = 0.6;
