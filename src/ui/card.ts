import { player } from '../audio/player.ts';
import { experienced, wordsCaught } from '../engine/listeners.ts';
import { listen } from '../engine/evaluate.ts';
import { buildScene } from '../engine/scene.ts';
import type { Room } from '../engine/schema.ts';
import { wordIndex } from '../engine/words.ts';
import { activeRoom, sceneOf } from '../state/derive.ts';
import { useRoom } from '../state/room.ts';
import { useUi } from '../state/ui.ts';
import { ear, nearestSeat } from './ear.ts';
import { chances, inkFor, lettersOf, luckOf } from './ink.ts';
import { download } from './share.ts';

/** A picture of what this seat hears, ready to post or print. */
export async function savePicture(): Promise<void> {
  await document.fonts.ready;
  const room = activeRoom();
  const { line, hearing, seed } = useUi.getState();
  const at = ear.at();
  const scene = sceneOf(room);
  const i = nearestSeat(room, at.x, at.y);
  const seat = scene.seats[i];
  if (!seat) throw new Error('Add a desk first');
  const need = room.needs[String(i)] ?? 'typical';
  const p = listen(scene, seat.x, seat.y);
  const caught = Math.round(wordsCaught(experienced(p.sti, need), room.age) * 100);
  const [W, H, k] = [1200, 630, 2];
  const c = document.createElement('canvas');
  c.width = W * k;
  c.height = H * k;
  const x = c.getContext('2d');
  if (!x) throw new Error('This browser cannot draw the picture');
  x.scale(k, k);
  const wall = 442;
  x.fillStyle = '#f1f4f1';
  x.fillRect(0, 0, W, wall);
  x.fillStyle = '#b5cfc4';
  x.fillRect(0, wall, W, H - wall);
  x.fillStyle = '#16225c';
  x.textBaseline = 'alphabetic';
  x.font = '720 30px "Besley Variable", serif';
  x.fillText(room.name, 64, 78);

  const letters = lettersOf(line);
  const ink = inkFor(letters, chances(line, room, scene.T, p, need), hearing === 'student' ? luckOf(line, seed) : null);
  let size = 84;
  const words = line.words.map((w, n) => ({ t: w.t, ink: ink.filter((_, q) => letters[q].word === n) }));
  const wrap = (): Array<typeof words> => {
    x.font = `740 ${size}px "Besley Variable", serif`;
    const rows: Array<typeof words> = [[]];
    let w = 0;
    for (const word of words) {
      const n = x.measureText(`${word.t} `).width;
      if (w + n > W - 120 && rows[rows.length - 1].length) {
        rows.push([]);
        w = 0;
      }
      rows[rows.length - 1].push(word);
      w += n;
    }
    return rows;
  };
  let rows = wrap();
  while (rows.length * size * 1.1 > 262 && size > 26) {
    size -= 3;
    rows = wrap();
  }
  let y = 110 + size * 0.92;
  for (const row of rows) {
    let cx = 62;
    for (const word of row) {
      let before = '';
      Array.from(word.t).forEach((ch, n) => {
        x.fillStyle = `rgb(22 34 92 / ${word.ink[n].toFixed(3)})`;
        x.fillText(ch, cx + x.measureText(before).width, y);
        before += ch;
      });
      cx += x.measureText(`${word.t} `).width;
    }
    y += size * 1.1;
  }
  const h = wordIndex(line, p.earlyE, p.lateE, scene.T, p.noiseE);
  const n = h.useful.length;
  const bars = 122;
  for (let b = 0; b < bars; b++) {
    const [a, z] = [Math.floor((b / bars) * n), Math.max(Math.floor((b / bars) * n) + 1, Math.floor(((b + 1) / bars) * n))];
    const up = Math.min(1, Math.sqrt(Math.max(...h.useful.slice(a, z)) * 0.36)) * 58;
    const down = Math.min(1, Math.sqrt(Math.max(...h.ringing.slice(a, z)) * 0.7)) * 44;
    x.fillStyle = '#16225c';
    x.fillRect(64 + b * 8.8, wall - up, 5.2, up);
    x.globalAlpha = 0.36;
    x.fillRect(64 + b * 8.8, wall, 5.2, down);
    x.globalAlpha = 1;
  }
  x.fillStyle = '#16225c';
  x.fillRect(0, wall - 1, W, 2);
  x.font = '740 76px "Besley Variable", serif';
  x.fillText(String(caught), 62, 580);
  const w = x.measureText(String(caught)).width;
  x.font = '560 25px "Libre Franklin Variable", sans-serif';
  x.fillText('of 100 words reach', 62 + w + 18, 552);
  x.fillText(seat.label.replace('Row', 'row').replace('Seat', 'seat').replace('Table', 'table'), 62 + w + 18, 582);
  x.textAlign = 'right';
  x.font = '720 24px "Besley Variable", serif';
  x.fillText('Back Row', W - 64, 582);
  const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/png'));
  if (!blob) throw new Error('The picture could not be saved');
  download(`${room.name} ${seat.label}.png`, blob);
}

/** The line from this seat as a sound file: today, then after the changes if there are any. */
export async function saveSound(): Promise<void> {
  const { room } = useRoom.getState();
  const { line } = useUi.getState();
  const at = ear.at();
  const place = (r: Room): Parameters<typeof player.clip>[1][number] => {
    const scene = buildScene(r);
    const s = scene.seats[nearestSeat(r, at.x, at.y)] ?? at;
    return { room: r, x: s.x, y: s.y, noise: listen(scene, s.x, s.y).noiseE };
  };
  const bare: Room = { ...room, fixes: [] };
  const blob = await player.clip(line, room.fixes.length ? [place(bare), place(room)] : [place(bare)]);
  download(`${room.name}, ${room.fixes.length ? 'before and after' : 'from the seat'}.wav`, blob);
}
