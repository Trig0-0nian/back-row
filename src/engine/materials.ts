/**
 * Random-incidence absorption coefficients by octave band, 125 Hz to 8 kHz.
 * Values follow the open tables distributed with pyroomacoustics, which
 * credit M. Vorlaender, "Auralization" (Springer, 2008). Where a table stops
 * at 4 kHz the 4 kHz value is carried to 8 kHz.
 */
export interface Material {
  label: string;
  alpha: readonly number[];
  for: ReadonlyArray<'wall' | 'floor' | 'ceiling'>;
}

export const MATERIALS = {
  plaster: { label: 'Painted plaster', alpha: [0.02, 0.02, 0.03, 0.03, 0.04, 0.05, 0.05], for: ['wall', 'ceiling'] },
  brick: { label: 'Bare brick', alpha: [0.03, 0.03, 0.03, 0.04, 0.05, 0.07, 0.07], for: ['wall'] },
  concrete: { label: 'Bare concrete', alpha: [0.02, 0.03, 0.03, 0.03, 0.04, 0.07, 0.07], for: ['wall', 'ceiling', 'floor'] },
  drywall: { label: 'Plasterboard', alpha: [0.15, 0.1, 0.06, 0.04, 0.04, 0.05, 0.05], for: ['wall', 'ceiling'] },
  wood: { label: 'Wood panelling', alpha: [0.18, 0.12, 0.1, 0.09, 0.08, 0.07, 0.07], for: ['wall', 'ceiling'] },
  tileFloor: { label: 'Vinyl or lino', alpha: [0.02, 0.03, 0.03, 0.03, 0.03, 0.02, 0.02], for: ['floor'] },
  ceramic: { label: 'Ceramic tiles', alpha: [0.01, 0.01, 0.01, 0.02, 0.02, 0.02, 0.02], for: ['floor', 'wall'] },
  boards: { label: 'Wooden boards', alpha: [0.09, 0.06, 0.05, 0.05, 0.05, 0.04, 0.04], for: ['floor'] },
  thinCarpet: { label: 'Thin carpet', alpha: [0.02, 0.04, 0.08, 0.2, 0.35, 0.4, 0.4], for: ['floor'] },
  boardOnBattens: { label: 'Plasterboard on battens', alpha: [0.2, 0.15, 0.1, 0.08, 0.04, 0.02, 0.02], for: ['ceiling'] },
  acousticTile: { label: 'Acoustic tiles', alpha: [0.49, 0.53, 0.53, 0.75, 0.92, 0.99, 0.99], for: ['ceiling'] },
} as const satisfies Record<string, Material>;

export type MaterialId = keyof typeof MATERIALS;
export const MATERIAL_IDS = Object.keys(MATERIALS) as MaterialId[];

export const GLASS = [0.1, 0.05, 0.04, 0.03, 0.03, 0.03, 0.03] as const;

/** Rows of classroom tables with people on chairs, per square metre covered. */
export const OCCUPIED_DESKS = [0.2, 0.3, 0.4, 0.5, 0.5, 0.6, 0.6] as const;
/** Plastic chairs, nobody in them. */
export const EMPTY_DESKS = [0.06, 0.1, 0.1, 0.2, 0.3, 0.2, 0.2] as const;

/** Treatments used by the fix list. */
export const CURTAIN = [0.06, 0.1, 0.38, 0.63, 0.7, 0.73, 0.73] as const;
export const RUG = [0.08, 0.08, 0.3, 0.6, 0.75, 0.8, 0.8] as const;
export const CLOTH_PANEL = [0.22, 0.6, 0.92, 0.9, 0.88, 0.88, 0.88] as const;
/** 25 mm cork board on a solid wall (Datakustik absorption tables). */
export const CORK = [0.03, 0.05, 0.17, 0.52, 0.5, 0.52, 0.52] as const;
