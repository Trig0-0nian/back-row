import { aWeighted, NB, NF } from './bands.ts';
import { assign } from './assign.ts';
import { arrive, geometryOf, images, type Arrival, type ImageSet } from './field.ts';
import { experienced, IN_EARSHOT, wordsCaught } from './listeners.ts';
import { buildScene, noiseAt, type Scene } from './scene.ts';
import type { Age, FixId, Need, Room } from './schema.ts';
import { sti } from './sti.ts';

export interface Point {
  sti: number;
  mti: number[];
  /** Levels at the ear, dBA. */
  speech: number;
  noise: number;
  noiseBy: Record<string, number>;
  distance: number;
  arrival: Arrival;
  /** Energies per band at the ear, for the word model and the audio. */
  earlyE: number[];
  lateE: number[];
  noiseE: number[];
}

export function listen(scene: Scene, x: number, y: number, set?: ImageSet): Point {
  const arrival = arrive(set ?? images(geometryOf(scene), x, y), scene);
  const n = noiseAt(scene, x, y);
  const earlyE = arrival.early.map((e, b) => e * scene.speech[b]);
  const lateE = arrival.late.map((e, b) => e * scene.speech[b]);
  const s = earlyE.map((e, b) => e + lateE[b]);
  const r = sti(arrival.mtf, s, n.total);
  return {
    sti: r.sti, mti: r.mti, speech: aWeighted(s), noise: aWeighted(n.total), noiseBy: n.by,
    distance: Math.hypot(x - scene.talker.x, y - scene.talker.y), arrival, earlyE, lateE, noiseE: n.total,
  };
}

export interface SeatResult {
  index: number;
  sti: number;
  /** Index as experienced by whoever sits here. */
  felt: number;
  words: number;
  need: Need;
  inEarshot: boolean;
  speech: number;
  noise: number;
}

/** Who sits where, after an optional reseating. */
export function needsBySeat(room: Room, stis: readonly number[], reseat: boolean): Need[] {
  const now = stis.map((_, i): Need => room.needs[String(i)] ?? 'typical');
  if (!reseat || now.every((n) => n === 'typical')) return now;
  const score = now.map((need) =>
    stis.map((s, seat) => {
      const e = experienced(s, need);
      // Earshot first, then words; a hair off for moves that gain nothing.
      return (e >= IN_EARSHOT ? 100 : 0) + wordsCaught(e, room.age) - (now[seat] === need ? 0 : 1e-7);
    }),
  );
  const seatOf = assign(score);
  const out = new Array<Need>(now.length).fill('typical');
  seatOf.forEach((seat, who) => {
    out[seat] = now[who];
  });
  return out;
}

export interface RoomResult {
  seats: SeatResult[];
  reached: number;
  words: number;
  worst: number;
  best: number;
  T: number[];
  /** Mean of the 500 Hz and 1 kHz reverberation times, seconds. */
  ring: number;
}

export function summarise(room: Room, points: ReadonlyArray<Pick<Point, 'sti' | 'speech' | 'noise'>>, T: number[], reseat: boolean): RoomResult {
  const needs = needsBySeat(room, points.map((p) => p.sti), reseat);
  const seats = points.map((p, index): SeatResult => {
    const felt = experienced(p.sti, needs[index]);
    return {
      index, sti: p.sti, felt, need: needs[index],
      words: wordsCaught(felt, room.age), inEarshot: felt >= IN_EARSHOT, speech: p.speech, noise: p.noise,
    };
  });
  let worst = 0;
  let best = 0;
  seats.forEach((s, i) => {
    if (s.words < seats[worst].words) worst = i;
    if (s.words > seats[best].words) best = i;
  });
  return {
    seats, worst, best, T,
    reached: seats.filter((s) => s.inEarshot).length,
    words: seats.length ? seats.reduce((a, s) => a + s.words, 0) / seats.length : 0,
    ring: (T[2] + T[3]) / 2,
  };
}

export function evaluateRoom(room: Room, fixes: readonly FixId[] = room.fixes): RoomResult {
  const scene = buildScene(room, fixes);
  return summarise(room, scene.seats.map((s) => listen(scene, s.x, s.y)), scene.T, fixes.includes('reseat'));
}

export interface Blame {
  noise: number;
  echo: number;
  distance: number;
}

/**
 * Split the words missed at one seat between noise, echo and distance with
 * the Shapley value: average what removing each cause saves over every order
 * of removing them. The three parts add up to the whole loss.
 */
export function blame(scene: Scene, p: Point, age: Age, need: Need): Blame {
  const none = new Float64Array(NB * NF).fill(1);
  const caught = (quiet: boolean, dry: boolean, near: boolean): number => {
    const noise = p.noiseE.map((n) => (quiet ? 0 : n));
    const early = p.arrival.early.map((e, b) => (near ? Math.max(e, 1) : e) * scene.speech[b]);
    const late = p.lateE.map((l) => (dry ? 0 : l));
    const s = early.map((e, b) => e + late[b]);
    let mtf: ArrayLike<number> = p.arrival.mtf;
    if (dry) mtf = none;
    else if (near) {
      // More direct energy dilutes the tail by the same share in every band.
      const m = new Float64Array(NB * NF);
      for (let b = 0; b < NB; b++) {
        const was = p.earlyE[b] + p.lateE[b];
        for (let f = 0; f < NF; f++) {
          m[b * NF + f] = (p.arrival.mtf[b * NF + f] * was + (s[b] - was)) / s[b];
        }
      }
      mtf = m;
    }
    return wordsCaught(experienced(sti(mtf, s, noise).sti, need), age);
  };
  const f = new Map<number, number>();
  for (let k = 0; k < 8; k++) f.set(k, caught(!!(k & 1), !!(k & 2), !!(k & 4)));
  const v = (k: number): number => f.get(k) ?? 0;
  const share = (i: number, j: number, k: number): number =>
    (v(i) - v(0)) / 3 + (v(i | j) - v(j)) / 6 + (v(i | k) - v(k)) / 6 + (v(7) - v(j | k)) / 3;
  return { noise: share(1, 2, 4), echo: share(2, 1, 4), distance: share(4, 1, 2) };
}
