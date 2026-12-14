import {weapons} from '../db/schema';
import {and, asc, eq} from 'drizzle-orm';
import {DB, type Db} from '../db/db.module';
import {RealtimeService} from '@ex-operato/api-kit';
import type {CreateWeaponInput, UpdateWeaponInput, Weapon} from '@dryfire/shared';
import {BadRequestException, ConflictException, Inject, Injectable, NotFoundException} from '@nestjs/common';

type WeaponRow = typeof weapons.$inferSelect;

const part = <T>(value: T | null, at: Date | null) => (value && at ? {...value, calibratedAt: at.toISOString()} : null);

const toWeapon = (r: WeaponRow): Weapon => ({
  id: r.id,
  name: r.name,
  room: {noiseFloorDb: r.noiseFloorDb, calibratedAt: r.roomAt.toISOString()},
  holster: part(r.holster, r.holsterAt),
  shot: part(r.shot, r.shotAt),
  createdAt: r.createdAt.toISOString(),
});

const UNIQUE_VIOLATION = '23505';
const isUniqueViolation = (e: unknown) => (e as {code?: string} | null)?.code === UNIQUE_VIOLATION;

@Injectable()
export class WeaponService {
  constructor(
    @Inject(DB) private db: Db,
    private realtime: RealtimeService,
  ) {}

  async list(userId: string): Promise<Weapon[]> {
    const rows = await this.db.select().from(weapons).where(eq(weapons.userId, userId)).orderBy(asc(weapons.name));
    return rows.map(toWeapon);
  }

  async get(userId: string, id: string): Promise<WeaponRow> {
    const [row] = await this.db
      .select()
      .from(weapons)
      .where(and(eq(weapons.id, id), eq(weapons.userId, userId)));
    if (!row) throw new NotFoundException('Weapon not found');
    return row;
  }

  async create(userId: string, input: CreateWeaponInput): Promise<Weapon> {
    const [row] = await this.write(() =>
      this.db
        .insert(weapons)
        .values({
          userId,
          name: input.name,
          noiseFloorDb: input.room.noiseFloorDb,
          holster: input.holster,
          holsterAt: new Date(),
          shot: input.shot,
          shotAt: new Date(),
        })
        .returning(),
    );
    this.changed(userId);
    return toWeapon(row!);
  }

  async update(userId: string, id: string, input: UpdateWeaponInput): Promise<Weapon> {
    const current = await this.get(userId, id);
    if (input.shot && !input.holster && !current.holster) throw new BadRequestException('Calibrate the holster before the shot');
    const now = new Date();
    const [row] = await this.write(() =>
      this.db
        .update(weapons)
        .set({
          ...(input.name !== undefined ? {name: input.name} : {}),
          ...(input.room ? {noiseFloorDb: input.room.noiseFloorDb, roomAt: now} : {}),
          ...(input.holster ? {holster: input.holster, holsterAt: now} : {}),
          ...(input.shot ? {shot: input.shot, shotAt: now} : {}),
        })
        .where(and(eq(weapons.id, id), eq(weapons.userId, userId)))
        .returning(),
    );
    this.changed(userId);
    return toWeapon(row!);
  }

  async remove(userId: string, id: string) {
    await this.get(userId, id);
    await this.db.delete(weapons).where(and(eq(weapons.id, id), eq(weapons.userId, userId)));
    this.changed(userId);
  }

  private async write<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (e) {
      if (isUniqueViolation(e)) throw new ConflictException('You already have a weapon with that name');
      throw e;
    }
  }

  private changed(userId: string) {
    this.realtime.notify(userId, {type: 'weapons'});
  }
}
