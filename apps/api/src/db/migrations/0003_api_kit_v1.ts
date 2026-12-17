import type {Sql} from '../migrate';
import {migrateKitToV1, revertKitFromV1} from '@ex-operato/api-kit';

export async function up(sql: Sql) {
  await sql.unsafe(`
    TRUNCATE TABLE
      "users",
      "bridges",
      "notifications",
      "notification_deliveries",
      "weapons",
      "sessions",
      "shots"
    CASCADE;
  `);
  await migrateKitToV1(sql);
}

export async function down(sql: Sql) {
  await revertKitFromV1(sql);
}
