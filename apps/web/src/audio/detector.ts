import type {Frame} from './mic';

const BASELINE_S = 0.06;
const REFRACTORY_S = 0.25;

export interface Detection {
  t: number;
  peakDb: number;
  riseDb: number;
}

export interface DetectorLevels {
  thresholdDb: number;
  riseDb: number;
}

const powerMeanDb = (dbs: number[]) => (dbs.length ? 10 * Math.log10(dbs.reduce((s, d) => s + 10 ** (d / 10), 0) / dbs.length) : -120);

export function createShotDetector(levels: DetectorLevels) {
  const history: Frame[] = [];
  let quietUntil = -Infinity;

  return (f: Frame): Detection | null => {
    while (history.length && history[0]!.t < f.t - BASELINE_S) history.shift();
    const baselineDb = powerMeanDb(history.map(h => h.rmsDb));
    history.push(f);
    if (f.t < quietUntil) return null;
    const riseDb = f.peakDb - baselineDb;
    if (f.peakDb < levels.thresholdDb || riseDb < levels.riseDb) return null;
    quietUntil = f.t + REFRACTORY_S;
    return {t: f.t, peakDb: f.peakDb, riseDb};
  };
}
