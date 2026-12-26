import { assign } from './assign.ts';
import { evaluateRoom } from './evaluate.ts';
import { experienced, wordsCaught } from './listeners.ts';
import type { Need, Room } from './schema.ts';

export interface Rota {
  /** weeks[w][student] is the seat taken that week. */
  weeks: number[][];
  /** Average words caught per student over the whole rota, and if nobody ever moved. */
  fair: number[];
  fixed: number[];
}

/**
 * A seating plan where bad seats are shared out. Each week solves one exact
 * assignment. Students who have missed more so far count for more, so they
 * are first in line for the clearer seats. Staying put costs a little, so
 * people do move.
 */
export function makeRota(room: Room, weeks: number, pull = 14): Rota {
  const seats = evaluateRoom(room, room.fixes.filter((f) => f !== 'reseat')).seats;
  const n = seats.length;
  const need = (i: number): Need => room.needs[String(i)] ?? 'typical';
  const catches = seats.map((_, who) => seats.map((s) => wordsCaught(experienced(s.sti, need(who)), room.age)));
  const total = new Array<number>(n).fill(0);
  const visits = seats.map(() => new Array<number>(n).fill(0));
  const out: number[][] = [];
  for (let w = 0; w < weeks; w++) {
    const mean = w ? total.reduce((a, b) => a + b, 0) / n / w : 0;
    const score = catches.map((row, who) => {
      const behind = w ? mean - total[who] / w : 0;
      const weight = Math.exp(Math.max(-3, Math.min(3, behind * pull)));
      return row.map((v, seat) => weight * v - 0.012 * visits[who][seat]);
    });
    const got = assign(score);
    got.forEach((seat, who) => {
      total[who] += catches[who][seat];
      visits[who][seat]++;
    });
    out.push(got);
  }
  return { weeks: out, fair: total.map((t) => t / Math.max(1, weeks)), fixed: catches.map((row, i) => row[i]) };
}

export const spreadOf = (v: readonly number[]): number => (v.length ? Math.max(...v) - Math.min(...v) : 0);
