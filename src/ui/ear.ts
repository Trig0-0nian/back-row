import type { Scene } from '../engine/scene.ts';
import type { Room } from '../engine/schema.ts';
import { activeRoom, sceneOf } from '../state/derive.ts';
import { useUi } from '../state/ui.ts';

/**
 * Movement of the listener. While held, the ear follows the pointer on a
 * stiff spring. Let go and it keeps its speed, slows down, bounces softly
 * off the walls and settles into the nearest seat.
 */
type Mode = 'rest' | 'held' | 'free' | 'home';

const still = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;

const s = { x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0, mode: 'rest' as Mode, frame: 0, last: 0 };

const inside = (room: Room, x: number, y: number): { x: number; y: number } => ({
  x: Math.max(0.3, Math.min(room.L - 0.3, x)),
  y: Math.max(0.3, Math.min(room.W - 0.3, y)),
});

export function nearestSeat(room: Room, x: number, y: number): number {
  const seats = sceneOf(room).seats;
  let best = -1;
  let d = Infinity;
  for (const seat of seats) {
    const r = Math.hypot(seat.x - x, seat.y - y);
    if (r < d) {
      d = r;
      best = seat.index;
    }
  }
  return best;
}

const publish = (): void => useUi.setState({ ear: { x: s.x, y: s.y } });

function step(now: number): void {
  const dt = Math.min(0.032, (now - s.last) / 1000 || 0.016);
  s.last = now;
  const room = activeRoom();
  const n = 4;
  for (let i = 0; i < n; i++) {
    const h = dt / n;
    if (s.mode === 'held' || s.mode === 'home') {
      const k = s.mode === 'held' ? 900 : 210;
      const c = 2 * Math.sqrt(k) * (s.mode === 'held' ? 0.95 : 0.78);
      s.vx += (k * (s.tx - s.x) - c * s.vx) * h;
      s.vy += (k * (s.ty - s.y) - c * s.vy) * h;
    } else if (s.mode === 'free') {
      const drag = Math.exp(-3.4 * h);
      s.vx *= drag;
      s.vy *= drag;
    }
    s.x += s.vx * h;
    s.y += s.vy * h;
    const p = inside(room, s.x, s.y);
    if (p.x !== s.x) s.vx *= -0.45;
    if (p.y !== s.y) s.vy *= -0.45;
    s.x = p.x;
    s.y = p.y;
  }
  const speed = Math.hypot(s.vx, s.vy);
  if (s.mode === 'free' && speed < 1.5) settle(nearestSeat(room, s.x + s.vx * 0.12, s.y + s.vy * 0.12));
  if (s.mode === 'home' && speed < 0.02 && Math.hypot(s.tx - s.x, s.ty - s.y) < 0.004) {
    s.x = s.tx;
    s.y = s.ty;
    s.vx = 0;
    s.vy = 0;
    s.mode = 'rest';
  }
  publish();
  if (s.mode !== 'rest') s.frame = requestAnimationFrame(step);
  else useUi.setState({ dragging: false });
}

function wake(): void {
  cancelAnimationFrame(s.frame);
  s.last = performance.now();
  s.frame = requestAnimationFrame(step);
}

function settle(index: number): void {
  const seat = sceneOf(activeRoom()).seats[index];
  const to = seat ?? inside(activeRoom(), s.x, s.y);
  s.tx = to.x;
  s.ty = to.y;
  s.mode = 'home';
}

export const ear = {
  hold(x: number, y: number): void {
    const p = inside(activeRoom(), x, y);
    s.tx = p.x;
    s.ty = p.y;
    if (still()) {
      s.x = p.x;
      s.y = p.y;
      publish();
      return;
    }
    if (s.mode !== 'held') {
      s.mode = 'held';
      useUi.setState({ dragging: true });
      wake();
    }
  },
  release(): void {
    if (still()) {
      ear.sit(nearestSeat(activeRoom(), s.x, s.y));
      return;
    }
    if (s.mode === 'held') s.mode = 'free';
  },
  /** Send the ear to a seat; `jump` skips the journey. */
  sit(index: number, jump = false): void {
    const seat = sceneOf(activeRoom()).seats[index];
    if (!seat) return;
    if (jump || still()) {
      cancelAnimationFrame(s.frame);
      Object.assign(s, { x: seat.x, y: seat.y, vx: 0, vy: 0, mode: 'rest' });
      useUi.setState({ dragging: false });
      publish();
      return;
    }
    settle(index);
    wake();
  },
  place(x: number, y: number): void {
    const p = inside(activeRoom(), x, y);
    cancelAnimationFrame(s.frame);
    Object.assign(s, { x: p.x, y: p.y, vx: 0, vy: 0, mode: 'rest' });
    publish();
  },
  /** Back to nowhere, as on a first visit. The next page then picks its own seat. */
  forget(): void {
    cancelAnimationFrame(s.frame);
    Object.assign(s, { x: 0, y: 0, vx: 0, vy: 0, mode: 'rest' });
    publish();
  },
  at: (): { x: number; y: number } => ({ x: s.x, y: s.y }),
};

/** Row numbers run away from the teacher, so these hold in every layout. */
export function landmark(which: 'front' | 'back', scene: Scene = sceneOf(activeRoom())): number {
  const { seats, talker: t } = scene;
  if (!seats.length) return -1;
  const far = seats.map((q) => (q.x - t.x) * t.fx + (q.y - t.y) * t.fy);
  const side = seats.map((q) => Math.abs((q.x - t.x) * t.fy - (q.y - t.y) * t.fx));
  const edge = which === 'front' ? Math.min(...far) : Math.max(...far);
  let best = 0;
  let score = Infinity;
  seats.forEach((_, i) => {
    const v = Math.abs(far[i] - edge) * 10 + side[i];
    if (v < score) {
      score = v;
      best = i;
    }
  });
  return best;
}
