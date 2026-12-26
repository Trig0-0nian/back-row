import type { Scene } from '../engine/scene.ts';
import { envelope } from '../engine/words.ts';
import type { Line } from '../engine/schema.ts';

const SPEED = 343;
const REACH = 40;
/** One second on screen is 26 ms in the room. */
export const SLOW = 0.026;

type Image = [x: number, y: number, amplitude: number];
interface Pulse {
  born: number;
  x: number;
  y: number;
  power: number;
  set: Image[];
}

export interface Surface {
  /** Pixels per metre and the way from metres to pixels. */
  k: number;
  to: (x: number, y: number) => [number, number];
}

/**
 * Wavefronts in the plane of the ears. Every circle is a real reflection:
 * the talker's mirror images, each fading by what its walls soaked up.
 */
export class WaveField {
  private pulses: Pulse[] = [];
  constructor(private scene: Scene) {}

  private images(x: number, y: number): Image[] {
    const { L, W, alpha } = this.scene;
    const keep = alpha.map((a) => 1 - a[3]);
    const out: Image[] = [];
    const nx = Math.ceil(REACH / (2 * L)) + 1;
    const ny = Math.ceil(REACH / (2 * W)) + 1;
    for (let i = -nx; i <= nx; i++) {
      for (let p = 0; p < 2; p++) {
        for (let j = -ny; j <= ny; j++) {
          for (let q = 0; q < 2; q++) {
            const ix = (1 - 2 * p) * x + 2 * i * L;
            const iy = (1 - 2 * q) * y + 2 * j * W;
            if (Math.hypot(ix - L / 2, iy - W / 2) > REACH + 8) continue;
            const e = keep[0] ** Math.abs(i - p) * keep[1] ** Math.abs(i) * keep[2] ** Math.abs(j - q) * keep[3] ** Math.abs(j);
            out.push([ix, iy, Math.sqrt(e)]);
          }
        }
      }
    }
    return out;
  }

  get busy(): boolean {
    return this.pulses.length > 0;
  }

  emit(power: number, now: number): void {
    const { x, y } = this.scene.talker;
    if (this.pulses.length > 7) this.pulses.shift();
    this.pulses.push({ born: now, x, y, power, set: this.images(x, y) });
  }

  draw(ctx: CanvasRenderingContext2D, s: Surface, ink: string, now: number, weight = 1): void {
    for (let i = this.pulses.length - 1; i >= 0; i--) {
      const age = ((now - this.pulses[i].born) / 1000) * SLOW;
      if (age * SPEED > REACH) this.pulses.splice(i, 1);
      else if (age >= 0) this.front(ctx, s, ink, this.pulses[i], age, weight);
    }
  }

  /** A single front frozen `age` seconds after it left. */
  still(ctx: CanvasRenderingContext2D, s: Surface, ink: string, age: number): void {
    const { x, y } = this.scene.talker;
    this.front(ctx, s, ink, { born: 0, x, y, power: 1, set: this.images(x, y) }, age, 1);
  }

  private front(ctx: CanvasRenderingContext2D, s: Surface, ink: string, p: Pulse, age: number, weight: number): void {
    const { L, W, talker } = this.scene;
    const r = age * SPEED;
    for (const [ix, iy, amp] of p.set) {
      // Skip fronts that have not reached the room or have left it.
      const near = Math.hypot(ix - Math.max(0, Math.min(L, ix)), iy - Math.max(0, Math.min(W, iy)));
      const farthest = Math.hypot(Math.max(Math.abs(ix), Math.abs(ix - L)), Math.max(Math.abs(iy), Math.abs(iy - W)));
      if (r < near || r > farthest) continue;
      const a = Math.min(0.85, (p.power * amp * 1.5) / Math.max(1.2, r)) * Math.min(1, (REACH - r) / 8);
      if (a < 0.012) continue;
      const [cx, cy] = s.to(ix, iy);
      if (ix === p.x && iy === p.y) {
        // The voice is weaker behind the teacher than in front.
        const [ex, ey] = s.to(ix + talker.fx, iy + talker.fy);
        const face = Math.atan2(ey - cy, ex - cx);
        const parts = 40;
        ctx.lineWidth = 2 * weight;
        for (let q = 0; q < parts; q++) {
          const cos = Math.cos(((q + 0.5) / parts) * 2 * Math.PI);
          ctx.strokeStyle = `rgb(${ink} / ${(Math.min(1, a * 1.6) * 10 ** ((-8 * (1 - cos)) / 40)).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(cx, cy, r * s.k, face + (q / parts) * 2 * Math.PI, face + ((q + 1) / parts) * 2 * Math.PI);
          ctx.stroke();
        }
      } else {
        ctx.lineWidth = 1.25 * weight;
        ctx.strokeStyle = `rgb(${ink} / ${a.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(cx, cy, r * s.k, 0, 2 * Math.PI);
        ctx.stroke();
      }
    }
  }
}

/** Calls back at every syllable as the playhead passes it. */
export function syllables(line: Line, fire: (power: number) => void): (t: number | null) => void {
  const env = envelope(line);
  const loud = env[2].map((v, i) => v + env[3][i] + env[4][i]);
  let prev = -1;
  return (t) => {
    if (t === null) {
      prev = -1;
      return;
    }
    const i = Math.floor(t / 0.01);
    if (i < prev) prev = -1;
    for (let k = Math.max(prev + 1, 4); k <= i && k < loud.length - 3; k++) {
      const top = loud[k] > 1.1 && loud[k] >= loud[k - 1] && loud[k] >= loud[k + 1] && loud[k] >= loud[k - 4] && loud[k] >= loud[Math.min(loud.length - 1, k + 4)];
      if (top) fire(Math.min(1.25, 0.5 + loud[k] * 0.12));
    }
    prev = i;
  };
}
