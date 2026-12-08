import type {SoundFeatures, SoundProfile, SoundSignature} from '@dryfire/shared';

const FEATURES = ['peakDb', 'durationMs', 'brightDb', 'zcr'] as const;

const MIN_SD: SoundFeatures = {peakDb: 3, durationMs: 3, brightDb: 1.5, zcr: 0.03};

const featureMap = (fn: (k: (typeof FEATURES)[number]) => number) => Object.fromEntries(FEATURES.map(k => [k, fn(k)])) as unknown as SoundFeatures;

export function profileOf(sounds: SoundFeatures[]): SoundProfile | null {
  if (!sounds.length) return null;
  const n = sounds.length;
  const mean = featureMap(k => sounds.reduce((s, x) => s + x[k], 0) / n);
  const sd = featureMap(k => {
    const variance = n > 1 ? sounds.reduce((s, x) => s + (x[k] - mean[k]) ** 2, 0) / (n - 1) : 0;
    return Math.max(MIN_SD[k], Math.sqrt(variance));
  });
  return {n, mean: round(mean), sd: round(sd)};
}

export function fit(p: SoundProfile, f: SoundFeatures) {
  let ll = 0;
  for (const k of FEATURES) {
    const sd = Math.max(MIN_SD[k], p.sd[k]);
    const z = (f[k] - p.mean[k]) / sd;
    ll -= 0.5 * z * z + Math.log(sd);
  }
  return ll;
}

export function shotMargin(sig: SoundSignature, f: SoundFeatures) {
  return sig.holster ? fit(sig.shot, f) - fit(sig.holster, f) : 0;
}

const round = (f: SoundFeatures) => featureMap(k => Math.round(f[k] * 1000) / 1000);
