import { useEffect, useRef, type ReactElement } from 'react';
import { usePrefersStill } from '../state/derive.ts';

/** A number that rolls to its new value. Readers get the value at once. */
export function Count({ value, digits = 0, className = '' }: { value: number; digits?: number; className?: string }): ReactElement {
  const ref = useRef<HTMLSpanElement>(null);
  const shown = useRef(value);
  const still = usePrefersStill();
  useEffect(() => {
    const show = (v: number): void => {
      if (ref.current) ref.current.textContent = v.toLocaleString('en', { minimumFractionDigits: digits, maximumFractionDigits: digits });
    };
    if (still || shown.current === value) {
      shown.current = value;
      show(value);
      return;
    }
    const from = shown.current;
    const start = performance.now();
    const span = Math.min(620, 240 + Math.abs(value - from) * 6);
    let frame = 0;
    const roll = (t: number): void => {
      const q = Math.min(1, (t - start) / span);
      shown.current = from + (value - from) * (1 - (1 - q) ** 3);
      show(shown.current);
      if (q < 1) frame = requestAnimationFrame(roll);
      else shown.current = value;
    };
    frame = requestAnimationFrame(roll);
    return () => cancelAnimationFrame(frame);
  }, [value, digits, still]);
  return (
    <>
      <span ref={ref} className={`num ${className}`} aria-hidden="true">{shown.current.toLocaleString('en', { minimumFractionDigits: digits, maximumFractionDigits: digits })}</span>
      <span className="sr">{value.toFixed(digits)}</span>
    </>
  );
}
