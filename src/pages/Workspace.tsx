import { Suspense, useEffect, useRef, useState, type ReactElement } from 'react';
import { decode } from '../state/codec.ts';
import { sceneOf, useActiveRoom, useMap } from '../state/derive.ts';
import { later } from '../ui/later.tsx';
import { useRoom } from '../state/room.ts';
import { go, href, useRoute } from '../state/route.ts';
import { setShape, toast, useUi, type Panel } from '../state/ui.ts';
import { LINES } from '../data/lines.ts';
import { Footer, Guard } from '../ui/Chrome.tsx';
import { TopBar } from '../ui/TopBar.tsx';
import { Dado } from '../ui/Dado.tsx';
import { ear, landmark, nearestSeat } from '../ui/ear.ts';
import { CloseIcon, FixIcon, MeasureIcon, NoiseIcon, PlayIcon, RoomIcon, SeatIcon, ShareIcon, StopIcon, UndoIcon } from '../ui/icons.tsx';
import { Button, Segmented, Trouble } from '../ui/kit.tsx';
import { follow, togglePlaying } from '../ui/listen.ts';
import { undo } from '../ui/Palette.tsx';
import { FixPanel } from '../ui/panels/FixPanel.tsx';
import { MeasurePanel } from '../ui/panels/MeasurePanel.tsx';
import { NoisePanel } from '../ui/panels/NoisePanel.tsx';
import { RoomPanel } from '../ui/panels/RoomPanel.tsx';
import { SeatPanel } from '../ui/panels/SeatPanel.tsx';
import { Sentence } from '../ui/Sentence.tsx';
import { share } from '../ui/share.ts';
import { pulse, Stage } from '../ui/Stage.tsx';
import { endTour } from '../ui/tour.ts';

/** The shared link that was opened last, so that one link opens once. */
let taken = '';

const RoomView = later(() => import('../three/RoomView.tsx'));

const RAIL: Array<{ id: Panel; label: string; Icon: typeof SeatIcon }> = [
  { id: 'seat', label: 'Seat', Icon: SeatIcon },
  { id: 'room', label: 'Room', Icon: RoomIcon },
  { id: 'noise', label: 'Noise', Icon: NoiseIcon },
  { id: 'fix', label: 'Fix', Icon: FixIcon },
  { id: 'measure', label: 'Measure', Icon: MeasureIcon },
];

