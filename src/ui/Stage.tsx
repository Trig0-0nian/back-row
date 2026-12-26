import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactElement } from 'react';
import { player } from '../audio/player.ts';
import { corkArea, glazing, panelArea, rugArea } from '../engine/fixes.ts';
import { NEED_LABEL } from '../engine/listeners.ts';
import { MATERIALS } from '../engine/materials.ts';
import type { Room } from '../engine/schema.ts';
import { sceneOf, usePrefersStill, type Remote } from '../state/derive.ts';
import { useRoom } from '../state/room.ts';
import { useUi } from '../state/ui.ts';
import type { Results } from '../worker/protocol.ts';
import { ear, nearestSeat } from './ear.ts';
import { seatTone } from './tone.ts';
import { syllables, WaveField } from './waves.ts';
import { EarIcon } from './icons.tsx';
import { Blank, Button, Trouble } from './kit.tsx';

export interface Frame {
  /** Pixels per metre, and the plan's size in pixels. */
  k: number;
  w: number;
  h: number;
  /** Teacher at the top instead of on the left. */
  tall: boolean;
  to: (x: number, y: number) => [number, number];
  from: (px: number, py: number) => [number, number];
}

export function frameFor(room: Room, width: number, height: number, tall: boolean, most = 92): Frame {
  const across = tall ? room.W : room.L;
  const down = tall ? room.L : room.W;
  const k = Math.max(10, Math.min(width / across, height / down, most));
  return {
    k, tall, w: across * k, h: down * k,
    // Turned a quarter, not mirrored, so left stays left.
    to: (x, y) => (tall ? [(room.W - y) * k, x * k] : [x * k, y * k]),
    from: (px, py) => (tall ? [py / k, room.W - px / k] : [px / k, py / k]),
  };
}

