import type { ReactElement } from 'react';
import type { Room } from '../../engine/schema.ts';
import { pointAt } from '../../state/derive.ts';
import { useRoom } from '../../state/room.ts';
import { useUi } from '../../state/ui.ts';
import { Segmented } from '../kit.tsx';

const SOURCES = [
  { id: 'road', label: 'Street outside', steps: ['None', 'Quiet', 'Busy', 'Heavy'] },
  { id: 'fan', label: 'Fan or air unit', steps: ['None', 'Low', 'Medium', 'Loud'] },
  { id: 'class', label: 'The class itself', steps: ['Silent', 'Settled', 'Restless', 'Loud'] },
  { id: 'corridor', label: 'Corridor', steps: ['None', 'Quiet', 'Busy', 'Loud'] },
] as const;

export function NoisePanel({ room }: { room: Room }): ReactElement {
  const edit = useRoom((s) => s.edit);
  const x = useUi((s) => Math.round(s.ear.x * 10) / 10);
  const y = useUi((s) => Math.round(s.ear.y * 10) / 10);
  const p = pointAt(room, { x, y });
  const snr = p.speech - p.noise;
  return (
    <div className="panel-body">
      <section>
        <h2>Noise at this seat</h2>
        <p className="big"><span className="num">{p.noise.toFixed(0)}</span> dBA</p>
        <p className="verdict">
          The voice arrives at <span className="num">{p.speech.toFixed(0)}</span> dBA, <span className="num">{Math.abs(snr).toFixed(0)}</span> dB {snr >= 0 ? 'above' : 'below'} it.
        </p>
      </section>
      {SOURCES.map((s) => (
        <section key={s.id} className="noise-row">
          <h3>
            {s.label}
            <span className="num">{p.noiseBy[s.id] !== undefined ? `${p.noiseBy[s.id].toFixed(0)} dBA` : ''}</span>
          </h3>
          <Segmented
            label={s.label} value={String(room.noise[s.id])}
            options={s.steps.map((label, i) => ({ value: String(i), label }))}
            onChange={(v) => edit((r) => ({ noise: { ...r.noise, [s.id]: Number(v) } }))}
          />
          {s.id === 'road' && room.windows.side !== 'none' && room.noise.road > 0 && (
            <label className="tick">
              <input type="checkbox" checked={room.windows.open} onChange={(e) => edit((r) => ({ windows: { ...r.windows, open: e.target.checked } }))} />
              Windows open
            </label>
          )}
          {s.id === 'road' && room.windows.side === 'none' && room.noise.road > 0 && <p className="hint">No windows, so the street stays outside.</p>}
        </section>
      ))}
      {room.measured.noise !== null && (
        <p className="hint">
          Corrected by <span className="num">{room.measured.noise.toFixed(1)}</span> dB from your measurement.
        </p>
      )}
    </div>
  );
}
