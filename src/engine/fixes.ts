import { canTurn } from './layout.ts';
import type { FixId, Room } from './schema.ts';

export interface Fix {
  id: FixId;
  label: string;
  /** What to do, in one line. */
  detail: (room: Room) => string;
  /** Changes the echo (true) or only the noise and voice levels (false). */
  acoustic: boolean;
  /** Starting price in the room's own currency; 0 means it costs nothing. */
  price: (room: Room) => number;
  /** Why it does not apply here, or null when it does. */
  blocked: (room: Room) => string | null;
  /** The honest downside. */
  catch: string;
}

export const seatCount = (room: Room): number => room.rows * room.cols;
export const glazing = (room: Room): number =>
  room.windows.side === 'none' ? 0 : room.windows.share * room.L * room.H;
export const corkArea = (room: Room): number => Math.min(8, room.W * room.H * 0.5);
export const rugArea = (room: Room): number => Math.min(12, room.L * room.W * 0.3);
export const panelArea = (room: Room): number => Math.min(12, room.L * room.W * 0.35);

const round = (x: number): number => Math.max(1, Math.round(x / 5) * 5);
const m2 = (x: number): string => `${x.toFixed(0)} m²`;

export const FIXES: Record<FixId, Fix> = {
  windows: {
    id: 'windows', label: 'Close the windows', acoustic: false,
    detail: () => 'Shut them while someone is explaining',
    price: () => 0,
    blocked: (r) =>
      r.windows.side === 'none' ? 'No windows' : !r.windows.open ? 'Already closed' : r.noise.road === 0 ? 'No road noise' : null,
    catch: 'The air gets stale. Open them again for silent work.',
  },
  fan: {
    id: 'fan', label: 'Fan on low', acoustic: false,
    detail: () => 'Drop the fan or air unit one speed while teaching',
    price: () => 0,
    blocked: (r) => (r.noise.fan === 0 ? 'No fan noise' : null),
    catch: 'Less cooling on hot days.',
  },
  turn: {
    id: 'turn', label: 'Teach from the long wall', acoustic: true,
    detail: () => 'Turn the desks a quarter so nobody sits far away',
    price: () => 0,
    blocked: (r) => (canTurn(r) ? null : 'The room is not long enough to matter'),
    catch: 'The board and projector have to move too.',
  },
  reseat: {
    id: 'reseat', label: 'Swap seats', acoustic: false,
    detail: () => 'Give the clearest seats to the students who need them',
    price: () => 0,
    blocked: (r) =>
      Object.values(r.needs).some((n) => n !== 'typical') ? null : 'Mark who needs a clearer seat first',
    catch: 'Ask the students first. Nobody likes being moved without a reason.',
  },
  felt: {
    id: 'felt', label: 'Felt under every chair', acoustic: false,
    detail: (r) => `${seatCount(r) * 4} pads, four a chair`,
    price: (r) => round(seatCount(r) * 0.6),
    blocked: (r) => (seatCount(r) === 0 ? 'No chairs' : r.noise.class === 0 ? 'The class is already silent' : null),
    catch: 'Pads wear out. Plan to replace them once a year.',
  },
  door: {
    id: 'door', label: 'Seal the door', acoustic: false,
    detail: () => 'Brush strip at the bottom, foam around the frame',
    price: () => 15,
    blocked: (r) => (r.noise.corridor === 0 ? 'No corridor noise' : null),
    catch: 'Keep it easy to open. It is still an exit.',
  },
  amp: {
    id: 'amp', label: 'Clip-on voice amplifier', acoustic: false,
    detail: () => 'Adds about 8 dB to the teacher',
    price: () => 45,
    blocked: () => null,
    catch: 'It amplifies the echo along with the words.',
  },
  curtains: {
    id: 'curtains', label: 'Heavy curtains', acoustic: true,
    detail: (r) => `${m2(glazing(r))} of dense weave over the glass`,
    price: (r) => round(glazing(r) * 9),
    blocked: (r) => (glazing(r) < 2 ? 'Not enough window' : null),
    catch: 'They only work while they are drawn.',
  },
  cork: {
    id: 'cork', label: 'Cork boards on the back wall', acoustic: true,
    detail: (r) => `${m2(corkArea(r))}, 25 mm thick`,
    price: (r) => round(corkArea(r) * 11),
    blocked: () => null,
    catch: 'Covering them in posters undoes most of it.',
  },
  rug: {
    id: 'rug', label: 'Thick rug at the front', acoustic: true,
    detail: (r) => `${m2(rugArea(r))} of 9 mm pile on felt`,
    price: (r) => round(rugArea(r) * 8),
    blocked: (r) => (r.floor === 'thinCarpet' ? 'The floor is already carpet' : null),
    catch: 'Someone has to clean it, and edges need taping down.',
  },
  panels: {
    id: 'panels', label: 'Cloth panels on the ceiling', acoustic: true,
    detail: (r) => `${m2(panelArea(r))} of 50 mm mineral wool in fabric`,
    price: (r) => round(panelArea(r) * 16),
    blocked: (r) => (r.ceiling === 'acousticTile' ? 'The ceiling is already acoustic' : null),
    catch: 'Use fire-rated cloth and get someone qualified to fix them.',
  },
  tiles: {
    id: 'tiles', label: 'Full acoustic ceiling', acoustic: true,
    detail: (r) => `${m2(r.L * r.W * 0.95)} of mineral tile`,
    price: (r) => round(r.L * r.W * 0.95 * 32),
    blocked: (r) => (r.ceiling === 'acousticTile' ? 'The ceiling is already acoustic' : null),
    catch: 'A building job. Plan it for a holiday.',
  },
};

export const FIX_LIST = Object.values(FIXES);

export const priceOf = (room: Room, id: FixId): number => room.prices[id] ?? FIXES[id].price(room);
export const usable = (room: Room): FixId[] => FIX_LIST.filter((f) => f.blocked(room) === null).map((f) => f.id);
export const totalPrice = (room: Room, ids: readonly FixId[]): number => ids.reduce((s, id) => s + priceOf(room, id), 0);
