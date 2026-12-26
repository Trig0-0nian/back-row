import { useMemo, useState, type ReactElement } from 'react';
import { FIX_LIST, FIXES, priceOf, totalPrice } from '../../engine/fixes.ts';
import { within, type Option, type Plan } from '../../engine/plan.ts';
import type { FixId, Room } from '../../engine/schema.ts';
import { usePlan, type Remote } from '../../state/derive.ts';
import { toggleFix, useRoom } from '../../state/room.ts';
import { toast, useUi } from '../../state/ui.ts';
import { go } from '../../state/route.ts';
import type { Results } from '../../worker/protocol.ts';
import { Count } from '../Count.tsx';
import { Blank, Button, Skeleton, Trouble } from '../kit.tsx';

const STEPS = [0, 25, 50, 75, 100, 150, 200, 250, 300, 400, 500, 750, 1000, 1500, 2000, 3000, 5000, 8000];

export const money = (room: Pick<Room, 'currency'>, v: number): string =>
  v === 0 ? 'Free' : `${room.currency}${room.currency.length > 1 ? ' ' : ''}${Math.round(v).toLocaleString('en')}`;

/** Price against mean words caught. Each step is the cheapest way to get there. */
function Frontier({ plan, room, budget, onPick }: { plan: Plan; room: Room; budget: number; onPick: (o: Option) => void }): ReactElement {
  const [over, setOver] = useState<Option | null>(null);
  const w = 316;
  const h = 128;
  const pad = { l: 26, r: 8, t: 10, b: 20 };
  const top = Math.max(...plan.frontier.map((o) => o.price), 100);
  const lo = Math.floor(plan.today.words * 20) * 5;
  const hi = Math.min(100, Math.ceil(Math.max(...plan.frontier.map((o) => o.words)) * 20) * 5);
  const x = (p: number): number => pad.l + Math.sqrt(p / top) * (w - pad.l - pad.r);
  const y = (v: number): number => h - pad.b - ((v * 100 - lo) / Math.max(1, hi - lo)) * (h - pad.t - pad.b);
  const path = plan.frontier.map((o, i) => (i ? `H${x(o.price).toFixed(1)}V${y(o.words).toFixed(1)}` : `M${x(o.price)} ${y(o.words)}`)).join('') + `H${w - pad.r}`;
  const pick = within(plan, budget);
  const show = over ?? pick;
  const ticks = [0, 100, 500, 1000, 2000, 4000, 8000].filter((t) => t <= top);
  return (
    <figure className="frontier">
      <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`Words caught against price. ${plan.frontier.length} steps, from ${Math.round(plan.today.words * 100)} today to ${hi}.`}>
        {[lo, hi].map((v) => (
          <g key={v}>
            <line x1={pad.l} x2={w - pad.r} y1={y(v / 100)} y2={y(v / 100)} className="grid" />
            <text x={pad.l - 6} y={y(v / 100) + 4} textAnchor="end">{v}</text>
          </g>
        ))}
        {ticks.map((t) => (
          <text key={t} x={x(t)} y={h - 5} textAnchor={t === 0 ? 'start' : 'middle'}>{t === 0 ? '0' : t >= 1000 ? `${t / 1000}k` : t}</text>
        ))}
        <rect x={pad.l} y={pad.t - 4} width={Math.max(0, x(Math.min(budget, top)) - pad.l)} height={h - pad.t - pad.b + 4} className="reach" />
        <path d={path} className="step" />
        {plan.frontier.map((o) => (
          <circle
            key={o.fixes.join()} cx={x(o.price)} cy={y(o.words)} r={o === show ? 5 : 3.2} className={o === show ? 'dot on' : 'dot'}
            onPointerEnter={() => setOver(o)} onPointerLeave={() => setOver(null)} onClick={() => onPick(o)}
          />
        ))}
      </svg>
      <figcaption>
        <span className="num">{money(room, show.price)}</span> gets <span className="num">{Math.round(show.words * 100)}</span> of 100 words and <span className="num">{show.reached}</span> seats in earshot
      </figcaption>
    </figure>
  );
}

function PriceInput({ room, id }: { room: Room; id: FixId }): ReactElement {
  const edit = useRoom((s) => s.edit);
  const value = priceOf(room, id);
  return (
    <span className="price">
      <span aria-hidden="true">{room.currency}</span>
      <input
        type="number" className="num" min={0} max={1000000} inputMode="numeric" key={value} defaultValue={value}
        aria-label={`Price of ${FIXES[id].label}`}
        onBlur={(e) => {
          const v = Number(e.target.value);
          if (Number.isFinite(v) && v >= 0 && v !== value) edit((r) => ({ prices: { ...r.prices, [id]: v } }));
        }}
      />
    </span>
  );
}

