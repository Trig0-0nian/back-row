import { AIR, C, DECAY_60, MODULATION, NB, NF } from './bands.ts';
import { axisGain, EAR, MOUTH, type Scene } from './scene.ts';

/** Reflections within 50 ms of the first arrival help; everything later blurs. */
export const EARLY = 0.05;
const BINS = 25;
const BIN = EARLY / BINS;

const COS = new Float64Array(BINS * NF);
const SIN = new Float64Array(BINS * NF);
for (let i = 0; i < BINS; i++) {
  for (let f = 0; f < NF; f++) {
    const w = 2 * Math.PI * MODULATION[f] * (i + 0.5) * BIN;
    COS[i * NF + f] = Math.cos(w);
    SIN[i * NF + f] = Math.sin(w);
  }
}

export interface Geometry {
  L: number;
  W: number;
  H: number;
  sx: number;
  sy: number;
  fx: number;
  fy: number;
  behind: readonly number[];
}

/** Mirror images of the talker that reach one ear within the early window. */
export interface ImageSet {
  n: number;
  /** Path length of the direct sound, metres. */
  direct: number;
  r: Float64Array;
  bin: Uint8Array;
  /** Reflections off each of the six walls, six per image. */
  hits: Uint8Array;
  /** Directivity times spreading, NB per image. */
  gain: Float64Array;
  /** Arrival direction in the room frame, three per image. */
  dir: Float64Array;
  most: number;
}

export const geometryOf = (s: Scene): Geometry => ({
  L: s.L, W: s.W, H: s.H, sx: s.talker.x, sy: s.talker.y, fx: s.talker.fx, fy: s.talker.fy,
  behind: s.behind,
});

/**
 * Image source method for a box (Allen and Berkley, 1979). An image with
 * indices (p, m) along one axis sits at (1 - 2p) s + 2 m L and has bounced
 * |m - p| times off the near wall and |m| times off the far one.
 */
export function images(g: Geometry, x: number, y: number, early = EARLY): ImageSet {
  const direct = Math.max(0.3, Math.hypot(x - g.sx, y - g.sy, EAR - MOUTH));
  const reach = direct + C * early;
  const nx = Math.ceil(reach / (2 * g.L)) + 1;
  const ny = Math.ceil(reach / (2 * g.W)) + 1;
  const nz = Math.ceil(reach / (2 * g.H)) + 1;
  const r: number[] = [];
  const bin: number[] = [];
  const hits: number[] = [];
  const gain: number[] = [];
  const dir: number[] = [];
  let most = 0;
  for (let mx = -nx; mx <= nx; mx++) {
    for (let px = 0; px < 2; px++) {
      const dx = x - ((1 - 2 * px) * g.sx + 2 * mx * g.L);
      if (Math.abs(dx) > reach) continue;
      for (let my = -ny; my <= ny; my++) {
        for (let py = 0; py < 2; py++) {
          const dy = y - ((1 - 2 * py) * g.sy + 2 * my * g.W);
          const d2 = dx * dx + dy * dy;
          if (d2 > reach * reach) continue;
          for (let mz = -nz; mz <= nz; mz++) {
            for (let pz = 0; pz < 2; pz++) {
              const dz = EAR - ((1 - 2 * pz) * MOUTH + 2 * mz * g.H);
              const d = Math.sqrt(d2 + dz * dz);
              if (d > reach) continue;
              const dist = Math.max(0.3, d);
              r.push(dist);
              bin.push(Math.min(BINS - 1, Math.max(0, Math.floor((dist - direct) / C / BIN))));
              const h = [Math.abs(mx - px), Math.abs(mx), Math.abs(my - py), Math.abs(my), Math.abs(mz - pz), Math.abs(mz)];
              for (const c of h) {
                hits.push(c);
                if (c > most) most = c;
              }
              // The image faces the mirrored way.
              const cos = (dx * (1 - 2 * px) * g.fx + dy * (1 - 2 * py) * g.fy) / dist;
              for (let b = 0; b < NB; b++) {
                gain.push(
                  (Math.pow(10, (-g.behind[b] * (1 - cos)) / 20) * Math.exp((-AIR[b] / 4) * dist)) / (dist * dist),
                );
              }
              dir.push(-dx / dist, -dy / dist, -dz / dist);
            }
          }
        }
      }
    }
  }
  return {
    n: r.length, direct, most,
    r: Float64Array.from(r), bin: Uint8Array.from(bin), hits: Uint8Array.from(hits),
    gain: Float64Array.from(gain), dir: Float64Array.from(dir),
  };
}