/** Furniture, openings and fixes, drawn like a site plan. */
export function Fittings({ room, f }: { room: Room; f: Frame }): ReactElement {
  const has = (id: Room['fixes'][number]): boolean => room.fixes.includes(id);
  const rect = (x0: number, y0: number, x1: number, y1: number): { x: number; y: number; width: number; height: number } => {
    const [ax, ay] = f.to(x0, y0);
    const [bx, by] = f.to(x1, y1);
    return { x: Math.min(ax, bx), y: Math.min(ay, by), width: Math.abs(ax - bx), height: Math.abs(ay - by) };
  };
  const line = (x0: number, y0: number, x1: number, y1: number): { x1: number; y1: number; x2: number; y2: number } => {
    const [ax, ay] = f.to(x0, y0);
    const [bx, by] = f.to(x1, y1);
    return { x1: ax, y1: ay, x2: bx, y2: by };
  };
  const { L, W } = room;
  const side = room.windows.side;
  const wy = side === 'right' ? W : 0;
  const inward = side === 'right' ? -1 : 1;
  const glassLen = side === 'none' ? 0 : Math.min(L * 0.86, glazing(room) / Math.max(1.2, room.H * 0.5));
  const panes = Math.max(2, Math.round(glassLen / 1.4));
  const open = room.windows.open && !has('windows');
  const turned = has('turn');
  const boardY = turned ? (side === 'left' ? W : 0) : null;
  const corkLen = Math.min(W * 0.9, corkArea(room) / Math.max(1, room.H * 0.5));
  const rugW = Math.min(W * 0.62, 4.2);
  const rugL = rugArea(room) / rugW;
  const cells = Math.round(panelArea(room) / 1.44);
  const doorY = side === 'right' ? 0 : W;
  const doorIn = side === 'right' ? 1 : -1;
  const [hx, hy] = f.to(L - 0.35, doorY);
  const [ox, oy] = f.to(L - 0.35, doorY + doorIn * 0.9);
  const [cx, cy] = f.to(L - 1.25, doorY);

  return (
    <g className="fittings">
      {has('rug') && <rect className="rug" rx="3" {...rect(turned ? L / 2 - rugW / 2 : 0.5, turned ? (side === 'left' ? W - 0.5 - rugL : 0.5) : W / 2 - rugW / 2, turned ? L / 2 + rugW / 2 : 0.5 + rugL, turned ? (side === 'left' ? W - 0.5 : 0.5 + rugL) : W / 2 + rugW / 2)} />}
      {has('tiles') &&
        Array.from({ length: Math.floor(L / 0.6) }, (_, i) => <line key={`a${i}`} className="tile" {...line((i + 1) * 0.6, 0, (i + 1) * 0.6, W)} />)}
      {has('tiles') &&
        Array.from({ length: Math.floor(W / 0.6) }, (_, i) => <line key={`b${i}`} className="tile" {...line(0, (i + 1) * 0.6, L, (i + 1) * 0.6)} />)}
      {has('panels') &&
        Array.from({ length: cells }, (_, i) => {
          const cols = Math.max(1, Math.ceil(Math.sqrt((cells * L) / W)));
          const rows = Math.ceil(cells / cols);
          const x = ((i % cols) + 0.5) * (L / cols);
          const y = (Math.floor(i / cols) + 0.5) * (W / rows);
          return <rect key={`p${i}`} className="panel-square" {...rect(x - 0.6, y - 0.6, x + 0.6, y + 0.6)} />;
        })}

      {turned && boardY !== null ? (
        <line className="board" {...line(L / 2 - 1.7, boardY + (boardY ? -0.06 : 0.06), L / 2 + 1.7, boardY + (boardY ? -0.06 : 0.06))} />
      ) : (
        <line className="board" {...line(0.06, W / 2 - 1.7, 0.06, W / 2 + 1.7)} />
      )}

      {Array.from({ length: glassLen > 0 ? panes : 0 }, (_, i) => {
        const w = glassLen / panes;
        const a = L / 2 - glassLen / 2 + i * w + 0.06;
        const b = a + w - 0.12;
        return (
          <g key={`w${i}`}>
            <line className="pane-gap" {...line(a, wy, b, wy)} />
            <line className="pane" {...(open && i % 2 === 0 ? line(a, wy, a + (b - a) * 0.72, wy - inward * 0.42) : line(a, wy, b, wy))} />
            {has('curtains') && (
              <path
                className="curtain"
                d={Array.from({ length: 13 }, (_, j) => {
                  const [px, py] = f.to(a + ((b - a) * j) / 12, wy + inward * (0.13 + (j % 2 ? 0.07 : 0)));
                  return `${j ? 'L' : 'M'}${px.toFixed(1)} ${py.toFixed(1)}`;
                }).join('')}
              />
            )}
          </g>
        );
      })}

      {has('cork') && <rect className="cork" {...rect(L - 0.14, W / 2 - corkLen / 2, L, W / 2 + corkLen / 2)} />}
      <g className={has('door') ? 'door sealed' : 'door'}>
        <line x1={hx} y1={hy} x2={cx} y2={cy} className="door-gap" />
        <line x1={hx} y1={hy} x2={ox} y2={oy} />
        <path d={`M${ox} ${oy} A${0.9 * f.k} ${0.9 * f.k} 0 0 ${f.tall ? (doorY ? 0 : 1) : doorY ? 0 : 1} ${cx} ${cy}`} className="door-arc" />
      </g>
    </g>
  );
}

