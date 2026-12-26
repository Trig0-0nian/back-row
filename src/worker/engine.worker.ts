import { contour } from '../engine/contour.ts';
import { evaluateRoom, listen } from '../engine/evaluate.ts';
import { impulse, noiseBeds, tails, type Pair } from '../engine/ir.ts';
import { wordsCaught } from '../engine/listeners.ts';
import { planFixes } from '../engine/plan.ts';
import { hash } from '../engine/rng.ts';
import { buildScene, type Scene } from '../engine/scene.ts';
import { firstIssue, type Room } from '../engine/schema.ts';
import { RequestSchema, type FieldMap, type Reply, type Results } from './protocol.ts';

const beds = new Map<number, Pair[]>();
let bank: { key: string; scene: Scene; pairs: Pair[] } | null = null;

const bedsFor = (rate: number): Pair[] => {
  let b = beds.get(rate);
  if (!b) {
    b = noiseBeds(rate);
    beds.set(rate, b);
  }
  return b;
};

function fieldMap(room: Room): FieldMap {
  const scene = buildScene(room);
  const step = Math.max(0.2, Math.sqrt((room.L * room.W) / 1500));
  const nx = Math.max(8, Math.round(room.L / step));
  const ny = Math.max(8, Math.round(room.W / step));
  const words = new Float32Array(nx * ny);
  let lo = 101;
  let hi = 0;
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const x = 0.15 + ((room.L - 0.3) * i) / (nx - 1);
      const y = 0.15 + ((room.W - 0.3) * j) / (ny - 1);
      const w = 100 * wordsCaught(listen(scene, x, y).sti, room.age);
      words[j * nx + i] = w;
      if (w < lo) lo = w;
      if (w > hi) hi = w;
    }
  }
  const gap = hi - lo > 24 ? 5 : hi - lo > 9 ? 2 : 1;
  const lines: FieldMap['lines'] = [];
  for (let level = Math.ceil(lo / gap) * gap; level < hi; level += gap) {
    const segments = contour(words, nx, ny, level);
    if (segments.length) lines.push({ level, segments });
  }
  return { nx, ny, words, lines };
}

function run(raw: unknown): { value: Results[keyof Results]; move: Transferable[] } {
  const parsed = RequestSchema.safeParse(raw);
  if (!parsed.success) throw new Error(firstIssue(parsed.error));
  const q = parsed.data;
  switch (q.kind) {
    case 'map': {
      const field = fieldMap(q.room);
      return { value: { now: evaluateRoom(q.room), before: evaluateRoom(q.room, []), field }, move: [field.words.buffer] };
    }
    case 'plan':
      return { value: planFixes(q.room), move: [] };
    case 'beds':
      // Copied, not moved: the worker keeps its own set for the tails.
      return { value: bedsFor(q.rate), move: [] };
    case 'impulse': {
      const key = hash(JSON.stringify([q.room, q.rate]));
      if (bank?.key !== key) {
        const scene = buildScene(q.room);
        bank = { key, scene, pairs: tails(scene, q.rate, bedsFor(q.rate)) };
      }
      const pair = impulse(bank.scene, q.x, q.y, q.rate, bank.pairs, q.face);
      return { value: pair, move: [pair[0].buffer, pair[1].buffer] };
    }
  }
}

self.onmessage = (e: MessageEvent<{ id: number; request: unknown }>) => {
  const { id, request } = e.data;
  let reply: Reply;
  let move: Transferable[] = [];
  try {
    const r = run(request);
    reply = { id, ok: true, value: r.value };
    move = r.move;
  } catch (err) {
    reply = { id, ok: false, error: err instanceof Error ? err.message : 'The calculation failed' };
  }
  (self as unknown as Worker).postMessage(reply, move);
};
