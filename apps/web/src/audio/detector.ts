import type {Frame} from './mic';
import type {SoundFeatures} from '@dryfire/shared';

const BASELINE_S = 0.06;
const REFRACTORY_S = 0.25;
const EVENT_S = 0.05;
const DECAY_DB = 20;
const BODY_DB = 15;

export interface Detection extends SoundFeatures {
  t: number;
  riseDb: number;
}

export interface DetectorLevels {
  thresholdDb: number;
  riseDb: number;
}

const power = (db: number) => 10 ** (db / 10);
const powerMeanDb = (dbs: number[]) => (dbs.length ? 10 * Math.log10(dbs.reduce((s, d) => s + power(d), 0) / dbs.length) : -120);

export function createShotDetector(levels: DetectorLevels) {
  const history: Frame[] = [];
  let quietUntil = -Infinity;
  let open: {t: number; riseDb: number; frames: Frame[]} | null = null;

  return (f: Frame): Detection | null => {
    while (history.length && history[0]!.t < f.t - BASELINE_S) history.shift();
    const baselineDb = powerMeanDb(history.map(h => h.rmsDb));
    history.push(f);
    if (open) {
      open.frames.push(f);
      if (f.t - open.t < EVENT_S) return null;
      const done = open;
      open = null;
      return {t: done.t, riseDb: done.riseDb, ...describe(done.frames)};
    }
    if (f.t < quietUntil) return null;
    const riseDb = f.peakDb - baselineDb;
    if (f.peakDb < levels.thresholdDb || riseDb < levels.riseDb) return null;
    quietUntil = f.t + REFRACTORY_S;
    open = {t: f.t, riseDb, frames: [f]};
    return null;
  };
}

function describe(frames: Frame[]): SoundFeatures {
  const t0 = frames[0]!.t;
  const block = frames.length > 1 ? frames[1]!.t - t0 : 0;
  const loudest = Math.max(...frames.map(f => f.rmsDb));
  let last = t0;
  let weight = 0;
  let bright = 0;
  let zcr = 0;
  for (const f of frames) {
    if (f.rmsDb >= loudest - DECAY_DB) last = f.t;
    if (f.rmsDb < loudest - BODY_DB) continue;
    const w = power(f.rmsDb);
    weight += w;
    bright += w * f.brightDb;
    zcr += w * f.zcr;
  }
  return {
    peakDb: Math.max(...frames.map(f => f.peakDb)),
    durationMs: (last - t0 + block) * 1000,
    brightDb: weight ? bright / weight : 0,
    zcr: weight ? zcr / weight : 0,
  };
}
