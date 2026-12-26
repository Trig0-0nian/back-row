import type { Reply, Request, Results } from './protocol.ts';

interface Waiting {
  resolve: (v: never) => void;
  reject: (e: Error) => void;
}

/** One worker for slow searches, one for audio, so dragging never waits. */
class Lane {
  private worker: Worker | null = null;
  private waiting = new Map<number, Waiting>();
  private next = 1;

  private start(): Worker {
    const w = new Worker(new URL('./engine.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e: MessageEvent<Reply>) => {
      const job = this.waiting.get(e.data.id);
      if (!job) return;
      this.waiting.delete(e.data.id);
      if (e.data.ok) job.resolve(e.data.value as never);
      else job.reject(new Error(e.data.error));
    };
    w.onerror = () => {
      // Drop the broken worker. The next request starts a fresh one.
      const jobs = [...this.waiting.values()];
      this.waiting.clear();
      w.terminate();
      this.worker = null;
      for (const j of jobs) j.reject(new Error('The calculation stopped unexpectedly'));
    };
    return w;
  }

  ask<K extends Request['kind']>(request: Extract<Request, { kind: K }>): Promise<Results[K]> {
    this.worker ??= this.start();
    const id = this.next++;
    return new Promise<Results[K]>((resolve, reject) => {
      this.waiting.set(id, { resolve: resolve as (v: never) => void, reject });
      this.worker?.postMessage({ id, request });
    });
  }
}

const calc = new Lane();
const search = new Lane();
const audio = new Lane();

export const engine = {
  map: (room: Extract<Request, { kind: 'map' }>['room']) => calc.ask({ kind: 'map', room }),
  plan: (room: Extract<Request, { kind: 'plan' }>['room']) => search.ask({ kind: 'plan', room }),
  beds: (rate: number) => audio.ask({ kind: 'beds', rate }),
  impulse: (q: Omit<Extract<Request, { kind: 'impulse' }>, 'kind'>) => audio.ask({ kind: 'impulse', ...q }),
};
