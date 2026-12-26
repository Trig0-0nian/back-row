import { useEffect, useMemo, type ReactElement } from 'react';
import { evaluateRoom, type RoomResult } from '../engine/evaluate.ts';
import { FIXES } from '../engine/fixes.ts';
import type { Option } from '../engine/plan.ts';
import { affordable, schoolCurve } from '../engine/school.ts';
import type { Room } from '../engine/schema.ts';
import { useRoom } from '../state/room.ts';
import { go } from '../state/route.ts';
import { keyOf, school, useSchool, type Entry, type Solved } from '../state/school.ts';
import { toast, useUi } from '../state/ui.ts';
import { Footer } from '../ui/Chrome.tsx';
import { Count } from '../ui/Count.tsx';
import { CloseIcon } from '../ui/icons.tsx';
import { Blank, Button, Skeleton, Trouble } from '../ui/kit.tsx';
import { MiniPlan } from '../ui/MiniPlan.tsx';
import { money } from '../ui/panels/FixPanel.tsx';
import { openRoom } from '../ui/panels/RoomPanel.tsx';
import { seatTone } from '../ui/tone.ts';
import { TopBar } from '../ui/TopBar.tsx';

/** Slider travel. Money grows with its square, like the axis of the curve above it. */
const TRAVEL = 400;
const tidy = (v: number): number => (v < 300 ? Math.round(v / 5) * 5 : v < 2000 ? Math.round(v / 25) * 25 : Math.round(v / 100) * 100);

const seen = new Map<string, RoomResult>();
function resultOf(room: Room, o: Option): RoomResult {
  const key = `${keyOf(room)}:${o.fixes.join()}`;
  let r = seen.get(key);
  if (!r) {
    r = evaluateRoom(room, o.fixes);
    if (seen.size > 400) seen.clear();
    seen.set(key, r);
  }
  return r;
}

function Card({ entry, solved, pick }: { entry: Entry; solved: Solved | undefined; pick: Option | null }): ReactElement {
  const { room } = entry;
  const n = room.rows * room.cols;
  const shown = useMemo(() => (pick ? { room: { ...room, fixes: pick.fixes }, r: resultOf(room, pick) } : null), [room, pick]);
  const today = solved?.status === 'ready' ? solved.plan.today.reached : 0;
  return (
    <li className="school-card">
      <header>
        <h2>{room.name}</h2>
        <Button tone="plain" className="icon" aria-label={`Take ${room.name} off the list`} onClick={() => { const undo = school.remove(entry.id); toast(`${room.name} taken off the list`, { label: 'Undo', run: undo }); }}><CloseIcon /></Button>
      </header>
      {solved?.status === 'error' && <Trouble title="Not worked out" text={solved.error} retry={() => school.solve(true)} />}
      {(!solved || solved.status === 'loading') && <Skeleton rows={6} />}
      {shown && pick && (
        <>
          <MiniPlan
            room={shown.room} max={190}
            seat={(i) => {
              const s = shown.r.seats[i];
              return s ? <span className={`seat${s.inEarshot ? ' in' : ''}`} style={{ ['--tone' as string]: `${seatTone(s.words, s.inEarshot)}%`, ['--wait' as string]: `${(i % 7) * 26}ms` }} /> : null;
            }}
          />
          <p className="school-score"><Count value={pick.reached} className="mid" /> <span>of {n}, was <span className="num">{today}</span></span><strong className="num">{pick.price ? money(room, pick.price) : 'Free'}</strong></p>
          <p className="hint">{pick.fixes.length ? pick.fixes.map((f) => FIXES[f].label).join(', ') : 'Leave it as it is'}</p>
          <Button onClick={() => { openRoom(shown.room); useUi.setState({ panel: 'fix', view: 'now' }); go(''); }}>Open this room</Button>
        </>
      )}
    </li>
  );
}

