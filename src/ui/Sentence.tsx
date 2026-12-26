import { useEffect, useMemo, useRef, type ReactElement } from 'react';
import { player } from '../audio/player.ts';
import type { Line } from '../engine/schema.ts';
import { activeRoom, pointAt, sceneOf, usePrefersStill } from '../state/derive.ts';
import { useRoom } from '../state/room.ts';
import { useUi } from '../state/ui.ts';
import { nearestSeat } from './ear.ts';
import { chances, inkFor, lettersOf, luckOf } from './ink.ts';

/** Chance of catching each word of the line at the ear's position. */
export function catches(line: Line): number[] {
  const room = activeRoom();
  const { ear } = useUi.getState();
  const seat = nearestSeat(room, ear.x, ear.y);
  return chances(line, room, sceneOf(room).T, pointAt(room, ear), room.needs[String(seat)] ?? 'typical');
}

/**
 * The line as it arrives. Letters lose ink in the order that sounds are lost:
 * unvoiced consonants first, vowels last. Positions never move.
 */
export function Sentence(): ReactElement {
  const line = useUi((s) => s.line);
  const box = useRef<HTMLParagraphElement>(null);
  const spoken = useRef<HTMLSpanElement>(null);
  const still = usePrefersStill();

  const letters = useMemo(() => lettersOf(line), [line]);
  const words = useMemo(() => line.words.map((w, i) => ({ text: w.t, letters: letters.map((l, k) => ({ ...l, k })).filter((l) => l.word === i) })), [line, letters]);

  useEffect(() => {
    const spans = Array.from(box.current?.querySelectorAll<HTMLElement>('[data-k]') ?? []);
    const ink = new Float32Array(letters.length).fill(1);
    let goal: number[] = letters.map(() => 1);
    let frame = 0;
    let dirty = true;
    let lastSaid = 0;

    const aim = (): void => {
      const { hearing, seed } = useUi.getState();
      const p = catches(line);
      goal = inkFor(letters, p, hearing === 'student' ? luckOf(line, seed) : null);
      const now = performance.now();
      if (spoken.current && now - lastSaid > 700) {
        lastSaid = now;
        const mean = Math.round((p.reduce((a, b) => a + b, 0) / p.length) * 100);
        const worst = p.map((v, i) => [v, line.words[i].t] as const).sort((a, b) => a[0] - b[0]).slice(0, 3).map(([, t]) => t.replace(/[.,]/g, ''));
        spoken.current.textContent = `About ${mean} in 100 words get through here. First to go: ${worst.join(', ')}.`;
      }
    };
    const paint = (): void => {
      frame = 0;
      if (dirty) {
        dirty = false;
        aim();
      }
      let moving = false;
      for (let k = 0; k < ink.length; k++) {
        const d = goal[k] - ink[k];
        ink[k] = still || Math.abs(d) < 0.004 ? goal[k] : ink[k] + d * 0.2;
        if (ink[k] !== goal[k]) moving = true;
        spans[k].style.color = `rgb(var(--ink-rgb) / ${ink[k].toFixed(3)})`;
      }
      if (moving) frame = requestAnimationFrame(paint);
    };
    const poke = (): void => {
      dirty = true;
      if (!frame) frame = requestAnimationFrame(paint);
    };
    poke();
    const offUi = useUi.subscribe((a, b) => {
      if (a.ear !== b.ear || a.view !== b.view || a.hearing !== b.hearing || a.seed !== b.seed) poke();
    });
    const offRoom = useRoom.subscribe(poke);
    const nodes = Array.from(box.current?.querySelectorAll<HTMLElement>('[data-w]') ?? []);
    let on = -1;
    const offTick = player.subscribe((t) => {
      const i = t === null ? -1 : line.words.findIndex((w) => t >= w.s && t < w.e);
      if (i === on) return;
      nodes[on]?.classList.remove('now');
      nodes[i]?.classList.add('now');
      on = i;
    });
    return () => {
      cancelAnimationFrame(frame);
      offUi();
      offRoom();
      offTick();
    };
  }, [line, letters, still]);

  return (
    <>
      <p className="sr" lang={line.lang}>{line.text}</p>
      <p className="sentence" ref={box} aria-hidden="true">
        {words.map((w, i) => (
          <span key={i}>
            <span className="word" data-w={i}>
              {w.letters.map((l) => (
                <span key={l.k} data-k={l.k}>{l.ch}</span>
              ))}
            </span>
            {i < words.length - 1 ? ' ' : ''}
          </span>
        ))}
      </p>
      <span className="sr" role="status" ref={spoken} />
    </>
  );
}
