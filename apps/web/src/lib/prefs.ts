import {SHOT_COUNTS} from '@dryfire/shared';
import {createStoredSignal} from '@ex-operato/design-kit';

export const DELAYS = {
  short: {label: '1–3s', min: 1000, max: 3000},
  medium: {label: '2–5s', min: 2000, max: 5000},
  long: {label: '4–8s', min: 4000, max: 8000},
} as const;
export type DelayKey = keyof typeof DELAYS;

const SHOT_VALUES = SHOT_COUNTS.map(String);

export const [weaponPref, setWeaponPref] = createStoredSignal<string>('dryfire.weapon', '');
export const [shotsPref, setShotsPref] = createStoredSignal('dryfire.shots', '5', (v): v is string => SHOT_VALUES.includes(v));
export const [delayPref, setDelayPref] = createStoredSignal<DelayKey>('dryfire.delay', 'medium', (v): v is DelayKey => v in DELAYS);
