import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { player } from '../audio/player.ts';
import sprite from '../data/rhymes.json';
import { RHYMES, unguess } from '../engine/check.ts';
import { listen } from '../engine/evaluate.ts';
import { AGE_LABEL, experienced, NEED_LABEL, wordsCaught } from '../engine/listeners.ts';
import { within } from '../engine/plan.ts';
import { rng, shuffled } from '../engine/rng.ts';
import { buildScene, type Scene } from '../engine/scene.ts';
import type { Room } from '../engine/schema.ts';
import { useRoom } from '../state/room.ts';
import { go } from '../state/route.ts';
import { toast, useUi } from '../state/ui.ts';
import { engine } from '../worker/client.ts';
import { Footer } from '../ui/Chrome.tsx';
import { Count } from '../ui/Count.tsx';
import { landmark } from '../ui/ear.ts';
import { Button, Trouble } from '../ui/kit.tsx';
import { TopBar } from '../ui/TopBar.tsx';

type Place = 'front' | 'back' | 'fixed';
interface Spot {
  room: Room;
  scene: Scene;
  seat: number;
}
interface Trial {
  place: Place;
  options: string[];
  said: string;
  heard: string | null;
}
type Phase = { kind: 'intro' } | { kind: 'loading' } | { kind: 'fail'; text: string } | { kind: 'run'; at: number; ask: boolean } | { kind: 'done' };

const EACH = 6;
const TITLE: Record<Place, string> = { front: 'Front row', back: 'Back row', fixed: 'Back row, after the changes' };
const WORDS = sprite as unknown as Record<string, [number, number]>;

function makeTrials(seed: number): Trial[] {
  const next = rng(seed);
  const sets = shuffled(RHYMES, next).slice(0, EACH * 3);
  const places = shuffled(sets.map((_, i): Place => (['front', 'back', 'fixed'] as const)[i % 3]), next);
  return sets.map((s, i) => {
    const words = s.split(' ');
    return { place: places[i], options: shuffled(words, next), said: words[Math.floor(next() * words.length)], heard: null };
  });
}

/**
 * Eighteen words from three hidden places in random order. Nobody can guess
 * which seat they are in, which is the point: the room does the talking.
 */
