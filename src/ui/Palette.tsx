import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { PRESETS } from '../data/presets.ts';
import { LINES } from '../data/lines.ts';
import { FIX_LIST } from '../engine/fixes.ts';
import { activeRoom, sceneOf } from '../state/derive.ts';
import { toggleFix, useRoom } from '../state/room.ts';
import { go } from '../state/route.ts';
import { setShape, setTheme, toast, useUi } from '../state/ui.ts';
import { ear, landmark } from './ear.ts';
import { SearchIcon } from './icons.tsx';
import { togglePlaying } from './listen.ts';
import { openRoom } from './panels/RoomPanel.tsx';
import { share } from './share.ts';
import { startTour } from './tour.ts';

interface Command {
  id: string;
  label: string;
  hint?: string;
  run: () => void;
}

export function undo(): void {
  if (!useRoom.getState().undo()) toast('Nothing to undo');
}
export function redo(): void {
  if (!useRoom.getState().redo()) toast('Nothing to redo');
}

function commands(): Command[] {
  const ui = useUi.getState();
  const room = activeRoom();
  const panel = (p: typeof ui.panel) => () => {
    go('');
    useUi.setState({ panel: p });
  };
  return [
    { id: 'play', label: ui.playing ? 'Stop' : 'Listen from here', hint: 'Space', run: togglePlaying },
    { id: 'front', label: 'Sit in the front row', hint: 'F', run: () => ear.sit(landmark('front')) },
    { id: 'back', label: 'Sit in the back row', hint: 'B', run: () => ear.sit(landmark('back')) },
    { id: 'seat', label: 'Open Seat', hint: '1', run: panel('seat') },
    { id: 'room', label: 'Open Room', hint: '2', run: panel('room') },
    { id: 'noise', label: 'Open Noise', hint: '3', run: panel('noise') },
    { id: 'fix', label: 'Open Fix', hint: '4', run: panel('fix') },
    { id: 'measure', label: 'Open Measure', hint: '5', run: panel('measure') },
    { id: 'student', label: ui.hearing === 'student' ? 'Show the average student' : 'Show one student', hint: 'S', run: () => useUi.setState({ hearing: ui.hearing === 'student' ? 'average' : 'student' }) },
    { id: 'undo', label: 'Undo', hint: 'Ctrl Z', run: undo },
    { id: 'redo', label: 'Redo', hint: 'Ctrl Shift Z', run: redo },
    { id: 'share', label: 'Copy a link to this room', hint: 'L', run: () => void share() },
    { id: 'demo', label: 'Play the demo', run: () => void startTour() },
    { id: 'sit', label: 'Sit in the room, in 3D', hint: 'V', run: () => go('sit') },
    { id: 'model', label: ui.shape === 'plan' ? 'Show the 3D model' : 'Show the plan', hint: 'M', run: () => { go(''); setShape(ui.shape === 'plan' ? 'model' : 'plan'); } },
    { id: 'test', label: 'Take the listening test', run: () => go('test') },
    { id: 'live', label: 'Open the live wall', run: () => go('live') },
    { id: 'school', label: 'Plan the whole school', run: () => go('school') },
    { id: 'rota', label: 'Make a fair seating rota', run: () => go('rota') },
    { id: 'year', label: 'See a year from this seat', run: () => go('year') },
    { id: 'wav', label: 'Save the sound from this seat', run: () => void import('./card.ts').then((c) => c.saveSound()).then(() => toast('Sound saved to your downloads'), (e: Error) => toast(e.message)) },
    { id: 'png', label: 'Save a picture of this seat', run: () => void import('./card.ts').then((c) => c.savePicture()).then(() => toast('Picture saved to your downloads'), (e: Error) => toast(e.message)) },
    { id: 'check', label: 'Run a class check', run: () => go('check') },
    { id: 'report', label: 'Print the request', run: () => go('report') },
    { id: 'notes', label: 'Open Notes & Proofs', run: () => go('notes') },
    { id: 'theme', label: ui.theme === 'dark' ? 'Turn the lights on' : 'Turn the lights off', hint: 'D', run: () => setTheme(ui.theme === 'dark' ? 'light' : 'dark') },
    ...PRESETS.map((p) => ({ id: `r-${p.id}`, label: `Room: ${p.room.name}`, hint: p.note, run: () => { go(''); openRoom(p.room); } })),
    ...LINES.map((l) => ({ id: `l-${l.id}`, label: `Say: ${l.text}`, run: () => useUi.setState({ line: l }) })),
    ...FIX_LIST.filter((f) => f.blocked(room) === null).map((f) => ({ id: `f-${f.id}`, label: `${room.fixes.includes(f.id) ? 'Remove' : 'Add'}: ${f.label}`, run: () => toggleFix(f.id) })),
    ...sceneOf(room).seats.map((s) => ({ id: `s-${s.index}`, label: `Sit at ${s.label.toLowerCase()}`, run: () => ear.sit(s.index) })),
  ];
}

export function Palette(): ReactElement | null {
  const open = useUi((s) => s.palette);
  return open ? <Dialog /> : null;
}

function Dialog(): ReactElement {
  const [q, setQ] = useState('');
  const [at, setAt] = useState(0);
  const all = useMemo(commands, []);
  const list = useRef<HTMLUListElement>(null);
  const box = useRef<HTMLDialogElement>(null);
  const close = (): void => useUi.setState({ palette: false });

  const found = useMemo(() => {
    const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
    const hits = all.filter((c) => terms.every((t) => `${c.label} ${c.hint ?? ''}`.toLowerCase().includes(t)));
    return (terms.length ? hits : hits.filter((c) => !c.id.startsWith('s-'))).slice(0, 40);
  }, [q, all]);

  useEffect(() => {
    const el = box.current;
    el?.showModal();
    return () => el?.close();
  }, []);
  useEffect(() => {
    list.current?.children[at]?.scrollIntoView({ block: 'nearest' });
  }, [at]);

  const run = (c: Command | undefined): void => {
    if (!c) return;
    close();
    c.run();
  };

  return (
    <dialog ref={box} className="palette" aria-label="Commands" onClose={close} onClick={(e) => e.target === e.currentTarget && close()}>
      <div className="palette-in">
        <SearchIcon />
        <input
          autoFocus type="text" value={q} placeholder="Find a seat, a room or a command" role="combobox" aria-expanded="true" aria-controls="cmds"
          aria-activedescendant={found[at] ? `cmd-${found[at].id}` : undefined} aria-label="Find a command"
          onChange={(e) => { setQ(e.target.value); setAt(0); }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setAt((i) => Math.min(found.length - 1, i + 1)); }
            if (e.key === 'ArrowUp') { e.preventDefault(); setAt((i) => Math.max(0, i - 1)); }
            if (e.key === 'Enter') { e.preventDefault(); run(found[at]); }
          }}
        />
      </div>
      <ul id="cmds" role="listbox" ref={list}>
        {found.map((c, i) => (
          <li key={c.id} id={`cmd-${c.id}`} role="option" aria-selected={i === at} onPointerMove={() => setAt(i)} onClick={() => run(c)}>
            <span>{c.label}</span>
            {c.hint && <kbd>{c.hint}</kbd>}
          </li>
        ))}
        {found.length === 0 && <li className="none">Nothing matches. Try a row number, such as "row 4".</li>}
      </ul>
    </dialog>
  );
}
