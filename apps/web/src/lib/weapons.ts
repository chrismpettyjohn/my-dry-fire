import type {Weapon} from '@dryfire/shared';
import {api, token, useAuth, onRealtime} from './client';
import {createResourceStore} from '@ex-operato/design-kit';

export const useWeapons = createResourceStore(() => api<Weapon[]>('/weapons'), {key: token, watch: [useAuth]});
export const refetchWeapons = useWeapons.load;

onRealtime('weapons', () => token() && void refetchWeapons());
