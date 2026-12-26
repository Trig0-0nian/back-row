import * as THREE from 'three';
import type { MaterialId } from '../engine/materials.ts';

export interface Palette {
  ink: string;
  inkRgb: string;
  upper: string;
  lower: string;
  floor: string;
  board: string;
  chalk: string;
  accent: string;
  seatLow: string;
  sky: string;
  dark: boolean;
}

export function palette(): Palette {
  const css = getComputedStyle(document.documentElement);
  const v = (n: string): string => css.getPropertyValue(n).trim();
  const dark = document.documentElement.dataset.theme === 'dark';
  return {
    ink: dark ? '#e9f0e9' : v('--text-primary'),
    inkRgb: v('--ink-rgb'),
    upper: dark ? '#4a5a72' : '#f3f5f1',
    lower: dark ? '#2b615c' : '#a9c9bc',
    floor: dark ? '#3a4d56' : '#d9dfd3',
    board: dark ? '#16302e' : '#22453f',
    chalk: '#f4f7f0',
    accent: v('--accent-primary'),
    seatLow: v('--seat-low'),
    sky: dark ? '#1a2347' : '#dbeaf0',
    dark,
  };
}

const canvas = (w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const x = c.getContext('2d');
  if (!x) throw new Error('No canvas');
  return [c, x];
};

const finish = (c: HTMLCanvasElement, repeat: [number, number] = [1, 1]): THREE.CanvasTexture => {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(...repeat);
  t.anisotropy = 8;
  return t;
};

/** The two-tone paint found in schools the world over, line included. */
export function wallPaint(p: Palette, height: number, brick: boolean): THREE.CanvasTexture {
  const px = 512;
  const [c, x] = canvas(256, px);
  const at = (m: number): number => px - (m / height) * px;
  x.fillStyle = p.upper;
  x.fillRect(0, 0, 256, px);
  x.fillStyle = p.lower;
  x.fillRect(0, at(1.12), 256, px);
  if (brick) {
    x.strokeStyle = p.dark ? 'rgb(255 255 255 / 0.07)' : 'rgb(22 34 92 / 0.09)';
    x.lineWidth = 1;
    const row = (0.15 / height) * px;
    for (let j = 0, y = px; y > 0; j++, y -= row) {
      x.beginPath();
      x.moveTo(0, y);
      x.lineTo(256, y);
      for (let i = 0; i < 4; i++) {
        const q = i * 64 + (j % 2 ? 32 : 0);
        x.moveTo(q, y);
        x.lineTo(q, y - row);
      }
      x.stroke();
    }
  }
  x.fillStyle = p.dark ? '#dfe8df' : '#16225c';
  x.fillRect(0, at(1.14), 256, Math.max(2, (0.035 / height) * px));
  x.fillStyle = p.dark ? '#24404a' : '#7fa597';
  x.fillRect(0, at(0.1), 256, px);
  return finish(c, [1 / 1.4, 1 / height]);
}

export function floorCovering(p: Palette, id: MaterialId): THREE.CanvasTexture {
  const [c, x] = canvas(256, 256);
  x.fillStyle = p.floor;
  x.fillRect(0, 0, 256, 256);
  const line = p.dark ? 'rgb(255 255 255 / 0.09)' : 'rgb(22 34 92 / 0.10)';
  if (id === 'boards') {
    x.fillStyle = p.dark ? '#5b5348' : '#d9c5a0';
    x.fillRect(0, 0, 256, 256);
    x.strokeStyle = p.dark ? 'rgb(0 0 0 / 0.35)' : 'rgb(90 60 20 / 0.28)';
    for (let i = 0; i < 4; i++) {
      x.strokeRect(-2, i * 64, 260, 64);
      x.beginPath();
      x.moveTo((i * 97) % 256, i * 64);
      x.lineTo((i * 97) % 256, i * 64 + 64);
      x.stroke();
    }
  } else if (id === 'thinCarpet') {
    x.fillStyle = p.dark ? '#3b4a66' : '#9fb0bd';
    x.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 5200; i++) {
      const v = (i * 7919) % 65536;
      x.fillStyle = i % 2 ? 'rgb(255 255 255 / 0.10)' : 'rgb(0 0 0 / 0.08)';
      x.fillRect(v % 256, v >> 8, 2, 2);
    }
  } else {
    // Lino and ceramic: two tiles to the metre, every other one a shade down.
    x.fillStyle = line;
    x.fillRect(0, 0, 128, 128);
    x.fillRect(128, 128, 128, 128);
    x.strokeStyle = line;
    x.strokeRect(0.5, 0.5, 255, 255);
  }
  return finish(c, [1, 1]);
}

