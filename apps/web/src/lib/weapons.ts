import {api, token} from './api';
import {onRealtime} from './realtime';
import type {Weapon} from '@dryfire/shared';
import {createResource, createRoot} from 'solid-js';

export const [weapons, {refetch: refetchWeapons}] = createRoot(() => createResource(token, () => api<Weapon[]>('/weapons')));

export function watchWeapons() {
  onRealtime('weapons', () => token() && void refetchWeapons());
}
