import { useMemo, type ReactElement } from 'react';
import { makeItems, parseSets, RHYMES } from '../engine/check.ts';
import { useHost } from '../live/host.ts';
import { href, useRoute } from '../state/route.ts';
import { useRoom } from '../state/room.ts';
import { Button } from '../ui/kit.tsx';

/** Four answer slips to a page. */
export default function Sheet(): ReactElement {
  const { query } = useRoute();
  const custom = useHost((s) => s.custom);
  const room = useRoom((s) => s.room);
  const seed = Math.max(1, Math.min(9999, Number(query.get('seed')) || 1));
  const items = useMemo(() => {
    const sets = parseSets(custom);
    return makeItems(seed, 12, sets.length >= 4 ? sets : RHYMES);
  }, [seed, custom]);
  return (
    <div className="page paper">
      <nav className="no-print paper-bar" aria-label="Page">
        <a className="btn btn-plain" href={href('check')}>Back to the check</a>
        <Button tone="ink" onClick={() => window.print()}>Print</Button>
      </nav>
      <main className="slips">
        <h1 className="sr">Answer sheets for {room.name}</h1>
        {[0, 1, 2, 3].map((k) => (
          <section key={k} className="slip" aria-hidden={k > 0}>
            <h2>What did you hear?</h2>
            <p>{room.name}. Row ____ Seat ____</p>
            <ol>
              {items.map((it, i) => (
                <li key={i}>{it.options.map((o) => <span key={o}>{o}</span>)}</li>
              ))}
            </ol>
            <p className="hint">Circle one word in every line. Not sure? Guess.</p>
          </section>
        ))}
      </main>
    </div>
  );
}
