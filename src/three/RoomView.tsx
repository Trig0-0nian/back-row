import { useEffect, useRef, useState, type PointerEvent, type ReactElement } from 'react';
import { player } from '../audio/player.ts';
import type { Room } from '../engine/schema.ts';
import { sceneOf, usePrefersStill } from '../state/derive.ts';
import { useRoom } from '../state/room.ts';
import { setShape, useUi } from '../state/ui.ts';
import { ear, nearestSeat } from '../ui/ear.ts';
import { inkFor, lettersOf, luckOf } from '../ui/ink.ts';
import { Blank, Button, Trouble } from '../ui/kit.tsx';
import { catches } from '../ui/Sentence.tsx';
import { syllables } from '../ui/waves.ts';
import { Room3D, type Eye, type SeatLook } from './Room3D.ts';

/** The room as a model to turn around, or as a place to sit in. */
export default function RoomView(props: { room: Room; looks: SeatLook[] | null; eye: Eye; onReady?: (r: Room3D) => void; trouble?: { error: string; retry: () => void } | null }): ReactElement {
  const { room, looks, eye, onReady, trouble } = props;
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const view = useRef<Room3D | null>(null);
  const [failed, setFailed] = useState(false);
  const still = usePrefersStill();
  const theme = useUi((s) => s.theme);
  const line = useUi((s) => s.line);
  const hold = useRef<{ x: number; y: number; vx: number; vy: number; far: number; two: number } | null>(null);
  const tag = useRef<HTMLDivElement>(null);
  const over = useRef(-1);
  const [point, setPoint] = useState(-1);
  const touches = useRef(new Map<number, [number, number]>());

  useEffect(() => {
    const box = host.current;
    const c = canvas.current;
    if (!box || !c) return;
    let r: Room3D;
    try {
      r = new Room3D(c, still);
    } catch {
      setFailed(true);
      return;
    }
    view.current = r;
    r.onFace = (face) => useUi.setState({ face });
    r.onDraw = () => {
      const el = tag.current;
      if (!el) return;
      const p = over.current >= 0 ? r.above(over.current) : null;
      el.style.opacity = p ? '1' : '0';
      if (p) el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) translate(-50%, -100%)`;
    };
    const o = new ResizeObserver(() => r.resize(box.clientWidth, box.clientHeight));
    o.observe(box);
    r.resize(box.clientWidth, box.clientHeight);
    const eyes = new IntersectionObserver(([e]) => r.show(e.isIntersecting));
    eyes.observe(box);
    const lost = (e: Event): void => {
      e.preventDefault();
      setFailed(true);
    };
    c.addEventListener('webglcontextlost', lost);
    const wheel = (e: WheelEvent): void => {
      e.preventDefault();
      r.zoom(Math.exp(e.deltaY * 0.0012));
    };
    c.addEventListener('wheel', wheel, { passive: false });
    const tap = (): void => r.pulse(1.1);
    window.addEventListener('backrow:pulse', tap);
    onReady?.(r);
    return () => {
      o.disconnect();
      eyes.disconnect();
      c.removeEventListener('webglcontextlost', lost);
      c.removeEventListener('wheel', wheel);
      window.removeEventListener('backrow:pulse', tap);
      useUi.setState({ face: null });
      r.dispose();
      view.current = null;
    };
  }, [still, onReady]);

  useEffect(() => {
    view.current?.set(room, looks);
    const e = useUi.getState().ear;
    view.current?.ear(e.x, e.y);
  }, [room, looks, still]);
  useEffect(() => view.current?.view(eye), [eye, still]);
  useEffect(() => {
    const t = setTimeout(() => view.current?.theme(), 30);
    return () => clearTimeout(t);
  }, [theme]);

  // The board shows the same gaps as the big sentence.
  useEffect(() => {
    const letters = lettersOf(line);
    let ink = letters.map(() => 1);
    let frame = 0;
    const show = (): void => {
      view.current?.sentence(line.words.map((w, i) => ({ letters: Array.from(w.t), ink: ink.filter((_, k) => letters[k].word === i) })));
    };
    const paint = (): void => {
      frame = 0;
      const { hearing, seed } = useUi.getState();
      const goal = inkFor(letters, catches(line), hearing === 'student' ? luckOf(line, seed) : null);
      let moving = false;
      ink = ink.map((v, k) => {
        const d = goal[k] - v;
        if (still || Math.abs(d) < 0.02) return goal[k];
        moving = true;
        return v + d * 0.22;
      });
      show();
      if (moving) frame = requestAnimationFrame(paint);
    };
    const poke = (): void => {
      if (!frame) frame = requestAnimationFrame(paint);
    };
    void document.fonts.ready.then(poke);
    poke();
    const offUi = useUi.subscribe((a, b) => {
      if (a.ear !== b.ear) view.current?.ear(a.ear.x, a.ear.y);
      if (a.ear !== b.ear || a.view !== b.view || a.hearing !== b.hearing || a.seed !== b.seed) poke();
    });
    const offRoom = useRoom.subscribe(poke);
    const offTick = player.subscribe(syllables(line, (p) => view.current?.pulse(p)));
    return () => {
      cancelAnimationFrame(frame);
      offUi();
      offRoom();
      offTick();
    };
  }, [line, still]);

  const down = (e: PointerEvent): void => {
    e.currentTarget.setPointerCapture(e.pointerId);
    touches.current.set(e.pointerId, [e.clientX, e.clientY]);
    hold.current = { x: e.clientX, y: e.clientY, vx: 0, vy: 0, far: 0, two: spread(touches.current) };
  };
  const move = (e: PointerEvent): void => {
    const h = hold.current;
    if (!h) {
      if (e.pointerType === 'mouse' && eye === 'model') {
        const b = e.currentTarget.getBoundingClientRect();
        const i = view.current?.pick(((e.clientX - b.left) / b.width) * 2 - 1, 1 - ((e.clientY - b.top) / b.height) * 2) ?? -1;
        if (i !== over.current) {
          over.current = i;
          setPoint(i);
          view.current?.wake();
        }
      }
      return;
    }
    if (!touches.current.has(e.pointerId)) return;
    touches.current.set(e.pointerId, [e.clientX, e.clientY]);
    if (touches.current.size === 2) {
      const d = spread(touches.current);
      if (h.two > 0 && d > 0) view.current?.zoom(h.two / d);
      h.two = d;
      h.far = 99;
      return;
    }
    const dx = e.clientX - h.x;
    const dy = e.clientY - h.y;
    h.x = e.clientX;
    h.y = e.clientY;
    h.vx = h.vx * 0.6 + dx * 0.4;
    h.vy = h.vy * 0.6 + dy * 0.4;
    h.far += Math.abs(dx) + Math.abs(dy);
    view.current?.drag(dx, dy);
  };
  const up = (e: PointerEvent): void => {
    touches.current.delete(e.pointerId);
    const h = hold.current;
    if (!h || touches.current.size) return;
    hold.current = null;
    if (h.far < 6) {
      const b = e.currentTarget.getBoundingClientRect();
      const i = view.current?.pick(((e.clientX - b.left) / b.width) * 2 - 1, 1 - ((e.clientY - b.top) / b.height) * 2) ?? -1;
      if (i >= 0) ear.sit(i);
    } else view.current?.fling(h.vx, h.vy);
  };

  if (failed) {
    return (
      <div className="view3d none">
        <p>This browser cannot draw in 3D. The plan has everything the model has.</p>
        <button type="button" className="btn btn-line" onClick={() => setShape('plan')}>Show the plan</button>
      </div>
    );
  }
  return (
    <div className={`view3d ${eye}`} ref={host}>
      <canvas
        ref={canvas} tabIndex={0} role="application"
        aria-label={eye === 'seat' ? 'View from the seat. Arrow keys turn your head.' : 'Model of the room. Drag to turn it, click a student to sit there. Arrow keys turn it.'}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        onPointerLeave={() => { if (!hold.current) { over.current = -1; setPoint(-1); view.current?.wake(); } }}
        data-over={point >= 0 ? '' : undefined}
        onKeyDown={(e) => {
          const d: Record<string, [number, number]> = { ArrowLeft: [26, 0], ArrowRight: [-26, 0], ArrowUp: [0, 18], ArrowDown: [0, -18] };
          if (d[e.key]) {
            e.preventDefault();
            e.stopPropagation();
            view.current?.drag(...d[e.key]);
          }
          if (e.key === '+' || e.key === '=') view.current?.zoom(0.9);
          if (e.key === '-') view.current?.zoom(1.1);
        }}
      />
      {eye === 'model' && sceneOf(room).seats.length === 0 && (
        <div className="plan-note"><Blank title="An empty room" text="Put some desks in it to see who hears what."><Button tone="ink" onClick={() => useRoom.getState().edit({ rows: 5, cols: 6 })}>Add 30 desks</Button></Blank></div>
      )}
      {trouble && <div className="plan-note"><Trouble title="The room could not be worked out" text={trouble.error} retry={trouble.retry} /></div>}
      <div className="tag3d" ref={tag} aria-hidden="true">
        {point >= 0 && <><strong>{sceneOf(room).seats[point]?.label}</strong>{looks?.[point] && <span className="num">{Math.round(looks[point].words * 100)} of 100 words</span>}</>}
      </div>
      <span className="sr">{sceneOf(room).seats[nearestSeat(room, useUi.getState().ear.x, useUi.getState().ear.y)]?.label}</span>
    </div>
  );
}

function spread(m: Map<number, [number, number]>): number {
  const [a, b] = [...m.values()];
  return a && b ? Math.hypot(a[0] - b[0], a[1] - b[1]) : 0;
}
