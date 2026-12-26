import { useEffect, useMemo, useRef, type ReactElement } from 'react';
import type { Line } from '../engine/schema.ts';
import { usePrefersStill } from '../state/derive.ts';
import { lettersOf } from './ink.ts';

/** A line whose letters ease towards the ink they are given. */
export function Letters({ line, ink, className = 'sentence' }: { line: Line; ink: readonly number[]; className?: string }): ReactElement {
  const box = useRef<HTMLParagraphElement>(null);
  const letters = useMemo(() => lettersOf(line), [line]);
  const goal = useRef(ink);
  const now = useRef<number[]>([]);
  const poke = useRef<() => void>(() => undefined);
  const still = usePrefersStill();
  goal.current = ink;

  useEffect(() => {
    const spans = Array.from(box.current?.querySelectorAll<HTMLElement>('[data-k]') ?? []);
    now.current = letters.map((_, k) => goal.current[k] ?? 1);
    let frame = 0;
    const paint = (): void => {
      frame = 0;
      let moving = false;
      spans.forEach((el, k) => {
        const g = goal.current[k] ?? 1;
        const d = g - now.current[k];
        now.current[k] = still || Math.abs(d) < 0.004 ? g : now.current[k] + d * 0.14;
        if (now.current[k] !== g) moving = true;
        el.style.color = `rgb(var(--ink-rgb) / ${now.current[k].toFixed(3)})`;
      });
      if (moving) frame = requestAnimationFrame(paint);
    };
    poke.current = () => {
      if (!frame) frame = requestAnimationFrame(paint);
    };
    paint();
    return () => cancelAnimationFrame(frame);
  }, [letters, still]);
  useEffect(() => poke.current(), [ink]);

  let k = 0;
  return (
    <>
      <p className="sr" lang={line.lang}>{line.text}</p>
      <p className={className} ref={box} aria-hidden="true">
        {line.words.map((w, i) => (
          <span key={i}>
            <span className="word">{Array.from(w.t).map((ch) => <span key={k} data-k={k++}>{ch}</span>)}</span>
            {i < line.words.length - 1 ? ' ' : ''}
          </span>
        ))}
      </p>
    </>
  );
}
