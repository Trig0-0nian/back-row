import { z } from 'zod';
import { create } from 'zustand';
import { LINES } from '../data/lines.ts';
import type { Line } from '../engine/schema.ts';
import { read, write } from './storage.ts';

export type Panel = 'seat' | 'room' | 'noise' | 'fix' | 'measure';
export type View = 'now' | 'before';
export type Shape = 'plan' | 'model';
export interface Toast {
  id: number;
  text: string;
  action?: { label: string; run: () => void };
}

interface UiState {
  panel: Panel | null;
  /** Where the listener is, in room metres. */
  ear: { x: number; y: number };
  dragging: boolean;
  line: Line;
  /** The person's own recording, kept only in memory. */
  own: Line | null;
  hearing: 'average' | 'student';
  seed: number;
  view: View;
  playing: boolean;
  palette: boolean;
  theme: 'light' | 'dark';
  budget: number;
  toast: Toast | null;
  touring: boolean;
  /** Drawing of the room on the main page. */
  shape: Shape;
  /** Where the listener looks in the seat view, radians in the plan. */
  face: number | null;
  set: (patch: Partial<Omit<UiState, 'set'>>) => void;
}

const THEME = 'backrow.theme';
const SHAPE = 'backrow.shape';

/** Open on the 3D model where there is room for it and a graphics chip to draw it. */
function roomy(): boolean {
  if (typeof matchMedia === 'undefined' || !matchMedia('(min-width: 1000px)').matches || matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  if ((navigator as { deviceMemory?: number }).deviceMemory !== undefined && (navigator as { deviceMemory?: number }).deviceMemory! < 4) return false;
  try {
    const gl = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true });
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return gl !== null;
  } catch {
    return false;
  }
}

export function setShape(shape: Shape): void {
  useUi.setState({ shape });
  write(SHAPE, shape);
}
const stored = read(THEME, z.enum(['light', 'dark']));
const system = typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';

export const useUi = create<UiState>((set) => ({
  panel: 'seat',
  ear: { x: 0, y: 0 },
  dragging: false,
  line: LINES[0],
  own: null,
  hearing: 'average',
  seed: 380,
  view: 'now',
  playing: false,
  palette: false,
  theme: stored ?? system,
  budget: 200,
  toast: null,
  touring: false,
  shape: read(SHAPE, z.enum(['plan', 'model'])) ?? (roomy() ? 'model' : 'plan'),
  face: null,
  set: (patch) => set(patch),
}));

let toastTimer: ReturnType<typeof setTimeout> | undefined;
export function toast(text: string, action?: Toast['action']): void {
  clearTimeout(toastTimer);
  const id = Date.now();
  useUi.setState({ toast: { id, text, action } });
  toastTimer = setTimeout(() => {
    if (useUi.getState().toast?.id === id) useUi.setState({ toast: null });
  }, action ? 7000 : 3800);
}

export function setTheme(theme: 'light' | 'dark'): void {
  useUi.setState({ theme });
  write(THEME, theme);
}
