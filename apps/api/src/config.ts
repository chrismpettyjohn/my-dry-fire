import {kitOptionsFromEnv, readKitEnv} from '@ex-operato/api-kit';

export const env = readKitEnv({port: 3002, webUrl: 'http://localhost:5175'});

const base = kitOptionsFromEnv(env, 'MyDryFire');
export const kitOptions = {...base, discord: {...base.discord, botSecret: undefined}};
