import type {Sql} from '../migrate';
import {createKitTables, dropKitTables} from '@ex-operato/api-kit';

export async function up(sql: Sql) {
  await createKitTables(sql);
}

export async function down(sql: Sql) {
  await dropKitTables(sql);
}