function Waves({ room, f, field }: { room: Room; f: Frame; field: Results['map']['field'] | null }): ReactElement {
  const ref = useRef<HTMLCanvasElement>(null);
  const theme = useUi((s) => s.theme);
  const line = useUi((s) => s.line);
  const still = usePrefersStill();

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const dpr = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.round(f.w * dpr);
    canvas.height = Math.round(f.h * dpr);
    const ink = getComputedStyle(document.documentElement).getPropertyValue('--ink-rgb').trim();
    const waves = new WaveField(sceneOf(room));
    let frame = 0;

    const drawField = (): void => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, f.w, f.h);
      if (!field) return;
      ctx.lineWidth = 1;
      for (const l of field.lines) {
        ctx.strokeStyle = `rgb(${ink} / ${l.level % 10 === 0 ? 0.38 : 0.2})`;
        ctx.beginPath();
        const at = (i: number, j: number): [number, number] =>
          f.to(0.15 + ((room.L - 0.3) * i) / (field.nx - 1), 0.15 + ((room.W - 0.3) * j) / (field.ny - 1));
        for (let s = 0; s < l.segments.length; s += 4) {
          ctx.moveTo(...at(l.segments[s], l.segments[s + 1]));
          ctx.lineTo(...at(l.segments[s + 2], l.segments[s + 3]));
        }
        ctx.stroke();
      }
    };
    const paint = (now: number): void => {
      frame = 0;
      drawField();
      waves.draw(ctx, f, ink, now);
      if (waves.busy) frame = requestAnimationFrame(paint);
    };
    const emit = (power: number): void => {
      if (still) return;
      waves.emit(power, performance.now());
      if (!frame) frame = requestAnimationFrame(paint);
    };

    if (still) {
      // One frozen front instead of motion.
      drawField();
      waves.still(ctx, f, ink, 0.016);
    } else frame = requestAnimationFrame(paint);

    const offTick = player.subscribe(syllables(line, emit));
    const onTap = (): void => emit(1.1);
    window.addEventListener('backrow:pulse', onTap);
    return () => {
      cancelAnimationFrame(frame);
      offTick();
      window.removeEventListener('backrow:pulse', onTap);
    };
  }, [room, f, field, theme, still, line]);

  return <canvas ref={ref} className="waves" style={{ width: f.w, height: f.h }} aria-hidden="true" />;
}

export const pulse = (): void => {
  window.dispatchEvent(new Event('backrow:pulse'));
};

/** The ear, moved outside React so a drag costs one style write per frame. */
function EarToken({ room, f }: { room: Room; f: Frame }): ReactElement {
  const ref = useRef<HTMLButtonElement>(null);
  const place = useCallback(() => {
    const { ear: e } = useUi.getState();
    const [px, py] = f.to(e.x, e.y);
    if (ref.current) ref.current.style.transform = `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px) translate(-50%, -50%)`;
  }, [f]);
  useLayoutEffect(place, [place, room]);
  useEffect(() => useUi.subscribe((a, b) => {
    if (a.ear !== b.ear) place();
  }), [place]);
  const dragging = useUi((s) => s.dragging);

  const move = (e: PointerEvent<HTMLButtonElement>): void => {
    const box = ref.current?.parentElement?.getBoundingClientRect();
    if (!box) return;
    const [x, y] = f.from(e.clientX - box.left, e.clientY - box.top);
    ear.hold(x, y);
  };
  return (
    <button
      ref={ref} type="button" className={`ear${dragging ? ' held' : ''}`}
      aria-label="Listener. Drag to another seat, or use the arrow keys."
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        move(e);
      }}
      onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && move(e)}
      onPointerUp={() => ear.release()}
      onPointerCancel={() => ear.release()}
      onKeyDown={(e) => arrow(e, room, f)}
    >
      <EarIcon />
    </button>
  );
}

function arrow(e: KeyboardEvent, room: Room, f: Frame): void {
  const dirs: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  const d = dirs[e.key];
  if (!d) return;
  e.preventDefault();
  const seats = sceneOf(room).seats;
  const now = useUi.getState().ear;
  const from = nearestSeat(room, now.x, now.y);
  if (from < 0) return;
  const [px, py] = f.to(seats[from].x, seats[from].y);
  let best = -1;
  let score = Infinity;
  for (const s of seats) {
    const [qx, qy] = f.to(s.x, s.y);
    const along = (qx - px) * d[0] + (qy - py) * d[1];
    const off = Math.abs((qx - px) * d[1]) + Math.abs((qy - py) * d[0]);
    if (along < f.k * 0.2) continue;
    const v = along + off * 2.2;
    if (v < score) {
      score = v;
      best = s.index;
    }
  }
  if (best >= 0) {
    ear.sit(best);
    document.querySelector<HTMLElement>(`[data-seat="${best}"]`)?.focus({ preventScroll: true });
  }
}

