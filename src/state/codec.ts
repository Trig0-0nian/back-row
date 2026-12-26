import { firstIssue, RoomSchema, SnapshotSchema, type Room, type Snapshot } from '../engine/schema.ts';
import { DEFAULT_ROOM } from '../data/presets.ts';

const toBase64 = (text: string): string => {
  const bytes = new TextEncoder().encode(text);
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

const fromBase64 = (text: string): string => {
  const s = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(s, (c) => c.charCodeAt(0)));
};

/** Keep only what differs from the default room, so links stay short. */
function slim(room: Room): Partial<Room> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(room)) {
    if (JSON.stringify(v) !== JSON.stringify(DEFAULT_ROOM[k as keyof Room])) out[k] = v;
  }
  return out as Partial<Room>;
}

export function encode(s: Snapshot): string {
  const round = (v: number): number => Math.round(v * 100) / 100;
  return toBase64(
    JSON.stringify({ r: slim(s.room), e: s.ear ? [round(s.ear.x), round(s.ear.y)] : undefined, l: s.line, s: s.seed }),
  );
}

export type Decoded = { ok: true; snapshot: Snapshot } | { ok: false; error: string };

export function decode(text: string): Decoded {
  try {
    if (text.length > 12_000) return { ok: false, error: 'The link is too long to be one of ours' };
    const raw = JSON.parse(fromBase64(text)) as Record<string, unknown>;
    const ear = Array.isArray(raw.e) ? { x: raw.e[0], y: raw.e[1] } : undefined;
    const parsed = SnapshotSchema.safeParse({ room: { ...DEFAULT_ROOM, ...(raw.r as object) }, ear, line: raw.l, seed: raw.s });
    return parsed.success ? { ok: true, snapshot: parsed.data } : { ok: false, error: firstIssue(parsed.error) };
  } catch {
    return { ok: false, error: 'The link is damaged or incomplete' };
  }
}

/** Read a room exported as a file. */
export function parseRoomFile(text: string): { ok: true; room: Room } | { ok: false; error: string } {
  try {
    const parsed = RoomSchema.safeParse(JSON.parse(text));
    return parsed.success ? { ok: true, room: parsed.data } : { ok: false, error: firstIssue(parsed.error) };
  } catch {
    return { ok: false, error: 'That file is not a room saved from here' };
  }
}
