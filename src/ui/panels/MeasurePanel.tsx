import { useRef, useState, type ReactElement } from 'react';
import { micProblem, readAudioFile, record, type Take } from '../../audio/record.ts';
import { BANDS } from '../../engine/bands.ts';
import { absorbFromDecay, analyseClap, speechOverNoise, syntheticClap, type ClapResult, type LevelResult } from '../../engine/decay.ts';
import { rng } from '../../engine/rng.ts';
import type { Room } from '../../engine/schema.ts';
import { pointAt } from '../../state/derive.ts';
import { useRoom } from '../../state/room.ts';
import { toast, useUi } from '../../state/ui.ts';
import { go } from '../../state/route.ts';
import { nearestSeat } from '../ear.ts';
import { sceneOf } from '../../state/derive.ts';
import { Button, Slider, Trouble } from '../kit.tsx';

type Stage = { kind: 'idle' } | { kind: 'hear'; what: string; level: number; left: number } | { kind: 'work' } | { kind: 'fail'; text: string };

function Curve({ clap }: { clap: Extract<ClapResult, { ok: true }> }): ReactElement {
  const w = 316;
  const h = 120;
  const mids = [2, 3, 4].map((b) => clap.bands[b]).filter((b) => b.T !== null);
  const end = Math.max(0.3, ...mids.map((b) => Math.min(b.curve.length * 0.005, (b.T ?? 0) * 0.75)));
  const x = (t: number): number => 28 + (t / end) * (w - 36);
  const y = (d: number): number => 8 + (Math.min(45, -d) / 45) * (h - 28);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="curve" role="img" aria-label={`The clap fades by 60 decibels in ${clap.mid.toFixed(2)} seconds`}>
      {[0, -20, -40].map((d) => (
        <g key={d}>
          <line x1="28" x2={w - 8} y1={y(d)} y2={y(d)} className="grid" />
          <text x="22" y={y(d) + 4} textAnchor="end">{d}</text>
        </g>
      ))}
      {mids.map((b, i) => (
        <path key={i} className="step" d={b.curve.filter((d, k) => k * 0.005 <= end && d > -45).map((d, k) => `${k ? 'L' : 'M'}${x(k * 0.005).toFixed(1)} ${y(d).toFixed(1)}`).join('')} />
      ))}
      <text x="28" y={h - 4}>0 s</text>
      <text x={w - 8} y={h - 4} textAnchor="end">{end.toFixed(1)} s</text>
    </svg>
  );
}

