import { useCallback, useEffect, useState, type ReactElement } from 'react';
import RoomView from '../three/RoomView.tsx';
import type { Room3D } from '../three/Room3D.ts';
import { useActiveRoom, useMap, sceneOf } from '../state/derive.ts';
import { useRoom } from '../state/room.ts';
import { go } from '../state/route.ts';
import { useUi } from '../state/ui.ts';
import { ear, landmark, nearestSeat } from '../ui/ear.ts';
import { CloseIcon, PlayIcon, StopIcon } from '../ui/icons.tsx';
import { Blank, Button, Segmented } from '../ui/kit.tsx';
import { follow, togglePlaying } from '../ui/listen.ts';
import { endTour } from '../ui/tour.ts';

/** Sit down in the room. Drag to look around; the sound turns with your head. */
export default function Sit(): ReactElement {
  const room = useActiveRoom();
  const full = useRoom((s) => s.room);
  const result = useMap(full);
  const { view, playing, hearing } = useUi();
  const [eye, setEye] = useState<'model' | 'seat'>('model');
  const [hint, setHint] = useState(true);
  const seat = useUi((s) => nearestSeat(room, s.ear.x, s.ear.y));
  const seats = sceneOf(room).seats;
  const r = result.data?.[view === 'before' ? 'before' : 'now'];
  const looks = r && r.seats.length === seats.length ? r.seats : null;
  const mine = looks?.[seat];

  useEffect(() => {
    if (ear.at().x === 0) ear.sit(landmark('back'), true);
    const t = setTimeout(() => setEye('seat'), 650);
    const u = setTimeout(() => setHint(false), 7000);
    const off = follow();
    return () => {
      clearTimeout(t);
      clearTimeout(u);
      off();
    };
  }, []);
  const ready = useCallback((v: Room3D) => v.wake(), []);
  const step = (d: number): void => {
    if (seats.length) ear.sit((seat + d + seats.length) % seats.length);
  };

  return (
    <main id="main" className="sit" onPointerDownCapture={() => { setHint(false); endTour(); }}>
      <h1 className="sr">Sitting in {room.name}</h1>
      <RoomView room={room} looks={looks} eye={eye} onReady={ready} trouble={result.status === 'error' ? result : null} />
      <div className="sit-top">
        <Button className="glass" onClick={() => go('')}><CloseIcon /> Stand up</Button>
        <div className="glass sit-card" role="status">
          <strong>{seats[seat]?.label ?? 'No desks'}</strong>
          {mine && <span><b className="num">{Math.round(mine.words * 100)}</b> of 100 words, {mine.inEarshot ? 'in earshot' : 'out of earshot'}</span>}
        </div>
      </div>
      {seats.length === 0 && (
        <div className="plan-note"><Blank title="Nowhere to sit" text="This room has no desks yet."><Button tone="ink" onClick={() => useRoom.getState().edit({ rows: 5, cols: 6 })}>Add 30 desks</Button></Blank></div>
      )}
      {hint && seats.length > 0 && eye === 'seat' && <p className="glass sit-hint">Drag to look around. The sound turns with your head.</p>}
      <div className="sit-bar">
        <button type="button" className={`play${playing ? ' on' : ''}`} aria-pressed={playing} onClick={togglePlaying}>
          {playing ? <StopIcon /> : <PlayIcon />}
          <span>{playing ? 'Stop' : 'Listen from here'}</span>
        </button>
        <div className="glass sit-tools">
          <Button tone="plain" onClick={() => step(-1)} aria-label="Previous seat">Previous</Button>
          <Button tone="plain" onClick={() => step(1)} aria-label="Next seat">Next</Button>
          <Button tone="plain" onClick={() => ear.sit(landmark('front'))}>Front row</Button>
          <Button tone="plain" onClick={() => ear.sit(landmark('back'))}>Back row</Button>
        </div>
        <div className="glass sit-tools">
          <Segmented label="Whose hearing" value={hearing} options={[{ value: 'average', label: 'Average' }, { value: 'student', label: 'One student' }]} onChange={(v) => useUi.setState({ hearing: v })} />
          <Segmented label="View" value={eye} options={[{ value: 'seat', label: 'Seat' }, { value: 'model', label: 'Whole room' }]} onChange={setEye} />
          {full.fixes.length > 0 && (
            <Segmented label="Compare" value={view} options={[{ value: 'before', label: 'Today' }, { value: 'now', label: 'With changes' }]} onChange={(v) => useUi.setState({ view: v })} />
          )}
        </div>
      </div>
    </main>
  );
}