/** Energy arriving at one ear, relative to the on-axis level at one metre. */
export interface Arrival {
  direct: number;
  /** Early energy in 2 ms bins, NB rows of BINS. */
  bins: Float64Array;
  early: number[];
  late: number[];
  /** Energy of the direct path alone, per band. */
  straight: number[];
  /** Modulation left after the room, NB rows of NF, before any noise. */
  mtf: Float64Array;
}

/** Powers of the energy kept at each wall, so that image gains are lookups. */
function keep(alpha: number[][], most: number): Float64Array[] {
  return alpha.map((row) => {
    const t = new Float64Array(NB * (most + 1));
    for (let b = 0; b < NB; b++) {
      let v = 1;
      for (let k = 0; k <= most; k++) {
        t[b * (most + 1) + k] = v;
        v *= 1 - row[b];
      }
    }
    return t;
  });
}

/** Per-image energy in one band. */
export function imageEnergy(set: ImageSet, alpha: number[][]): Float64Array {
  const table = keep(alpha, set.most);
  const w = set.most + 1;
  const out = new Float64Array(set.n * NB);
  for (let i = 0; i < set.n; i++) {
    const h = i * 6;
    for (let b = 0; b < NB; b++) {
      const o = b * w;
      out[i * NB + b] =
        set.gain[i * NB + b] *
        table[0][o + set.hits[h]] * table[1][o + set.hits[h + 1]] * table[2][o + set.hits[h + 2]] *
        table[3][o + set.hits[h + 3]] * table[4][o + set.hits[h + 4]] * table[5][o + set.hits[h + 5]];
    }
  }
  return out;
}

/**
 * Sum the images inside the early window, then hand over to a diffuse tail
 * whose energy density continues at 16 pi / (Q0 A) exp(-13.8 t / T).
 */
export function arrive(set: ImageSet, scene: Pick<Scene, 'alpha' | 'T' | 'A' | 'behind'>): Arrival {
  const e = imageEnergy(set, scene.alpha);
  const bins = new Float64Array(NB * BINS);
  const early = new Array<number>(NB).fill(0);
  const straight = new Array<number>(NB).fill(0);
  let first = 0;
  for (let i = 0; i < set.n; i++) {
    if (set.r[i] < set.r[first]) first = i;
    for (let b = 0; b < NB; b++) {
      const v = e[i * NB + b];
      early[b] += v;
      bins[b * BINS + set.bin[i]] += v;
    }
  }
  for (let b = 0; b < NB; b++) straight[b] = e[first * NB + b];

  const q0 = axisGain(scene.behind);
  const handover = set.direct / C + EARLY;
  const late = new Array<number>(NB);
  const mtf = new Float64Array(NB * NF);
  for (let b = 0; b < NB; b++) {
    const tau = scene.T[b] / DECAY_60;
    late[b] = ((16 * Math.PI) / (q0[b] * scene.A[b])) * Math.exp(-handover / tau);
    const all = early[b] + late[b];
    for (let f = 0; f < NF; f++) {
      let re = 0;
      let im = 0;
      for (let i = 0; i < BINS; i++) {
        const v = bins[b * BINS + i];
        if (v === 0) continue;
        re += v * COS[i * NF + f];
        im -= v * SIN[i * NF + f];
      }
      const w = 2 * Math.PI * MODULATION[f];
      const q = w * tau;
      const d = 1 + q * q;
      const c = Math.cos(w * EARLY);
      const s = Math.sin(w * EARLY);
      re += (late[b] * (c - q * s)) / d;
      im += (late[b] * (-s - q * c)) / d;
      mtf[b * NF + f] = Math.min(1, Math.hypot(re, im) / all);
    }
  }
  return { direct: set.direct, bins, early, late, straight, mtf };
}