export function tileCeiling(p: Palette): THREE.CanvasTexture {
  const [c, x] = canvas(128, 128);
  x.fillStyle = p.dark ? '#55657c' : '#fbfcfa';
  x.fillRect(0, 0, 128, 128);
  x.fillStyle = 'rgb(22 34 92 / 0.16)';
  for (let i = 0; i < 90; i++) x.fillRect(8 + ((i * 53) % 112), 8 + ((i * 89) % 112), 1.6, 1.6);
  x.strokeStyle = p.dark ? '#2e3b52' : '#c4cec9';
  x.lineWidth = 5;
  x.strokeRect(0, 0, 128, 128);
  return finish(c, [1 / 0.6, 1 / 0.6]);
}

export function corkBoard(): THREE.CanvasTexture {
  const [c, x] = canvas(256, 256);
  x.fillStyle = '#c9a26e';
  x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2600; i++) {
    const v = (i * 48271) % 65536;
    x.fillStyle = i % 3 ? 'rgb(96 60 24 / 0.22)' : 'rgb(255 236 200 / 0.35)';
    x.fillRect(v % 256, v >> 8, 1 + (i % 4), 1 + (i % 3));
  }
  return finish(c);
}

/** What the class sees on the board: the line, with this seat's gaps in it. */
export class BoardText {
  readonly texture: THREE.CanvasTexture;
  private c: HTMLCanvasElement;
  private x: CanvasRenderingContext2D;
  constructor(private p: Palette) {
    [this.c, this.x] = canvas(1536, 576);
    this.texture = finish(this.c);
    this.texture.generateMipmaps = true;
  }

  draw(words: ReadonlyArray<{ letters: string[]; ink: number[] }>): void {
    const { x, c, p } = this;
    x.fillStyle = p.board;
    x.fillRect(0, 0, c.width, c.height);
    // Old chalk that never quite wipes off.
    x.fillStyle = 'rgb(244 247 240 / 0.035)';
    for (let i = 0; i < 7; i++) x.fillRect((i * 263) % 1300, 40 + i * 74, 420, 46);
    let size = 128;
    const lines = (): Array<typeof words[number][]> => {
      x.font = `680 ${size}px "Besley Variable", Georgia, serif`;
      const out: Array<typeof words[number][]> = [[]];
      let w = 0;
      for (const word of words) {
        const n = x.measureText(`${word.letters.join('')} `).width;
        if (w + n > c.width - 130 && out[out.length - 1].length) {
          out.push([]);
          w = 0;
        }
        out[out.length - 1].push(word);
        w += n;
      }
      return out;
    };
    let rows = lines();
    while (rows.length * size * 1.2 > c.height - 70 && size > 40) {
      size -= 8;
      rows = lines();
    }
    x.textBaseline = 'middle';
    let y = c.height / 2 - ((rows.length - 1) * size * 1.2) / 2;
    for (const row of rows) {
      let cx = 65;
      for (const word of row) {
        const text = word.letters.join('');
        let before = '';
        word.letters.forEach((ch, i) => {
          x.fillStyle = `rgb(244 247 240 / ${word.ink[i].toFixed(2)})`;
          x.fillText(ch, cx + x.measureText(before).width, y);
          before += ch;
        });
        cx += x.measureText(`${text} `).width;
      }
      y += size * 1.2;
    }
    this.texture.needsUpdate = true;
  }
}
