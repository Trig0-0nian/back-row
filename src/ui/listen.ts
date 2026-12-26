import { player } from '../audio/player.ts';
import { activeRoom, pointAt } from '../state/derive.ts';
import { useRoom } from '../state/room.ts';
import { toast, useUi } from '../state/ui.ts';
import { pulse } from './Stage.tsx';

const here = (): Parameters<typeof player.move>[0] => {
  const room = activeRoom();
  const { ear, face } = useUi.getState();
  return { room, x: ear.x, y: ear.y, noise: pointAt(room, ear).noiseE, face: face ?? undefined };
};

export async function startPlaying(): Promise<void> {
  useUi.setState({ playing: true });
  try {
    await player.play(useUi.getState().line, here());
  } catch (e) {
    useUi.setState({ playing: false });
    toast(e instanceof Error ? e.message : 'The sound did not start', { label: 'Try again', run: () => void startPlaying() });
  }
}

export function stopPlaying(): void {
  player.stop();
  useUi.setState({ playing: false });
}

export const togglePlaying = (): void => {
  if (useUi.getState().playing) stopPlaying();
  else {
    pulse();
    void startPlaying();
  }
};

/** Keep the sound in step with the ear and the room for as long as it plays. */
export function follow(): () => void {
  const offUi = useUi.subscribe((a, b) => {
    if (!a.playing) return;
    if (a.line !== b.line) void startPlaying();
    else if (a.ear !== b.ear || a.view !== b.view || a.face !== b.face) player.move(here());
  });
  const offRoom = useRoom.subscribe((a, b) => {
    if (a.room !== b.room && useUi.getState().playing) player.move(here());
  });
  return () => {
    offUi();
    offRoom();
  };
}
