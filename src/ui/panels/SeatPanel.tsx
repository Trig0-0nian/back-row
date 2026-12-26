import { useMemo, useRef, useState, type ReactElement } from 'react';
import { player } from '../../audio/player.ts';
import { micProblem, record } from '../../audio/record.ts';
import { LINES } from '../../data/lines.ts';
import { blame } from '../../engine/evaluate.ts';
import { experienced, IN_EARSHOT, NEED_LABEL, wordsCaught } from '../../engine/listeners.ts';
import { NEEDS, type Line, type Need, type Room } from '../../engine/schema.ts';
import { rating } from '../../engine/sti.ts';
import { envelopeOf } from '../../engine/words.ts';
import { pointAt, sceneOf, type Remote } from '../../state/derive.ts';
import { setNeed } from '../../state/room.ts';
import { go } from '../../state/route.ts';
import { toast, useUi } from '../../state/ui.ts';
import type { Results } from '../../worker/protocol.ts';
import { nearestSeat } from '../ear.ts';
import { Count } from '../Count.tsx';
import { Blank, Button, Select } from '../kit.tsx';

/** Share the voiced time between typed words by their length. */
function timeWords(text: string, x: Float32Array, rate: number): Line['words'] {
  const words = text.trim().split(/\s+/).filter(Boolean).slice(0, 40);
  const hop = Math.round(rate * 0.01);
  const e: number[] = [];
  for (let i = 0; i + hop <= x.length; i += hop) {
    let s = 0;
    for (let k = i; k < i + hop; k++) s += x[k] * x[k];
    e.push(s);
  }
  const top = Math.max(...e, 1e-12);
  const voiced = e.map((v, i) => [v, i] as const).filter(([v]) => v > top * 0.004).map(([, i]) => i);
  const total = words.reduce((a, w) => a + w.length + 1, 0);
  let done = 0;
  return words.map((t) => {
    const a = voiced[Math.floor((done / total) * (voiced.length - 1))] ?? 0;
    done += t.length + 1;
    const b = voiced[Math.floor((done / total) * (voiced.length - 1))] ?? e.length;
    return { t, s: a / 100, e: Math.max(a + 5, b) / 100 };
  });
}

/** Keep what this seat hears: as sound, as a picture, as a year. */
function TakeAway(): ReactElement {
  const [busy, setBusy] = useState<'sound' | 'picture' | null>(null);
  const save = async (what: 'sound' | 'picture'): Promise<void> => {
    setBusy(what);
    try {
      const { savePicture, saveSound } = await import('../card.ts');
      await (what === 'sound' ? saveSound() : savePicture());
      toast(what === 'sound' ? 'Sound saved to your downloads' : 'Picture saved to your downloads');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'That did not save', { label: 'Try again', run: () => void save(what) });
    }
    setBusy(null);
  };
  return (
    <section className="stack">
      <h3>Take it to someone who decides</h3>
      <div className="row">
        <Button disabled={busy !== null} onClick={() => void save('sound')}>{busy === 'sound' ? 'Mixing' : 'Save the sound'}</Button>
        <Button disabled={busy !== null} onClick={() => void save('picture')}>{busy === 'picture' ? 'Drawing' : 'Save a picture'}</Button>
        <Button onClick={() => go('year')}>See a year of it</Button>
      </div>
    </section>
  );
}

function OwnLine(): ReactElement {
  const [text, setText] = useState('Turn to page forty and read the second question.');
  const [state, setState] = useState<{ on: boolean; level: number; left: number }>({ on: false, level: 0, left: 5 });
  const [problem, setProblem] = useState<string | null>(null);
  const stop = useRef<AbortController | null>(null);

  const go = async (): Promise<void> => {
    setProblem(null);
    player.stop();
    useUi.setState({ playing: false });
    const ctl = new AbortController();
    stop.current = ctl;
    setState({ on: true, level: 0, left: 5 });
    try {
      const take = await record(5, (level, t) => setState({ on: true, level, left: Math.max(0, 5 - t) }), ctl.signal);
      const peak = take.signal.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
      if (peak < 0.01) throw new Error('Nothing was heard. Speak closer to the microphone.');
      const line: Line = {
        id: `own-${Date.now()}`, text: text.trim() || 'Your recording', lang: 'und', file: null, duration: 5,
        words: timeWords(text.trim() || 'Your recording', take.signal, take.rate),
        envelope: envelopeOf(take.signal, take.rate),
      };
      player.addOwn(line, take.signal, take.rate);
      useUi.setState({ own: line, line });
      toast('Recorded. Press Listen to hear yourself from this seat.');
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) {
        setProblem(err instanceof DOMException ? micProblem(err) : err instanceof Error ? err.message : micProblem(err));
      }
    }
    setState({ on: false, level: 0, left: 5 });
  };

  return (
    <details className="more">
      <summary>Say it yourself</summary>
      <label className="field">
        What you will say
        <textarea rows={2} maxLength={160} value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      {state.on ? (
        <Button onClick={() => stop.current?.abort()}>
          <span className="meter" style={{ ['--level' as string]: Math.min(1, state.level * 2.5) }} />
          <span className="num">{state.left.toFixed(1)} s left</span>, stop
        </Button>
      ) : (
        <Button onClick={() => void go()}>Record five seconds</Button>
      )}
      {problem && <p className="hint bad" role="alert">{problem}</p>}
      <p className="hint">Stays on this device and is gone when you close the page.</p>
    </details>
  );
}

