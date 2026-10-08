import {pgTable} from 'drizzle-orm/pg-core';
import {userColumns} from '@ex-operato/api-kit';

export const users = pgTable('users', userColumns());

export {notificationDeliveries, notifications} from '@ex-operato/api-kit';
