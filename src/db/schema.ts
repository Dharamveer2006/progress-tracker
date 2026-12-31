import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').notNull().unique(),
    email: text('email').notNull(),
    displayName: text('display_name').notNull().default('Progress Tracker User'),
    photoUrl: text('photo_url').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('users_email_idx').on(table.email)],
);

export const userSnapshots = pgTable(
  'user_snapshots',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull()
      .unique(),
    ownerUid: text('owner_uid').notNull(),
    ownerEmail: text('owner_email').notNull(),
    schemaVersion: integer('schema_version').notNull().default(1),
    tasks: jsonb('tasks').notNull().default([]),
    completions: jsonb('completions').notNull().default({}),
    categories: jsonb('categories').notNull().default([]),
    seeded: boolean('seeded').notNull().default(false),
    taskCount: integer('task_count').notNull().default(0),
    completionDayCount: integer('completion_day_count').notNull().default(0),
    clientUpdatedAt: text('client_updated_at').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('user_snapshots_email_idx').on(table.ownerEmail)],
);

export const snapshotBackups = pgTable(
  'snapshot_backups',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    ownerUid: text('owner_uid').notNull(),
    ownerEmail: text('owner_email').notNull(),
    label: text('label').notNull().default('Backup snapshot'),
    trigger: text('trigger').notNull().default('manual'),
    schemaVersion: integer('schema_version').notNull().default(1),
    tasks: jsonb('tasks').notNull().default([]),
    completions: jsonb('completions').notNull().default({}),
    categories: jsonb('categories').notNull().default([]),
    seeded: boolean('seeded').notNull().default(false),
    taskCount: integer('task_count').notNull().default(0),
    completionDayCount: integer('completion_day_count').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('snapshot_backups_user_idx').on(table.userId),
    index('snapshot_backups_email_idx').on(table.ownerEmail),
  ],
);

export const coachMessages = pgTable(
  'coach_messages',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    ownerUid: text('owner_uid').notNull(),
    ownerEmail: text('owner_email').notNull(),
    messageId: text('message_id').notNull(),
    role: text('role').notNull(),
    text: text('text').notNull(),
    actions: jsonb('actions'),
    sources: jsonb('sources'),
    usedWebSearch: boolean('used_web_search').notNull().default(false),
    timestamp: text('timestamp').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('coach_messages_user_idx').on(table.userId),
    index('coach_messages_email_idx').on(table.ownerEmail),
  ],
);
