/**
 * Constants of the speech transmission index.
 * Source: IEC 60268-16 (male speech weights, reception thresholds, masking).
 */
export const BANDS = [125, 250, 500, 1000, 2000, 4000, 8000] as const;
export const NB = BANDS.length;

/** Band weights and redundancy factors, male speech. */
export const ALPHA = [0.085, 0.127, 0.23, 0.233, 0.309, 0.224, 0.173] as const;
export const BETA = [0.085, 0.078, 0.065, 0.011, 0.047, 0.095] as const;

/** Absolute speech reception threshold, dB SPL per octave band. */
export const RECEPTION = [46, 27, 12, 6.5, 7.5, 8, 12] as const;

/** Male speech spectrum relative to its own A-weighted level, dB. */
export const SPEECH_SHAPE = [2.9, 2.9, -0.8, -6.8, -12.8, -18.8, -24.8] as const;

/** A-weighting at octave centres, dB. */
export const A_WEIGHT = [-16.1, -8.6, -3.2, 0, 1.2, 1.0, -1.1] as const;

/** Modulation frequencies, Hz. */
export const MODULATION = [0.63, 0.8, 1, 1.25, 1.6, 2, 2.5, 3.15, 4, 5, 6.3, 8, 10, 12.5] as const;
export const NF = MODULATION.length;

/** Speed of sound at 20 C, m/s. */
export const C = 343;

/** ln(10^6): a 60 dB decay in energy. */
export const DECAY_60 = 6 * Math.LN10;

/** Air attenuation 4m in 1/m at 20 C and 30 to 50 percent humidity (ISO 9613-1 values tabulated in Vorlaender). */
export const AIR = [0.0004, 0.0012, 0.0024, 0.004, 0.0076, 0.0232, 0.0812] as const;

export const db = (x: number): number => 10 * Math.log10(Math.max(x, 1e-30));
export const lin = (d: number): number => Math.pow(10, d / 10);

/** Energetic sum with A-weighting of octave band energies. */
export function aWeighted(energies: ArrayLike<number>): number {
  let sum = 0;
  for (let b = 0; b < NB; b++) sum += energies[b] * lin(A_WEIGHT[b]);
  return db(sum);
}
