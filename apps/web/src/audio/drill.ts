import {BEEP_S, type Mic} from './mic';
import {hasHolster, shotMargin, type SoundSignature} from './profile';
import {createShotDetector, type Detection, type DetectorLevels} from './detector';

const BEEP_LISTEN_S = 0.5;
const BEEP_ABOVE_FLOOR_DB = 12;
const BEEP_CONFIRM_S = 0.05;
const LOCKOUT_PAD_S = 0.03;
const SHOT_TIMEOUT_S = 5;
const FIRST_BEEP_EXTRA_S = 1;
const SETTLE_S = 0.5;

export type DrillPhase = {kind: 'waiting'; shot: number} | {kind: 'fire'; shot: number};

export interface HeardSound extends Detection {
  atMs: number;
}

export interface DrillShot {
  timeMs: number | null;
  peakDb: number | null;
  riseDb: number | null;
  sound: HeardSound | null;
  heard: HeardSound[];
}

export interface ShotPicker {
  score: (d: Detection) => number | null;
  minDelayS: number;
  settleS: number;
}

const FIRST_SOUND: ShotPicker = {score: () => 0, minDelayS: 0, settleS: 0};

export function shotPicker(sound: SoundSignature, minDrawMs: number): ShotPicker {
  return {
    score: d => {
      const margin = shotMargin(sound, d);
      return margin >= 0 ? margin : null;
    },
    minDelayS: minDrawMs / 1000,
    settleS: hasHolster(sound) ? SETTLE_S : 0,
  };
}

export interface DrillOptions {
  levels: DetectorLevels;
  noiseFloorDb: number;
  shots: number;
  delayMinMs: number;
  delayMaxMs: number;
  picker?: ShotPicker;
  retryMisses?: boolean;
  listenS?: number;
  onPhase: (p: DrillPhase) => void;
  onShot: (index: number, shot: DrillShot) => void;
}

export function runDrill(mic: Mic, opts: DrillOptions, signal: AbortSignal): Promise<DrillShot[]> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason);
    const picker = opts.picker ?? FIRST_SOUND;
    const detect = createShotDetector(opts.levels);
    const beepDb = opts.noiseFloorDb + BEEP_ABOVE_FLOOR_DB;
    const results: DrillShot[] = [];
    let state: 'beep' | 'listening' = 'beep';
    let beepAt = 0;
    let heardAt: number | null = null;
    let cued = false;
    let loudSince: number | null = null;
    let early: Detection[] = [];
    let start = 0;
    let armedFrom = Infinity;
    let deadline = Infinity;
    let heard: HeardSound[] = [];
    let best: {sound: HeardSound; score: number} | null = null;
    let firstAt = Infinity;

    const delay = () => (opts.delayMinMs + Math.random() * (opts.delayMaxMs - opts.delayMinMs)) / 1000;

    const schedule = (from: number) => {
      beepAt = from + delay();
      heardAt = null;
      cued = false;
      loudSince = null;
      early = [];
      heard = [];
      best = null;
      firstAt = Infinity;
      state = 'beep';
      mic.beep(beepAt);
      opts.onPhase({kind: 'waiting', shot: results.length});
    };

    const consider = (d: Detection) => {
      if (d.t < armedFrom) return;
      const sound = {...d, atMs: Math.round((d.t - start) * 1000)};
      heard.push(sound);
      if (d.t < start + picker.minDelayS) return;
      const score = picker.score(d);
      if (score === null) return;
      firstAt = Math.min(firstAt, d.t);
      if (!best || score > best.score) best = {sound, score};
    };

    const settle = (now: number) => {
      if (best && now >= firstAt + picker.settleS) {
        const {sound} = best;
        return record({timeMs: sound.atMs, peakDb: round1(sound.peakDb), riseDb: round1(sound.riseDb), sound, heard}, now);
      }
      if (best || now <= deadline) return;
      if (opts.retryMisses) schedule(now);
      else record({timeMs: null, peakDb: null, riseDb: null, sound: null, heard}, now);
    };

    const record = (shot: DrillShot, t: number) => {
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
        if (!cued) {
          cued = true;
          opts.onPhase({kind: 'fire', shot: results.length});
        }
        if (hit) early.push(hit);
        if (heardAt === null && f.t <= beepAt + BEEP_LISTEN_S) {
          loudSince = f.peakDb >= beepDb ? (loudSince ?? f.t) : null;
          if (loudSince !== null && f.t - loudSince >= BEEP_CONFIRM_S) heardAt = loudSince;
        }
        if (heardAt === null && f.t <= beepAt + BEEP_LISTEN_S) return;
        start = heardAt ?? beepAt + mic.latencyEstimate;
        armedFrom = start + BEEP_S + LOCKOUT_PAD_S;
        deadline = start + (opts.listenS ?? SHOT_TIMEOUT_S);
        state = 'listening';
        for (const e of early) consider(e);
        return settle(f.t);
      }
      if (hit) consider(hit);
      settle(f.t);
    });

    signal.addEventListener('abort', () => (off(), reject(signal.reason)), {once: true});
    schedule(mic.now + FIRST_BEEP_EXTRA_S);
  });
}

const round1 = (v: number) => Math.round(v * 10) / 10;
