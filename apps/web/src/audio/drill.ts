import {BEEP_S, type Mic} from './mic';
import {createShotDetector} from './detector';
import type {Calibration, ShotInput} from '@dryfire/shared';

const BEEP_LISTEN_S = 0.5;
const BEEP_ABOVE_FLOOR_DB = 12;
const LOCKOUT_PAD_S = 0.03;
const SHOT_TIMEOUT_S = 5;
const FIRST_BEEP_EXTRA_S = 1;

export type DrillPhase = {kind: 'waiting'; shot: number} | {kind: 'fire'; shot: number};

export interface DrillOptions {
  weapon: Calibration;
  shots: number;
  delayMinMs: number;
  delayMaxMs: number;
  onPhase: (p: DrillPhase) => void;
  onShot: (index: number, shot: ShotInput) => void;
}

export function runDrill(mic: Mic, opts: DrillOptions, signal: AbortSignal): Promise<ShotInput[]> {
  return new Promise((resolve, reject) => {
    const detect = createShotDetector(opts.weapon);
    const beepDb = opts.weapon.noiseFloorDb + BEEP_ABOVE_FLOOR_DB;
    const results: ShotInput[] = [];
    let state: 'beep' | 'listening' = 'beep';
    let beepAt = 0;
    let heardAt: number | null = null;
    let start = 0;
    let armedFrom = Infinity;
    let deadline = Infinity;

    const delay = () => (opts.delayMinMs + Math.random() * (opts.delayMaxMs - opts.delayMinMs)) / 1000;

    const schedule = (from: number) => {
      beepAt = from + delay();
      heardAt = null;
      state = 'beep';
      mic.beep(beepAt);
      opts.onPhase({kind: 'waiting', shot: results.length});
    };

    const record = (shot: ShotInput, t: number) => {
      opts.onShot(results.length, shot);
      results.push(shot);
      if (results.length < opts.shots) return schedule(t);
      off();
      resolve(results);
    };

    const off = mic.onFrame(f => {
      const hit = detect(f);
      if (state === 'beep') {
        if (f.t < beepAt) return;
        if (heardAt === null && f.peakDb >= beepDb && f.t <= beepAt + BEEP_LISTEN_S) heardAt = f.t;
        if (heardAt === null && f.t <= beepAt + BEEP_LISTEN_S) return;
        start = heardAt ?? beepAt + mic.latencyEstimate;
        armedFrom = start + BEEP_S + LOCKOUT_PAD_S;
        deadline = start + SHOT_TIMEOUT_S;
        state = 'listening';
        opts.onPhase({kind: 'fire', shot: results.length});
        return;
      }
      if (hit && hit.t >= armedFrom) record({timeMs: Math.round((hit.t - start) * 1000), peakDb: Math.round(hit.peakDb * 10) / 10}, f.t);
      else if (f.t > deadline) record({timeMs: null, peakDb: null}, f.t);
    });

    signal.addEventListener('abort', () => (off(), reject(signal.reason)), {once: true});
    schedule(mic.now + FIRST_BEEP_EXTRA_S);
  });
}
