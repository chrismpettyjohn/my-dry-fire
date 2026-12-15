import {API_URL} from '../config';
import {createClient} from '@ex-operato/api-kit/client';

export const client = createClient({apiUrl: API_URL, storagePrefix: 'dryfire'});

export const {api, token, logout, useAuth, onRealtime, useRealtime, startSignIn, finishSignIn} = client;
