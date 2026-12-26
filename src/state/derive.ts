import { useCallback, useEffect, useMemo, useState } from 'react';
import { listen, type Point } from '../engine/evaluate.ts';
import { buildScene, type Scene } from '../engine/scene.ts';
import { hash } from '../engine/rng.ts';
import type { Room } from '../engine/schema.ts';
import { engine } from '../worker/client.ts';
import type { Results } from '../worker/protocol.ts';
import { useRoom } from './room.ts';
import { useUi } from './ui.ts';

/** The room as shown: with its fixes, or as it stands today. */
export function useActiveRoom(): Room {
  const room = useRoom((s) => s.room);
  const view = useUi((s) => s.view);
  return useMemo(() => (view === 'before' && room.fixes.length ? { ...room, fixes: [] } : room), [room, view]);
}

export function activeRoom(): Room {
  const { room } = useRoom.getState();
  return useUi.getState().view === 'before' && room.fixes.length ? { ...room, fixes: [] } : room;
}

let last: { room: Room; scene: Scene } | null = null;
export function sceneOf(room: Room): Scene {
  if (last && (last.room === room || JSON.stringify(last.room) === JSON.stringify(room))) return last.scene;
  last = { room, scene: buildScene(room) };
  return last.scene;
}

export const pointAt = (room: Room, ear: { x: number; y: number }): Point => listen(sceneOf(room), ear.x, ear.y);

export type Remote<T> =
  | { status: 'loading'; data: T | null }
  | { status: 'ready'; data: T }
  | { status: 'error'; data: T | null; error: string; retry: () => void };

const store = new Map<string, unknown>();

/** Results from the worker, kept by content. Old data stays up while new loads. */
function useWorker<K extends 'map' | 'plan'>(kind: K, room: Room, on: boolean, wait: number): Remote<Results[K]> {
  const key = useMemo(() => `${kind}:${hash(JSON.stringify(room))}`, [kind, room]);
  const [state, setState] = useState<Remote<Results[K]>>({ status: 'loading', data: null });
  const [again, setAgain] = useState(0);
  const retry = useCallback(() => setAgain((n) => n + 1), []);

  useEffect(() => {
    if (!on) return;
    const hit = store.get(key) as Results[K] | undefined;
    if (hit) {
      setState({ status: 'ready', data: hit });
      return;
    }
    let stale = false;
    setState((s) => ({ status: 'loading', data: s.data }));
    const t = setTimeout(() => {
      (engine[kind](room) as Promise<Results[K]>)
        .then((data) => {
          if (store.size > 40) store.clear();
          store.set(key, data);
          if (!stale) setState({ status: 'ready', data });
        })
        .catch((e: Error) => {
          if (!stale) setState((s) => ({ status: 'error', data: s.data, error: e.message, retry }));
        });
    }, wait);
    return () => {
      stale = true;
      clearTimeout(t);
    };
  }, [key, on, again, kind, room, retry, wait]);

  return state;
}

export const useMap = (room: Room): Remote<Results['map']> => useWorker('map', room, true, 40);

/** The plan ignores which fixes are ticked, so ticking one never restarts it. */
export function usePlan(room: Room, on: boolean): Remote<Results['plan']> {
  const bare = useMemo(() => ({ ...room, fixes: [] }), [room]);
  const text = JSON.stringify(bare);
  const steady = useMemo(() => bare, [text]);
  return useWorker('plan', steady, on, 200);
}

export function usePrefersStill(): boolean {
  const [still, setStill] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const q = matchMedia('(prefers-reduced-motion: reduce)');
    const fn = (): void => setStill(q.matches);
    q.addEventListener('change', fn);
    return () => q.removeEventListener('change', fn);
  }, []);
  return still;
}
