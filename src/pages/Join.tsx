import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactElement } from 'react';
import { cleanCode, newId, type FromHost, type PlanMsg, type Step } from '../live/protocol.ts';
import { openGuest, type Guest, type LinkState } from '../live/transport.ts';
import { go, useRoute } from '../state/route.ts';
import { Mark } from '../ui/Chrome.tsx';
import { Button, Skeleton, Trouble } from '../ui/kit.tsx';

const KEY = 'backrow.guest';

/** The same phone keeps the same id within a class, so a dropped link gets its seat back. */
function myId(code: string): string {
  try {
    const raw = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as { code?: string; id?: string } | null;
    if (raw?.code === code && raw.id) return raw.id;
    const id = newId();
    sessionStorage.setItem(KEY, JSON.stringify({ code, id }));
    return id;
  } catch {
    return newId();
  }
}

export default function Join(): ReactElement {
  const { query } = useRoute();
  const code = cleanCode(query.get('c') ?? '');
  return (
    <div className="page join-page">
      <header className="top"><Mark /></header>
      <main id="main" className="narrow">{code.length === 5 ? <Session key={code} code={code} /> : <Ask />}</main>
    </div>
  );
}

function Ask(): ReactElement {
  const [v, setV] = useState('');
  const submit = (e: FormEvent): void => {
    e.preventDefault();
    if (v.length === 5) go('join', `c=${v}`);
  };
  return (
    <form className="ask" onSubmit={submit}>
      <h1>Join the class check</h1>
      <label className="field">
        The five characters on the teacher's screen
        <input className="code-in num" autoFocus autoComplete="off" autoCapitalize="characters" spellCheck={false} value={v} onChange={(e) => setV(cleanCode(e.target.value))} />
      </label>
      <Button tone="ink" type="submit" disabled={v.length !== 5}>Join</Button>
    </form>
  );
}

function Session({ code }: { code: string }): ReactElement {
  const [state, setState] = useState<LinkState>('connecting');
  const [why, setWhy] = useState('');
  const [plan, setPlan] = useState<PlanMsg | null>(null);
  const [taken, setTaken] = useState<number[]>([]);
  const [seat, setSeat] = useState<number | null>(null);
  const [step, setStep] = useState<Step | null>(null);
  const [note, setNote] = useState('');
  const [pick, setPick] = useState<{ item: number; choice: number; sure: boolean } | null>(null);
  const [round, setRound] = useState(0);
  const guest = useRef<Guest | null>(null);
  const id = useRef(myId(code));
  const pending = useRef<{ n: number; before: typeof pick } | null>(null);
  const count = useRef(1);

  const onMessage = useCallback((m: FromHost): void => {
    switch (m.t) {
      case 'room': setPlan(m.plan); setTaken(m.taken); setStep(m.step); break;
      case 'taken': setTaken(m.taken); break;
      case 'seated': setSeat(m.seat); setNote(''); break;
      case 'step': setStep(m.step); setPick(null); pending.current = null; setNote(''); break;
      case 'ack':
        if (pending.current?.n === m.n) pending.current = null;
        setPick((p) => (p ? { ...p, sure: true } : p));
        break;
      case 'no':
        // The host refused, so the tap is taken back.
        if (pending.current && pending.current.n === m.n) {
          setPick(pending.current.before);
          pending.current = null;
        } else setSeat((q) => (m.n === undefined ? null : q));
        setNote(m.why);
        break;
      case 'bye': setState('offline'); setWhy('The teacher closed the check. Thank you for listening.'); break;
    }
  }, []);

  useEffect(() => {
    const g = openGuest(code, id.current, onMessage, (s, w) => { setState(s); setWhy(w ?? ''); });
    guest.current = g;
    return () => g.close();
  }, [code, onMessage, round]);

  const sit = (i: number): void => {
    setSeat(i);
    if (!guest.current?.send({ t: 'sit', id: id.current, seat: i })) {
      setSeat(null);
      setNote('Not connected yet. Try again in a moment.');
    }
  };

  const answer = (choice: number): void => {
    if (!step || seat === null) return;
    const before = pick;
    const n = count.current++;
    const item = step.index;
    setPick({ item, choice, sure: false });
    setNote('');
    pending.current = { n, before };
    const undo = (text: string): void => {
      if (pending.current?.n !== n) return;
      pending.current = null;
      setPick(before);
      setNote(text);
    };
    if (!guest.current?.send({ t: 'answer', id: id.current, seat, item, choice, n })) undo('That did not send. Tap it again.');
    else setTimeout(() => undo('No reply from the teacher\'s screen. Tap your word again.'), 4000);
  };

  if (state === 'offline') return <Trouble title={why.startsWith('The teacher closed') ? 'All done' : 'Not connected'} text={why || 'The class could not be reached.'} retry={() => { setState('connecting'); setRound((r) => r + 1); }} />;
  if (!plan || !step) return <div><p className="lede">Finding the class</p><Skeleton rows={5} /></div>;

  if (seat === null) {
    const tall = 330 / plan.W;
    return (
      <>
        <h1>Where are you sitting?</h1>
        <p className="lede">The teacher is at the top.</p>
        {note && <p className="hint bad" role="alert">{note}</p>}
        <div className="pick-seat" style={{ aspectRatio: `${plan.W} / ${plan.L}` }}>
          <i className="dot-teacher" style={{ left: `${(1 - plan.talker[1] / plan.W) * 100}%`, top: `${(plan.talker[0] / plan.L) * 100}%` }} />
          {plan.seats.map(([x, y, label], i) => (
            <button
              key={i} type="button" disabled={taken.includes(i)} aria-label={taken.includes(i) ? `${label}, taken` : label}
              style={{ left: `${(1 - y / plan.W) * 100}%`, top: `${(x / plan.L) * 100}%`, ['--spot' as string]: `${Math.max(24, Math.min(40, tall * 0.62))}px` }}
              onClick={() => sit(i)}
            />
          ))}
        </div>
      </>
    );
  }

  const label = plan.seats[seat]?.[2] ?? 'Your seat';
  return (
    <>
      <p className="seat-line">{label}. <button type="button" className="link" onClick={() => setSeat(null)}>Change</button></p>
      {step.phase === 'lobby' && (<><h1>You are in.</h1><p className="lede">Put the phone down and listen. When a word is read, tap the one you heard.</p></>)}
      {step.phase === 'word' && (
        <>
          <h1>Which word did you hear?</h1>
          <div className="choices">
            {step.options.map((o, i) => (
              <button key={o} type="button" className={pick?.item === step.index && pick.choice === i ? (pick.sure ? 'on sure' : 'on') : ''} aria-pressed={pick?.item === step.index && pick.choice === i} onClick={() => answer(i)}>{o}</button>
            ))}
          </div>
          <p className="hint" role="status">{note || (pick?.item === step.index ? (pick.sure ? 'Got it. You can change it until the next word.' : 'Sending') : 'Not sure? Guess. Guesses are allowed for in the score.')}</p>
        </>
      )}
      {step.phase === 'done' && (<><h1>That was the last word.</h1><p className="lede">Look at the teacher's screen to see the room fill in.</p></>)}
      {state === 'connecting' && <p className="hint" role="status">Reconnecting</p>}
    </>
  );
}