export default function Test(): ReactElement {
  const room = useRoom((s) => s.room);
  const [phase, setPhase] = useState<Phase>({ kind: 'intro' });
  const [trials, setTrials] = useState<Trial[]>([]);
  const [spots, setSpots] = useState<Record<Place, Spot> | null>(null);
  const [cost, setCost] = useState<{ price: number; n: number } | null>(null);
  const sheet = useRef<AudioBuffer | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      player.stop();
    };
  }, []);

  const say = useCallback(async (list: Trial[], at: number, s: Record<Place, Spot>) => {
    const t = list[at];
    const spot = s[t.place];
    const q = spot.scene.seats[spot.seat];
    setPhase({ kind: 'run', at, ask: false });
    try {
      const [from, length] = WORDS[t.said];
      const done = player.once(sheet.current!, from, length, { room: spot.room, x: q.x, y: q.y, noise: listen(spot.scene, q.x, q.y).noiseE });
      // The choices appear as the voice stops, while the room still rings.
      await Promise.race([done, new Promise((ok) => setTimeout(ok, (length + 0.62) * 1000))]);
      if (alive.current) setPhase({ kind: 'run', at, ask: true });
    } catch (e) {
      if (alive.current) setPhase({ kind: 'fail', text: e instanceof Error ? e.message : 'The sound did not start.' });
    }
  }, []);

  const start = async (): Promise<void> => {
    if (room.rows * room.cols === 0) {
      setPhase({ kind: 'fail', text: 'This room has no desks. Add some, or pick a sample room, and come back.' });
      return;
    }
    setPhase({ kind: 'loading' });
    try {
      const bare: Room = { ...room, fixes: [] };
      const [buf, plan] = await Promise.all([player.sheet('rhymes', 'rhymes.mp3'), engine.plan(bare)]);
      sheet.current = buf;
      const picked = within(plan, 200);
      const fixes = room.fixes.length ? room.fixes : picked.fixes;
      setCost({ price: room.fixes.length ? -1 : picked.price, n: fixes.length });
      const place = (r: Room, which: 'front' | 'back'): Spot => {
        const scene = buildScene(r);
        return { room: r, scene, seat: landmark(which, scene) };
      };
      const s = { front: place(bare, 'front'), back: place(bare, 'back'), fixed: place({ ...room, fixes }, 'back') };
      const list = makeTrials(1 + Math.floor(Math.random() * 99999));
      if (!alive.current) return;
      setSpots(s);
      setTrials(list);
      void say(list, 0, s);
    } catch (e) {
      setPhase({ kind: 'fail', text: e instanceof Error ? e.message : 'The recordings did not load.' });
    }
  };

  const answer = useCallback((word: string) => {
    if (phase.kind !== 'run' || !phase.ask || !spots) return;
    const list = trials.map((t, i) => (i === phase.at ? { ...t, heard: word } : t));
    setTrials(list);
    if (phase.at + 1 < list.length) {
      setPhase({ kind: 'run', at: phase.at, ask: false });
      setTimeout(() => alive.current && void say(list, phase.at + 1, spots), 420);
    } else {
      player.stop();
      setPhase({ kind: 'done' });
    }
  }, [phase, trials, spots, say]);

  useEffect(() => {
    const on = (e: KeyboardEvent): void => {
      if (phase.kind === 'run' && phase.ask && /^[1-6]$/.test(e.key)) {
        const w = trials[phase.at]?.options[Number(e.key) - 1];
        if (w) answer(w);
      }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [phase, trials, answer]);

  const score = useMemo(() => {
    const k = (p: Place): number => trials.filter((t) => t.place === p && t.heard === t.said).length;
    return { front: k('front'), back: k('back'), fixed: k('fixed') };
  }, [trials]);

  const others = useMemo(() => {
    if (!spots) return [];
    const at = (s: Spot): number => {
      const q = s.scene.seats[s.seat];
      return listen(s.scene, q.x, q.y).sti;
    };
    const now = at(spots.back);
    const then = at(spots.fixed);
    return ([
      ['12 and up, first language', 'teen', 'typical'], [`${AGE_LABEL.middle}, first language`, 'middle', 'typical'],
      [`${AGE_LABEL.early}, first language`, 'early', 'typical'], [`12 and up, ${NEED_LABEL.learning.toLowerCase()}`, 'teen', 'learning'], [`${AGE_LABEL.middle}, ${NEED_LABEL.hoh.toLowerCase()}`, 'middle', 'hoh'],
    ] as const).map(([label, age, need]) => ({ label, now: wordsCaught(experienced(now, need), age), then: wordsCaught(experienced(then, need), age) }));
  }, [spots]);

  const t = phase.kind === 'run' ? trials[phase.at] : null;
  return (
    <div className="page">
      <TopBar />
      <main className={`test ${phase.kind}`} id="main">
        {phase.kind === 'intro' && (
          <section className="hero">
            <h1>Could you pass from the back row?</h1>
            <p className="lede">Eighteen short words. Some reach you at the front of {room.name}, some at the back, some after the changes. You will not be told which. Tap the word you hear.</p>
            <div className="row">
              <button type="button" className="play" onClick={() => void start()}><span>Start the test</span></button>
              <Button onClick={() => go('')}>Change the room first</Button>
            </div>
            <p className="hint">About two minutes. Use headphones, at the volume you would like a teacher to have.</p>
          </section>
        )}
        {phase.kind === 'loading' && <section className="hero"><h1>Taking your seat</h1><p className="lede" role="status">Loading the voice and working out the room.</p><div className="skeleton"><span style={{ width: '70%' }} /><span style={{ width: '44%' }} /></div></section>}
        {phase.kind === 'fail' && <section className="hero"><h1 className="sr">Listening test</h1><Trouble title="The test could not start" text={phase.text} retry={() => setPhase({ kind: 'intro' })} label="Go back" /></section>}
        {phase.kind === 'run' && t && (
          <section className="hero" aria-live="polite">
            <h1 className="sr">Word {phase.at + 1} of {trials.length}</h1>
            <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={trials.length} aria-valuenow={phase.at + 1} aria-label="Words heard">
              {trials.map((_, i) => <i key={i} className={i < phase.at ? 'past' : i === phase.at ? 'at' : ''} />)}
            </div>
            <p className={`listen${phase.ask || t.heard ? ' over' : ''}`}><i /><i /><i /><i /><i /></p>
            <div className={`choices six${phase.ask ? '' : ' wait'}`}>
              {t.options.map((o, i) => (
                <button key={o} type="button" disabled={!phase.ask} className={t.heard === o ? 'on sure' : ''} onClick={() => answer(o)}><kbd>{i + 1}</kbd>{o}</button>
              ))}
            </div>
            <p className="hint">{phase.ask ? 'Not sure? Guess.' : t.heard ? 'Next one' : 'Listen'}</p>
          </section>
        )}
        {phase.kind === 'done' && (
          <section className="results">
            <h1>Here is where you were sitting.</h1>
            <ul className="places">
              {(['front', 'back', 'fixed'] as const).map((p, k) => (
                <li key={p} style={{ animationDelay: `${k * 160}ms` }}>
                  <h2>{TITLE[p]}</h2>
                  <p className="big"><Count value={score[p]} /> of {EACH} right</p>
                  <ol>
                    {trials.filter((x) => x.place === p).map((x, i) => (
                      <li key={i} className={x.heard === x.said ? 'hit' : 'miss'}>
                        <strong>{x.said}</strong>
                        {x.heard !== x.said && <span>you heard {x.heard}</span>}
                      </li>
                    ))}
                  </ol>
                </li>
              ))}
            </ul>
            <div className="others">
              <h2>{score.back >= EACH - 1 ? 'You coped. Now try it as someone else.' : 'Now try it as someone else.'}</h2>
              <p>You have headphones, one voice to follow and probably years of practice. In that same back seat, the model expects this many of 100 single words:</p>
              <table>
                <thead><tr><th scope="col">Student</th><th scope="col">Today</th><th scope="col">After</th><th scope="col"><span className="sr">Compared</span></th></tr></thead>
                <tbody>
                  {others.map((o) => (
                    <tr key={o.label}>
                      <th scope="row">{o.label}</th>
                      <td className="num">{Math.round(o.now * 100)}</td>
                      <td className="num">{Math.round(o.then * 100)}</td>
                      <td className="gauge"><i style={{ left: `${o.now * 100}%`, width: `${Math.max(0, o.then - o.now) * 100}%` }} /><b style={{ width: `${o.now * 100}%` }} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="hint">
                {cost && cost.price >= 0 ? `The changes are the best ${cost.n} for ${room.currency}${cost.price}. ` : 'The changes are the ones you chose. '}
                Six words a seat is a taste, not a measurement. Luck alone gets one of them right, so {score.back} of 6 is about {Math.round(unguess(score.back / EACH, 1 / 6) * 100)} of 100 really heard.
              </p>
            </div>
            <div className="row">
              <Button tone="ink" onClick={() => void start()}>Take it again</Button>
              <Button onClick={() => { useUi.setState({ panel: 'fix' }); go(''); }}>See the changes</Button>
              <Button onClick={() => { const text = `I heard ${score.front} of 6 words from the front row, ${score.back} from the back and ${score.fixed} after the room was fixed.`; void navigator.clipboard?.writeText(`${text} ${location.href.split('#')[0]}#/test`).then(() => toast('Result copied'), () => toast(text)); }}>Copy my result</Button>
            </div>
          </section>
        )}
      </main>
      <Footer />
    </div>
  );
}
