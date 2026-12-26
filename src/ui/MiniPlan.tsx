import { useLayoutEffect, useMemo, useRef, useState, type ReactElement, type ReactNode } from 'react';
import type { Room } from '../engine/schema.ts';
import { buildScene } from '../engine/scene.ts';
import { Fittings, frameFor, type Frame } from './Stage.tsx';

/** A quiet copy of the plan for the check, the report and the notes. */
export function MiniPlan(props: {
  room: Room;
  seat: (index: number, spot: number) => ReactNode;
  /** Anything that floats above the seats and needs the same scale. */
  over?: (f: Frame, spot: number) => ReactNode;
  tall?: boolean;
  max?: number;
  fixed?: number;
}): ReactElement {
  const host = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(props.fixed ?? 0);
  useLayoutEffect(() => {
    const el = host.current;
    if (!el || props.fixed) return;
    const o = new ResizeObserver(() => setW(el.clientWidth));
    o.observe(el);
    setW(el.clientWidth);
    return () => o.disconnect();
  }, [props.fixed]);
  const scene = useMemo(() => buildScene(props.room), [props.room]);
  const f: Frame | null = w ? frameFor(props.room, w, props.max ?? 900, !!props.tall) : null;
  let gap = 1.1;
  scene.seats.forEach((a, i) => scene.seats.slice(0, i).forEach((b) => (gap = Math.min(gap, Math.hypot(a.x - b.x, a.y - b.y)))));
  const spot = f ? Math.max(16, Math.min(44, gap * f.k * 0.88)) : 20;
  const t = scene.talker;
  return (
    <div ref={host} className="mini">
      {f && (
        <div className="plan" style={{ width: f.w, height: f.h, ['--spot' as string]: `${spot}px` }}>
          <svg className="walls" width={f.w} height={f.h} aria-hidden="true">
            <rect width={f.w} height={f.h} className="shell" />
            <Fittings room={props.room} f={f} />
            <circle className="who-talks" cx={f.to(t.x, t.y)[0]} cy={f.to(t.x, t.y)[1]} r={Math.max(6, f.k * 0.17)} />
          </svg>
          {scene.seats.map((s) => {
            const [x, y] = f.to(s.x, s.y);
            return (
              <div key={s.index} className="spot" style={{ left: x, top: y }}>{props.seat(s.index, spot)}</div>
            );
          })}
          {props.over?.(f, spot)}
        </div>
      )}
    </div>
  );
}
