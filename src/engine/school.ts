import type { Option } from './plan.ts';

export interface Split {
  price: number;
  reached: number;
  /** Words caught, summed over every desk in the school. */
  words: number;
  /** Chosen step on each room's price curve. */
  picks: number[];
}

const TINY = 1e-9;
const better = (a: Split, b: Split): boolean => a.reached > b.reached || (a.reached === b.reached && a.words > b.words + TINY);

/**
 * Every total worth paying for across a whole school. Rooms are added one at
 * a time. After each, only totals that beat everything cheaper are kept.
 *
 * Nothing useful is lost: if total A costs no more than B and is at least as
 * good, then A plus any choice in the remaining rooms still costs no more
 * and is still at least as good, because "more seats, then more words" is an
 * order that adding the same amount to both sides never flips.
 */
export function schoolCurve(rooms: ReadonlyArray<{ frontier: readonly Option[]; seats: number }>): Split[] {
  let kept: Split[] = [{ price: 0, reached: 0, words: 0, picks: [] }];
  for (const room of rooms) {
    const next: Split[] = [];
    for (const s of kept) {
      room.frontier.forEach((o, i) => {
        next.push({ price: s.price + o.price, reached: s.reached + o.reached, words: s.words + o.words * room.seats, picks: [...s.picks, i] });
      });
    }
    next.sort((a, b) => a.price - b.price || b.reached - a.reached || b.words - a.words);
    kept = [];
    for (const s of next) if (!kept.length || better(s, kept[kept.length - 1])) kept.push(s);
  }
  return kept;
}

/** The best total within a budget. */
export function affordable(curve: readonly Split[], budget: number): Split {
  let lo = 0;
  let hi = curve.length - 1;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (curve[mid].price <= budget) lo = mid;
    else hi = mid - 1;
  }
  return curve[lo];
}
