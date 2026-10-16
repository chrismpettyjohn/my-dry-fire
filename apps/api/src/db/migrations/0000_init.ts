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

    CREATE TABLE "sessions" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
      "weapon_id" uuid REFERENCES "weapons"("id") ON DELETE SET NULL,
      "weapon_name" text NOT NULL,
      "started_at" timestamp with time zone NOT NULL,
      "delay_min_ms" integer NOT NULL,
      "delay_max_ms" integer NOT NULL,
      "shot_count" integer NOT NULL,
      "hit_count" integer NOT NULL,
      "avg_ms" integer,
      "best_ms" integer,
      "created_at" timestamp with time zone DEFAULT now() NOT NULL
    );
    CREATE INDEX "sessions_user_started_idx" ON "sessions" ("user_id", "started_at");
    CREATE INDEX "sessions_weapon_started_idx" ON "sessions" ("weapon_id", "started_at");

    CREATE TABLE "shots" (
      "session_id" uuid NOT NULL REFERENCES "sessions"("id") ON DELETE CASCADE,
      "index" integer NOT NULL,
      "time_ms" integer,
      "peak_db" real,
      PRIMARY KEY ("session_id", "index")
    );
  `);
}

export async function down(sql: Sql) {
  await sql.unsafe(`
    DROP TABLE "shots";
    DROP TABLE "sessions";
    DROP TABLE "weapons";
  `);
  await dropKitTables(sql);
}
