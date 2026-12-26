import { useMemo, type ReactElement } from 'react';
import { renderSVG } from 'uqr';
import { evaluateRoom } from '../engine/evaluate.ts';
import { FIXES, priceOf, totalPrice } from '../engine/fixes.ts';
import { AGE_LABEL } from '../engine/listeners.ts';
import type { Room } from '../engine/schema.ts';
import { encode } from '../state/codec.ts';
import { useRoom } from '../state/room.ts';
import { go, href } from '../state/route.ts';
import { useUi } from '../state/ui.ts';
import { TopBar } from '../ui/TopBar.tsx';
import { Blank, Button } from '../ui/kit.tsx';
import { MiniPlan } from '../ui/MiniPlan.tsx';
import { money } from '../ui/panels/FixPanel.tsx';
import { seatTone } from '../ui/tone.ts';

function Plan({ room, title }: { room: Room; title: string }): ReactElement {
  const r = useMemo(() => evaluateRoom(room), [room]);
  return (
    <figure>
      <MiniPlan
        room={room} fixed={318} max={300}
        seat={(i) => (
          <span className={`seat${r.seats[i].inEarshot ? ' in' : ''}`} style={{ ['--tone' as string]: `${seatTone(r.seats[i].words, r.seats[i].inEarshot)}%` }}>
            <span className="num">{Math.round(r.seats[i].words * 100)}</span>
          </span>
        )}
      />
      <figcaption><strong>{title}</strong>. <span className="num">{r.reached}</span> of {r.seats.length} seats in earshot, <span className="num">{Math.round(r.words * 100)}</span> of 100 words on average.</figcaption>
    </figure>
  );
}

/** One page for whoever holds the budget. */
export default function Report(): ReactElement {
  const room = useRoom((s) => s.room);
  const { ear, line, own } = useUi();
  const bare = useMemo(() => ({ ...room, fixes: [] }), [room]);
  const before = useMemo(() => evaluateRoom(bare), [bare]);
  const after = useMemo(() => evaluateRoom(room), [room]);
  const link = `${location.href.split('#')[0]}#/?r=${encode({ room, ear, line: line.id === own?.id ? undefined : line.id })}`;

  if (!room.fixes.length || !before.seats.length) {
    return (
      <div className="page">
        <TopBar />
        <main id="main" className="narrow">
          <Blank page title="Nothing to ask for yet" text="Pick at least one change under Fix. This page then turns it into a one-page request you can print.">
            <Button tone="ink" onClick={() => { useUi.setState({ panel: 'fix' }); go(''); }}>Choose changes</Button>
          </Blank>
        </main>
      </div>
    );
  }
  const price = totalPrice(room, room.fixes);
  const worst = before.seats[before.worst];
  const free = room.fixes.filter((f) => priceOf(room, f) === 0);
  const paid = room.fixes.filter((f) => priceOf(room, f) > 0).sort((a, b) => priceOf(room, b) - priceOf(room, a));
  return (
    <div className="page paper">
      <nav className="no-print paper-bar" aria-label="Page">
        <a className="btn btn-plain" href={href('')}>Back to the room</a>
        <Button tone="ink" onClick={() => window.print()}>Print or save as PDF</Button>
      </nav>
      <main id="main">
      <article className="sheet">
        <h1>A request for {room.name}</h1>
        <p className="lede">
          {price > 0 ? <>For <strong className="num">{money(room, price)}</strong>, </> : <>For free, </>}
          the seats where the teacher can be followed without strain go from <strong className="num">{before.reached}</strong> to <strong className="num">{after.reached}</strong> out of {after.seats.length}.
        </p>
        <p>
          Today a student in the hardest seat catches about <span className="num">{Math.round(worst.words * 100)}</span> of every 100 words when nothing in the sentence helps them guess. After these changes the hardest seat gets <span className="num">{Math.round(after.seats[after.worst].words * 100)}</span>. The room now rings for <span className="num">{before.ring.toFixed(1)}</span> seconds after each sound. It would ring for <span className="num">{after.ring.toFixed(1)}</span>. Many national standards ask for about 0.6.
        </p>
        <div className="pair">
          <Plan room={bare} title="Today" />
          <Plan room={room} title="After" />
        </div>
        <div className="cols">
          <section>
            <h2>What to buy</h2>
            {paid.length ? (
              <table>
                <tbody>
                  {paid.map((f) => (
                    <tr key={f}><td><strong>{FIXES[f].label}</strong><br /><small>{FIXES[f].detail(room)}</small></td><td className="num">{money(room, priceOf(room, f))}</td></tr>
                  ))}
                  <tr className="total"><td>Total</td><td className="num">{money(room, price)}</td></tr>
                </tbody>
              </table>
            ) : <p>Nothing. Every change below is free.</p>}
          </section>
          <section>
            <h2>What to do for free</h2>
            {free.length ? <ul>{free.map((f) => <li key={f}><strong>{FIXES[f].label}</strong>. {FIXES[f].detail(room)}.</li>)}</ul> : <p>Nothing on this list is free.</p>}
            <h2>What to watch out for</h2>
            <ul>{room.fixes.map((f) => <li key={f}>{FIXES[f].catch}</li>)}</ul>
          </section>
        </div>
        <div className="base">
          <div className="qr small" dangerouslySetInnerHTML={{ __html: renderSVG(link, { border: 0, ecc: 'L' }) }} />
          <p>
            Scan to open this exact room and hear any seat. The figures are estimates for {AGE_LABEL[room.age].toLowerCase()} from a room acoustics model{room.measured.absorb || room.measured.noise !== null ? ', tuned to measurements in this room' : ' using typical materials'}. Prices are estimates. A class check before and after the work will show whether it did what this page says.
          </p>
        </div>
        <p className="sign">From <i /> Date <i className="short" /></p>
      </article>
      </main>
    </div>
  );
}
