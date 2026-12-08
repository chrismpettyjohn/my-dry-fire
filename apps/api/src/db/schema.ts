import {userColumns} from '@ex-operato/api-kit';
import type {SoundSignature} from '@dryfire/shared';
import {index, integer, jsonb, pgTable, primaryKey, real, text, timestamp, uniqueIndex, uuid} from 'drizzle-orm/pg-core';

const id = () => uuid('id').primaryKey().defaultRandom();
const at = (name: string) => timestamp(name, {withTimezone: true});
const userRef = () =>
  uuid('user_id')
    .notNull()
    .references(() => users.id, {onDelete: 'cascade'});

export const users = pgTable('users', userColumns());

export const weapons = pgTable(
  'weapons',
  {
    id: id(),
    userId: userRef(),
    name: text('name').notNull(),
    noiseFloorDb: real('noise_floor_db').notNull(),
    thresholdDb: real('threshold_db').notNull(),
    riseDb: real('rise_db').notNull(),
    peaksDb: jsonb('peaks_db').$type<number[]>().notNull(),
    sound: jsonb('sound').$type<SoundSignature>().notNull(),
    calibratedAt: at('calibrated_at').notNull().defaultNow(),
    createdAt: at('created_at').notNull().defaultNow(),
  },
  t => [uniqueIndex('weapons_user_name_idx').on(t.userId, t.name)],
);

export const sessions = pgTable(
  'sessions',
  {
    id: id(),
    userId: userRef(),
    weaponId: uuid('weapon_id').references(() => weapons.id, {onDelete: 'set null'}),
    weaponName: text('weapon_name').notNull(),
    startedAt: at('started_at').notNull(),
    delayMinMs: integer('delay_min_ms').notNull(),
    delayMaxMs: integer('delay_max_ms').notNull(),
    shotCount: integer('shot_count').notNull(),
    hitCount: integer('hit_count').notNull(),
    avgMs: integer('avg_ms'),
    bestMs: integer('best_ms'),
    createdAt: at('created_at').notNull().defaultNow(),
  },
  t => [index('sessions_user_started_idx').on(t.userId, t.startedAt), index('sessions_weapon_started_idx').on(t.weaponId, t.startedAt)],
);

export const shots = pgTable(
  'shots',
  {
    sessionId: uuid('session_id')
      .notNull()
      .references(() => sessions.id, {onDelete: 'cascade'}),
    index: integer('index').notNull(),
    timeMs: integer('time_ms'),
    peakDb: real('peak_db'),
  },
  t => [primaryKey({columns: [t.sessionId, t.index]})],
);

export {notificationDeliveries, notifications} from '@ex-operato/api-kit';
