import type {Sql} from '../migrate';

export async function up(sql: Sql) {
  await sql.unsafe(`
    DELETE FROM "shots";
    DELETE FROM "sessions";
    DELETE FROM "weapons";
    ALTER TABLE "weapons" ADD COLUMN "sound" jsonb NOT NULL;
  `);
}

export async function down(sql: Sql) {
  await sql.unsafe('ALTER TABLE "weapons" DROP COLUMN "sound";');
}
