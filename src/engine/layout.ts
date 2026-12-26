import type { Room } from './schema.ts';

export interface Seat {
  index: number;
  x: number;
  y: number;
  /** 1-based row and place, counted from the teacher and from the left. */
  row: number;
  place: number;
  label: string;
}

export interface Talker {
  x: number;
  y: number;
  /** Unit vector the teacher faces along. */
  fx: number;
  fy: number;
}

const FRONT = 2.1;
const EDGE = 0.65;

const spread = (n: number, lo: number, hi: number, max: number): number[] => {
  if (n <= 0) return [];
  const mid = (lo + hi) / 2;
  if (n === 1) return [mid];
  const gap = Math.min(max, (hi - lo) / (n - 1));
  return Array.from({ length: n }, (_, i) => mid + (i - (n - 1) / 2) * gap);
};

/**
 * Desk positions in a frame where u runs away from the teacher and v runs
 * across the room. `depth` and `width` are the room seen from that frame.
 */
function plan(room: Room, depth: number, width: number, rows: number, cols: number): Array<[number, number, number, number]> {
  const n = room.rows * room.cols;
  const out: Array<[number, number, number, number]> = [];
  const u0 = Math.min(FRONT, depth * 0.35);
  const u1 = depth - EDGE;

  if (room.layout === 'horseshoe') {
    // Nested U shapes, open towards the teacher, filled from the outside in.
    let left = n;
    let ring = 0;
    while (left > 0 && ring < 6) {
      const inset = EDGE + ring * 0.95;
      const v0 = inset;
      const v1 = width - inset;
      const back = depth - inset;
      const arm = back - u0;
      if (v1 - v0 < 0.9 || arm < 0.6) break;
      const total = arm * 2 + (v1 - v0);
      const take = Math.min(left, Math.floor(total / 0.72) + 1);
      for (let i = 0; i < take; i++) {
        const s = take === 1 ? total / 2 : (i / (take - 1)) * total;
        if (s <= arm) out.push([u0 + s, v0, ring + 1, i + 1]);
        else if (s <= arm + v1 - v0) out.push([back, v0 + s - arm, ring + 1, i + 1]);
        else out.push([back - (s - arm - (v1 - v0)), v1, ring + 1, i + 1]);
      }
      left -= take;
      ring++;
    }
    for (let i = 0; left > 0; i++, left--) out.push([(u0 + u1) / 2, width / 2 + ((i % 5) - 2) * 0.7, ring + 1, i + 1]);
    return out;
  }

  if (room.layout === 'groups') {
    const tables = Math.ceil(n / 4);
    const across = Math.max(1, Math.min(tables, Math.floor((width - 1) / 2)));
    const deep = Math.ceil(tables / across);
    const us = spread(deep, u0 + 0.5, u1 - 0.5, 2.1);
    const vs = spread(across, EDGE + 0.5, width - EDGE - 0.5, 2.4);
    for (let i = 0; i < n; i++) {
      const t = Math.floor(i / 4);
      const k = i % 4;
      out.push([us[Math.floor(t / across)] + (k < 2 ? -0.45 : 0.45), vs[t % across] + (k % 2 ? 0.38 : -0.38), t + 1, k + 1]);
    }
    return out;
  }

  const us = rows > 1 ? Array.from({ length: rows }, (_, i) => u0 + ((u1 - u0) * i) / (rows - 1)) : [u0 + 0.4];
  let vs = spread(cols, EDGE, width - EDGE, 1.25);
  if (room.layout === 'pairs' && cols > 2) {
    const pairs = Math.ceil(cols / 2);
    const centres = spread(pairs, EDGE + 0.32, width - EDGE - 0.32, 2.2);
    vs = Array.from({ length: cols }, (_, c) => centres[Math.floor(c / 2)] + (c % 2 ? 0.32 : -0.32));
  }
  for (let i = 0; i < n; i++) {
    const r = Math.floor(i / cols);
    out.push([us[Math.min(r, us.length - 1)], vs[i % cols], r + 1, (i % cols) + 1]);
  }
  return out;
}

export function talker(room: Room, turned: boolean): Talker {
  if (!turned) {
    return { x: Math.min(room.teacher.x, room.L - 0.3), y: Math.min(room.teacher.y, room.W - 0.3), fx: 1, fy: 0 };
  }
  // Teach from the long wall, back to the side without windows.
  const fromRight = room.windows.side === 'left';
  return { x: room.L / 2, y: fromRight ? room.W - 0.9 : 0.9, fx: 0, fy: fromRight ? -1 : 1 };
}

export function seating(room: Room, turned: boolean): Seat[] {
  const n = room.rows * room.cols;
  if (n === 0) return [];
  const named = room.layout === 'rows' || room.layout === 'pairs';
  const label = (row: number, place: number, i: number): string =>
    named ? `Row ${row}, seat ${place}` : room.layout === 'groups' ? `Table ${row}, seat ${place}` : `Seat ${i + 1}`;

  if (!turned) {
    return plan(room, room.L, room.W, room.rows, room.cols).map(([u, v, row, place], i) => ({
      index: i, x: u, y: v, row, place, label: label(row, place, i),
    }));
  }
  // Use the longer wall: fewer, wider rows with at least a metre per desk.
  const fit = Math.max(1, Math.floor((room.L - 2 * EDGE) / 1.02) + 1);
  const cols = Math.min(n, room.layout === 'pairs' && fit > 2 ? fit - (fit % 2) : fit);
  const rows = Math.ceil(n / cols);
  const flip = room.windows.side === 'left';
  return plan(room, room.W, room.L, rows, cols).map(([u, v, row, place], i) => ({
    index: i, x: v, y: flip ? room.W - u : u, row, place, label: label(row, place, i),
  }));
}

/** Turning only makes sense when it brings the back row closer. */
export const canTurn = (room: Room): boolean => room.L > room.W * 1.12;
