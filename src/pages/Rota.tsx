import { useEffect, useMemo, useState, type ReactElement } from 'react';
import { makeRota, spreadOf } from '../engine/rota.ts';
import { buildScene } from '../engine/scene.ts';
import { NEED_LABEL } from '../engine/listeners.ts';
import { usePrefersStill } from '../state/derive.ts';
import { useRoom } from '../state/room.ts';
import { go } from '../state/route.ts';
import { useUi } from '../state/ui.ts';
import { Footer } from '../ui/Chrome.tsx';
import { Count } from '../ui/Count.tsx';
import { Blank, Button, Slider } from '../ui/kit.tsx';
import { MiniPlan } from '../ui/MiniPlan.tsx';
import { TopBar } from '../ui/TopBar.tsx';

/** Bad seats are nobody's fault, so nobody should be stuck in one. */
export default function RotaPage(): ReactElement {
  const room = useRoom((s) => s.room);
  const [weeks, setWeeks] = useState(10);
  const [week, setWeek] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [names, setNames] = useState('');
  const [who, setWho] = useState<number | null>(null);
  const still = usePrefersStill();
  const rota = useMemo(() => makeRota(room, weeks), [room, weeks]);
  const scene = useMemo(() => buildScene(room), [room]);
  const n = scene.seats.length;
  const list = names.split('\n').map((s) => s.trim().slice(0, 24));
  const name = (i: number): string => list[i] || `Student ${i + 1}`;
  const short = (i: number): string => (list[i] ? list[i].split(/\s+/).map((q) => Array.from(q)[0]).join('').slice(0, 2).toUpperCase() : String(i + 1));

  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => setWeek((w) => (w + 1) % weeks), 1500);
    return () => clearInterval(t);
  }, [playing, weeks]);
  const w = Math.min(week, weeks - 1);
  const plain = (v: number[]): number[] => v.filter((_, i) => (room.needs[String(i)] ?? 'typical') === 'typical');
  const before = spreadOf(plain(rota.fixed)) * 100;
  const after = spreadOf(plain(rota.fair)) * 100;

  if (n === 0) {
    return (
      <div className="page"><TopBar /><main id="main" className="narrow"><Blank page title="No desks to share out" text="Add desks to the room and come back."><Button tone="ink" onClick={() => { useUi.setState({ panel: 'room' }); go(''); }}>Add desks</Button></Blank></main><Footer /></div>
    );
  }
  const lo = Math.min(...rota.fixed, ...rota.fair);
  const hi = Math.max(...rota.fixed, ...rota.fair);
  const pos = (v: number): number => ((v - lo) / Math.max(0.001, hi - lo)) * 100;

  return (
    <div className="page">
      <TopBar><Button className="wide" onClick={() => window.print()}>Print the rota</Button></TopBar>
      <main id="main" className="rota">
        <section className="rota-head">
          <h1>Nobody gets stuck at the back.</h1>
          <p className="lede">A new seating plan each week, so that everyone hears about the same over a term. It costs nothing.</p>
        </section>
        <section className="rota-stage" aria-label={`Week ${w + 1}`}>
          <MiniPlan
            room={room} max={440}
            seat={() => <span className="seat ghost" />}
            over={(f, spot) => rota.weeks[w].map((seat, student) => {
              const q = scene.seats[seat];
              const [px, py] = f.to(q.x, q.y);
              return (
                <button
                  key={student} type="button" className={`token${who === student ? ' me' : ''}${room.needs[String(student)] ? ' needs' : ''}`}
                  style={{ width: spot, height: spot, transform: `translate(${px - spot / 2}px, ${py - spot / 2}px)`, transitionDelay: still ? '0ms' : `${(student * 37) % 260}ms` }}
                  aria-label={`${name(student)}, ${q.label}`} aria-pressed={who === student} onClick={() => setWho(who === student ? null : student)}
                >
                  {short(student)}
                </button>
              );
            })}
          />
          <div className="weeks">
            <Button tone="ink" onClick={() => setPlaying(!playing)}>{playing ? 'Pause' : 'Play the term'}</Button>
            <div className="week-dots" role="group" aria-label="Week">
              {Array.from({ length: weeks }, (_, i) => (
                <button key={i} type="button" className={`num${i === w ? ' on' : ''}`} aria-pressed={i === w} aria-label={`Week ${i + 1}`} onClick={() => { setPlaying(false); setWeek(i); }}>{i + 1}</button>
              ))}
            </div>
          </div>
        </section>
        <section className="rota-side">
          <div>
            <p className="swap"><span className="num was">{before.toFixed(1)}</span><Count value={after} digits={1} /><span>words in 100 between the luckiest and the unluckiest student</span></p>
            <div className="spread" role="img" aria-label={`Fixed seats differ by ${before.toFixed(1)} words, the rota by ${after.toFixed(1)}`}>
              {(['fixed', 'fair'] as const).map((k) => (
                <div key={k}>
                  <span>{k === 'fixed' ? 'Same seats all term' : 'With the rota'}</span>
                  <p>{rota[k].map((v, i) => <i key={i} className={`${who === i ? 'me' : ''}${room.needs[String(i)] ? ' needs' : ''}`} style={{ left: `${pos(v)}%` }} />)}</p>
                </div>
              ))}
              <small className="num"><span>{Math.round(lo * 100)}</span><span>{Math.round(hi * 100)} of 100 words</span></small>
            </div>
            <p className="hint">Open circles are students marked as needing a clearer seat ({[...new Set(Object.values(room.needs))].map((q) => NEED_LABEL[q].toLowerCase()).join(', ') || 'none yet'}). They stay lower because their hearing or language makes every seat harder, so the rota puts them near the front more often.</p>
          </div>
          {who !== null && (
            <div className="path">
              <h2>{name(who)}</h2>
              <ol>{rota.weeks.map((m, i) => <li key={i} className={i === w ? 'on' : ''}><span className="num">{i + 1}</span>{scene.seats[m[who]].label}</li>)}</ol>
            </div>
          )}
          <Slider label="Weeks in the term" value={weeks} min={2} max={16} text={String(weeks)} onChange={setWeeks} />
          <label className="field">Names, one per line (optional)<textarea rows={4} value={names} onChange={(e) => setNames(e.target.value)} placeholder={'Amina\nLucas\nYuki'} /></label>
          <p className="hint">Names stay on this page and are gone when you close it.</p>
        </section>
        <section className="rota-table">
          <h2>The whole rota for {room.name}</h2>
          <div className="scroll" tabIndex={0} role="region" aria-label="Rota table">
            <table>
              <thead><tr><th scope="col">Student</th>{rota.weeks.map((_, i) => <th key={i} scope="col" className="num">Week {i + 1}</th>)}</tr></thead>
              <tbody>
                {scene.seats.map((s, i) => (
                  <tr key={s.index} className={who === i ? 'me' : ''}><th scope="row">{name(i)}</th>{rota.weeks.map((m, k) => <td key={k} className="num">{scene.seats[m[i]].label.replace('Row ', 'R').replace('Table ', 'T').replace(', seat ', ' S').replace('Seat ', 'S')}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}