export function FixPanel({ room, result }: { room: Room; result: Remote<Results['map']> }): ReactElement {
  const plan = usePlan(useRoom((s) => s.room), true);
  const full = useRoom((s) => s.room);
  const edit = useRoom((s) => s.edit);
  const budget = useUi((s) => s.budget);
  const n = full.rows * full.cols;
  const pick = useMemo(() => (plan.data ? within(plan.data, budget) : null), [plan.data, budget]);
  const same = pick && pick.fixes.length === full.fixes.length && pick.fixes.every((f) => full.fixes.includes(f));
  const at = STEPS.findIndex((s) => s >= budget);

  if (n === 0) return <Blank title="No desks, nothing to fix" text="Add some desks under Room first." />;

  const apply = (o: Option): void => {
    const before = full.fixes;
    edit({ fixes: o.fixes });
    useUi.setState({ view: 'now' });
    toast(`${o.fixes.length} ${o.fixes.length === 1 ? 'change' : 'changes'} applied to the room`, { label: 'Undo', run: () => edit({ fixes: before }) });
  };

  return (
    <div className="panel-body">
      <section className="stack">
        <h2>The best use of a small budget</h2>
        <div className="budget">
          <label htmlFor="budget">You can spend</label>
          <span className="price large">
            <input className="cur" aria-label="Currency" maxLength={4} key={full.currency} defaultValue={full.currency} onBlur={(e) => e.target.value.trim() && edit({ currency: e.target.value })} />
            <output htmlFor="budget" className="num">{budget.toLocaleString('en')}</output>
          </span>
          <input
            id="budget" type="range" min={0} max={STEPS.length - 1} value={at < 0 ? STEPS.length - 1 : at}
            aria-valuetext={money(full, budget)} style={{ ['--share' as string]: `${((at < 0 ? STEPS.length - 1 : at) / (STEPS.length - 1)) * 100}%` }}
            onChange={(e) => useUi.setState({ budget: STEPS[Number(e.target.value)] })}
          />
        </div>

        {plan.status === 'error' && <Trouble title="The search stopped" text={plan.error} retry={plan.retry} />}
        {plan.status === 'loading' && !plan.data && <Skeleton rows={4} />}
        {plan.data && pick && (
          <div className={plan.status === 'loading' ? 'plan-card busy' : 'plan-card'} aria-busy={plan.status === 'loading'}>
            <p className="swap">
              <span className="num was">{plan.data.today.reached}</span>
              <Count value={pick.reached} />
              <span>of {n} seats in earshot</span>
            </p>
            {pick.fixes.length === 0 ? (
              <p className="hint">Nothing at this price beats the room as it is.</p>
            ) : (
              <ul className="shopping">
                {pick.fixes.map((id) => (
                  <li key={id}>
                    <span>{FIXES[id].label}</span>
                    <span className="num">{money(full, priceOf(full, id))}</span>
                  </li>
                ))}
                <li className="total">
                  <span>Total</span>
                  <span className="num">{money(full, pick.price)}</span>
                </li>
              </ul>
            )}
            <div className="row">
              <Button tone="ink" disabled={!!same} onClick={() => apply(pick)}>{same ? 'Applied' : 'Apply to the room'}</Button>
              <Button disabled={full.fixes.length === 0} onClick={() => go('report')}>Print the request</Button>
            </div>
            <Frontier plan={plan.data} room={full} budget={budget} onPick={apply} />
            <p className="hint">
              Best of all <span className="num">{plan.data.tried.toLocaleString('en')}</span> combinations. Prices are starting estimates. Type in your local ones below.
            </p>
          </div>
        )}
      </section>

      <section>
        <h2>One by one</h2>
        <ul className="fixes">
          {FIX_LIST.map((f) => {
            const why = f.blocked(full);
            const on = full.fixes.includes(f.id);
            const solo = plan.data?.alone[f.id];
            const gain = solo && plan.data ? (solo.words - plan.data.today.words) * 100 : null;
            return (
              <li key={f.id} className={why && !on ? 'off' : ''}>
                <label className="switch">
                  <input type="checkbox" role="switch" checked={on} disabled={!!why && !on} onChange={() => { toggleFix(f.id); useUi.setState({ view: 'now' }); }} />
                  <span>
                    <strong>{f.label}</strong>
                    <small>{why && !on ? why : f.detail(full)}</small>
                  </span>
                </label>
                {f.price(full) > 0 && !why ? <PriceInput room={full} id={f.id} /> : <span className="price free">{why ? '' : 'Free'}</span>}
                <span className="gain num" title="Words gained per 100 when done alone">
                  {gain === null || why ? '' : `${gain >= 0.05 ? '+' : ''}${gain.toFixed(1)}`}
                </span>
                {on && <p className="catch">{f.catch}</p>}
              </li>
            );
          })}
        </ul>
        {full.fixes.length > 0 && (
          <p className="tally">
            In the room now: <span className="num">{money(full, totalPrice(full, full.fixes))}</span>, <span className="num">{result.data?.now.reached ?? 0}</span> of {n} in earshot.{' '}
            <button type="button" className="link" onClick={() => edit({ fixes: [] })}>Clear all</button>
          </p>
        )}
        <p className="tally">
          More free help: <button type="button" className="link" onClick={() => go('rota')}>rotate the seats fairly</button>, or <button type="button" className="link" onClick={() => go('school')}>split one budget over the whole school</button>.
        </p>
        {room.fixes.length !== full.fixes.length && <p className="hint">The plan is showing the room as it is today.</p>}
      </section>
    </div>
  );
}
