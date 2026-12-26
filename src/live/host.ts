import { create } from 'zustand';
import { makeItems, parseSets, RHYMES, simulate, type Item, type Tally } from '../engine/check.ts';
import type { Room } from '../engine/schema.ts';
import { buildScene } from '../engine/scene.ts';
import { newCode, type FromGuest, type PlanMsg, type Step } from './protocol.ts';
import { openHost, type Host, type LinkState } from './transport.ts';

export type Way = 'phones' | 'paper' | 'rehearsal';

interface HostState {
  code: string;
  seed: number;
  way: Way;
  link: LinkState;
  phase: Step['phase'];
  index: number;
  items: Item[];
  custom: string;
  /** Who holds which seat. */
  holders: Record<string, number>;
  /** Chosen option per seat and word. */
  answers: Record<number, Record<number, number>>;
  /** Scores typed in from paper, right answers per seat. */
  paper: Record<number, number>;
}

const COUNT = 12;
const fresh = (): HostState => {
  const seed = 1 + Math.floor(Math.random() * 9998);
  return {
    code: newCode(), seed, way: 'phones', link: 'connecting', phase: 'lobby', index: 0,
    items: makeItems(seed, COUNT), custom: '', holders: {}, answers: {}, paper: {},
  };
};

export const useHost = create<HostState>(fresh);

let host: Host | null = null;
let plan: PlanMsg | null = null;

const step = (): Step => {
  const s = useHost.getState();
  return { phase: s.phase, index: s.index, total: s.items.length, options: s.phase === 'word' ? s.items[s.index].options : [] };
};
const taken = (): number[] => [...new Set(Object.values(useHost.getState().holders))];

function receive(from: string, m: FromGuest): void {
  const s = useHost.getState();
  switch (m.t) {
    case 'hello':
      if (plan) host?.send(from, { t: 'room', plan, taken: taken(), step: step() });
      if (s.holders[from] !== undefined) host?.send(from, { t: 'seated', seat: s.holders[from] });
      return;
    case 'sit': {
      const other = Object.entries(s.holders).some(([id, seat]) => seat === m.seat && id !== from);
      if (other || !plan || m.seat >= plan.seats.length) {
        host?.send(from, { t: 'no', why: 'Someone is already sitting there. Pick your own seat.' });
        host?.send(from, { t: 'taken', taken: taken() });
        return;
      }
      useHost.setState({ holders: { ...s.holders, [from]: m.seat } });
      host?.send(from, { t: 'seated', seat: m.seat });
      host?.all({ t: 'taken', taken: taken() });
      return;
    }
    case 'answer':
      if (s.holders[from] !== m.seat) {
        host?.send(from, { t: 'no', n: m.n, why: 'Pick your seat again.' });
        return;
      }
      if (s.phase !== 'word' || m.item !== s.index || m.choice >= s.items[s.index].options.length) {
        host?.send(from, { t: 'no', n: m.n, why: 'That word has passed.' });
        return;
      }
      useHost.setState({ answers: { ...s.answers, [m.seat]: { ...s.answers[m.seat], [m.item]: m.choice } } });
      host?.send(from, { t: 'ack', n: m.n });
  }
}

export const hostActions = {
  open(room: Room): void {
    const scene = buildScene(room);
    plan = {
      name: room.name, L: room.L, W: room.W,
      seats: scene.seats.map((s) => [Math.round(s.x * 100) / 100, Math.round(s.y * 100) / 100, s.label]),
      talker: [scene.talker.x, scene.talker.y],
    };
    host?.close();
    host = openHost(
      useHost.getState().code, receive,
      (link) => useHost.setState({ link }),
      // Keep the seat: a phone that sleeps comes back with the same id.
      () => undefined,
    );
  },
  close(): void {
    host?.close();
    host = null;
  },
  retry: (): void => host?.retry(),
  way(way: Way): void {
    useHost.setState({ way, answers: {}, paper: {}, phase: 'lobby', index: 0 });
    host?.all({ t: 'step', step: step() });
  },
  words(custom: string): number {
    const sets = parseSets(custom);
    const s = useHost.getState();
    useHost.setState({ custom, items: makeItems(s.seed, COUNT, sets.length >= 4 ? sets : RHYMES) });
    return sets.length;
  },
  start(): void {
    useHost.setState({ phase: 'word', index: 0, answers: {}, paper: {} });
    host?.all({ t: 'step', step: step() });
  },
  next(): void {
    const s = useHost.getState();
    if (s.index + 1 < s.items.length) useHost.setState({ index: s.index + 1 });
    else useHost.setState({ phase: 'done' });
    host?.all({ t: 'step', step: step() });
  },
  finish(): void {
    useHost.setState({ phase: 'done' });
    host?.all({ t: 'step', step: step() });
  },
  again(): void {
    const s = useHost.getState();
    const seed = (s.seed % 9998) + 1;
    const sets = parseSets(s.custom);
    useHost.setState({ seed, items: makeItems(seed, COUNT, sets.length >= 4 ? sets : RHYMES), phase: 'lobby', index: 0, answers: {}, paper: {} });
    host?.all({ t: 'step', step: step() });
  },
  score(seat: number, k: number | null): void {
    const paper = { ...useHost.getState().paper };
    if (k === null) delete paper[seat];
    else paper[seat] = k;
    useHost.setState({ paper });
  },
  rehearse(room: Room): void {
    const s = useHost.getState();
    const answers: HostState['answers'] = {};
    simulate(room, s.items, s.seed, 5).forEach((choices, seat) => {
      answers[seat] = Object.fromEntries(choices.map((c, i) => [i, c]));
    });
    useHost.setState({ way: 'rehearsal', answers, phase: 'done' });
  },
};

export function tallies(s: Pick<HostState, 'way' | 'items' | 'answers' | 'paper'>): Map<number, Tally> {
  const out = new Map<number, Tally>();
  if (s.way === 'paper') {
    Object.entries(s.paper).forEach(([seat, k]) => out.set(Number(seat), { n: s.items.length, k }));
    return out;
  }
  Object.entries(s.answers).forEach(([seat, a]) => {
    const got = Object.entries(a);
    if (got.length) out.set(Number(seat), { n: got.length, k: got.filter(([i, c]) => s.items[Number(i)]?.answer === c).length });
  });
  return out;
}
