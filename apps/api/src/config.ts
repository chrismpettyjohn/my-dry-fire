import {kitOptionsFromEnv, readKitEnv} from '@ex-operato/api-kit';

export const env = readKitEnv({port: 3002, webUrl: 'http://localhost:5175'});
export const kitOptions = kitOptionsFromEnv(env, 'MyDryFire');
export const SIGNUP_DISABLED = process.env.DISABLE_SIGNUP !== 'false';
