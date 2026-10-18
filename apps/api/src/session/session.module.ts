import {Module} from '@nestjs/common';
import {SessionService} from './session.service';
import {WeaponModule} from '../weapon/weapon.module';
import {SessionController} from './session.controller';

@Module({imports: [WeaponModule], controllers: [SessionController], providers: [SessionService]})
export class SessionModule {}
