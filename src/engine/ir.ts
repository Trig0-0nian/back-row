import { BANDS, C, DECAY_60, NB } from './bands.ts';
import { bandWeight, fft, nextPow2 } from './fft.ts';
import { arrive, geometryOf, imageEnergy, images } from './field.ts';
import { rng } from './rng.ts';
import type { Scene } from './scene.ts';

const HEAD = 0.0875;
/** Most that the far ear loses to the head's shadow, dB per band. */
const SHADOW = [0.5, 1.5, 3, 5, 8, 12, 15];
/** How alike the two ears hear a diffuse field, per band. */
const ALIKE = [0.95, 0.85, 0.5, 0.1, 0, 0, 0];
const LEAD = 0.008;

/** Shape of band b at every bin; `power` picks filters whose squares sum to one. */
function mask(n: number, rate: number, b: number, power: boolean): Float64Array {
  const m = new Float64Array(n / 2 + 1);
  for (let k = 0; k <= n / 2; k++) {
    const w = bandWeight((k * rate) / n, b, BANDS);
    m[k] = power ? w : w * w;
  }
  return m;
}

export type Pair = [Float32Array, Float32Array];

const EARLY_END = LEAD + 0.05;

/**
 * Diffuse tails, one stereo pair per band, each with unit gain inside its
 * band. An impulse of energy e has gain e at every frequency, but a tail lives
 * in one octave only, so its energy is scaled by the share of the spectrum it
 * covers. Tails depend on the room and not on the seat, so a moving listener
 * reuses them.
 */
export function tails(scene: Scene, rate: number, beds: Pair[]): Pair[] {
  const size = beds[0][0].length;
  const longest = Math.min(2.6, Math.max(0.35, Math.max(...scene.T) * 0.95 + 0.12));
  const len = Math.min(size, Math.round(longest * rate));
  const s0 = Math.round(EARLY_END * rate);
  const attack = 0.004 * rate;
  const fade = Math.round(rate * 0.03);
  return beds.map((bed, b): Pair => {
    const common = Math.sqrt(ALIKE[b]);
    const own = Math.sqrt(1 - ALIKE[b]);
    const cover = mask(size, rate, b, true).reduce((s, w) => s + w * w, 0) / (size / 2);
    const step = Math.exp(-DECAY_60 / (2 * scene.T[b] * rate));
    const make = (ear: number): Float32Array => {
      const out = new Float32Array(len);
      let g = 1;
      let sum = 0;
      for (let i = s0; i < len; i++) {
        const v = (bed[0][i] * common + bed[1][ear ? i : (i + (size >> 1)) % size] * own) * g * Math.min(1, (i - s0) / attack);
        out[i] = v * Math.min(1, (len - 1 - i) / fade);
        sum += out[i] * out[i];
        g *= step;
      }
      const k = sum > 0 ? Math.sqrt(cover / sum) : 0;
      for (let i = s0; i < len; i++) out[i] *= k;
      return out;
    };
    return [make(0), make(1)];
  });
}

/**
 * Two-ear impulse response at one point. Early reflections come from the
 * image sources with their true delays and directions; the tail is noise
 * that decays at each band's own rate with the energy the model predicts.
 * A gain of one is the teacher's voice on axis at one metre.
 */
export function impulse(scene: Scene, x: number, y: number, rate: number, bank: Pair[], face?: number): Pair {
  const set = images(geometryOf(scene), x, y);
  const energy = imageEnergy(set, scene.alpha);
  const a = arrive(set, scene);
  const n = nextPow2(Math.round(rate * (EARLY_END + 0.03)));

  // Which way the right ear points. Students face the talker's wall by default.
  const rx = face === undefined ? scene.talker.fy : -Math.sin(face);
  const ry = face === undefined ? -scene.talker.fx : Math.cos(face);

  const out: Pair = [new Float32Array(bank[0][0].length), new Float32Array(bank[0][0].length)];
  for (let ear = 0; ear < 2; ear++) {
    const side = ear === 1 ? 1 : -1;
    const re = new Float64Array(n);
    const im = new Float64Array(n);
    for (let b = 0; b < NB; b++) {
      const train = new Float64Array(n);
      const zero = new Float64Array(n);
      for (let i = 0; i < set.n; i++) {
        const lat = Math.max(-1, Math.min(1, set.dir[i * 3] * rx + set.dir[i * 3 + 1] * ry));
        const itd = (HEAD / C) * (Math.asin(lat) + lat);
        const far = Math.pow(10, (-SHADOW[b] * Math.abs(lat)) / 20);
        const g = Math.sqrt((energy[i * NB + b] * 2) / (1 + far * far)) * (lat * side >= 0 ? 1 : far);
        const t = (LEAD + (set.r[i] - set.direct) / C - (side * itd) / 2) * rate;
        const k = Math.floor(t);
        train[k] += g * (1 - (t - k));
        train[k + 1] += g * (t - k);
      }
      fft(train, zero);
      const m = mask(n, rate, b, false);
      for (let k = 0; k <= n / 2; k++) {
        re[k] += train[k] * m[k];
        im[k] += zero[k] * m[k];
      }
      const g = Math.sqrt(a.late[b]);
      const tail = bank[b][ear];
      const o = out[ear];
      for (let i = 0; i < tail.length; i++) o[i] += tail[i] * g;
    }
    for (let k = 1; k < n / 2; k++) {
      re[n - k] = re[k];
      im[n - k] = -im[k];
    }
    fft(re, im, true);
    const o = out[ear];
    for (let i = 0; i < Math.min(n * 0.92, o.length); i++) o[i] += re[i];
  }
  return out;
}

/** Seamless loops of noise, one stereo pair per octave band, each at unit RMS. */
export function noiseBeds(rate: number, size = 1 << 17, seed = 11): Pair[] {
  const next = rng(seed);
  return BANDS.map((_, b): Pair => {
    const m = mask(size, rate, b, true);
    const make = (): Float32Array => {
      const re = new Float64Array(size);
      const im = new Float64Array(size);
      for (let k = 1; k < size / 2; k++) {
        if (m[k] === 0) continue;
        const ph = 2 * Math.PI * next();
        re[k] = m[k] * Math.cos(ph);
        im[k] = m[k] * Math.sin(ph);
        re[size - k] = re[k];
        im[size - k] = -im[k];
      }
      fft(re, im, true);
      let s = 0;
      for (let i = 0; i < size; i++) s += re[i] * re[i];
      const g = 1 / Math.sqrt(s / size);
      return Float32Array.from(re, (v) => v * g);
    };
    return [make(), make()];
  });
}
