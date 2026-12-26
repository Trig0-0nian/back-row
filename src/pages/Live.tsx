import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { micProblem } from '../audio/record.ts';
import { LINES } from '../data/lines.ts';
import { Floor, frameLevel, LiveRoom } from '../engine/live.ts';
import { rng } from '../engine/rng.ts';
import type { Line } from '../engine/schema.ts';
import { usePrefersStill } from '../state/derive.ts';
import { useRoom } from '../state/room.ts';
import { useUi } from '../state/ui.ts';
import { Footer } from '../ui/Chrome.tsx';
import { Count } from '../ui/Count.tsx';
import { landmark } from '../ui/ear.ts';
import { chances, inkFor, lettersOf } from '../ui/ink.ts';
import { Blank, Button, Trouble } from '../ui/kit.tsx';
import { Letters } from '../ui/Letters.tsx';
import { TopBar } from '../ui/TopBar.tsx';

type State = 'idle' | 'quiet' | 'live' | 'rehearsal' | 'fail';
const RATE = 8;
const SPAN = 240;
/** Share of the room's best that still counts as a calm class. */
const CALM = 0.75;

/** A line anyone can type. With no recording, every word counts the same. */
function typed(text: string): Line {
  const words = text.trim().split(/\s+/).slice(0, 24);
  const frames = words.length * 40;
  return {
    id: 'typed', text: text.trim(), lang: 'und', file: null, duration: frames / 100,
    words: words.map((t, i) => ({ t, s: i * 0.4, e: i * 0.4 + 0.4 })),
    envelope: Array.from({ length: 7 }, () => '('.repeat(frames)),
  };
}

/** A made-up lesson: quiet, a murmur that grows, a hush, and again. */
function rehearsal(): (t: number) => number {
  const next = rng(17);
  const wobble = Array.from({ length: 64 }, () => next());
  return (t) => {
    const u = (t % 46) / 46;
    const swell = u < 0.18 ? 0 : u < 0.62 ? ((u - 0.18) / 0.44) ** 1.4 * 15 : u < 0.68 ? 15 * (1 - (u - 0.62) / 0.06) : u < 0.8 ? 0 : 6 * Math.sin(((u - 0.8) / 0.2) * Math.PI);
    return Math.max(0, swell + (wobble[Math.floor(t * 3) % 64] - 0.5) * 1.6);
  };
}