/** Two short recordings tune the model to the room you are standing in. */
export function MeasurePanel({ room }: { room: Room }): ReactElement {
  const edit = useRoom((s) => s.edit);
  const [stage, setStage] = useState<Stage>({ kind: 'idle' });
  const [clap, setClap] = useState<Extract<ClapResult, { ok: true }> | null>(null);
  const [ratio, setRatio] = useState<LevelResult | null>(null);
  const [people, setPeople] = useState(1);
  const [step, setStep] = useState<'clap' | 'talk'>('clap');
  const file = useRef<HTMLInputElement>(null);
  const ear = useUi((s) => s.ear);
  const seat = sceneOf(room).seats[nearestSeat(room, ear.x, ear.y)];
  const busy = stage.kind === 'hear' || stage.kind === 'work';

  const solve = (take: Take): void => {
    setStage({ kind: 'work' });
    setTimeout(() => {
      const r = analyseClap(take.signal, take.rate);
      if (r.ok) {
        setClap(r);
        setStage({ kind: 'idle' });
      } else setStage({ kind: 'fail', text: r.reason });
    }, 30);
  };

  const listen = async (seconds: number, what: string): Promise<Take> =>
    record(seconds, (level, t) => setStage({ kind: 'hear', what, level, left: Math.max(0, seconds - t) }));

  const doClap = async (): Promise<void> => {
    setStep('clap');
    setClap(null);
    try {
      solve(await listen(4, 'Clap once, hard, then keep still'));
    } catch (e) {
      setStage({ kind: 'fail', text: micProblem(e) });
    }
  };

  const doTalk = async (): Promise<void> => {
    setStep('talk');
    setRatio(null);
    try {
      const quiet = await listen(4, 'Nobody speaks');
      const talk = await listen(7, 'Now the teacher talks as usual');
      setStage({ kind: 'work' });
      const r = speechOverNoise(quiet.signal, talk.signal, talk.rate);
      if (r) {
        setRatio(r);
        setStage({ kind: 'idle' });
      } else setStage({ kind: 'fail', text: 'The talking was no louder than the quiet part. Leave the phone on the desk and try again.' });
    } catch (e) {
      setStage({ kind: 'fail', text: micProblem(e) });
    }
  };

  const useClap = (): void => {
    if (!clap) return;
    const before = room.measured;
    const absorb = absorbFromDecay(room, clap.bands.map((b) => b.T), people);
    edit((r) => ({ measured: { ...r.measured, absorb } }));
    toast('The model now rings like your room', { label: 'Undo', run: () => edit({ measured: before }) });
  };

  const useRatio = (): void => {
    if (!ratio || !seat) return;
    const before = room.measured;
    const p = pointAt(room, seat);
    const noise = Math.max(-40, Math.min(40, (room.measured.noise ?? 0) + (p.speech - p.noise - ratio.snr)));
    edit((r) => ({ measured: { ...r.measured, noise } }));
    toast('Noise matched to your recording', { label: 'Undo', run: () => edit({ measured: before }) });
  };

  const hearing = (which: 'clap' | 'talk'): ReactElement | null =>
    step !== which ? null : stage.kind === 'hear' ? (
      <div className="hearing" role="status">
        <span className="meter" style={{ ['--level' as string]: Math.min(1, stage.level * 1.6) }} />
        <strong>{stage.what}</strong>
        <span className="num">{stage.left.toFixed(1)} s</span>
      </div>
    ) : stage.kind === 'work' ? (
      <p className="hint" role="status">Working it out</p>
    ) : stage.kind === 'fail' ? (
      <Trouble title="That did not work" text={stage.text} retry={() => void (which === 'clap' ? doClap() : doTalk())} />
    ) : null;

  return (
    <div className="panel-body">
      <section className="stack">
        <h2>Clap test</h2>
        <p>Stand in the middle of the real room and clap once. The fade tells how long it rings.</p>
        <div className="row">
          <Button tone="ink" disabled={busy} onClick={() => void doClap()}>Start, then clap</Button>
          <Button disabled={busy} onClick={() => file.current?.click()}>Use a recording</Button>
          <Button
            tone="plain" disabled={busy}
            onClick={() => {
              setStep('clap');
              setClap(null);
              solve({ signal: syntheticClap([1.4, 1.35, 1.25, 1.15, 1.05, 0.85, 0.6], 44100, 46, rng(21)), rate: 44100 });
            }}
          >
            Try a sample clap
          </Button>
          <input
            ref={file} type="file" accept="audio/*,video/mp4" hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (!f) return;
              setStep('clap');
              setClap(null);
              setStage({ kind: 'work' });
              readAudioFile(f).then(solve).catch((err: Error) => setStage({ kind: 'fail', text: err.message }));
            }}
          />
        </div>
        {hearing('clap')}
        {clap && (
          <div className="found">
            <p className="big"><span className="num">{clap.mid.toFixed(2)}</span> s to fade away</p>
            <Curve clap={clap} />
            <table>
              <caption className="sr">Ring time per octave band</caption>
              <tbody>
                <tr>{BANDS.slice(0, 6).map((b) => <th key={b} scope="col" className="num">{b >= 1000 ? `${b / 1000}k` : b}</th>)}</tr>
                <tr>{clap.bands.slice(0, 6).map((b, i) => <td key={i} className="num">{b.T === null ? 'n/a' : b.T.toFixed(2)}</td>)}</tr>
              </tbody>
            </table>
            <Slider label="People in the room when you clapped" value={people} min={0} max={Math.max(1, room.rows * room.cols)} text={String(people)} onChange={setPeople} />
            <Button tone="ink" onClick={useClap}>Tune the model to this</Button>
          </div>
        )}
      </section>

      <section className="stack">
        <h2>Voice against noise</h2>
        <p>Leave the phone on <strong>{seat ? seat.label.toLowerCase() : 'a desk'}</strong>. It records four seconds of quiet, then seven of the teacher talking.</p>
        <Button disabled={busy || !seat} onClick={() => void doTalk()}>Record both</Button>
        {hearing('talk')}
        {ratio && (
          <div className="found">
            <p className="big"><span className="num">{ratio.snr.toFixed(0)}</span> dB above the noise</p>
            <p className="hint">The microphone's own level cancels out, so any phone will do.</p>
            <Button tone="ink" onClick={useRatio}>Match the noise to this</Button>
          </div>
        )}
      </section>

      {(room.measured.absorb || room.measured.noise !== null) && (
        <p className="tally">
          This room is tuned to a measurement.{' '}
          <button type="button" className="link" onClick={() => edit({ measured: { absorb: null, noise: null } })}>Go back to the tables</button>
        </p>
      )}

      <section className="stack">
        <h2>Ask the class</h2>
        <p>The surest test takes three minutes: the teacher reads twelve words, everyone marks what they heard.</p>
        <Button onClick={() => go('check')}>Run a class check</Button>
      </section>
    </div>
  );
}
