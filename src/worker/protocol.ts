import { z } from 'zod';
import { RoomSchema, type Room } from '../engine/schema.ts';
import type { RoomResult } from '../engine/evaluate.ts';
import type { Plan } from '../engine/plan.ts';
import type { Pair } from '../engine/ir.ts';

/** Every request is parsed on arrival, so a damaged link cannot reach the maths. */
export const RequestSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('map'), room: RoomSchema }),
  z.object({ kind: z.literal('plan'), room: RoomSchema }),
  z.object({ kind: z.literal('beds'), rate: z.number().min(8000).max(192000) }),
  z.object({
    kind: z.literal('impulse'), room: RoomSchema, rate: z.number().min(8000).max(192000),
    x: z.number().finite(), y: z.number().finite(),
    /** Where the listener looks, radians in the plan. Left out, they face the teacher's wall. */
    face: z.number().finite().optional(),
  }),
]);
export type Request = z.infer<typeof RequestSchema>;

export interface FieldMap {
  nx: number;
  ny: number;
  /** Words caught per 100 by a typical listener, row by row from the board. */
  words: Float32Array;
  lines: Array<{ level: number; segments: Float32Array }>;
}

export interface Results {
  map: { now: RoomResult; before: RoomResult; field: FieldMap };
  plan: Plan;
  beds: Pair[];
  impulse: Pair;
}

export type Reply = { id: number; ok: true; value: unknown } | { id: number; ok: false; error: string };
export type RoomInput = Room;
