import { gaussian, rng, shuffled } from './rng.ts';
import { listen, type Point } from './evaluate.ts';
import { experienced, wordsCaught } from './listeners.ts';
import { buildScene } from './scene.ts';
import type { Need, Room } from './schema.ts';
import { sti } from './sti.ts';

export interface Item {
  options: string[];
  answer: number;
}

/**
 * Six words that differ in one consonant, in the manner of the Modified
 * Rhyme Test (House et al., 1965; ANSI S3.2). These lists are our own.
 */
export const RHYMES: readonly string[] = [
  'sat mat cat hat rat pat', 'bin tin pin win fin chin', 'sold told cold gold fold hold', 'bake cake lake make take wake',
  'day say way pay may hay', 'best test nest rest vest west', 'sick pick kick lick tick thick', 'ten pen hen men den then',
  'seat meat heat beat wheat cheat', 'hook book look cook took shook', 'sail tail mail nail rail pail', 'fun sun run bun ton done',
  'back bat bad bag bath ban', 'peas peak peach peel peace peat', 'safe save same sane sake sail', 'mass map mat math man mad',
  'pick pig pit pin pill pitch', 'race rate rake rain rail rave', 'beach bead beak bean beat beam', 'cave cane came case cake cage',
];

export function parseSets(text: string): string[] {
  return text
    .split('\n')
    .map((l) => l.split(/[\s,;]+/).map((w) => w.trim().slice(0, 18)).filter(Boolean))
    .filter((w) => w.length >= 2 && w.length <= 6 && new Set(w).size === w.length)
    .map((w) => w.join(' '))
    .slice(0, 40);
}

export function makeItems(seed: number, count: number, sets: readonly string[] = RHYMES): Item[] {
  const next = rng(seed);
  const order = shuffled(sets, next);
  return Array.from({ length: Math.min(count, order.length) }, (_, i) => {
    const words = order[i].split(' ');
    const said = words[Math.floor(next() * words.length)];
    const options = shuffled(words, next);
    return { options, answer: options.indexOf(said) };
  });
}

export interface Tally {
  /** Words asked and words right. */
  n: number;
  k: number;
}

/** Share really heard once lucky guesses are taken out. */
export const unguess = (rate: number, g: number): number => Math.max(0, Math.min(1, (rate - g) / (1 - g)));

/** Wilson score interval, 95 percent. */
export function wilson({ n, k }: Tally): [number, number] {
  if (n === 0) return [0, 1];
  const z = 1.96;
  const p = k / n;
  const d = 1 + (z * z) / n;
  const c = p + (z * z) / (2 * n);
  const h = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  return [Math.max(0, (c - h) / d), Math.min(1, (c + h) / d)];
}

/** How many answers the model's own opinion is worth. */
export const PRIOR = 8;

/**
 * Twelve answers are a rough measure, so each seat starts from the model's
 * prediction, counted as eight answers, and moves towards what was heard.
 */
export function blend(model: number, t: Tally, g: number): number {
  const q = model + (1 - model) * g;
  return unguess((PRIOR * q + t.k) / (PRIOR + t.n), g);
}

export interface Fit {
  /** Extra noise that explains the answers best, dB. */
  offset: number;
  /** Range that holds 95 percent of the belief about it. */
  offsetRange: [number, number];
  /** Mean share heard: before, after and measured. */
  before: number;
  after: number;
  measured: number;
  /** 95 percent interval of the measured mean. */
  range: [number, number];
}

/**
 * One number for the whole room: the change in noise level that makes the
 * class's answers most likely, held back by a prior of 6 dB.
 */
export function fitNoise(room: Room, tallies: ReadonlyMap<number, Tally>, g: number): Fit | null {
  const scene = buildScene(room);
  const rows: Array<{ p: Point; need: Need; t: Tally }> = [];
  tallies.forEach((t, seat) => {
    const s = scene.seats[seat];
    if (s && t.n > 0) rows.push({ p: listen(scene, s.x, s.y), need: room.needs[String(seat)] ?? 'typical', t });
  });
  if (!rows.length) return null;
  const heard = (r: (typeof rows)[number], d: number): number => {
    const k = Math.pow(10, d / 10);
    const speech = r.p.earlyE.map((e, b) => e + r.p.lateE[b]);
    return wordsCaught(experienced(sti(r.p.arrival.mtf, speech, r.p.noiseE.map((n) => n * k)).sti, r.need), room.age);
  };
  const like = (d: number): number => {
    let s = -(d * d) / (2 * 36);
    for (const r of rows) {
      const m = heard(r, d);
      const q = Math.max(1e-4, Math.min(1 - 1e-4, m + (1 - m) * g));
      s += r.t.k * Math.log(q) + (r.t.n - r.t.k) * Math.log(1 - q);
    }
    return s;
  };
  const grid = Array.from({ length: 91 }, (_, i) => -20 + i * 0.5);
  const score = grid.map(like);
  const top = Math.max(...score);
  const best = grid[score.indexOf(top)];
  const belief = score.map((v) => Math.exp(v - top));
  const whole = belief.reduce((a, b) => a + b, 0);
  const quantile = (q: number): number => {
    let acc = 0;
    for (let i = 0; i < grid.length; i++) {
      acc += belief[i] / whole;
      if (acc >= q) return grid[i];
    }
    return grid[grid.length - 1];
  };
  const total = rows.reduce((a, r) => ({ n: a.n + r.t.n, k: a.k + r.t.k }), { n: 0, k: 0 });
  const [lo, hi] = wilson(total);
  const mean = (d: number): number => rows.reduce((a, r) => a + heard(r, d), 0) / rows.length;
  return {
    offset: best, offsetRange: [quantile(0.025), quantile(0.975)], before: mean(0), after: mean(best),
    measured: unguess(total.k / total.n, g), range: [unguess(lo, g), unguess(hi, g)],
  };
}

/** A made-up class for rehearsals. Noisier than the model by `extra` dB. */
export function simulate(room: Room, items: readonly Item[], seed: number, extra: number): Map<number, number[]> {
  const noisy: Room = { ...room, measured: { ...room.measured, noise: Math.min(40, (room.measured.noise ?? 0) + extra) } };
  const scene = buildScene(noisy);
  const next = rng(seed);
  const out = new Map<number, number[]>();
  scene.seats.forEach((s) => {
    if (next() < 0.08) return; // someone is always absent
    const p = listen(scene, s.x, s.y);
    const base = wordsCaught(experienced(p.sti, room.needs[String(s.index)] ?? 'typical'), room.age);
    const own = Math.max(0.05, Math.min(0.99, base + gaussian(next) * 0.05));
    out.set(
      s.index,
      items.map((it) => (next() < own ? it.answer : Math.floor(next() * it.options.length))),
    );
  });
  return out;
}