function TeacherToken({ room, f }: { room: Room; f: Frame }): ReactElement {
  const edit = useRoom((s) => s.edit);
  const { talker } = sceneOf(room);
  const [px, py] = f.to(talker.x, talker.y);
  const [qx, qy] = f.to(talker.x + talker.fx, talker.y + talker.fy);
  const face = Math.atan2(qy - py, qx - px);
  const fixed = room.fixes.includes('turn');
  const go = (x: number, y: number): void => {
    edit({ teacher: { x: Math.max(0.5, Math.min(room.L * 0.6, x)), y: Math.max(0.5, Math.min(room.W - 0.5, y)) } }, 'teacher');
  };
  return (
    <button
      type="button" className="teacher" disabled={fixed}
      aria-label={fixed ? 'Teacher, at the long wall' : 'Teacher. Drag to move, or use the arrow keys.'}
      style={{ transform: `translate(${px}px, ${py}px) translate(-50%, -50%) rotate(${face}rad)` }}
      onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
      onPointerMove={(e) => {
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
        const box = e.currentTarget.parentElement?.getBoundingClientRect();
        if (box) go(...f.from(e.clientX - box.left, e.clientY - box.top));
      }}
      onPointerUp={pulse}
      onKeyDown={(e) => {
        const m: Record<string, [number, number]> = f.tall
          ? { ArrowLeft: [0, 1], ArrowRight: [0, -1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }
          : { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
        const d = m[e.key];
        if (!d) return;
        e.preventDefault();
        go(room.teacher.x + d[0] * 0.25, room.teacher.y + d[1] * 0.25);
        pulse();
      }}
    >
      <svg viewBox="-20 -20 40 40" aria-hidden="true">
        <circle r="9" />
        <path d="M12 -8 A14 14 0 0 1 12 8 M15.5 -10.5 A19 19 0 0 1 15.5 10.5" />
      </svg>
    </button>
  );
}

/** Drag a wall and the room, the desks and the echo follow. */
function WallHandle({ room, f, axis, onHold }: { room: Room; f: Frame; axis: 'L' | 'W'; onHold: (k: number | null) => void }): ReactElement {
  const edit = useRoom((s) => s.edit);
  const start = useRef<{ p: number; v: number; k: number } | null>(null);
  const [lo, hi] = axis === 'L' ? [4, 18] : [3.5, 14];
  const across = (axis === 'L') !== f.tall;
  const set = (v: number): void => {
    edit({ [axis]: Math.round(Math.max(lo, Math.min(hi, v)) * 10) / 10 }, `wall${axis}`);
  };
  return (
    <button
      type="button" role="slider" className={`wall-handle ${across ? 'side' : 'foot'}${f.tall && axis === 'W' ? ' near' : ''}`}
      aria-label={axis === 'L' ? 'Back wall' : 'Side wall'} aria-orientation={across ? 'horizontal' : 'vertical'}
      aria-valuemin={lo} aria-valuemax={hi} aria-valuenow={room[axis]} aria-valuetext={`${room[axis].toFixed(1)} metres`}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        start.current = { p: across ? e.clientX : e.clientY, v: room[axis], k: f.k };
        onHold(f.k);
      }}
      onPointerMove={(e) => {
        const s = start.current;
        if (!s) return;
        const d = ((across ? e.clientX : e.clientY) - s.p) / s.k;
        // The plan is centred, so its edge moves half as far as the wall grows.
        set(s.v + d * 2 * (f.tall && axis === 'W' ? -1 : 1));
      }}
      onPointerUp={() => { start.current = null; onHold(null); pulse(); }}
      onPointerCancel={() => { start.current = null; onHold(null); }}
      onKeyDown={(e) => {
        const by = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 0.1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -0.1 : 0;
        if (!by) return;
        e.preventDefault();
        set(room[axis] + by);
      }}
    >
      <span className="num">{room[axis].toFixed(1)} m</span>
    </button>
  );
}

