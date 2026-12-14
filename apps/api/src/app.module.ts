import {Module} from '@nestjs/common';
import * as schema from './db/schema';
import {migrator} from './db/migrate';
import {env, kitOptions} from './config';
import {WeaponModule} from './weapon/weapon.module';
import {SessionModule} from './session/session.module';
import {ApiKitModule, AuthModule, DatabaseModule, RealtimeModule} from '@ex-operato/api-kit';

@Module({
  imports: [
    ApiKitModule.forRoot(kitOptions),
    DatabaseModule.forRoot({url: env.databaseUrl, schema, migrator}),
    RealtimeModule.forRoot(),
    AuthModule.forRoot(),
    WeaponModule,
    SessionModule,
  ],
})
export class AppModule {}
