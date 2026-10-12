import type {Sql} from '../migrate';
import {createKitTables, dropKitTables} from '@ex-operato/api-kit';

export async function up(sql: Sql) {
  await createKitTables(sql);
  await sql.unsafe(`
    CREATE TABLE "weapons" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
      "name" text NOT NULL,
      "noise_floor_db" real NOT NULL,
      "threshold_db" real NOT NULL,
      "rise_db" real NOT NULL,
      "peaks_db" jsonb NOT NULL,
      "calibrated_at" timestamp with time zone DEFAULT now() NOT NULL,
      "created_at" timestamp with time zone DEFAULT now() NOT NULL
    );
    CREATE UNIQUE INDEX "weapons_user_name_idx" ON "weapons" ("user_id", "name");
  `);
}

export async function down(sql: Sql) {
  await sql.unsafe(`
    DROP TABLE "weapons";
  `);
  await dropKitTables(sql);
}
