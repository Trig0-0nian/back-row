import type { DataConnection, Peer as PeerType } from 'peerjs';
import { PEER } from '../config.ts';
import { FromGuest, FromHost } from './protocol.ts';

const PREFIX = 'backrow-check-';
const WAIT = 9000;

export type LinkState = 'connecting' | 'online' | 'local' | 'offline';

const options = (): Record<string, unknown> => {
  const o: Record<string, unknown> = {};
  if (PEER.host) Object.assign(o, { host: PEER.host, port: PEER.port ?? 443, path: PEER.path ?? '/', secure: PEER.host !== 'localhost' && PEER.host !== '127.0.0.1' });
  if (PEER.key) o.key = PEER.key;
  return o;
};

const channel = (code: string): BroadcastChannel | null => ('BroadcastChannel' in window ? new BroadcastChannel(PREFIX + code) : null);

export interface Host {
  send: (to: string, msg: FromHost) => void;
  all: (msg: FromHost) => void;
  retry: () => void;
  close: () => void;
}

/**
 * The teacher's end. Phones connect straight to this browser over WebRTC;
 * the public broker only introduces them. Tabs in the same browser can join
 * through a BroadcastChannel, which works with no network at all.
 */
export function openHost(code: string, onMessage: (from: string, m: FromGuest) => void, onState: (s: LinkState) => void, onLeave: (id: string) => void): Host {
  const links = new Map<string, DataConnection>();
  const nearby = new Set<string>();
  const local = channel(code);
  let peer: PeerType | null = null;
  let closed = false;
  let clashes = 0;

  if (local) {
    local.onmessage = (e: MessageEvent<unknown>) => {
      const raw = e.data as { up?: unknown };
      if (!raw || raw.up === undefined) return;
      const m = FromGuest.safeParse(raw.up);
      if (!m.success) return;
      nearby.add(m.data.id);
      onMessage(m.data.id, m.data);
    };
  }

  const start = async (): Promise<void> => {
    onState('connecting');
    if (!navigator.onLine && !PEER.host) {
      onState('offline');
      return;
    }
    const { Peer } = await import('peerjs');
    if (closed) return;
    peer?.destroy();
    peer = new Peer(PREFIX + code, options());
    const late = setTimeout(() => onState('offline'), WAIT);
    peer.on('open', () => {
      clearTimeout(late);
      onState('online');
    });
    peer.on('connection', (c) => {
      let who = '';
      c.on('data', (raw) => {
        const m = FromGuest.safeParse(raw);
        if (!m.success) return;
        who = m.data.id;
        links.set(who, c);
        onMessage(who, m.data);
      });
      c.on('close', () => {
        if (who && links.get(who) === c) {
          links.delete(who);
          onLeave(who);
        }
      });
    });
    // Losing the broker only stops newcomers; open links carry on.
    peer.on('disconnected', () => !closed && peer?.reconnect());
    peer.on('error', (e) => {
      if (e.type === 'unavailable-id' && clashes++ < 3) {
        // The broker still holds this code from a reload a moment ago.
        clearTimeout(late);
        setTimeout(() => !closed && void start(), 1500);
        return;
      }
      if (['network', 'server-error', 'socket-error', 'socket-closed', 'browser-incompatible', 'unavailable-id'].includes(e.type)) {
        clearTimeout(late);
        onState('offline');
      }
    });
  };
  void start();

  const send = (to: string, msg: FromHost): void => {
    const c = links.get(to);
    if (c?.open) void c.send(msg);
    else if (nearby.has(to)) local?.postMessage({ down: msg, to });
  };
  return {
    send,
    all: (msg) => {
      links.forEach((c) => c.open && void c.send(msg));
      local?.postMessage({ down: msg });
    },
    retry: () => void start(),
    close: () => {
      closed = true;
      local?.postMessage({ down: { t: 'bye' } satisfies FromHost });
      links.forEach((c) => c.open && void c.send({ t: 'bye' } satisfies FromHost));
      setTimeout(() => {
        local?.close();
        peer?.destroy();
      }, 200);
    },
  };
}

export interface Guest {
  send: (msg: FromGuest) => boolean;
  close: () => void;
}

/** A student's end. Looks in this browser first, then online, and reconnects by itself. */
export function openGuest(code: string, id: string, onMessage: (m: FromHost) => void, onState: (s: LinkState, why?: string) => void): Guest {
  const local = channel(code);
  let peer: PeerType | null = null;
  let conn: DataConnection | null = null;
  let mode: 'none' | 'local' | 'peer' = 'none';
  let closed = false;
  let tries = 0;

  const take = (raw: unknown): void => {
    const m = FromHost.safeParse(raw);
    if (!m.success) return;
    // A goodbye is final. Only a dropped line is worth dialling again.
    if (m.data.t === 'bye') closed = true;
    onMessage(m.data);
  };
  if (local) {
    local.onmessage = (e: MessageEvent<unknown>) => {
      const raw = e.data as { down?: unknown; to?: string };
      if (!raw || raw.down === undefined || (raw.to && raw.to !== id)) return;
      if (mode !== 'local') {
        mode = 'local';
        onState('local');
      }
      take(raw.down);
    };
    local.postMessage({ up: { t: 'hello', id } satisfies FromGuest });
  }

  const again = (why: string): void => {
    if (closed || mode === 'local') return;
    conn = null;
    if (tries++ < 4) {
      onState('connecting');
      setTimeout(() => void dial(), 600 * 2 ** tries);
    } else onState('offline', why);
  };

  const dial = async (): Promise<void> => {
    if (closed || mode === 'local') return;
    const { Peer } = await import('peerjs');
    if (closed) return;
    peer?.destroy();
    peer = new Peer(options());
    const late = setTimeout(() => {
      if (!conn?.open) again('The teacher\'s screen did not answer. Check the code and that both devices are online.');
    }, WAIT);
    peer.on('open', () => {
      const c = (peer as PeerType).connect(PREFIX + code, { reliable: true });
      conn = c;
      c.on('open', () => {
        clearTimeout(late);
        mode = 'peer';
        tries = 0;
        onState('online');
        void c.send({ t: 'hello', id } satisfies FromGuest);
      });
      c.on('data', take);
      c.on('close', () => {
        mode = 'none';
        again('The connection to the teacher was lost.');
      });
    });
    peer.on('error', (e) => {
      clearTimeout(late);
      if (e.type === 'peer-unavailable') onState('offline', 'No class is running with that code. Check it on the teacher\'s screen.');
      else again('The class could not be reached. Check that this phone is online.');
    });
  };
  setTimeout(() => {
    if (mode === 'none') void dial();
  }, 450);

  return {
    send: (msg) => {
      if (mode === 'peer' && conn?.open) {
        void conn.send(msg);
        return true;
      }
      if (mode === 'local' && local) {
        local.postMessage({ up: msg });
        return true;
      }
      return false;
    },
    close: () => {
      closed = true;
      local?.close();
      peer?.destroy();
    },
  };
}
