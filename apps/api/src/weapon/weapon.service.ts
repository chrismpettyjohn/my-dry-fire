import {weapons} from '../db/schema';
import {and, asc, eq} from 'drizzle-orm';
import {DB, type Db} from '../db/db.module';
import {RealtimeService} from '@ex-operato/api-kit';
import type {CreateWeaponInput, UpdateWeaponInput, Weapon} from '@dryfire/shared';
import {ConflictException, Inject, Injectable, NotFoundException} from '@nestjs/common';

type WeaponRow = typeof weapons.$inferSelect;

const toWeapon = (r: WeaponRow): Weapon => ({
  id: r.id,
  name: r.name,
  noiseFloorDb: r.noiseFloorDb,
  thresholdDb: r.thresholdDb,
  riseDb: r.riseDb,
  peaksDb: r.peaksDb,
  sound: r.sound,
  calibratedAt: r.calibratedAt.toISOString(),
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
        .values({userId, name: input.name, ...input.calibration})
        .returning(),
    );
    this.changed(userId);
    return toWeapon(row!);
  }

  async update(userId: string, id: string, input: UpdateWeaponInput): Promise<Weapon> {
    await this.get(userId, id);
    const [row] = await this.write(() =>
      this.db
        .update(weapons)
        .set({
          ...(input.name !== undefined ? {name: input.name} : {}),
          ...(input.calibration ? {...input.calibration, calibratedAt: new Date()} : {}),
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
