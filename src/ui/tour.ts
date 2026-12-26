import { PRESETS } from '../data/presets.ts';
import { LINES } from '../data/lines.ts';
import { planFixes, within } from '../engine/plan.ts';
import { useRoom } from '../state/room.ts';
import { toast, useUi } from '../state/ui.ts';
import { ear, landmark } from './ear.ts';
import { startPlaying, stopPlaying } from './listen.ts';
import { go } from '../state/route.ts';
import { useSchool } from '../state/school.ts';

/** A fixed one-minute run through the app. Same rooms, same moves, every time. */
let running = 0;

const wait = (ms: number, id: number): Promise<void> =>
  new Promise((ok, no) => setTimeout(() => (id === running ? ok() : no(new Error('stopped'))), ms));

export function endTour(): void {
  if (!useUi.getState().touring) return;
  running++;
  useUi.setState({ touring: false });
}

export async function startTour(): Promise<void> {
  const id = ++running;
  const say = (text: string): void => toast(text);
  const { open, edit } = useRoom.getState();
  try {
    useUi.setState({ touring: true, view: 'now', hearing: 'average', panel: 'seat', line: LINES[0], palette: false });
    open(PRESETS[0].room);
    ear.sit(landmark('front'), true);
    say('Front row');
    await startPlaying();
    await wait(6500, id);
    say('Now the back row');
    ear.sit(landmark('back'));
    await wait(8500, id);
    useUi.setState({ panel: 'fix', budget: 200 });
    say('What would 200 fix?');
    await wait(4200, id);
    const best = within(planFixes({ ...PRESETS[0].room, fixes: [] }), 200);
    edit({ fixes: best.fixes });
    say('Same seat, same voice, after the changes');
    await wait(8500, id);
    say('Now sit down in it');
    go('sit');
    await wait(9000, id);
    useUi.setState({ view: 'before' });
    say('Today');
    await wait(6500, id);
    useUi.setState({ view: 'now' });
    say('After the changes');
    await wait(7000, id);
    stopPlaying();
    go('school');
    say('Then do the whole school');
    for (const v of [0, 100, 250, 500, 1000, 2000, 4000]) {
      await wait(v ? 900 : 3200, id);
      useSchool.setState({ budget: v });
    }
    await wait(2600, id);
    go('');
    useUi.setState({ touring: false });
    toast('That is the whole idea. The room is yours now.', { label: 'Start fresh', run: () => open(PRESETS[0].room) });
  } catch {
    stopPlaying();
  }
}
