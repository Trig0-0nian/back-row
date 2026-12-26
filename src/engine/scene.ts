import { AIR, aWeighted, C, DECAY_60, lin, NB, SPEECH_SHAPE } from './bands.ts';
import { corkArea, glazing, panelArea, rugArea } from './fixes.ts';
import { seating, talker, type Seat, type Talker } from './layout.ts';
import { CLOTH_PANEL, CORK, CURTAIN, EMPTY_DESKS, GLASS, MATERIALS, OCCUPIED_DESKS, RUG } from './materials.ts';
import type { FixId, Room } from './schema.ts';

export const MOUTH = 1.5;
export const EAR = 1.15;

/** How much quieter a talker is straight behind than straight ahead, dB per band. */
export const BEHIND = [2, 4, 6, 8, 12, 16, 18] as const;

/**
 * Directivity g(theta) = 10^(-B(1 - cos theta)/20) integrates in closed form,
 * which gives the ratio of on-axis to mean intensity, Q0 = 2k / (1 - e^{-2k}).
 */
export const axisGain = (behind: readonly number[]): number[] =>
  behind.map((b) => {
    if (b === 0) return 1;
    const k = (b * Math.LN10) / 20;
    return (2 * k) / (1 - Math.exp(-2 * k));
  });

/** Six walls in the order front, back, left, right, floor, ceiling. */
export type Walls = number[][];

export interface NoiseSource {
  kind: 'road' | 'fan' | 'class' | 'corridor';
  /** Sound power per band, in units where Lp = Lw + 10 lg(Q / 4 pi r^2 + 4 / A). */
  power: number[];
  points: Array<{ x: number; y: number; z: number; q: number }>;
  /** Spread over the whole floor instead of sitting at points. */
  spread: boolean;
}

export interface Scene {
  L: number;
  W: number;
  H: number;
  V: number;
  S: number;
  alpha: Walls;
  /** Reverberation time per band, seconds. */
  T: number[];
  /** Equivalent absorption area consistent with T, square metres. */
  A: number[];
  talker: Talker;
  /** Directivity of the voice: level lost straight behind, dB per band. */
  behind: readonly number[];
  /** Speech energy on axis at one metre, per band. */
  speech: number[];
  noise: NoiseSource[];
  seats: Seat[];
  turned: boolean;
}

const mix = (parts: Array<[number, readonly number[]]>, total: number, base: readonly number[]): number[] => {
  const used = parts.reduce((s, [a]) => s + a, 0);
  return base.map((b0, b) => (parts.reduce((s, [a, m]) => s + a * m[b], 0) + Math.max(0, total - used) * b0) / total);
};

const scale = (alpha: readonly number[], k: readonly number[] | null): number[] =>
  alpha.map((a, b) => (k ? Math.min(0.98, 1 - Math.pow(1 - a, k[b])) : a));

/**
 * Reverberation time for a box whose surfaces differ a lot, such as a hard
 * room with one soft ceiling. Arau-Puchades (1988): the area-weighted
 * geometric mean of three Eyring times, one per pair of facing walls.
 */
export function reverberation(L: number, W: number, H: number, alpha: Walls): number[] {
  const V = L * W * H;
  const pairs = [2 * W * H, 2 * L * H, 2 * L * W];
  const S = pairs[0] + pairs[1] + pairs[2];
  const k = (4 * DECAY_60) / C;
  return Array.from({ length: NB }, (_, b) => {
    let ln = 0;
    for (let p = 0; p < 3; p++) {
      const mean = Math.min(0.99, (alpha[2 * p][b] + alpha[2 * p + 1][b]) / 2);
      const t = (k * V) / (-S * Math.log(1 - mean) + AIR[b] * V);
      ln += (pairs[p] / S) * Math.log(t);
    }
    return Math.exp(ln);
  });
}

const flat = (shape: readonly number[]): number[] => {
  const off = aWeighted(shape.map(lin));
  return shape.map((s) => lin(s - off));
};

/** Octave shapes, each normalised to 0 dBA. */
export const SHAPES = {
  fan: flat([8, 4, 0, -5, -10, -17, -24]),
  road: flat([4, 1, -2, -3, -6, -12, -20]),
  chatter: flat(SPEECH_SHAPE),
  chairs: flat([-8, -4, -2, 0, 0, -3, -8]),
  corridor: flat([5, 3, 0, -8, -16, -26, -36]),
};

/** Levels in dBA for the four settings of each source. */
export const LEVELS = {
  /** Outside the window. */
  road: [0, 55, 62, 70],
  /** Inside a furnished room with 20 square metres of absorption. */
  fan: [0, 36, 43, 50],
  class: [0, 38, 45, 52],
  corridor: [0, 34, 41, 48],
} as const;

const REF_A = 20;
/** Single glazing, dB, and the share of a window that opens. */
const GLASS_R = [18, 20, 24, 29, 31, 29, 33];
const OPENING = 0.1;

