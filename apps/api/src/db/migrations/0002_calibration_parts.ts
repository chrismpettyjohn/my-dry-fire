import type {Sql} from '../migrate';

export async function up(sql: Sql) {
  await sql.unsafe(`
    DELETE FROM "shots";
    DELETE FROM "sessions";
    DELETE FROM "weapons";
    ALTER TABLE "weapons"
      DROP COLUMN "threshold_db",
      DROP COLUMN "rise_db",
      DROP COLUMN "peaks_db",
      DROP COLUMN "sound",
      DROP COLUMN "calibrated_at",
      ADD COLUMN "room_at" timestamp with time zone DEFAULT now() NOT NULL,
      ADD COLUMN "holster" jsonb,
      ADD COLUMN "holster_at" timestamp with time zone,
      ADD COLUMN "shot" jsonb,
      ADD COLUMN "shot_at" timestamp with time zone;
  `);
}

export async function down(sql: Sql) {
  await sql.unsafe(`
    DELETE FROM "shots";
    DELETE FROM "sessions";
    DELETE FROM "weapons";
    ALTER TABLE "weapons"
      DROP COLUMN "room_at",
      DROP COLUMN "holster",
      DROP COLUMN "holster_at",
      DROP COLUMN "shot",
      DROP COLUMN "shot_at",
      ADD COLUMN "threshold_db" real NOT NULL,
      ADD COLUMN "rise_db" real NOT NULL,
      ADD COLUMN "peaks_db" jsonb NOT NULL,
      ADD COLUMN "sound" jsonb NOT NULL,
      ADD COLUMN "calibrated_at" timestamp with time zone DEFAULT now() NOT NULL;
  `);
}
