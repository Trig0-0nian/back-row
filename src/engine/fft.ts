/** In-place radix-2 FFT on split arrays. Length must be a power of two. */
export function fft(re: Float64Array, im: Float64Array, inverse = false): void {
  const n = re.length;
  if (n & (n - 1)) throw new Error('FFT length must be a power of two');
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      let t = re[i]; re[i] = re[j]; re[j] = t;
      t = im[i]; im[i] = im[j]; im[j] = t;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const ang = ((inverse ? 2 : -2) * Math.PI) / len;
    const cos = new Float64Array(half);
    const sin = new Float64Array(half);
    for (let k = 0; k < half; k++) {
      cos[k] = Math.cos(ang * k);
      sin[k] = Math.sin(ang * k);
    }
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < half; k++) {
        const a = i + k;
        const b = a + half;
        const xr = re[b] * cos[k] - im[b] * sin[k];
        const xi = re[b] * sin[k] + im[b] * cos[k];
        re[b] = re[a] - xr;
        im[b] = im[a] - xi;
        re[a] += xr;
        im[a] += xi;
      }
    }
  }
  if (inverse) {
    for (let i = 0; i < n; i++) {
      re[i] /= n;
      im[i] /= n;
    }
  }
}

export const nextPow2 = (n: number): number => 1 << Math.ceil(Math.log2(Math.max(2, n)));

/**
 * Octave filter weights that add up to one in power at every frequency:
 * raised cosines on a log-frequency axis, open at both ends.
 */
export function bandWeight(f: number, b: number, centres: readonly number[]): number {
  if (f <= 0) return b === 0 ? 1 : 0;
  const x = Math.log2(f / centres[0]);
  const d = x - b;
  if (b === 0 && d <= 0) return 1;
  if (b === centres.length - 1 && d >= 0) return 1;
  if (Math.abs(d) >= 1) return 0;
  return Math.cos((Math.PI / 2) * Math.abs(d));
}

/** Split a signal into octave bands with zero phase. */
export function splitBands(signal: ArrayLike<number>, rate: number, centres: readonly number[]): Float64Array[] {
  const n = nextPow2(signal.length + Math.round(rate * 0.05));
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  for (let i = 0; i < signal.length; i++) re[i] = signal[i];
  fft(re, im);
  return centres.map((_, b) => {
    const r = new Float64Array(n);
    const j = new Float64Array(n);
    for (let k = 0; k <= n / 2; k++) {
      const w = bandWeight((k * rate) / n, b, centres);
      r[k] = re[k] * w;
      j[k] = im[k] * w;
      if (k > 0 && k < n / 2) {
        r[n - k] = r[k];
        j[n - k] = -j[k];
      }
    }
    fft(r, j, true);
    return r.subarray(0, signal.length);
  });
}
