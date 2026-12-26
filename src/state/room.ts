import { z } from 'zod';
import { create } from 'zustand';
import { DEFAULT_ROOM } from '../data/presets.ts';
import { RoomSchema, type FixId, type Need, type Room } from '../engine/schema.ts';
import { read, write } from './storage.ts';

const KEY = 'backrow.room';
const SHELF = 'backrow.shelf';
const ShelfSchema = z.array(z.object({ id: z.string(), at: z.number(), room: RoomSchema })).max(60);
export type Saved = z.infer<typeof ShelfSchema>[number];

interface RoomState {
  room: Room;
  past: Room[];
  future: Room[];
  shelf: Saved[];
  /** Change the room. Edits that share a tag within a second undo together. */
  edit: (patch: Partial<Room> | ((r: Room) => Partial<Room>), tag?: string) => boolean;
  open: (room: Room) => void;
  undo: () => boolean;
  redo: () => boolean;
  keep: () => { ok: boolean; id: string };
  drop: (id: string) => Saved | null;
  restore: (item: Saved) => void;
}

let lastTag = '';
let lastAt = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

const persist = (room: Room): void => {
  clearTimeout(timer);
  timer = setTimeout(() => write(KEY, room), 250);
};

/** Drop what no longer applies after an edit. */
function tidy(room: Room): Room {
  const n = room.rows * room.cols;
  const needs = Object.fromEntries(Object.entries(room.needs).filter(([k, v]) => Number(k) < n && v !== 'typical'));
  const teacher = { x: Math.min(room.teacher.x, room.L - 0.4), y: Math.min(room.teacher.y, room.W - 0.4) };
  return { ...room, needs, teacher };
}

export const useRoom = create<RoomState>((set, get) => ({
  room: read(KEY, RoomSchema) ?? DEFAULT_ROOM,
  past: [],
  future: [],
  shelf: read(SHELF, ShelfSchema) ?? [],
  edit: (patch, tag = '') => {
    const { room, past } = get();
    const next = tidy({ ...room, ...(typeof patch === 'function' ? patch(room) : patch) });
    if (!RoomSchema.safeParse(next).success) return false;
    const now = Date.now();
    const joined = tag !== '' && tag === lastTag && now - lastAt < 1000;
    lastTag = tag;
    lastAt = now;
    set({ room: next, past: joined ? past : [...past.slice(-59), room], future: [] });
    persist(next);
    return true;
  },
  open: (room) => {
    lastTag = '';
    set((s) => ({ room: tidy(room), past: [...s.past.slice(-59), s.room], future: [] }));
    persist(get().room);
  },
  undo: () => {
    const { past, room, future } = get();
    if (!past.length) return false;
    lastTag = '';
    set({ room: past[past.length - 1], past: past.slice(0, -1), future: [room, ...future] });
    persist(get().room);
    return true;
  },
  redo: () => {
    const { past, room, future } = get();
    if (!future.length) return false;
    set({ room: future[0], past: [...past, room], future: future.slice(1) });
    persist(get().room);
    return true;
  },
  keep: () => {
    const before = get().shelf;
    const id = Date.now().toString(36);
    const shelf = [{ id, at: Date.now(), room: get().room }, ...before].slice(0, 60);
    set({ shelf });
    const ok = write(SHELF, shelf);
    if (!ok) set({ shelf: before });
    return { ok, id };
  },
  drop: (id) => {
    const item = get().shelf.find((s) => s.id === id) ?? null;
    const shelf = get().shelf.filter((s) => s.id !== id);
    set({ shelf });
    write(SHELF, shelf);
    return item;
  },
  restore: (item) => {
    const shelf = [...get().shelf, item].sort((a, b) => b.at - a.at);
    set({ shelf });
    write(SHELF, shelf);
  },
}));

export const toggleFix = (id: FixId): void => {
  useRoom.getState().edit((r) => {
    const on = r.fixes.includes(id);
    const rest = r.fixes.filter((f) => f !== id && !(id === 'tiles' && f === 'panels') && !(id === 'panels' && f === 'tiles'));
    return { fixes: on ? rest : [...rest, id] };
  });
};

export const setNeed = (seat: number, need: Need): void => {
  useRoom.getState().edit((r) => ({ needs: { ...r.needs, [String(seat)]: need } }));
};
