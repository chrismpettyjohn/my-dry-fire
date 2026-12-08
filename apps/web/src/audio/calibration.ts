import type {Mic} from './mic';
import type {Detection} from './detector';
import {fit, profileOf, shotMargin} from './profile';
import type {Calibration, SoundFeatures, SoundSignature} from '@dryfire/shared';
import {type DrillPhase, type DrillShot, type HeardSound, runDrill} from './drill';

export const QUIET_S = 2;
const SEARCH_ABOVE_FLOOR_DB = 10;
const SEARCH_RISE_DB = 10;
const THRESHOLD_MARGIN_DB = 6;
const MIN_ABOVE_FLOOR_DB = 4;
const RISE_MARGIN = 0.6;
const MIN_RISE_DB = 6;
const MAX_RISE_DB = 30;
const RESET_MS = 3000;
const DRAW_RESET_MS = 4000;
const DRAW_SETTLE_S = 2.5;
const MIN_DRAW_SHARE = 0.6;

const percentile = (values: number[], p: number) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] ?? -120;
};

export function measureNoiseFloor(mic: Mic, signal: AbortSignal): Promise<number> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason);
    const peaks: number[] = [];
    const end = mic.now + QUIET_S;
    const off = mic.onFrame(f => {
      peaks.push(f.peakDb);
      if (f.t < end) return;
      off();
      resolve(percentile(peaks, 0.95));
    });
    signal.addEventListener('abort', () => (off(), reject(signal.reason)), {once: true});
  });
}

export type HeardShot = Detection;

interface Listeners<T> {
  phase: (p: DrillPhase) => void;
  shot: (s: T) => void;
}

export async function listenForShots(
  mic: Mic,
  noiseFloorDb: number,
  count: number,
  on: Listeners<HeardShot>,
  signal: AbortSignal,
): Promise<HeardShot[]> {
  const shots = await runDrill(
    mic,
    {
      levels: {thresholdDb: noiseFloorDb + SEARCH_ABOVE_FLOOR_DB, riseDb: SEARCH_RISE_DB},
      noiseFloorDb,
      shots: count,
      delayMinMs: RESET_MS,
      delayMaxMs: RESET_MS,
      retryMisses: true,
      onPhase: on.phase,
      onShot: (_, s) => on.shot(s.sound!),
    },
    signal,
  );
  return shots.map(s => s.sound!);
}

export interface HeardDraw {
  shot: HeardSound;
  holster: HeardSound[];
}

export async function listenForDraws(
  mic: Mic,
  levels: Calibration,
  count: number,
  on: Listeners<HeardDraw>,
  signal: AbortSignal,
): Promise<HeardDraw[]> {
  const shot = levels.sound.shot;
  const draws = await runDrill(
    mic,
    {
      levels,
      noiseFloorDb: levels.noiseFloorDb,
      shots: count,
      delayMinMs: DRAW_RESET_MS,
      delayMaxMs: DRAW_RESET_MS,
      retryMisses: true,
      picker: {score: d => fit(shot, d), minDelayS: 0, settleS: DRAW_SETTLE_S},
      onPhase: on.phase,
      onShot: (_, s) => on.shot(drawOf(s)),
    },
    signal,
  );
  return draws.map(drawOf);
}

const drawOf = (d: DrillShot): HeardDraw => ({shot: d.sound!, holster: d.heard.filter(h => h.t < d.sound!.t)});

export function deriveCalibration(noiseFloorDb: number, shots: HeardShot[]): Calibration {
  const peaksDb = shots.map(s => round1(s.peakDb));
  const quietest = Math.min(...peaksDb);
  const thresholdDb = Math.max(noiseFloorDb + MIN_ABOVE_FLOOR_DB, quietest - THRESHOLD_MARGIN_DB);
  const weakestRise = Math.min(...shots.map(s => s.riseDb));
  const riseDb = Math.min(MAX_RISE_DB, Math.max(MIN_RISE_DB, weakestRise * RISE_MARGIN));
  return {
    noiseFloorDb: round1(noiseFloorDb),
    thresholdDb: round1(thresholdDb),
    riseDb: round1(riseDb),
    peaksDb,
    sound: {shot: profileOf(shots.map(features))!, holster: null, minDrawMs: null, fastestDrawMs: null},
  };
}

export function withDraws(cal: Calibration, shots: HeardShot[], draws: HeardDraw[]): Calibration {
  if (!draws.length) return cal;
  const fastestDrawMs = Math.min(...draws.map(d => d.shot.atMs));
  const sound: SoundSignature = {
    shot: profileOf([...shots, ...draws.map(d => d.shot)].map(features))!,
    holster: profileOf(draws.flatMap(d => d.holster).map(features)),
    minDrawMs: Math.round(fastestDrawMs * MIN_DRAW_SHARE),
    fastestDrawMs,
  };
  return {...cal, sound};
}

export function separation(sound: SoundSignature, shots: HeardShot[], draws: HeardDraw[]) {
  const asShot = [...shots, ...draws.map(d => d.shot)];
  const asHolster = draws.flatMap(d => d.holster);
  const minDelay = sound.minDrawMs ?? 0;
  const holsterCaught = asHolster.filter(h => h.atMs < minDelay || shotMargin(sound, h) < 0).length;
  const shotsKept = asShot.filter(s => shotMargin(sound, s) >= 0).length;
  return {holsterCaught, holsterTotal: asHolster.length, shotsKept, shotsTotal: asShot.length};
}

const features = ({peakDb, durationMs, brightDb, zcr}: SoundFeatures): SoundFeatures => ({peakDb, durationMs, brightDb, zcr});
const round1 = (v: number) => Math.round(v * 10) / 10;