export function Stage({ room, result }: { room: Room; result: Remote<Results['map']> }): ReactElement {
  const host = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0, tall: false });
  const edit = useRoom((s) => s.edit);
  const view = useUi((s) => s.view);

  useLayoutEffect(() => {
    const el = host.current;
    if (!el) return;
    const fit = (): void => {
      const tall = window.innerWidth < 760;
      setSize({ w: el.clientWidth - (tall ? 40 : 0), h: tall ? Math.min(window.innerHeight * 0.72, el.clientWidth * 1.5) : el.clientHeight, tall });
    };
    fit();
    const o = new ResizeObserver(fit);
    o.observe(el);
    return () => o.disconnect();
  }, []);

  const [held, setHeld] = useState<number | null>(null);
  const f = useMemo(() => (size.w ? frameFor(room, size.w, size.h, size.tall, held ?? 92) : null), [room, size, held]);
  const scene = sceneOf(room);
  const seats = scene.seats;
  const rows = result.data ? (view === 'before' ? result.data.before : result.data.now) : null;
  const stale = !rows || rows.seats.length !== seats.length;
  const seat = useUi((s) => nearestSeat(room, s.ear.x, s.ear.y));
  const spot = f ? Math.max(22, Math.min(38, nearestGap(seats) * f.k * 0.86)) : 30;

  return (
    <div className="stage" ref={host}>
      {f && (
        <div className="plan" style={{ width: f.w, height: f.h, ['--spot' as string]: `${spot}px` }} data-floor={MATERIALS[room.floor].label}>
          <Waves room={room} f={f} field={stale ? null : (result.data?.field ?? null)} />
          <svg className="walls" width={f.w} height={f.h} aria-hidden="true">
            <rect x="0" y="0" width={f.w} height={f.h} className="shell" />
            <Fittings room={room} f={f} />
          </svg>
          {seats.length === 0 && (
            <div className="plan-note">
              <Blank title="An empty room" text="Put some desks in it to see who hears what.">
                <Button tone="ink" onClick={() => edit({ rows: 5, cols: 6 })}>Add 30 desks</Button>
              </Blank>
            </div>
          )}
          {result.status === 'error' && (
            <div className="plan-note">
              <Trouble title="The room could not be worked out" text={result.error} retry={result.retry} />
            </div>
          )}
          <div role="group" aria-label="Desks. Arrow keys move between them.">
            {seats.map((s) => {
              const [px, py] = f.to(s.x, s.y);
              const r = stale ? null : rows.seats[s.index];
              const tone = r ? seatTone(r.words, r.inEarshot) : 0;
              const need = r?.need ?? 'typical';
              return (
                <button
                  key={s.index} type="button" data-seat={s.index} tabIndex={s.index === seat ? 0 : -1}
                  className={`seat${r?.inEarshot ? ' in' : ''}${r ? '' : ' wait'}`}
                  style={{ left: px, top: py, ['--tone' as string]: `${tone.toFixed(0)}%`, ['--wait' as string]: `${Math.round(Math.hypot(s.x - scene.talker.x, s.y - scene.talker.y) * 34)}ms` }}
                  aria-pressed={s.index === seat}
                  aria-label={`${s.label}. ${r ? `${Math.round(r.words * 100)} of 100 words${r.inEarshot ? ', in earshot' : ''}` : 'Working'}${need === 'typical' ? '' : `. ${NEED_LABEL[need]}`}`}
                  onClick={() => ear.sit(s.index)}
                  onKeyDown={(e) => arrow(e, room, f)}
                >
                  <span className="num">{r ? Math.round(r.words * 100) : ''}</span>
                  {need !== 'typical' && <i className="need" />}
                </button>
              );
            })}
          </div>
          <WallHandle room={room} f={f} axis="L" onHold={setHeld} />
          <WallHandle room={room} f={f} axis="W" onHold={setHeld} />
          <TeacherToken room={room} f={f} />
          {seats.length > 0 && <EarToken room={room} f={f} />}
        </div>
      )}
    </div>
  );
}

function nearestGap(seats: ReadonlyArray<{ x: number; y: number }>): number {
  let d = 1.2;
  for (let i = 0; i < seats.length; i++) {
    for (let j = 0; j < i; j++) d = Math.min(d, Math.hypot(seats[i].x - seats[j].x, seats[i].y - seats[j].y));
  }
  return d;
}
