import type {Mic} from './mic';
import type {Calibration} from '@dryfire/shared';
import {type DrillPhase, type DrillShot, runDrill} from './drill';

export const QUIET_S = 2;
const SEARCH_ABOVE_FLOOR_DB = 10;
const SEARCH_RISE_DB = 10;
const THRESHOLD_MARGIN_DB = 6;
const MIN_ABOVE_FLOOR_DB = 4;
const RISE_MARGIN = 0.6;
const MIN_RISE_DB = 6;
const MAX_RISE_DB = 30;
const RESET_MS = 3000;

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

export interface HeardShot {
  peakDb: number;
  riseDb: number;
}

export async function listenForShots(
  mic: Mic,
  noiseFloorDb: number,
  count: number,
  on: {phase: (p: DrillPhase) => void; shot: (s: HeardShot) => void},
  signal: AbortSignal,
): Promise<HeardShot[]> {
  const heard = (s: DrillShot): HeardShot => ({peakDb: s.peakDb!, riseDb: s.riseDb!});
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
      onShot: (_, s) => on.shot(heard(s)),
    },
    signal,
  );
  return shots.map(heard);
}

export function deriveCalibration(noiseFloorDb: number, shots: HeardShot[]): Calibration {
  const peaksDb = shots.map(s => round1(s.peakDb));
  const quietest = Math.min(...peaksDb);
  const thresholdDb = Math.max(noiseFloorDb + MIN_ABOVE_FLOOR_DB, quietest - THRESHOLD_MARGIN_DB);
  const weakestRise = Math.min(...shots.map(s => s.riseDb));
  const riseDb = Math.min(MAX_RISE_DB, Math.max(MIN_RISE_DB, weakestRise * RISE_MARGIN));
  return {noiseFloorDb: round1(noiseFloorDb), thresholdDb: round1(thresholdDb), riseDb: round1(riseDb), peaksDb};
}

const round1 = (v: number) => Math.round(v * 10) / 10;
