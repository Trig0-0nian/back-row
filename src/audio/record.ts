/** Raw microphone capture with every "helpful" filter switched off. */
export interface Take {
  signal: Float32Array;
  rate: number;
}

export function micProblem(err: unknown): string {
  const name = err instanceof DOMException ? err.name : '';
  if (name === 'NotAllowedError') return 'The microphone is blocked. Allow it in the address bar, or use a recording instead.';
  if (name === 'NotFoundError') return 'No microphone found. Use a recording from a phone instead.';
  if (!window.isSecureContext) return 'Browsers only allow the microphone on https or localhost.';
  return 'The microphone did not start. Close other apps that use it and try again.';
}

export async function record(seconds: number, onLevel: (level: number, elapsed: number) => void, signal?: AbortSignal): Promise<Take> {
  if (!navigator.mediaDevices?.getUserMedia) throw new DOMException('No capture', 'NotFoundError');
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 },
  });
  const ctx = new AudioContext();
  try {
    await ctx.resume();
    const src = ctx.createMediaStreamSource(stream);
    const code = `registerProcessor('tap', class extends AudioWorkletProcessor {
      process(i) { if (i[0][0]) this.port.postMessage(i[0][0].slice()); return true; }
    });`;
    const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
    try {
      await ctx.audioWorklet.addModule(url);
    } finally {
      URL.revokeObjectURL(url);
    }
    const tap = new AudioWorkletNode(ctx, 'tap');
    const mute = ctx.createGain();
    mute.gain.value = 0;
    src.connect(tap).connect(mute).connect(ctx.destination);
    const want = Math.round(seconds * ctx.sampleRate);
    const out = new Float32Array(want);
    let n = 0;
    await new Promise<void>((done, fail) => {
      signal?.addEventListener('abort', () => fail(new DOMException('Stopped', 'AbortError')), { once: true });
      tap.port.onmessage = (e: MessageEvent<Float32Array>) => {
        const chunk = e.data;
        let peak = 0;
        for (let i = 0; i < chunk.length && n < want; i++) {
          out[n++] = chunk[i];
          peak = Math.max(peak, Math.abs(chunk[i]));
        }
        onLevel(peak, n / ctx.sampleRate);
        if (n >= want) done();
      };
    });
    return { signal: out, rate: ctx.sampleRate };
  } finally {
    stream.getTracks().forEach((t) => t.stop());
    void ctx.close();
  }
}

export async function readAudioFile(file: File): Promise<Take> {
  if (file.size > 30_000_000) throw new Error('That file is over 30 MB. Trim it to a few seconds first.');
  const ctx = new AudioContext();
  try {
    const buf = await ctx.decodeAudioData(await file.arrayBuffer());
    const mono = new Float32Array(buf.length);
    for (let c = 0; c < buf.numberOfChannels; c++) {
      const d = buf.getChannelData(c);
      for (let i = 0; i < mono.length; i++) mono[i] += d[i] / buf.numberOfChannels;
    }
    return { signal: mono, rate: buf.sampleRate };
  } catch {
    throw new Error('That file is not audio this browser can read. Try WAV, MP3 or M4A.');
  } finally {
    void ctx.close();
  }
}