export function Workspace(): ReactElement {
  const room = useActiveRoom();
  const full = useRoom((s) => s.room);
  const canUndo = useRoom((s) => s.past.length > 0);
  const result = useMap(full);
  const { panel, playing, hearing, view, touring, shape } = useUi();
  const { query } = useRoute();
  const solved = result.data?.[view === 'before' ? 'before' : 'now'];
  const looks = solved && solved.seats.length === sceneOf(room).seats.length ? solved.seats : null;
  const link = query.get('r');
  const [bad, setBad] = useState<string | null>(null);

  // A shared link replaces the room once, then the address goes back to normal.
  useEffect(() => {
    if (link && link === taken) return;
    taken = link ?? '';
    if (link) {
      const d = decode(link);
      if (d.ok) {
        const { snapshot } = d;
        useRoom.getState().open(snapshot.room);
        useUi.setState({
          line: LINES.find((l) => l.id === snapshot.line) ?? LINES[0],
          seed: snapshot.seed ?? 380, view: 'now',
        });
        if (snapshot.ear) ear.place(snapshot.ear.x, snapshot.ear.y);
        else ear.sit(landmark('back'), true);
        toast(`${snapshot.room.name} opened from a link`, { label: 'Undo', run: undo });
        history.replaceState(null, '', href(''));
      } else setBad(d.error);
    } else if (ear.at().x === 0) {
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
        ear.sit(landmark('back'), true);
        return;
      }
      // Open at the front with every word intact, then walk to the back.
      ear.sit(landmark('front'), true);
      let waiting = true;
      const t = setTimeout(() => {
        waiting = false;
        ear.sit(landmark('back'));
      }, 1100);
      const stay = (): void => {
        waiting = false;
        clearTimeout(t);
      };
      window.addEventListener('pointerdown', stay, { once: true });
      window.addEventListener('keydown', stay, { once: true });
      return () => {
        clearTimeout(t);
        window.removeEventListener('pointerdown', stay);
        window.removeEventListener('keydown', stay);
        // Left before the walk began: nobody chose the front row, so do not keep it.
        if (waiting) ear.forget();
      };
    }
  }, [link]);

  useEffect(() => {
    const t = setTimeout(pulse, 500);
    const off = follow();
    return () => {
      clearTimeout(t);
      off();
    };
  }, []);

  // Desks that moved take the listener with them.
  const was = useRef(room);
  const desks = `${room.L}|${room.W}|${room.layout}|${room.rows}|${room.cols}|${room.fixes.includes('turn')}`;
  useEffect(() => {
    const { x, y } = ear.at();
    // Keep the same desk when the room only changed shape around it.
    const old = was.current;
    was.current = room;
    const same = old.rows * old.cols === room.rows * room.cols;
    const seat = nearestSeat(same ? old : room, x, y);
    const at = sceneOf(room).seats[seat];
    if (at && x > 0 && !useUi.getState().dragging && Math.hypot(at.x - x, at.y - y) > 0.01) ear.sit(seat);
  }, [desks]);

  const body: Record<Panel, () => ReactElement> = {
    seat: () => <SeatPanel room={room} result={result} />,
    room: () => <RoomPanel />,
    noise: () => <NoisePanel room={room} />,
    fix: () => <FixPanel room={room} result={result} />,
    measure: () => <MeasurePanel room={full} />,
  };

  const choose = (id: Panel): void => {
    const next = panel === id ? null : id;
    useUi.setState({ panel: next });
    // On small screens the panel sits below the plan, so bring it into view.
    if (next && window.innerWidth < 1000) {
      const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
      setTimeout(() => document.getElementById('panel')?.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' }), 40);
    }
  };

  return (
    <div className={`work${panel ? ' has-panel' : ''}`} onPointerDownCapture={touring ? endTour : undefined}>
      <TopBar
        name={
          <button type="button" className="room-name" onClick={() => useUi.setState({ panel: 'room' })} aria-label={`${full.name}. Change room`}>
            {full.name}
          </button>
        }
      >
        <Button tone="plain" className="icon wide" aria-label="Undo" disabled={!canUndo} onClick={undo}><UndoIcon /></Button>
        <Button tone="plain" className="icon slim" aria-label="Share this room" onClick={() => void share()}><ShareIcon /></Button>
        <Button className="wide" onClick={() => void share()}>Share</Button>
      </TopBar>

      <main id="main">
        <section className="upper" aria-label="What this seat hears">
          <div className="thesis">
            <h1>Some words never reach the back row.</h1>
            <div className="who">
              <Segmented
                label="Whose hearing" value={hearing}
                options={[{ value: 'average', label: 'Average' }, { value: 'student', label: 'One student' }]}
                onChange={(v) => useUi.setState({ hearing: v })}
              />
              {hearing === 'student' && (
                <Button tone="plain" onClick={() => useUi.setState((s) => ({ seed: (s.seed % 9999) + 1 }))}>
                  Next student
                </Button>
              )}
            </div>
          </div>
          {bad && <Trouble title="That link did not open" text={`${bad}. Your own room is still here.`} retry={() => { setBad(null); go(''); }} label="Carry on with my room" />}
          <Guard what="The sentence"><Sentence /></Guard>
        </section>

        <section className="dado" aria-label="Playback">
          <button type="button" className={`play${playing ? ' on' : ''}`} onClick={togglePlaying} aria-pressed={playing}>
            {playing ? <StopIcon /> : <PlayIcon />}
            <span>{playing ? 'Stop' : 'Listen from here'}</span>
          </button>
          <Guard what="The sound line"><Dado /></Guard>
          <div className="jump">
            <Button onClick={() => ear.sit(landmark('front'))}>Front row</Button>
            <Button onClick={() => ear.sit(landmark('back'))}>Back row</Button>
          </div>
        </section>

        <section className="lower">
          <nav className="rail" aria-label="Panels">
            {RAIL.map(({ id, label, Icon }) => (
              <button
                key={id} type="button" className={panel === id ? 'on' : ''} aria-expanded={panel === id} aria-controls="panel"
                onClick={() => choose(id)}
              >
                <Icon />
                <span>{label}</span>
              </button>
            ))}
          </nav>
          <div className="floor">
            <Guard key={shape} what="The drawing of the room">
              {shape === 'plan' ? (
                <Stage room={room} result={result} />
              ) : (
                <Suspense fallback={<div className="view3d none"><p role="status">Building the model</p></div>}><RoomView room={room} looks={looks} eye="model" trouble={result.status === 'error' ? result : null} /></Suspense>
              )}
            </Guard>
            <div className="legend">
              <Segmented label="Drawing" value={shape} options={[{ value: 'plan', label: 'Plan' }, { value: 'model', label: 'Model' }]} onChange={setShape} />
              <Button onClick={() => go('sit')}><SeatIcon /> Sit here</Button>
              <span><i className="chip" style={{ ['--tone' as string]: '18%' }} />Words caught per 100</span>
              <span><i className="chip in" />In earshot</span>
              {full.fixes.length > 0 && (
                <Segmented
                  end label="Compare" value={view}
                  options={[{ value: 'before', label: 'Today' }, { value: 'now', label: 'With changes' }]}
                  onChange={(v) => useUi.setState({ view: v })}
                />
              )}
            </div>
          </div>
          {panel && (
            <aside className="panel" id="panel" aria-label={RAIL.find((r) => r.id === panel)?.label}>
              <Button tone="plain" className="icon close" aria-label="Close panel" onClick={() => useUi.setState({ panel: null })}><CloseIcon /></Button>
              <Guard key={panel} what="This panel">{body[panel]()}</Guard>
            </aside>
          )}
        </section>
      </main>
      <Footer />
    </div>
  );
}
