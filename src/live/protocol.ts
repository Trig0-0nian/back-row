import { z } from 'zod';

/** No names travel. A student is a random id and a seat. */
const id = z.string().regex(/^[a-z0-9]{6,24}$/);
const seat = z.number().int().min(0).max(80);

export const FromGuest = z.discriminatedUnion('t', [
  z.object({ t: z.literal('hello'), id }),
  z.object({ t: z.literal('sit'), id, seat }),
  z.object({ t: z.literal('answer'), id, seat, item: z.number().int().min(0).max(40), choice: z.number().int().min(0).max(5), n: z.number().int() }),
]);
export type FromGuest = z.infer<typeof FromGuest>;

export const StepSchema = z.object({
  phase: z.enum(['lobby', 'word', 'done']),
  index: z.number().int().min(0).max(40),
  total: z.number().int().min(0).max(40),
  options: z.array(z.string().max(18)).max(6),
});
export type Step = z.infer<typeof StepSchema>;

export const PlanSchema = z.object({
  name: z.string().max(48), L: z.number().min(3).max(18), W: z.number().min(3).max(14),
  seats: z.array(z.tuple([z.number(), z.number(), z.string().max(24)])).max(60),
  talker: z.tuple([z.number(), z.number()]),
});
export type PlanMsg = z.infer<typeof PlanSchema>;

export const FromHost = z.discriminatedUnion('t', [
  z.object({ t: z.literal('room'), plan: PlanSchema, taken: z.array(seat).max(80), step: StepSchema }),
  z.object({ t: z.literal('taken'), taken: z.array(seat).max(80) }),
  z.object({ t: z.literal('seated'), seat }),
  z.object({ t: z.literal('step'), step: StepSchema }),
  z.object({ t: z.literal('ack'), n: z.number().int() }),
  z.object({ t: z.literal('no'), n: z.number().int().optional(), why: z.string().max(120) }),
  z.object({ t: z.literal('bye') }),
]);
export type FromHost = z.infer<typeof FromHost>;

/** No letters or digits that look or sound alike. */
const LETTERS = 'ACDEFHJKMNPRTUWXY3479';
export function newCode(): string {
  const r = crypto.getRandomValues(new Uint8Array(5));
  return Array.from(r, (v) => LETTERS[v % LETTERS.length]).join('');
}
export const cleanCode = (s: string): string => s.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
export const newId = (): string => Array.from(crypto.getRandomValues(new Uint8Array(12)), (v) => (v % 36).toString(36)).join('');
