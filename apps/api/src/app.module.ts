import {Module} from '@nestjs/common';
import * as schema from './db/schema';
import {migrator} from './db/migrate';
import {env, kitOptions} from './config';
import {WeaponModule} from './weapon/weapon.module';
import {SessionModule} from './session/session.module';
import {ApiKitModule, AuthModule, DatabaseModule, NotificationModule, RealtimeModule} from '@ex-operato/api-kit';

@Module({
  imports: [
    ApiKitModule.forRoot(kitOptions),
    DatabaseModule.forRoot({url: env.databaseUrl, schema, migrator}),
    NotificationModule.forRoot({discordDm: false}),
    RealtimeModule.forRoot(),
    AuthModule.forRoot({welcome: {title: 'Welcome to MyDryFire', body: 'Calibrate your weapon, then press play to start a drill.', url: '/'}}),
    WeaponModule,
    SessionModule,
  ],
})
export class AppModule {}
