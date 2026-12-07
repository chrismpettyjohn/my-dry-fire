import {api} from './api';
import {storage} from '@ex-operato/design-kit';
import type {DiscordAuthUrl} from '@dryfire/shared';

export const OAUTH_STATE_KEY = 'dryfire.oauthState';

export async function startSignIn() {
  const state = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
  storage.set(OAUTH_STATE_KEY, state);
  const {url} = await api<DiscordAuthUrl>(`/auth/discord/url?state=${state}`);
  location.assign(url);
  await new Promise(() => {});
}