const clock = (s: number): string => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export default function Live(): ReactElement {
  const room = useRoom((s) => s.room);
  const live = useMemo(() => new LiveRoom(room), [room]);
  const back = useMemo(() => landmark('back', live.scene), [live]);
  const [state, setState] = useState<State>('idle');
  const [why, setWhy] = useState('');
  const [rise, setRise] = useState(0);
  const [left, setLeft] = useState(0);
  const [text, setText] = useState('');
  const [line, setLine] = useState<Line>(LINES[4] ?? LINES[0]);
  const [best, setBest] = useState(0);
  const stop = useRef<() => void>(() => undefined);
  const past = useRef<number[]>([]);
  const run = useRef(0);
  const chart = useRef<HTMLCanvasElement>(null);
  const theme = useUi((s) => s.theme);
  const still = usePrefersStill();
  const n = live.scene.seats.length;
  // How much of what this room allows is getting through, whatever the room.
  const ends = useMemo(() => [live.at(0).mean, live.at(15).mean] as const, [live]);
  const reach = useMemo(() => {
    const of = (r: number): number => {
      const s = live.scene.seats[back];
      if (!s) return 0;
      return Math.round(live.at(r).words[back] * 100);
    };
    return { now: of(rise), calm: of(0) };
  }, [live, back, rise]);

  const ink = useMemo(() => {
    const letters = lettersOf(line);
    if (back < 0) return letters.map(() => 1);
    return inkFor(letters, chances(line, room, live.scene.T, live.point(back, rise), room.needs[String(back)] ?? 'typical'), null);
  }, [line, live, back, room, rise]);

  const take = useCallback((r: number) => {
    setRise(Math.round(r * 2) / 2);
    const share = (live.at(r).mean - ends[1]) / Math.max(1e-6, ends[0] - ends[1]);
    past.current.push(Math.max(0, Math.min(1, share)));
    if (past.current.length > SPAN * RATE) past.current.shift();
    run.current = share >= CALM ? run.current + 1 / RATE : 0;
    setBest((b) => Math.max(b, run.current));
  }, [live, ends]);

  useEffect(() => () => stop.current(), []);

  const begin = async (): Promise<void> => {
    stop.current();
    past.current = [];
    run.current = 0;
    setBest(0);
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    } catch (e) {
      setWhy(micProblem(e));
      setState('fail');
      return;
    }
    const ctx = new AudioContext();
    await ctx.resume();
    const tap = ctx.createAnalyser();
    tap.fftSize = 2048;
    tap.smoothingTimeConstant = 0;
    ctx.createMediaStreamSource(stream).connect(tap);
    const bins = new Float32Array(tap.frequencyBinCount);
    const floor = new Floor(RATE * 3);
    const calm: number[] = [];
    let base: number | null = null;
    let smooth = 0;
    setState('quiet');
    const timer = setInterval(() => {
      tap.getFloatFrequencyData(bins);
      const level = frameLevel(bins, ctx.sampleRate);
      if (base === null) {
        calm.push(level);
        setLeft(4 - calm.length / RATE);
        if (calm.length >= RATE * 4) {
          calm.sort((a, b) => a - b);
          base = calm[Math.floor(calm.length * 0.4)];
          setState('live');
        }
        return;
      }
      const up = Math.max(0, Math.min(35, floor.push(level) - base));
      smooth += (up - smooth) * 0.25;
      take(smooth);
    }, 1000 / RATE);
    stop.current = () => {
      clearInterval(timer);
      stream.getTracks().forEach((t) => t.stop());
      void ctx.close();
      stop.current = () => undefined;
    };
  };

  const rehearse = (): void => {
    stop.current();
    past.current = [];
    run.current = 0;
    setBest(0);
    const f = rehearsal();
    const t0 = performance.now();
    setState('rehearsal');
    const timer = setInterval(() => take(f((performance.now() - t0) / 1000)), 1000 / RATE);
    stop.current = () => {
      clearInterval(timer);
      stop.current = () => undefined;
    };
  };
  const end = (): void => {
    stop.current();
    setState('idle');
    setRise(0);
  };

  // The last four minutes, drawn as the share of the lesson that got through.
  useEffect(() => {
    const c = chart.current;
    const x = c?.getContext('2d');
    if (!c || !x) return;
    const css = getComputedStyle(document.documentElement);
    const rgb = css.getPropertyValue('--ink-rgb').trim();
    let frame = 0;
    const draw = (): void => {
      const dpr = Math.min(2, devicePixelRatio || 1);
      const [w, h] = [c.clientWidth, c.clientHeight];
      if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
        c.width = Math.round(w * dpr);
        c.height = Math.round(h * dpr);
      }
      x.setTransform(dpr, 0, 0, dpr, 0, 0);
      x.clearRect(0, 0, w, h);
      const v = past.current;
      const step = 4;
      const cols = Math.floor(w / step);
      const shown = v.slice(-cols);
      const from = cols - shown.length;
      shown.forEach((s, i) => {
        const bar = Math.max(1.5, s * (h - 6));
        x.fillStyle = `rgb(${rgb} / ${s >= CALM ? 0.92 : 0.26 + s * 0.3})`;
        x.fillRect((from + i) * step, h - bar, step - 1.2, bar);
      });
      x.fillStyle = `rgb(${rgb} / 0.4)`;
      x.fillRect(0, h - CALM * (h - 6), w, 1);
      if (state === 'live' || state === 'rehearsal') frame = requestAnimationFrame(draw);
    };
    draw();
    const o = new ResizeObserver(draw);
    o.observe(c);
    return () => {
      cancelAnimationFrame(frame);
      o.disconnect();
    };
  }, [state, theme, still]);

  const on = state === 'live' || state === 'rehearsal';
  return (
    <div className="page live-page">
      <TopBar />
      <main id="main" className="live">
        {n === 0 ? (
          <div className="narrow"><Blank page title="No desks to listen from" text="Add desks to your room first. The wall shows what the last row still hears." /></div>
        ) : (
          <>
            <section className="upper live-upper">
              <div className="thesis">
                <h1>{on ? 'What the back row hears right now' : 'Put this on the projector. Noise eats the words.'}</h1>
                {state === 'rehearsal' && <span className="hint">Rehearsal. This noise is made up.</span>}
              </div>
              <Letters line={line} ink={ink} className="sentence giant" />
            </section>
            <canvas ref={chart} className="live-chart" role="img" aria-label="How much of the lesson got through over the last minutes" />
            <section className="live-lower">
              <div className="live-num">
                <Count value={reach.now} className="mega" />
                <p>of 100 words reach the back row. In silence it is <span className="num">{reach.calm}</span>.</p>
              </div>
              <div className="live-num small">
                <Count value={rise} digits={1} className="mega" />
                <p>dB louder than when it was quiet</p>
              </div>
              <div className="live-num small">
                <span className="mega num">{clock(best)}</span>
                <p>longest calm stretch so far</p>
              </div>
              <div className="live-side">
                {state === 'idle' && (
                  <>
                    <div className="row">
                      <Button tone="ink" onClick={() => void begin()}>Start with the microphone</Button>
                      <Button onClick={rehearse}>Rehearse without it</Button>
                    </div>
                    <p className="hint">First it listens to four seconds of quiet. After that it only counts noise above that. Nothing is recorded or sent.</p>
                  </>
                )}
                {state === 'quiet' && <p className="lede" role="status">Everyone quiet, please. <span className="num">{Math.max(0, left).toFixed(1)}</span> s</p>}
                {state === 'fail' && <Trouble title="No microphone" text={why} retry={() => void begin()} />}
                {on && (
                  <div className="row">
                    <Button tone="ink" onClick={end}>Stop</Button>
                    {state === 'live' && <Button onClick={() => void begin()}>Set quiet again</Button>}
                    {document.fullscreenEnabled && <Button onClick={() => void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())}>Full screen</Button>}
                  </div>
                )}
                <form
                  className="own-line"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (text.trim()) setLine(typed(text));
                  }}
                >
                  <label className="field">Show your own words<input type="text" maxLength={110} value={text} placeholder="Homework: page 40, questions 2 to 6." onChange={(e) => setText(e.target.value)} /></label>
                  <Button type="submit" disabled={!text.trim()}>Show</Button>
                </form>
              </div>
            </section>
          </>
        )}
      </main>
      <Footer />
    </div>
  );
}
