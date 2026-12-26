import { z } from 'zod';
import { create } from 'zustand';
import { PRESETS } from '../data/presets.ts';
import { RoomSchema, type Room } from '../engine/schema.ts';
import type { Plan } from '../engine/plan.ts';
import { hash } from '../engine/rng.ts';
import { engine } from '../worker/client.ts';
import { read, write } from './storage.ts';

const KEY = 'backrow.school';
const ListSchema = z.array(z.object({ id: z.string(), room: RoomSchema })).max(40);
export type Entry = z.infer<typeof ListSchema>[number];

export type Solved = { status: 'loading' } | { status: 'ready'; plan: Plan } | { status: 'error'; error: string };

interface SchoolState {
  rooms: Entry[];
  solved: Record<string, Solved>;
  budget: number;
}

const bare = (room: Room): Room => ({ ...room, fixes: [] });
export const keyOf = (room: Room): string => hash(JSON.stringify(bare(room)));

export const useSchool = create<SchoolState>(() => ({
  rooms: read(KEY, ListSchema) ?? PRESETS.map((p) => ({ id: p.id, room: p.room })),
  solved: {},
  budget: 1000,
}));

const save = (rooms: Entry[]): void => {
  useSchool.setState({ rooms });
  write(KEY, rooms);
};

export const school = {
  /** Work out any room that has no price curve yet, one after another. */
  solve(retry = false): void {
    for (const { room } of useSchool.getState().rooms) {
      const key = keyOf(room);
      const s = useSchool.getState().solved[key];
      if (s && !(retry && s.status === 'error')) continue;
      const put = (v: Solved): void => useSchool.setState((q) => ({ solved: { ...q.solved, [key]: v } }));
      put({ status: 'loading' });
      engine.plan(bare(room)).then((plan) => put({ status: 'ready', plan }), (e: Error) => put({ status: 'error', error: e.message }));
    }
  },
  add(room: Room): boolean {
    const rooms = useSchool.getState().rooms;
    if (rooms.length >= 40) return false;
    const same = rooms.findIndex((e) => e.room.name === room.name);
    const entry = { id: same >= 0 ? rooms[same].id : Date.now().toString(36), room: bare(room) };
    save(same >= 0 ? rooms.map((e, i) => (i === same ? entry : e)) : [...rooms, entry]);
    school.solve();
    return true;
  },
  remove(id: string): () => void {
    const before = useSchool.getState().rooms;
    save(before.filter((e) => e.id !== id));
    return () => save(before);
  },
};
