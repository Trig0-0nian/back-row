import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { experienced, wordsCaught } from '../engine/listeners.ts';
import { rng } from '../engine/rng.ts';
import { sceneOf, pointAt, usePrefersStill } from '../state/derive.ts';
import { useRoom } from '../state/room.ts';
import { go } from '../state/route.ts';
import { useUi } from '../state/ui.ts';
import { Footer } from '../ui/Chrome.tsx';
import { Count } from '../ui/Count.tsx';
import { ear, landmark, nearestSeat } from '../ui/ear.ts';
import { Blank, Button, Segmented, Slider } from '../ui/kit.tsx';
import { TopBar } from '../ui/TopBar.tsx';

const PACE = 130;

/** One school day as a page of text. Every bar is a word; the bright ones never arrive. */
export default function Year(): ReactElement {
  const room = useRoom((s) => s.room);
  const spot = useUi((s) => s.ear);
  const theme = useUi((s) => s.theme);
  const [talk, setTalk] = useState(120);
  const [days, setDays] = useState(190);
  const [view, setView] = useState<'today' | 'after'>('today');
  const canvas = useRef<HTMLCanvasElement>(null);
  const still = usePrefersStill();
  useEffect(() => {
    if (ear.at().x === 0) ear.sit(landmark('back'), true);
  }, []);

  const bare = useMemo(() => ({ ...room, fixes: [] }), [room]);
  const index = nearestSeat(bare, spot.x, spot.y);
  const p = useMemo(() => {
    const of = (r: typeof room): number => {
      const s = sceneOf(r).seats[index];
      return s ? wordsCaught(experienced(pointAt(r, s).sti, r.needs[String(index)] ?? 'typical'), r.age) : 0;
    };
    return { today: of(bare), after: of(room) };
  }, [bare, room, index]);
  const label = sceneOf(bare).seats[index]?.label ?? 'this seat';
  const share = room.fixes.length && view === 'after' ? p.after : p.today;
  const words = talk * PACE;
  const lost = Math.round(words * (1 - share));
  const chance = useRef(share);

  useEffect(() => {
    const c = canvas.current;
    const x = c?.getContext('2d');
    if (!c || !x) return;
    const css = getComputedStyle(document.documentElement);
    const rgb = css.getPropertyValue('--ink-rgb').trim();
    const hot = css.getPropertyValue('--accent-primary').trim();
    const next = rng(2026);
    const unit = Array.from({ length: words }, () => [next(), next()] as const);
    const from = chance.current;
    const first = !c.dataset.drawn;
    const start = performance.now();
    const span = still ? 0 : first ? 1500 : 700;
    let frame = 0;
    const paint = (now: number): void => {
      const q = span ? Math.min(1, (now - start) / span) : 1;
      const dpr = Math.min(2, devicePixelRatio || 1);
      const w = c.clientWidth;
      // Choose a line height that fits the whole day on the sheet.
      let row = 11;
      let mean = 0;
      const h = c.clientHeight;
      for (; row > 2.2; row -= 0.4) {
        mean = row * 2.35;
        if (((words * mean) / w) * row <= h * 0.985) break;
      }
      if (c.width !== Math.round(w * dpr)) c.width = Math.round(w * dpr);
      if (c.height !== Math.round(h * dpr)) c.height = Math.round(h * dpr);
      x.setTransform(dpr, 0, 0, dpr, 0, 0);
      x.clearRect(0, 0, w, h);
      const e = 1 - (1 - q) ** 3;
      const now2 = from + (share - from) * e;
      const upTo = first ? Math.floor(words * e) : words;
      let cx = 0;
      let cy = 0;
      const calm = `rgb(${rgb} / 0.24)`;
      const bar = row * 0.6;
      for (let i = 0; i < upTo; i++) {
        const len = row * (0.75 + unit[i][0] * 2.3);
        if (cx + len > w) {
          cx = 0;
          cy += row;
        }
        x.fillStyle = unit[i][1] < now2 ? calm : hot;
        x.fillRect(cx, cy + row * 0.2, len, bar);
        cx += len + row * 0.45;
      }
      if (q < 1) frame = requestAnimationFrame(paint);
      else {
        chance.current = share;
        c.dataset.drawn = '1';
      }
    };
    frame = requestAnimationFrame(paint);
    const o = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(paint);
    });
    o.observe(c);
    return () => {
      cancelAnimationFrame(frame);
      o.disconnect();
    };
  }, [words, share, theme, still]);

  if (index < 0) {
    return <div className="page"><TopBar /><main id="main" className="narrow"><Blank page title="No seat to follow" text="Add desks to the room first."><Button tone="ink" onClick={() => go('')}>Back to the room</Button></Blank></main><Footer /></div>;
  }
  return (
    <div className="page">
      <TopBar />
      <main id="main" className="year">
        <section className="year-side">
          <h1>A year from {label.replace('Row', 'row').replace('Table', 'table').replace('Seat', 'seat')}.</h1>
          <p className="lede">This sheet is everything the teacher says in one day. Each mark is a word. The bright ones never reach this seat.</p>
          <p className="year-num"><Count value={lost} className="mega" /> <span>words lost in a day</span></p>
          <p className="year-num"><Count value={lost * days} className="mega" /> <span>in a school year</span></p>
          {room.fixes.length > 0 ? (
            <>
              <Segmented label="Compare" value={view} options={[{ value: 'today', label: 'Today' }, { value: 'after', label: 'With changes' }]} onChange={setView} />
              <p className="hint">The changes in this room give back <strong className="num">{Math.max(0, Math.round(words * (p.after - p.today)) * days).toLocaleString('en')}</strong> words a year, to this one seat.</p>
            </>
          ) : (
            <Button tone="ink" onClick={() => { useUi.setState({ panel: 'fix' }); go(''); }}>Fix the room</Button>
          )}
          <Slider label="Minutes the teacher talks in a day" value={talk} min={20} max={240} step={10} text={`${talk} min`} onChange={setTalk} />
          <Slider label="School days in a year" value={days} min={120} max={240} step={5} text={String(days)} onChange={setDays} />
          <p className="hint">At <span className="num">{PACE}</span> words a minute. These are single words with no help from the sentence around them. Students guess some back, and that guessing is the effort nobody sees.</p>
          <div className="row">
            <Button onClick={() => ear.sit(landmark('front'), true)}>Front row</Button>
            <Button onClick={() => ear.sit(landmark('back'), true)}>Back row</Button>
          </div>
        </section>
        <canvas ref={canvas} className="year-sheet" role="img" aria-label={`${words.toLocaleString('en')} words in a day, of which ${lost.toLocaleString('en')} are lost`} />
      </main>
      <Footer />
    </div>
  );
}
