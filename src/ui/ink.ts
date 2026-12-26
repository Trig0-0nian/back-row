import { experienced, wordsCaught } from '../engine/listeners.ts';
import { hash, rng } from '../engine/rng.ts';
import type { Line, Need, Room } from '../engine/schema.ts';
import type { Point } from '../engine/evaluate.ts';
import { anchored, letterClass, letterInk, wordIndex } from '../engine/words.ts';

export interface Letter {
  ch: string;
  word: number;
  /** Order of loss, or null for punctuation. */
  cls: 0 | 1 | 2 | 3 | null;
}

export const lettersOf = (line: Line): Letter[] =>
  line.words.flatMap((w, word) =>
    Array.from(w.t).map((ch) => ({ ch, word, cls: /[\p{L}\p{N}]/u.test(ch) ? letterClass(ch) : null })),
  );

/** Chance of catching each word at a point, for whoever sits there. */
export function chances(line: Line, room: Room, T: number[], p: Point, need: Need): number[] {
  const w = wordIndex(line, p.earlyE, p.lateE, T, p.noiseE);
  return anchored(w.index, experienced(p.sti, need)).map((i) => wordsCaught(i, room.age));
}

/** One student's luck, a number per word. The same seed misses the same words. */
export function luckOf(line: Line, seed: number): number[] {
  const next = rng(seed * 7919 + parseInt(hash(line.id), 16));
  return line.words.map(() => next());
}

/** Ink left in every letter, 0 to 1. */
export function inkFor(letters: readonly Letter[], p: readonly number[], luck: readonly number[] | null): number[] {
  return letters.map((l) => {
    const chance = luck ? (luck[l.word] < p[l.word] ? 1 : 0) : p[l.word];
    const gone = luck !== null && chance === 0;
    if (l.cls === null) return gone ? letterInk(0, 0) : 0.25 + 0.75 * letterInk(chance, 2);
    return letterInk(chance, gone ? 0 : l.cls);
  });
}
