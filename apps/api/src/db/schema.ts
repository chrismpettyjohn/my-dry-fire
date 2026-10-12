import {userColumns} from '@ex-operato/api-kit';
import {jsonb, pgTable, real, text, timestamp, uniqueIndex, uuid} from 'drizzle-orm/pg-core';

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
    calibratedAt: at('calibrated_at').notNull().defaultNow(),
    createdAt: at('created_at').notNull().defaultNow(),
  },
  t => [uniqueIndex('weapons_user_name_idx').on(t.userId, t.name)],
);

export {notificationDeliveries, notifications} from '@ex-operato/api-kit';
