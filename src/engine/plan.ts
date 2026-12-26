import { arrive, geometryOf, images, type Arrival } from './field.ts';
import { needsBySeat } from './evaluate.ts';
import { FIXES, priceOf, usable } from './fixes.ts';
import { experienced, IN_EARSHOT, wordsCaught } from './listeners.ts';
import { buildScene, noiseAt } from './scene.ts';
import type { FixId, Room } from './schema.ts';
import { sti } from './sti.ts';

export interface Option {
  fixes: FixId[];
  price: number;
  reached: number;
  /** Mean share of words caught over occupied desks. */
  words: number;
  worst: number;
}

export interface Plan {
  today: Option;
  /** Cheapest way to reach each better result, in order of price. */
  frontier: Option[];
  /** What each fix does alone. */
  alone: Partial<Record<FixId, Option>>;
  /** Combinations scored, all of them. */
  tried: number;
}

const BETTER = 0.004;

/** Order: more seats in earshot, then more words, then cheaper, then fewer jobs. */
export function compare(a: Option, b: Option): number {
  if (a.reached !== b.reached) return a.reached - b.reached;
  if (Math.abs(a.words - b.words) > BETTER) return a.words - b.words;
  if (a.price !== b.price) return b.price - a.price;
  return b.fixes.length - a.fixes.length;
}

function score(room: Room, stis: number[], fixes: FixId[]): Option {
  const needs = needsBySeat(room, stis, fixes.includes('reseat'));
  let reached = 0;
  let words = 0;
  let worst = 1;
  stis.forEach((s, i) => {
    const e = experienced(s, needs[i]);
    const w = wordsCaught(e, room.age);
    if (e >= IN_EARSHOT) reached++;
    words += w;
    if (w < worst) worst = w;
  });
  return {
    fixes, reached, worst: stis.length ? worst : 0,
    price: fixes.reduce((p, id) => p + priceOf(room, id), 0),
    words: stis.length ? words / stis.length : 0,
  };
}

/**
 * Try every combination of the usable fixes. Echo and geometry are computed
 * once per acoustic state and reused across the noise and level changes, so
 * the full search stays exact and still finishes in about a second.
 */
export function planFixes(room: Room, onProgress?: (share: number) => void): Plan {
  const ids = usable(room).filter((id) => id !== 'reseat');
  const canReseat = FIXES.reseat.blocked(room) === null;
  const acoustic = ids.filter((id) => FIXES[id].acoustic);
  const level = ids.filter((id) => !FIXES[id].acoustic);
  const base = { ...room, fixes: [] as FixId[] };
  const all: Option[] = [];
  const pick = (from: FixId[], mask: number): FixId[] => from.filter((_, i) => mask & (1 << i));

  const sets = new Map<boolean, ReturnType<typeof images>[]>();
  for (const turned of [false, true]) {
    if (turned && !acoustic.includes('turn')) continue;
    const scene = buildScene(base, turned ? ['turn'] : []);
    const g = geometryOf(scene);
    sets.set(turned, scene.seats.map((s) => images(g, s.x, s.y)));
  }

  for (let am = 0; am < 1 << acoustic.length; am++) {
    const a = pick(acoustic, am);
    if (a.includes('panels') && a.includes('tiles')) continue;
    const scene = buildScene(base, a);
    const imgs = sets.get(a.includes('turn')) ?? [];
    const arrivals: Arrival[] = imgs.map((set) => arrive(set, scene));
    const flat = arrivals.map((r) => r.early.map((e, b) => e + r.late[b]));
    for (let lm = 0; lm < 1 << level.length; lm++) {
      const fixes = [...a, ...pick(level, lm)];
      const s2 = buildScene(base, fixes);
      const stis = s2.seats.map((seat, i) =>
        sti(arrivals[i].mtf, flat[i].map((e, b) => e * s2.speech[b]), noiseAt(s2, seat.x, seat.y).total).sti,
      );
      all.push(score(room, stis, fixes));
      if (canReseat) all.push(score(room, stis, [...fixes, 'reseat']));
    }
    onProgress?.((am + 1) / (1 << acoustic.length));
  }

  const today = all[0];
  const alone: Plan['alone'] = {};
  for (const o of all) if (o.fixes.length === 1) alone[o.fixes[0]] = o;

  // Walk up in price and keep only strict improvements.
  const byPrice = all.slice().sort((x, y) => x.price - y.price || compare(y, x));
  const frontier: Option[] = [];
  let best: Option | null = null;
  for (const o of byPrice) {
    if (best === null || o.reached > best.reached || (o.reached === best.reached && o.words > best.words + BETTER)) {
      if (best && best.price === o.price) frontier.pop();
      frontier.push(o);
      best = o;
    }
  }
  return { today, frontier, alone, tried: all.length };
}

/** Best option on the frontier that the budget allows. */
export function within(plan: Plan, budget: number): Option {
  let pick = plan.today;
  for (const o of plan.frontier) if (o.price <= budget && compare(o, pick) > 0) pick = o;
  return pick;
}
