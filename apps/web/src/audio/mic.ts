const WORKLET = `
class DryFireMeter extends AudioWorkletProcessor {
  constructor() {
    super();
    this.last = 0;
  }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch && ch.length) {
      let peak = 0;
      let sum = 0;
      let diff = 0;
      let crossings = 0;
      let prev = this.last;
      for (let i = 0; i < ch.length; i++) {
        const x = ch[i];
        const v = Math.abs(x);
        if (v > peak) peak = v;
        sum += x * x;
        const d = x - prev;
        diff += d * d;
        if ((x >= 0) !== (prev >= 0)) crossings++;
        prev = x;
      }
      this.last = prev;
      const n = ch.length;
      this.port.postMessage({t: currentTime, peak, rms: Math.sqrt(sum / n), hf: Math.sqrt(diff / n), zcr: crossings / n});
    }
    return true;
  }
}
registerProcessor('dryfire-meter', DryFireMeter);
`;

const SILENCE_DB = -120;
export const BEEP_S = 0.2;
const BEEP_HZ = 2700;
const BEEP_RAMP_S = 0.005;
const BEEP_GAIN = 0.9;
const RESUME_TIMEOUT_MS = 3000;

export interface Frame {
  t: number;
  peakDb: number;
  rmsDb: number;
  brightDb: number;
  zcr: number;
}

type RawFrame = {t: number; peak: number; rms: number; hf: number; zcr: number};

type FrameListener = (f: Frame) => void;

const toDb = (v: number) => (v > 0 ? Math.min(0, Math.max(SILENCE_DB, 20 * Math.log10(v))) : SILENCE_DB);

async function resumeOrFail(ctx: AudioContext, started: Promise<void>) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('The browser didn’t start audio. Tap the button again.')), RESUME_TIMEOUT_MS);
  });
  try {
    await Promise.race([started.then(() => (ctx.state === 'running' ? undefined : ctx.resume())), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

export class Mic {
  private listeners = new Set<FrameListener>();
  private closed = false;

  private constructor(
    readonly ctx: AudioContext,
    private stream: MediaStream,
  ) {}

  static async open(): Promise<Mic> {
    if (!navigator.mediaDevices?.getUserMedia)
      throw new Error('This browser can’t use the microphone. Open MyDryFire over HTTPS in a current browser.');
    const ctx = new AudioContext({latencyHint: 'interactive'});
    const resumed = ctx.resume();
    const stream = await navigator.mediaDevices
      .getUserMedia({audio: {echoCancellation: false, noiseSuppression: false, autoGainControl: false}})
      .catch((e: unknown) => {
        void ctx.close();
        if (e instanceof DOMException && e.name === 'NotAllowedError') throw new Error('Allow microphone access so MyDryFire can hear your shots.');
        throw e;
      });
    try {
      await resumeOrFail(ctx, resumed);
      const url = URL.createObjectURL(new Blob([WORKLET], {type: 'text/javascript'}));
      await ctx.audioWorklet.addModule(url).finally(() => URL.revokeObjectURL(url));
      const mic = new Mic(ctx, stream);
      const node = new AudioWorkletNode(ctx, 'dryfire-meter', {numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1, channelCountMode: 'explicit'});
      node.port.onmessage = (e: MessageEvent<RawFrame>) => mic.emit(e.data);
      const mute = ctx.createGain();
      mute.gain.value = 0;
      ctx.createMediaStreamSource(stream).connect(node).connect(mute).connect(ctx.destination);
      return mic;
    } catch (e) {
      for (const track of stream.getTracks()) track.stop();
      void ctx.close();
      throw e;
    }
  }

  get now() {
    return this.ctx.currentTime;
  }

  get latencyEstimate() {
    return (this.ctx.outputLatency || 0) + (this.ctx.baseLatency || 0);
  }

  onFrame(listener: FrameListener): () => void {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  beep(at: number) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.frequency.value = BEEP_HZ;
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(BEEP_GAIN, at + BEEP_RAMP_S);
    gain.gain.setValueAtTime(BEEP_GAIN, at + BEEP_S - BEEP_RAMP_S);
    gain.gain.linearRampToValueAtTime(0, at + BEEP_S);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(at);
    osc.stop(at + BEEP_S + 0.05);
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    this.listeners.clear();
    for (const track of this.stream.getTracks()) track.stop();
    void this.ctx.close();
  }

  private emit(raw: RawFrame) {
    const frame = {
      t: raw.t,
      peakDb: toDb(raw.peak),
      rmsDb: toDb(raw.rms),
      brightDb: raw.rms > 0 && raw.hf > 0 ? 20 * Math.log10(raw.hf / raw.rms) : SILENCE_DB,
      zcr: raw.zcr,
    };
    for (const l of this.listeners) l(frame);
  }
}
