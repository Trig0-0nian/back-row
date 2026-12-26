import { useEffect, useRef, type ReactElement } from 'react';
import { player } from '../audio/player.ts';
import { wordIndex } from '../engine/words.ts';
import { activeRoom, pointAt, sceneOf, usePrefersStill } from '../state/derive.ts';
import { useRoom } from '../state/room.ts';
import { useUi } from '../state/ui.ts';

/**
 * The painted line at desk height is also the score of the sentence. Above
 * it stands the sound that arrives in time; below it hangs what is still
 * ringing from earlier words.
 */
export function Dado(): ReactElement {
  const ref = useRef<HTMLCanvasElement>(null);
  const line = useUi((s) => s.line);
  const theme = useUi((s) => s.theme);
  const still = usePrefersStill();

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const frames = line.envelope[0].length;
    const up = new Float32Array(frames);
    const down = new Float32Array(frames);
    let goalUp: Float32Array = up.slice();
    let goalDown: Float32Array = down.slice();
    let frame = 0;
    let dirty = true;
    let at: number | null = null;
    let w = 0;
    let h = 0;

    const css = getComputedStyle(document.documentElement);
    const ink = css.getPropertyValue('--ink-rgb').trim();
    const accent = css.getPropertyValue('--accent-primary').trim();

    const draw = (): void => {
      const dpr = Math.min(2, devicePixelRatio || 1);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const base = Math.round(h * 0.56) + 0.5;
      const total = line.duration;
      const pitch = 5;
      const bars = Math.floor(w / pitch);
      const nowBar = at === null ? -1 : (Math.min(at, total) / total) * bars;
      for (let i = 0; i < bars; i++) {
        const f0 = Math.floor((i / bars) * frames);
        const f1 = Math.max(f0 + 1, Math.floor(((i + 1) / bars) * frames));
        let u = 0;
        let d = 0;
        for (let f = f0; f < f1; f++) {
          u = Math.max(u, up[f]);
          d = Math.max(d, down[f]);
        }
        const past = at === null || i <= nowBar;
        const uh = Math.min(1, Math.sqrt(u * 0.36)) * (base - 4);
        const dh = Math.min(1, Math.sqrt(d * 0.7)) * (h - base - 3);
        ctx.fillStyle = `rgb(${ink} / ${past ? 0.95 : 0.4})`;
        ctx.fillRect(i * pitch, base - 1 - uh, 3, uh);
        ctx.fillStyle = `rgb(${ink} / ${past ? 0.34 : 0.18})`;
        ctx.fillRect(i * pitch, base + 1.5, 3, dh);
      }
      ctx.fillStyle = `rgb(${ink} / 0.9)`;
      ctx.fillRect(0, base - 0.75, w, 1.5);
      if (at !== null && at <= total) {
        const x = (at / total) * w;
        ctx.fillStyle = accent;
        ctx.fillRect(x - 1, 0, 2, h);
      }
    };

    const tick = (): void => {
      frame = 0;
      if (dirty) {
        dirty = false;
        const room = activeRoom();
        const p = pointAt(room, useUi.getState().ear);
        const r = wordIndex(line, p.earlyE, p.lateE, sceneOf(room).T, p.noiseE);
        goalUp = r.useful;
        goalDown = r.ringing;
      }
      let moving = false;
      for (let i = 0; i < frames; i++) {
        const du = goalUp[i] - up[i];
        const dd = goalDown[i] - down[i];
        if (still || (Math.abs(du) < 0.002 && Math.abs(dd) < 0.002)) {
          up[i] = goalUp[i];
          down[i] = goalDown[i];
        } else {
          up[i] += du * 0.22;
          down[i] += dd * 0.22;
          moving = true;
        }
      }
      draw();
      if (moving) frame = requestAnimationFrame(tick);
    };
    const poke = (): void => {
      if (!frame) frame = requestAnimationFrame(tick);
    };
    const change = (): void => {
      dirty = true;
      poke();
    };
    const size = new ResizeObserver(() => {
      const dpr = Math.min(2, devicePixelRatio || 1);
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      draw();
      poke();
    });
    size.observe(canvas);
    const offUi = useUi.subscribe((a, b) => {
      if (a.ear !== b.ear || a.view !== b.view) change();
    });
    const offRoom = useRoom.subscribe(change);
    const offTick = player.subscribe((t) => {
      at = t;
      poke();
    });
    return () => {
      cancelAnimationFrame(frame);
      size.disconnect();
      offUi();
      offRoom();
      offTick();
    };
  }, [line, theme, still]);

  return <canvas ref={ref} className="dado-canvas" role="img" aria-label="Above the line, speech that arrives in time. Below it, echo still ringing from earlier words." />;
}

