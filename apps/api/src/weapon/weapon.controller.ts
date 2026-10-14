import {WeaponService} from './weapon.service';
import {UserId, ZodBody} from '@ex-operato/api-kit';
import {CreateWeaponInput, UpdateWeaponInput, type Weapon} from '@dryfire/shared';
import {Controller, Delete, Get, Param, ParseUUIDPipe, Post, Put} from '@nestjs/common';

@Controller('weapons')
export class WeaponController {
  constructor(private weapons: WeaponService) {}

  @Get()
  list(@UserId() u: string): Promise<Weapon[]> {
    return this.weapons.list(u);
  }

  @Post()
  create(@UserId() u: string, @ZodBody(CreateWeaponInput) body: CreateWeaponInput): Promise<Weapon> {
    return this.weapons.create(u, body);
  }

  @Put(':id')
  update(@UserId() u: string, @Param('id', ParseUUIDPipe) id: string, @ZodBody(UpdateWeaponInput) body: UpdateWeaponInput): Promise<Weapon> {
    return this.weapons.update(u, id, body);
  }

  @Delete(':id')
  async remove(@UserId() u: string, @Param('id', ParseUUIDPipe) id: string) {
    await this.weapons.remove(u, id);
    return {ok: true};
  }
}
