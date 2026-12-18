import * as schema from './db/schema';
import {migrator} from './db/migrate';
import {signupDisabled} from './signup.middleware';
import {WeaponModule} from './weapon/weapon.module';
import {SessionModule} from './session/session.module';
import {SIGNUP_DISABLED, env, kitOptions} from './config';
import {ApiKitModule, AuthModule, DatabaseModule, RealtimeModule} from '@ex-operato/api-kit';
import {Module, RequestMethod, type MiddlewareConsumer, type NestModule} from '@nestjs/common';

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
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    if (SIGNUP_DISABLED) consumer.apply(signupDisabled).forRoutes({path: 'auth/register', method: RequestMethod.POST});
  }
}
