import { useRef, type ReactElement } from 'react';
import { PRESETS } from '../../data/presets.ts';
import { AGE_LABEL } from '../../engine/listeners.ts';
import { MATERIAL_IDS, MATERIALS, type Material, type MaterialId } from '../../engine/materials.ts';
import { AGES, MAX_SEATS, type Age, type Layout, type Room } from '../../engine/schema.ts';
import { parseRoomFile } from '../../state/codec.ts';
import { useRoom, type Saved } from '../../state/room.ts';
import { toast } from '../../state/ui.ts';
import { download } from '../share.ts';
import { ear, landmark } from '../ear.ts';
import { CloseIcon } from '../icons.tsx';
import { Button, Segmented, Select, Slider } from '../kit.tsx';

const finish = (kind: 'wall' | 'floor' | 'ceiling'): Array<{ value: MaterialId; label: string }> =>
  MATERIAL_IDS.filter((id) => (MATERIALS[id] as Material).for.includes(kind)).map((id) => ({ value: id, label: MATERIALS[id].label }));

const LAYOUT_LABEL: Record<Layout, string> = { rows: 'Rows', pairs: 'Pairs', horseshoe: 'Horseshoe', groups: 'Tables' };

export function openRoom(room: Room): void {
  useRoom.getState().open(room);
  ear.sit(landmark('back'), true);
}

export function RoomPanel(): ReactElement {
  const room = useRoom((s) => s.room);
  const shelf = useRoom((s) => s.shelf);
  const { edit, keep, drop, restore } = useRoom.getState();
  const file = useRef<HTMLInputElement>(null);
  const set = (patch: Partial<Room>, tag?: string): void => {
    if (!edit(patch, tag)) toast(`That does not fit. The limit is ${MAX_SEATS} desks.`);
  };

  const remove = (s: Saved): void => {
    const item = drop(s.id);
    if (item) toast(`${s.room.name} deleted`, { label: 'Undo', run: () => restore(item) });
  };

  return (
    <div className="panel-body">
      <section>
        <h2>Start from a room</h2>
        <ul className="pick">
          {PRESETS.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => openRoom(p.room)}>
                <strong>{p.room.name}</strong>
                <small>{p.note}</small>
              </button>
            </li>
          ))}
        </ul>
        {shelf.length > 0 && (
          <>
            <h3>Saved on this device</h3>
            <ul className="pick">
              {shelf.map((s) => (
                <li key={s.id}>
                  <button type="button" onClick={() => openRoom(s.room)}>
                    <strong>{s.room.name}</strong>
                    <small className="num">{new Date(s.at).toLocaleDateString()}</small>
                  </button>
                  <Button tone="plain" className="icon" aria-label={`Delete ${s.room.name}`} onClick={() => remove(s)}><CloseIcon /></Button>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <section className="stack">
        <h2>Your room</h2>
        <label className="field">
          Name
          <input type="text" maxLength={48} defaultValue={room.name} key={room.name} onBlur={(e) => e.target.value.trim() && e.target.value !== room.name && set({ name: e.target.value })} />
        </label>
        <Slider label="Board to back wall" value={room.L} min={4} max={18} step={0.1} text={`${room.L.toFixed(1)} m`} onChange={(L) => set({ L }, 'L')} />
        <Slider label="Width" value={room.W} min={3.5} max={14} step={0.1} text={`${room.W.toFixed(1)} m`} onChange={(W) => set({ W }, 'W')} />
        <Slider label="Height" value={room.H} min={2.2} max={6} step={0.1} text={`${room.H.toFixed(1)} m`} onChange={(H) => set({ H }, 'H')} />
        <Select label="Walls" value={room.walls} options={finish('wall')} onChange={(walls) => set({ walls })} />
        <Select label="Floor" value={room.floor} options={finish('floor')} onChange={(floor) => set({ floor })} />
        <Select label="Ceiling" value={room.ceiling} options={finish('ceiling')} onChange={(ceiling) => set({ ceiling })} />
        <Select
          label="Windows" value={room.windows.side}
          options={[{ value: 'left', label: "On the teacher's left" }, { value: 'right', label: "On the teacher's right" }, { value: 'none', label: 'None' }]}
          onChange={(side) => set({ windows: { ...room.windows, side } })}
        />
        {room.windows.side !== 'none' && (
          <Slider label="Glass on that wall" value={Math.round(room.windows.share * 100)} min={0} max={70} step={5} text={`${Math.round(room.windows.share * 100)} %`} onChange={(v) => set({ windows: { ...room.windows, share: v / 100 } }, 'glass')} />
        )}
      </section>

      <section className="stack">
        <h2>The class</h2>
        <Segmented<Layout> label="Desk layout" wrap value={room.layout} options={(Object.keys(LAYOUT_LABEL) as Layout[]).map((v) => ({ value: v, label: LAYOUT_LABEL[v] }))} onChange={(layout) => set({ layout })} />
        <Slider label="Rows" value={room.rows} min={0} max={9} text={String(room.rows)} onChange={(rows) => set({ rows }, 'rows')} />
        <Slider label="Desks in a row" value={room.cols} min={1} max={9} text={String(room.cols)} onChange={(cols) => set({ cols }, 'cols')} />
        <Slider label="Desks in use" value={Math.round(room.filled * 100)} min={0} max={100} step={5} text={`${Math.round(room.filled * 100)} %`} onChange={(v) => set({ filled: v / 100 }, 'filled')} />
        <Segmented<Age> label="Age of the students" wrap value={room.age} options={AGES.map((v) => ({ value: v, label: AGE_LABEL[v] }))} onChange={(age) => set({ age })} />
        <Slider label="Teacher's voice at one metre" value={room.voice} min={54} max={78} text={`${room.voice} dBA`} onChange={(voice) => set({ voice }, 'voice')} />
      </section>

      <div className="row">
        <Button
          tone="ink"
          onClick={() => toast(keep().ok ? `${room.name} saved on this device` : 'This browser would not save it. Use the file instead.')}
        >
          Save this room
        </Button>
        <Button onClick={() => download(`${room.name}.json`, JSON.stringify(room, null, 2), 'application/json')}>Save as file</Button>
        <Button onClick={() => file.current?.click()}>Open file</Button>
        <input
          ref={file} type="file" accept="application/json,.json" hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            void f?.text().then((t) => {
              const r = parseRoomFile(t);
              if (r.ok) {
                openRoom(r.room);
                toast(`${r.room.name} opened`);
              } else toast(`Could not open that file. ${r.error}`);
            });
          }}
        />
      </div>
    </div>
  );
}
