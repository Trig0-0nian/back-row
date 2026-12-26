import { useEffect, useMemo, useState, type ReactElement } from 'react';
import { renderSVG } from 'uqr';
import { blend, fitNoise, unguess, wilson, type Tally } from '../engine/check.ts';
import { evaluateRoom } from '../engine/evaluate.ts';
import { buildScene } from '../engine/scene.ts';
import type { Room } from '../engine/schema.ts';
import { hostActions, tallies, useHost, type Way } from '../live/host.ts';
import { useRoom } from '../state/room.ts';
import { go, href } from '../state/route.ts';
import { toast } from '../state/ui.ts';
import { Footer } from '../ui/Chrome.tsx';
import { TopBar } from '../ui/TopBar.tsx';
import { Blank, Button, Segmented, Trouble } from '../ui/kit.tsx';
import { MiniPlan } from '../ui/MiniPlan.tsx';
import { seatTone } from '../ui/tone.ts';

const signed = (v: number): string => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)}`;

const joinUrl = (code: string): string => `${location.href.split('#')[0]}${href('join', `c=${code}`)}`;

function Scatter({ rows, g }: { rows: Array<{ seat: number; model: number; t: Tally }>; g: number }): ReactElement {
  const s = 300;
  const at = (v: number): number => 48 + v * (s - 58);
  const up = (v: number): number => s - 42 - v * (s - 52);
  return (
    <svg viewBox={`0 0 ${s} ${s}`} className="scatter" role="img" aria-label="Predicted against measured, one dot per seat">
      <line x1={at(0)} y1={up(0)} x2={at(1)} y2={up(1)} className="grid diag" />
      {[0, 0.5, 1].map((v) => (
        <g key={v}>
          <line x1={at(0)} x2={at(1)} y1={up(v)} y2={up(v)} className="grid" />
          <text x={at(v)} y={s - 25} textAnchor="middle">{v * 100}</text>
          <text x="42" y={up(v) + 4} textAnchor="end">{v * 100}</text>
        </g>
      ))}
      {rows.map((r) => {
        const [lo, hi] = wilson(r.t);
        return (
          <g key={r.seat}>
            <line x1={at(r.model)} x2={at(r.model)} y1={up(unguess(lo, g))} y2={up(unguess(hi, g))} className="whisker" />
            <circle cx={at(r.model)} cy={up(unguess(r.t.k / r.t.n, g))} r="4" className="mark-dot" />
          </g>
        );
      })}
      <text x={at(0.5)} y={s - 5} textAnchor="middle">Predicted</text>
      <text transform={`translate(11 ${up(0.5)}) rotate(-90)`} textAnchor="middle">Measured</text>
    </svg>
  );
}

function ScoreEntry({ seat, label, max, value, onDone }: { seat: number; label: string; max: number; value: number | undefined; onDone: () => void }): ReactElement {
  return (
    <div className="score-entry" role="dialog" aria-label={`Score for ${label}`}>
      <strong>{label}</strong>
      <span>Right answers</span>
      <div className="keys">
        {Array.from({ length: max + 1 }, (_, k) => (
          <button key={k} type="button" className={`num${value === k ? ' on' : ''}`} autoFocus={k === max} onClick={() => { hostActions.score(seat, k); onDone(); }}>{k}</button>
        ))}
      </div>
      <Button tone="plain" onClick={() => { hostActions.score(seat, null); onDone(); }}>Absent</Button>
    </div>
  );
}

export default function Check(): ReactElement {
  const stored = useRoom((s) => s.room);
  const edit = useRoom((s) => s.edit);
  // The check is about the room as it stands, so planned fixes stay out of it.
  const room: Room = useMemo(() => ({ ...stored, fixes: [] }), [stored]);
  const s = useHost();
  const [entry, setEntry] = useState<number | null>(null);
  const [custom, setCustom] = useState(s.custom);
  const model = useMemo(() => evaluateRoom(room).seats, [room]);
  const n = model.length;

  // One session per visit; tuning the model afterwards must not restart it.
  useEffect(() => {
    if (n) hostActions.open(room);
    return hostActions.close;
  }, []);

  const got = useMemo(() => tallies(s), [s]);
  const g = useMemo(() => s.items.reduce((a, it) => a + 1 / it.options.length, 0) / Math.max(1, s.items.length), [s.items]);
  const fit = useMemo(() => (s.phase === 'done' ? fitNoise(room, got, g) : null), [s.phase, room, got, g]);
  const here = Object.keys(s.holders).length;
  const inThisWord = Object.values(s.answers).filter((a) => a[s.index] !== undefined).length;
  const item = s.items[s.index];
  const url = joinUrl(s.code);

  if (n === 0) {
    return (
      <div className="page check">
        <TopBar />
        <main id="main" className="narrow"><Blank page title="This room has no desks" text="A class check needs seats to fill."><Button tone="ink" onClick={() => go('')}>Go back and add some</Button></Blank></main>
      </div>
    );
  }

  return (
    <div className="page check">
      <TopBar name={<span className="room-name">{room.name}</span>} />
      <main id="main" className="check-grid">
        <section className="check-main" aria-live="polite">
          {s.phase === 'lobby' && (
            <>
              <h1>Ask the class what they hear.</h1>
              <p className="lede">Read twelve words aloud from the board. Everyone marks the word they heard. The map on the right becomes real.</p>
              <Segmented<Way>
                label="How the class answers" value={s.way}
                options={[{ value: 'phones', label: 'Phones' }, { value: 'paper', label: 'Paper' }, { value: 'rehearsal', label: 'Rehearsal' }]}
                onChange={(w) => hostActions.way(w)}
              />
              {s.way === 'phones' && (
                <div className="join">
                  <div className="qr" dangerouslySetInnerHTML={{ __html: renderSVG(url, { border: 0 }) }} />
                  <div className="join-text">
                    <p>Scan, or open the link and type</p>
                    <p className="code num">{s.code}</p>
                    <button type="button" className="link" onClick={() => void navigator.clipboard?.writeText(url).then(() => toast('Join link copied'), () => toast('Copy it from the address on the QR code'))}>Copy the join link</button>
                    {s.link === 'connecting' && <p className="hint" role="status">Opening the room for phones</p>}
                    {s.link === 'online' && <p className="hint good"><span className="num">{here}</span> of {n} seated. Names are never asked for.</p>}
                  </div>
                  {s.link === 'offline' && (
                    <Trouble title="Phones cannot join right now" text="This device is offline or the connection service is blocked here. Use paper instead, or open the join link in another tab of this browser." retry={hostActions.retry} />
                  )}
                </div>
              )}
              {s.way === 'paper' && <p>Print the answer sheets, read the words, then tap each seat to type in its score.</p>}
              {s.way === 'rehearsal' && <p>A made-up class answers, about 5 dB noisier than the model expects. Good for trying this before the lesson.</p>}
              <div className="row">
                {s.way === 'rehearsal' ? (
                  <Button tone="ink" onClick={() => hostActions.rehearse(room)}>Run the rehearsal</Button>
                ) : (
                  <Button tone="ink" onClick={hostActions.start}>Start reading</Button>
                )}
                {s.way === 'paper' && <Button onClick={() => go('sheet', `seed=${s.seed}`)}>Print answer sheets</Button>}
              </div>
              <details className="more">
                <summary>Use your own words, in any language</summary>
                <label className="field">
                  One set per line, two to six words that sound alike. At least four lines.
                  <textarea rows={5} value={custom} onChange={(e) => setCustom(e.target.value)} placeholder={'casa masa pasa taza\npero perro berro cerro'} />
                </label>
                <Button onClick={() => { const k = hostActions.words(custom); toast(k >= 4 ? `Using your ${k} sets` : custom.trim() ? `Found ${k} usable sets. Four are needed, so the English ones stay.` : 'Using the English sets'); }}>Use these words</Button>
              </details>
            </>
          )}

          {s.phase === 'word' && item && (
            <>
              <p className="lede">Read this aloud, in your normal voice.</p>
              <p className="say">Mark the word <strong>{item.options[item.answer]}</strong>.</p>
              <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={s.items.length} aria-valuenow={s.index + 1} aria-label="Words read">
                {s.items.map((_, i) => <i key={i} className={i < s.index ? 'past' : i === s.index ? 'at' : ''} />)}
              </div>
              <p className="hint">
                Word <span className="num">{s.index + 1}</span> of <span className="num">{s.items.length}</span>
                {s.way === 'phones' && <>. <span className="num">{inThisWord}</span> of <span className="num">{here}</span> answered</>}
              </p>
              <div className="row">
                <Button tone="ink" onClick={hostActions.next}>{s.index + 1 < s.items.length ? 'Next word' : 'Finish'}</Button>
                <Button onClick={hostActions.finish}>Stop here</Button>
              </div>
              {s.way === 'phones' && here === 0 && <p className="hint">Nobody has joined yet. The words will still count for anyone who joins late.</p>}
            </>
          )}

          {s.phase === 'done' && (
            <>
              {fit ? (
                <>
                  <h1><span className="num">{Math.round(fit.measured * 100)}</span> of 100 words got through.</h1>
                  <p className="lede">
                    The model said <span className="num">{Math.round(fit.before * 100)}</span>. The class scored between <span className="num">{Math.round(fit.range[0] * 100)}</span> and <span className="num">{Math.round(fit.range[1] * 100)}</span>, with <span className="num">{got.size}</span> of {n} seats answering{s.way === 'rehearsal' ? ' in this rehearsal' : ''}.
                  </p>
                  <Scatter rows={[...got].filter(([seat]) => model[seat]).map(([seat, t]) => ({ seat, model: model[seat].words, t }))} g={g} />
                  {Math.abs(fit.offset) >= 0.5 ? (
                    <p>
                      The answers fit best if the room is <strong><span className="num">{Math.abs(fit.offset).toFixed(1)}</span> dB {fit.offset > 0 ? 'noisier' : 'quieter'}</strong> than the model assumed. Anything from <span className="num">{signed(fit.offsetRange[0])}</span> to <span className="num">{signed(fit.offsetRange[1])}</span> dB would also fit.
                    </p>
                  ) : (
                    <p>The model already matches what the class heard.</p>
                  )}
                  <div className="row">
                    {Math.abs(fit.offset) >= 0.5 && s.way !== 'rehearsal' && (
                      <Button
                        tone="ink"
                        onClick={() => {
                          const before = stored.measured;
                          edit((r) => ({ measured: { ...r.measured, noise: Math.max(-40, Math.min(40, (r.measured.noise ?? 0) + fit.offset)) } }));
                          toast('The model now agrees with your class', { label: 'Undo', run: () => edit({ measured: before }) });
                          go('');
                        }}
                      >
                        Tune the model to the class
                      </Button>
                    )}
                    <Button onClick={hostActions.again}>Run another check</Button>
                  </div>
                </>
              ) : s.way === 'paper' ? (
                <>
                  <h1>Type in the scores.</h1>
                  <p className="lede">Tap a seat, then the number of right answers. The results appear with the first score.</p>
                </>
              ) : (
                <Blank page title="No answers came in" text="Nobody was seated when the words were read. Ask the class to join first, or use paper.">
                  <Button tone="ink" onClick={hostActions.again}>Start again</Button>
                </Blank>
              )}
              {s.way === 'paper' && (
                <details className="more" open={!fit}>
                  <summary>The right answers</summary>
                  <ol className="answers">{s.items.map((it, i) => <li key={i}>{it.options[it.answer]}</li>)}</ol>
                </details>
              )}
            </>
          )}
        </section>

        <section className="check-map" aria-label="Seats">
          <MiniPlan
            room={room} tall max={620}
            seat={(i) => {
              const t = got.get(i);
              const v = t ? blend(model[i].words, t, g) : null;
              const holder = Object.values(s.holders).includes(i);
              const live = s.phase === 'word' && s.answers[i]?.[s.index] !== undefined;
              const label = seatLabel(room, i);
              const cls = `seat${v !== null && s.phase === 'done' && v >= 0.8 ? ' in' : ''}${holder ? ' held-seat' : ''}${live ? ' answered' : ''}`;
              const text = s.phase === 'done' && v !== null ? Math.round(v * 100) : t && s.way !== 'paper' && s.phase !== 'done' ? `${t.n}` : s.way === 'paper' && t ? t.k : '';
              return (
                <button
                  type="button" className={cls} style={{ ['--tone' as string]: `${v !== null && s.phase === 'done' ? seatTone(v, v >= 0.8) : holder ? 14 : 0}%` }}
                  disabled={s.way !== 'paper' || s.phase !== 'done'}
                  aria-label={`${label}${s.phase === 'done' && v !== null ? `, ${Math.round(v * 100)} of 100 words` : holder ? ', seated' : ', empty'}`}
                  onClick={() => setEntry(i)}
                >
                  <span className="num">{text}</span>
                </button>
              );
            }}
          />
          {entry !== null && (
            <ScoreEntry seat={entry} label={seatLabel(room, entry)} max={s.items.length} value={s.paper[entry]} onDone={() => setEntry(null)} />
          )}
          <p className="hint">{s.phase === 'done' ? 'Each seat blends its own answers with the prediction. Twelve words count for 60 percent.' : 'Seats fill in as students sit down.'}</p>
        </section>
      </main>
      <Footer />
    </div>
  );
}

const labels = new WeakMap<Room, string[]>();
function seatLabel(room: Room, i: number): string {
  let l = labels.get(room);
  if (!l) {
    l = buildScene(room).seats.map((q) => q.label);
    labels.set(room, l);
  }
  return l[i] ?? `Seat ${i + 1}`;
}
