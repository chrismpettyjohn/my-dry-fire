import type {Mic} from './mic';
import type {Detection, DetectorLevels} from './detector';
import {profileOf, shotLikeness, shotMargin, type SoundSignature} from './profile';
import {type DrillPhase, type DrillShot, type HeardSound, runDrill, type ShotPicker} from './drill';
import type {HolsterCalibration, ShotCalibration, SoundFeatures, SoundProfile} from '@dryfire/shared';

export const QUIET_S = 2;
const SEARCH_ABOVE_FLOOR_DB = 10;
const SEARCH_RISE_DB = 10;
const THRESHOLD_MARGIN_DB = 6;
const MIN_ABOVE_FLOOR_DB = 4;
const MIN_HEADROOM_DB = 3;
const RISE_MARGIN = 0.6;
const MIN_RISE_DB = 6;
const MAX_RISE_DB = 30;
const RESET_MS = 3000;
const HOLSTER_RESET_MS = 1500;
const HOLSTER_LISTEN_S = 3;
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
      resolve(round1(percentile(peaks, 0.95)));
    });
    signal.addEventListener('abort', () => (off(), reject(signal.reason)), {once: true});
  });
}

interface Listeners<T> {
  phase: (p: DrillPhase) => void;
  heard: (s: T) => void;
}

const searchLevels = (noiseFloorDb: number): DetectorLevels => ({thresholdDb: noiseFloorDb + SEARCH_ABOVE_FLOOR_DB, riseDb: SEARCH_RISE_DB});

export type HolsterMove = 'draw' | 'tuck';

export const holsterMove = (beep: number): HolsterMove => (beep % 2 ? 'tuck' : 'draw');

export interface HeardMove {
  move: HolsterMove;
  sounds: HeardSound[];
}

const COLLECT_ALL: ShotPicker = {score: () => null, minDelayS: 0, settleS: 0};

export async function listenForHolster(
  mic: Mic,
  noiseFloorDb: number,
  count: number,
  on: Listeners<HeardMove>,
  signal: AbortSignal,
): Promise<HeardMove[]> {
  const moveOf = (i: number, s: DrillShot): HeardMove => ({move: holsterMove(i), sounds: s.heard});
  const moves = await runDrill(
    mic,
    {
      levels: searchLevels(noiseFloorDb),
      noiseFloorDb,
      shots: count * 2,
      delayMinMs: HOLSTER_RESET_MS,
      delayMaxMs: HOLSTER_RESET_MS,
      listenS: HOLSTER_LISTEN_S,
      picker: COLLECT_ALL,
      onPhase: on.phase,
      onShot: (i, s) => on.heard(moveOf(i, s)),
    },
    signal,
  );
  return moves.map((s, i) => moveOf(i, s));
}

export const soundsOf = (moves: HeardMove[], move: HolsterMove) => moves.filter(m => m.move === move).flatMap(m => m.sounds);

export function holsterCalibration(moves: HeardMove[]): HolsterCalibration {
  return {draw: profileOf(soundsOf(moves, 'draw').map(features)), tuck: profileOf(soundsOf(moves, 'tuck').map(features))};
}

export type HeardShot = Detection;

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
      levels: searchLevels(noiseFloorDb),
      noiseFloorDb,
      shots: count,
      delayMinMs: RESET_MS,
      delayMaxMs: RESET_MS,
      retryMisses: true,
      onPhase: on.phase,
      onShot: (_, s) => on.heard(s.sound!),
    },
    signal,
  );
  return shots.map(s => s.sound!);
}

export interface ReadyShots {
  peaksDb: number[];
  riseDb: number;
  profile: SoundProfile;
}

export function readyShots(shots: HeardShot[]): ReadyShots {
  const weakestRise = Math.min(...shots.map(s => s.riseDb));
  return {
    peaksDb: shots.map(s => round1(s.peakDb)),
    riseDb: round1(Math.min(MAX_RISE_DB, Math.max(MIN_RISE_DB, weakestRise * RISE_MARGIN))),
    profile: profileOf(shots.map(features))!,
  };
}

export interface HeardDraw {
  shot: HeardSound;
  holster: HeardSound[];
}

export async function listenForDraws(
  mic: Mic,
  noiseFloorDb: number,
  ready: ReadyShots,
  holster: HolsterCalibration,
  count: number,
  on: Listeners<HeardDraw>,
  signal: AbortSignal,
): Promise<HeardDraw[]> {
  const sig = signatureOf(holster, ready);
  const draws = await runDrill(
    mic,
    {
      levels: detectorLevels(noiseFloorDb, ready),
      noiseFloorDb,
      shots: count,
      delayMinMs: DRAW_RESET_MS,
      delayMaxMs: DRAW_RESET_MS,
      retryMisses: true,
      picker: {score: d => shotLikeness(sig, d), minDelayS: 0, settleS: DRAW_SETTLE_S},
      onPhase: on.phase,
      onShot: (_, s) => on.heard(drawOf(s)),
    },
    signal,
  );
  return draws.map(drawOf);
}

const drawOf = (d: DrillShot): HeardDraw => ({shot: d.sound!, holster: d.heard.filter(h => h.t < d.sound!.t)});

export function shotCalibration(shots: HeardShot[], draws: HeardDraw[]): ShotCalibration {
  const ready = readyShots(shots);
  const fastestDrawMs = Math.min(...draws.map(d => d.shot.atMs));
  return {
    ...ready,
    profile: profileOf([...shots, ...draws.map(d => d.shot)].map(features))!,
    fastestDrawMs,
    minDrawMs: Math.round(fastestDrawMs * MIN_DRAW_SHARE),
  };
}

export function detectorLevels(noiseFloorDb: number, shot: {peaksDb: number[]; riseDb: number}): DetectorLevels {
  const quietest = Math.min(...shot.peaksDb);
  return {thresholdDb: Math.max(noiseFloorDb + MIN_ABOVE_FLOOR_DB, quietest - THRESHOLD_MARGIN_DB), riseDb: shot.riseDb};
}

export function roomTooLoud(noiseFloorDb: number, shot: {peaksDb: number[]; riseDb: number}) {
  return Math.min(...shot.peaksDb) - detectorLevels(noiseFloorDb, shot).thresholdDb < MIN_HEADROOM_DB;
}

export function signatureOf(holster: HolsterCalibration | null, shot: {profile: SoundProfile}): SoundSignature {
  return {shot: shot.profile, draw: holster?.draw ?? null, tuck: holster?.tuck ?? null};
}

export interface Separation {
  draws: {caught: number; total: number};
  tucks: {caught: number; total: number};
  shots: {kept: number; total: number};
}

export function separation(
  sig: SoundSignature,
  minDrawMs: number,
  heard: {draws: HeardSound[]; tucks: HeardSound[]; shots: SoundFeatures[]},
): Separation {
  const holsterLike = (s: SoundFeatures) => shotMargin(sig, s) < 0;
  return {
    draws: {caught: heard.draws.filter(d => d.atMs < minDrawMs || holsterLike(d)).length, total: heard.draws.length},
    tucks: {caught: heard.tucks.filter(holsterLike).length, total: heard.tucks.length},
    shots: {kept: heard.shots.filter(s => !holsterLike(s)).length, total: heard.shots.length},
  };
}

const features = ({peakDb, durationMs, brightDb, zcr}: SoundFeatures): SoundFeatures => ({peakDb, durationMs, brightDb, zcr});
const round1 = (v: number) => Math.round(v * 10) / 10;