export function SeatPanel({ room, result }: { room: Room; result: Remote<Results['map']> }): ReactElement {
  // Half a decimetre is finer than anyone can place a chair.
  const x = useUi((s) => Math.round(s.ear.x * 20) / 20);
  const y = useUi((s) => Math.round(s.ear.y * 20) / 20);
  const line = useUi((s) => s.line);
  const own = useUi((s) => s.own);
  const view = useUi((s) => s.view);
  const scene = sceneOf(room);
  const index = nearestSeat(room, x, y);
  const seat = scene.seats[index];
  const solved = result.data?.[view === 'before' ? 'before' : 'now'].seats[index];
  const need: Need = (solved?.need ?? room.needs[String(index)]) || 'typical';
  const { p, felt, words, b } = useMemo(() => {
    const pt = pointAt(room, { x, y });
    const f = experienced(pt.sti, need);
    return { p: pt, felt: f, words: wordsCaught(f, room.age), b: blame(sceneOf(room), pt, room.age, need) };
  }, [room, x, y, need]);

  if (!seat) return <Blank title="Nobody to listen yet" text="Add desks under Room, then pick one here." />;

  const caught = Math.round(words * 100);
  const sum = Math.max(1e-6, b.noise + b.echo + b.distance);
  const lost = 100 - caught;
  const parts = [
    { id: 'echo', label: 'Echo', v: (b.echo / sum) * lost, hint: `rings for ${((scene.T[2] + scene.T[3]) / 2).toFixed(1)} s` },
    { id: 'noise', label: 'Noise', v: (b.noise / sum) * lost, hint: `${p.noise.toFixed(0)} dBA here` },
    { id: 'distance', label: 'Distance', v: (b.distance / sum) * lost, hint: `${p.distance.toFixed(1)} m away` },
  ].map((q) => ({ ...q, v: Math.max(0, q.v) })).sort((q, r) => r.v - q.v);
  const good = felt >= IN_EARSHOT;

  return (
    <div className="panel-body">
      <header className="seat-head">
        <h2>{seat.label}</h2>
        <p className="big">
          <Count value={caught} /> of 100 words caught
        </p>
        <p className={good ? 'verdict good' : 'verdict'}>
          {good ? 'In earshot' : 'Out of earshot'}. {rating(felt)} on the standard scale, index <span className="num">{felt.toFixed(2)}</span>.
        </p>
      </header>

      <section aria-label="Where the missing words go">
        <h3>{lost > 0 ? `Where the other ${lost} go` : 'Nothing is lost here'}</h3>
        <ul className="blame">
          {parts.map((q) => (
            <li key={q.id}>
              <span>{q.label}</span>
              <span className="bar"><i style={{ width: `${(q.v / 60) * 100}%` }} /></span>
              <span className="num">{q.v.toFixed(0)}</span>
              <small>{q.hint}</small>
            </li>
          ))}
        </ul>
      </section>

      <Select<Need>
        label="Who sits here" value={need}
        options={NEEDS.map((n) => ({ value: n, label: NEED_LABEL[n] }))}
        onChange={(n) => {
          setNeed(index, n);
          if (room.fixes.includes('reseat')) toast('Seat swap is on, so the plan may move them again.');
        }}
      />

      <section className="stack">
        <Select
          label="What the teacher says" value={line.id}
          options={[...LINES, ...(own ? [own] : [])].map((l) => ({ value: l.id, label: l.text }))}
          onChange={(id) => {
            const next = [...LINES, ...(own ? [own] : [])].find((l) => l.id === id);
            if (next) useUi.setState({ line: next });
          }}
        />
        <OwnLine />
      </section>
      <TakeAway />
    </div>
  );
}