/** Which room should get the money? All of them are weighed at once. */
export default function School(): ReactElement {
  const { rooms, solved, budget } = useSchool();
  const current = useRoom((s) => s.room);
  useEffect(() => school.solve(), [rooms]);

  const ready = useMemo(() => {
    const list = rooms.map((e) => ({ e, s: solved[keyOf(e.room)] }));
    return list.flatMap(({ e, s }) => (s?.status === 'ready' ? [{ id: e.id, plan: s.plan, seats: e.room.rows * e.room.cols }] : []));
  }, [rooms, solved]);
  const curve = useMemo(() => schoolCurve(ready.map((r) => ({ frontier: r.plan.frontier, seats: r.seats }))), [ready]);
  const split = affordable(curve, budget);
  const picks = new Map(ready.map((r, i) => [r.id, r.plan.frontier[split.picks[i]] ?? r.plan.today]));
  const desks = ready.reduce((a, r) => a + r.seats, 0);
  const today = ready.reduce((a, r) => a + r.plan.today.reached, 0);
  const cur = rooms[0]?.room ?? current;
  const top = Math.max(500, tidy((curve[curve.length - 1]?.price || 1) * 1.04));
  const slide = Math.round(Math.sqrt(Math.min(1, budget / top)) * TRAVEL);
  const [w, h] = [900, 120];
  const x = (p: number): number => Math.sqrt(Math.min(p, top) / top) * w;
  const y = (v: number): number => h - 6 - (v / Math.max(1, desks)) * (h - 12);
  const path = curve.filter((c) => c.price <= top).map((c, i) => (i ? `H${x(c.price).toFixed(1)}V${y(c.reached).toFixed(1)}` : `M0 ${y(c.reached)}`)).join('');

  return (
    <div className="page">
      <TopBar><Button className="wide" onClick={() => window.print()}>Print</Button></TopBar>
      <main id="main" className="school">
        <section className="school-head">
          <h1>One budget, every room.</h1>
          <p className="lede">Slide the money. The app splits it between rooms so that the most students in the whole school can hear.</p>
          {rooms.length > 0 && (
            <>
              <div className="school-total">
                <p><Count value={split.reached} className="mega" /> <span>of {desks} students in earshot. Today it is <span className="num">{today}</span>.</span></p>
                <p><span className="mega num">{money(cur, split.price)}</span> <span>{split.reached > today && split.price > 0 ? <>spent, about <span className="num">{money(cur, Math.max(1, split.price / (split.reached - today)))}</span> for each student who can now hear</> : 'spent'}</span></p>
              </div>
              <div className="school-slide">
                <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
                  <rect x="0" y="0" width={x(budget)} height={h} className="reach" />
                  <path d={`${path}H${w}V${h}H0Z`} className="hill" />
                  <path d={`${path}H${w}`} className="step" vectorEffect="non-scaling-stroke" />
                  <line x1={x(budget)} x2={x(budget)} y1="0" y2={h} className="mast" vectorEffect="non-scaling-stroke" />
                </svg>
                <input
                  type="range" min={0} max={TRAVEL} value={slide} aria-label="Budget for the whole school" aria-valuetext={money(cur, budget)}
                  style={{ ['--share' as string]: `${(slide / TRAVEL) * 100}%` }}
                  onChange={(e) => useSchool.setState({ budget: tidy((Number(e.target.value) / TRAVEL) ** 2 * top) })}
                />
                <p className="hint">Up to <strong className="num">{money(cur, budget)}</strong>. Weighed <span className="num">{ready.reduce((a, r) => a + r.plan.tried, 0).toLocaleString('en')}</span> ways to change <span className="num">{ready.length}</span> rooms.</p>
              </div>
            </>
          )}
        </section>
        {rooms.length === 0 ? (
          <div className="narrow"><Blank title="No rooms yet" text="Add the room you are working on, then the next one."><Button tone="ink" onClick={() => school.add(current)}>Add {current.name}</Button></Blank></div>
        ) : (
          <ul className="school-grid">
            {rooms.map((e) => <Card key={e.id} entry={e} solved={solved[keyOf(e.room)]} pick={picks.get(e.id) ?? null} />)}
            <li className="school-card add">
              <h2>Another room</h2>
              <p>Set it up on the Room page, then come back and add it.</p>
              <Button tone="ink" onClick={() => toast(school.add(current) ? `${current.name} is on the list` : 'Forty rooms is the limit')}>Add {current.name}</Button>
              <Button onClick={() => { useUi.setState({ panel: 'room' }); go(''); }}>Set up a room</Button>
            </li>
          </ul>
        )}
      </main>
      <Footer />
    </div>
  );
}
