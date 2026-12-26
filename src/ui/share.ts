import { encode } from '../state/codec.ts';
import { useRoom } from '../state/room.ts';
import { toast, useUi } from '../state/ui.ts';

export function download(name: string, body: string | Blob, type = 'text/plain'): void {
  const blob = body instanceof Blob ? body : new Blob([body], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name.replace(/[^\p{L}\p{N}._ -]/gu, '');
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** The whole room lives in the link, so there is nothing to upload. */
export function shareLink(): string {
  const { room } = useRoom.getState();
  const { ear, line, seed, own } = useUi.getState();
  const base = location.href.split('#')[0];
  return `${base}#/?r=${encode({ room, ear, line: line.id === own?.id ? undefined : line.id, seed })}`;
}

export async function share(): Promise<void> {
  const url = shareLink();
  const { room } = useRoom.getState();
  const touch = matchMedia('(pointer: coarse)').matches;
  if (touch && navigator.share) {
    try {
      await navigator.share({ title: `${room.name}, heard from the back`, url });
      return;
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return;
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    toast(navigator.onLine ? 'Link copied. It opens this exact room and seat.' : 'Link copied. It will open once the other person is online.');
  } catch {
    history.replaceState(null, '', url);
    toast('The link is in the address bar. Copy it from there.');
  }
}