function noises(room: Room, fixes: ReadonlySet<FixId>): NoiseSource[] {
  const out: NoiseSource[] = [];
  const trim = lin(room.measured.noise ?? 0);
  const inRoom = (dba: number, shape: number[], cut = 0): number[] =>
    shape.map((s) => (s * lin(dba - cut) * REF_A * trim) / 4);
  const { L, W, H } = room;

  const glass = glazing(room);
  if (room.noise.road > 0 && glass > 0) {
    const open = room.windows.open && !fixes.has('windows');
    const y = room.windows.side === 'left' ? 0.05 : W - 0.05;
    out.push({
      kind: 'road', spread: false,
      power: SHAPES.road.map((s, b) => {
        const through = (open ? OPENING : 0) + lin(-GLASS_R[b]);
        return s * lin(LEVELS.road[room.noise.road] - 3) * glass * through * trim;
      }),
      points: [0.2, 0.5, 0.8].map((f) => ({ x: L * f, y, z: H * 0.55, q: 2 })),
    });
  }
  if (room.noise.fan > 0) {
    out.push({
      kind: 'fan', spread: false,
      power: inRoom(LEVELS.fan[room.noise.fan], SHAPES.fan, fixes.has('fan') ? 8 : 0),
      points: [0.35, 0.7].map((f) => ({ x: L * f, y: W / 2, z: H - 0.4, q: 1 })),
    });
  }
  if (room.noise.class > 0) {
    const total = LEVELS.class[room.noise.class];
    const chairs = inRoom(total - 2.2, SHAPES.chairs, fixes.has('felt') ? 10 : 0);
    const chatter = inRoom(total - 4, SHAPES.chatter);
    out.push({ kind: 'class', spread: true, power: chairs.map((c, b) => c + chatter[b]), points: [] });
  }
  if (room.noise.corridor > 0) {
    const y = room.windows.side === 'right' ? 0.05 : W - 0.05;
    out.push({
      kind: 'corridor', spread: false,
      power: inRoom(LEVELS.corridor[room.noise.corridor], SHAPES.corridor, fixes.has('door') ? 8 : 0),
      points: [{ x: Math.max(0.6, L - 0.9), y, z: 1.1, q: 2 }],
    });
  }
  return out;
}

export function wallsOf(room: Room, fixes: ReadonlySet<FixId>, seats: number): Walls {
  const { L, W, H } = room;
  const k = room.measured.absorb;
  const wall = scale(MATERIALS[room.walls].alpha, k);
  const glass = scale(GLASS, k);
  const floorBase = scale(MATERIALS[room.floor].alpha, k);
  const ceilBase = scale(MATERIALS[room.ceiling].alpha, k);

  const side = (which: 'left' | 'right'): number[] => {
    const parts: Array<[number, readonly number[]]> = [];
    if (room.windows.side === which) {
      const g = glazing(room);
      if (fixes.has('curtains')) parts.push([g * 0.85, CURTAIN], [g * 0.15, glass]);
      else parts.push([g, glass]);
    }
    return mix(parts, L * H, wall);
  };
  const back = mix(fixes.has('cork') ? [[corkArea(room), CORK]] : [], W * H, wall);

  const desks = Math.min(L * W * 0.75, seats * 1.25);
  const floorParts: Array<[number, readonly number[]]> = [
    [desks * room.filled, OCCUPIED_DESKS],
    [desks * (1 - room.filled), EMPTY_DESKS],
  ];
  if (fixes.has('rug')) floorParts.push([Math.min(rugArea(room), L * W - desks), RUG]);

  const ceilParts: Array<[number, readonly number[]]> = [];
  if (fixes.has('tiles')) ceilParts.push([L * W * 0.95, MATERIALS.acousticTile.alpha]);
  else if (fixes.has('panels')) ceilParts.push([panelArea(room), CLOTH_PANEL]);

  return [
    wall.slice(),
    back,
    side('left'),
    side('right'),
    mix(floorParts, L * W, floorBase),
    mix(ceilParts, L * W, ceilBase),
  ];
}

/** Build everything the acoustics need from a room and a set of applied fixes. */
export function buildScene(room: Room, applied: Iterable<FixId> = room.fixes): Scene {
  const fixes = new Set(applied);
  const turned = fixes.has('turn');
  const seats = seating(room, turned);
  const { L, W, H } = room;
  const V = L * W * H;
  const alpha = wallsOf(room, fixes, seats.length);
  const T = reverberation(L, W, H, alpha);
  const voice = room.voice + (fixes.has('amp') ? 8 : 0);
  return {
    L, W, H, V,
    S: 2 * (L * W + L * H + W * H),
    alpha, T,
    A: T.map((t) => ((4 * DECAY_60) / C) * (V / t)),
    talker: talker(room, turned),
    behind: BEHIND,
    speech: SPEECH_SHAPE.map((s) => lin(voice + s)),
    noise: noises(room, fixes),
    seats, turned,
  };
}

/** Noise energy per band at a point, with the share of each source. */
export function noiseAt(scene: Scene, x: number, y: number): { total: number[]; by: Record<string, number> } {
  const total = new Array<number>(NB).fill(0);
  const by: Record<string, number> = {};
  for (const n of scene.noise) {
    let near = 0;
    if (n.spread) {
      // Mean of 1/(4 pi r^2) over a floor full of people, nearest neighbour at 0.8 m.
      const area = scene.L * scene.W;
      near = Math.log(Math.sqrt(area) / 0.8 / 1.2) / (2 * area);
    } else {
      for (const p of n.points) {
        const r2 = Math.max(0.25, (x - p.x) ** 2 + (y - p.y) ** 2 + (EAR - p.z) ** 2);
        near += p.q / (4 * Math.PI * r2) / n.points.length;
      }
    }
    const e = n.power.map((w, b) => w * (near + 4 / scene.A[b]));
    for (let b = 0; b < NB; b++) total[b] += e[b];
    by[n.kind] = aWeighted(e);
  }
  return { total, by };
}
