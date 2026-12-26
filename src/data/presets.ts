import type { Room } from '../engine/schema.ts';

export interface Preset {
  id: string;
  note: string;
  room: Room;
}

const base: Room = {
  v: 1, name: 'Room 12', L: 9.4, W: 7, H: 3.1,
  walls: 'plaster', floor: 'tileFloor', ceiling: 'boardOnBattens',
  windows: { side: 'left', share: 0.35, open: true },
  layout: 'pairs', rows: 5, cols: 6, filled: 1,
  teacher: { x: 1, y: 1.9 }, voice: 68,
  noise: { road: 2, fan: 1, class: 2, corridor: 1 },
  age: 'middle', needs: {}, fixes: [], prices: {}, currency: '$',
  measured: { absorb: null, noise: null },
};

/** Sample rooms. Sizes and finishes are typical; none is a real school. */
export const PRESETS: Preset[] = [
  {
    id: 'room-12', note: 'Hard walls, windows on a road',
    room: { ...base, needs: { '25': 'learning', '22': 'hoh', '16': 'fluent' } },
  },
  {
    id: 'hall', note: 'High ceiling, long echo',
    room: {
      ...base, name: 'Half of the old hall', L: 11.5, W: 8, H: 4.6, walls: 'brick', floor: 'boards',
      windows: { side: 'right', share: 0.25, open: false }, layout: 'rows', rows: 6, cols: 6,
      teacher: { x: 1.1, y: 2.3 }, noise: { road: 1, fan: 0, class: 2, corridor: 2 }, age: 'teen', needs: { '31': 'fluent' },
    },
  },
  {
    id: 'cabin', note: 'Thin walls, loud air unit',
    room: {
      ...base, name: 'The cabin', L: 8.4, W: 6, H: 2.5, walls: 'drywall', floor: 'thinCarpet', ceiling: 'boardOnBattens',
      windows: { side: 'right', share: 0.2, open: false }, layout: 'groups', rows: 4, cols: 6,
      teacher: { x: 1, y: 1.6 }, noise: { road: 1, fan: 3, class: 2, corridor: 0 }, age: 'early', needs: { '20': 'learning', '9': 'hoh' },
    },
  },
  {
    id: 'lab', note: 'Long room, fans running',
    room: {
      ...base, name: 'Science lab', L: 12.5, W: 7.4, H: 3.2, walls: 'ceramic', floor: 'ceramic',
      windows: { side: 'left', share: 0.4, open: true }, layout: 'rows', rows: 6, cols: 6,
      teacher: { x: 1.2, y: 2.1 }, voice: 70, noise: { road: 1, fan: 2, class: 1, corridor: 1 }, age: 'teen', needs: { '33': 'learning', '28': 'learning' },
    },
  },
  {
    id: 'seminar', note: 'Horseshoe, carpet, acoustic ceiling',
    room: {
      ...base, name: 'Seminar room', L: 8, W: 7.4, H: 2.8, walls: 'drywall', floor: 'thinCarpet', ceiling: 'acousticTile',
      windows: { side: 'left', share: 0.3, open: false }, layout: 'horseshoe', rows: 4, cols: 5,
      teacher: { x: 1, y: 2.1 }, voice: 64, noise: { road: 1, fan: 1, class: 1, corridor: 1 }, age: 'teen', needs: {},
    },
  },
];

export const DEFAULT_ROOM = PRESETS[0].room;
