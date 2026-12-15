import {create} from 'zustand';
import {SHOT_COUNTS} from '@dryfire/shared';
import {storage} from '@ex-operato/design-kit';

export const DELAYS = {
  short: {label: '1–3s', min: 1000, max: 3000},
  medium: {label: '2–5s', min: 2000, max: 5000},
  long: {label: '4–8s', min: 4000, max: 8000},
} as const;
export type DelayKey = keyof typeof DELAYS;

const SHOT_VALUES = SHOT_COUNTS.map(String);
const KEYS = {weapon: 'dryfire.weapon', shots: 'dryfire.shots', delay: 'dryfire.delay'} as const;

function stored<T extends string>(key: string, fallback: T, valid: (v: string) => v is T = (_): _ is T => true): T {
  const v = storage.get(key);
  return v != null && valid(v) ? v : fallback;
}

interface Prefs {
  weapon: string;
  shots: string;
  delay: DelayKey;
}

export const usePrefs = create<Prefs>(() => ({
  weapon: stored<string>(KEYS.weapon, ''),
  shots: stored(KEYS.shots, '5', (v): v is string => SHOT_VALUES.includes(v)),
  delay: stored<DelayKey>(KEYS.delay, 'medium', (v): v is DelayKey => v in DELAYS),
}));

export function setPref<K extends keyof Prefs>(key: K, value: Prefs[K]) {
  storage.set(KEYS[key], value);
  usePrefs.setState({[key]: value});
}
