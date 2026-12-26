import { z } from 'zod';
import { MATERIAL_IDS, type MaterialId } from './materials.ts';

const material = z.enum(MATERIAL_IDS as [MaterialId, ...MaterialId[]]);
const step = z.number().int().min(0).max(3);

export const LAYOUTS = ['rows', 'pairs', 'horseshoe', 'groups'] as const;
export const AGES = ['early', 'middle', 'teen'] as const;
export const NEEDS = ['typical', 'fluent', 'learning', 'hoh'] as const;
export const FIX_IDS = [
  'windows', 'fan', 'turn', 'reseat', 'felt', 'door', 'amp', 'curtains', 'cork', 'rug', 'panels', 'tiles',
] as const;

export type Layout = (typeof LAYOUTS)[number];
export type Age = (typeof AGES)[number];
export type Need = (typeof NEEDS)[number];
export type FixId = (typeof FIX_IDS)[number];

export const MAX_SEATS = 60;

export const RoomSchema = z
  .object({
    v: z.literal(1),
    name: z.string().trim().min(1).max(48),
    /** Depth from the board to the back wall, width and height, metres. */
    L: z.number().min(4).max(18),
    W: z.number().min(3.5).max(14),
    H: z.number().min(2.2).max(6),
    walls: material,
    floor: material,
    ceiling: material,
    /** Which side wall has the windows, how much of it is glass, and whether they are open. */
    windows: z.object({
      side: z.enum(['left', 'right', 'none']),
      share: z.number().min(0).max(0.7),
      open: z.boolean(),
    }),
    layout: z.enum(LAYOUTS),
    rows: z.number().int().min(0).max(9),
    cols: z.number().int().min(1).max(9),
    /** Share of desks with somebody in them. */
    filled: z.number().min(0).max(1),
    teacher: z.object({ x: z.number().min(0.3).max(18), y: z.number().min(0.3).max(14) }),
    /** Teacher's level on axis at one metre, dBA. */
    voice: z.number().min(54).max(78),
    noise: z.object({ road: step, fan: step, class: step, corridor: step }),
    age: z.enum(AGES),
    /** Listeners who need more than the average, keyed by seat number. */
    needs: z.record(z.string().regex(/^\d{1,2}$/), z.enum(NEEDS)),
    fixes: z.array(z.enum(FIX_IDS)).max(FIX_IDS.length),
    /** Local prices, overriding the starting estimates. */
    prices: z.partialRecord(z.enum(FIX_IDS), z.number().min(0).max(1_000_000)),
    currency: z.string().trim().min(1).max(4),
    /** What a measurement in the real room taught the model. */
    measured: z.object({
      /** Multiplier on the room's own absorption, per octave band. */
      absorb: z.array(z.number().min(0.05).max(20)).length(7).nullable(),
      /** Correction to every noise source, dB. */
      noise: z.number().min(-40).max(40).nullable(),
    }),
  })
  .superRefine((r, ctx) => {
    if (r.rows * r.cols > MAX_SEATS) {
      ctx.addIssue({ code: 'custom', path: ['rows'], message: `At most ${MAX_SEATS} desks` });
    }
    if (r.fixes.includes('panels') && r.fixes.includes('tiles')) {
      ctx.addIssue({ code: 'custom', path: ['fixes'], message: 'Panels and a full tile ceiling cannot share one ceiling' });
    }
  });

export type Room = z.infer<typeof RoomSchema>;

/** Everything a shared link carries. */
export const SnapshotSchema = z.object({
  room: RoomSchema,
  ear: z.object({ x: z.number().min(0).max(18), y: z.number().min(0).max(14) }).optional(),
  line: z.string().max(24).optional(),
  seed: z.number().int().min(1).max(9999).optional(),
});
export type Snapshot = z.infer<typeof SnapshotSchema>;

const WordSchema = z.object({ t: z.string().max(40), s: z.number().min(0), e: z.number().min(0) });

export const LineSchema = z.object({
  id: z.string(),
  text: z.string(),
  lang: z.string().max(8).default('en'),
  file: z.string().nullable(),
  duration: z.number().positive().max(30),
  words: z.array(WordSchema).min(1),
  /** Energy per 10 ms frame and octave band, dB below the loudest frame, one string per band. */
  envelope: z.array(z.string()).length(7),
});
export type Line = z.infer<typeof LineSchema>;

/** First readable problem in a failed parse. */
export function firstIssue(error: z.ZodError): string {
  const i = error.issues[0];
  return i ? `${i.path.join('.') || 'value'}: ${i.message}` : 'Unreadable data';
}
