import { sql } from 'drizzle-orm';
import {
  bigserial,
  boolean,
  check,
  foreignKey,
  interval,
  jsonb,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

export const appUser = pgTable('app_user', {
  id: uuid('id').primaryKey().default(sql`gen_random_uuid()`),
  email: text('email').unique(),
  displayName: text('display_name'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const ladder = pgTable('ladder', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  family: text('family').notNull(),
  solidPos: smallint('solid_pos').notNull(),
  staleAfter: interval('stale_after').notNull().default(sql`'24 months'`),
});

export const rung = pgTable(
  'rung',
  {
    ladderId: text('ladder_id')
      .notNull()
      .references(() => ladder.id, { onDelete: 'cascade' }),
    pos: smallint('pos').notNull(),
    label: text('label').notNull(),
  },
  (t) => [primaryKey({ columns: [t.ladderId, t.pos] })],
);

export const capability = pgTable(
  'capability',
  {
    id: text('id').primaryKey(),
    kind: text('kind').notNull(),
    title: text('title').notNull(),
    verb: text('verb'),
    object: text('object'),
    conditions: text('conditions'),
    staleAfter: interval('stale_after'),
    foundation: boolean('foundation').notNull().default(false),
  },
  (t) => [check('capability_kind_check', sql`${t.kind} in ('atom','group')`)],
);

export const capabilityLadder = pgTable(
  'capability_ladder',
  {
    capabilityId: text('capability_id')
      .notNull()
      .references(() => capability.id, { onDelete: 'cascade' }),
    ladderId: text('ladder_id')
      .notNull()
      .references(() => ladder.id),
    isPrimary: boolean('is_primary').notNull().default(false),
  },
  (t) => [
    primaryKey({ columns: [t.capabilityId, t.ladderId] }),
    uniqueIndex('one_primary_ladder').on(t.capabilityId).where(sql`${t.isPrimary}`),
  ],
);

export const capabilityRung = pgTable(
  'capability_rung',
  {
    capabilityId: text('capability_id').notNull(),
    ladderId: text('ladder_id').notNull(),
    pos: smallint('pos').notNull(),
    descriptor: text('descriptor').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.capabilityId, t.ladderId, t.pos] }),
    foreignKey({
      columns: [t.capabilityId, t.ladderId],
      foreignColumns: [capabilityLadder.capabilityId, capabilityLadder.ladderId],
    }).onDelete('cascade'),
    // Sparse rungs: descriptors must sit on a rung the ladder declares.
    foreignKey({
      columns: [t.ladderId, t.pos],
      foreignColumns: [rung.ladderId, rung.pos],
    }),
  ],
);

export const binding = pgTable('binding', {
  id: text('id').primaryKey(),
  label: text('label').notNull(),
  kind: text('kind').notNull(),
});

export const userBinding = pgTable(
  'user_binding',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => appUser.id, { onDelete: 'cascade' }),
    bindingId: text('binding_id')
      .notNull()
      .references(() => binding.id),
  },
  (t) => [primaryKey({ columns: [t.userId, t.bindingId] })],
);

export const edge = pgTable(
  'edge',
  {
    src: text('src')
      .notNull()
      .references(() => capability.id, { onDelete: 'cascade' }),
    dst: text('dst')
      .notNull()
      .references(() => capability.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    role: text('role').notNull().default('required'),
    bindingId: text('binding_id').references(() => binding.id),
  },
  (t) => [
    uniqueIndex('edge_generic_key')
      .on(t.src, t.dst, t.kind)
      .where(sql`${t.bindingId} is null`),
    uniqueIndex('edge_bound_key')
      .on(t.src, t.dst, t.kind, t.bindingId)
      .where(sql`${t.bindingId} is not null`),
    check(
      'edge_kind_check',
      sql`${t.kind} in ('part_of','member_of','specializes','requires','suggests')`,
    ),
    check(
      'edge_role_check',
      sql`${t.role} in ('required','optional','alternative','critical')`,
    ),
  ],
);

export const region = pgTable('region', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  color: text('color'),
});

export const regionCapability = pgTable(
  'region_capability',
  {
    regionId: text('region_id')
      .notNull()
      .references(() => region.id, { onDelete: 'cascade' }),
    capabilityId: text('capability_id')
      .notNull()
      .references(() => capability.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.regionId, t.capabilityId] })],
);

export const assessment = pgTable(
  'assessment',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => appUser.id, { onDelete: 'cascade' }),
    capabilityId: text('capability_id').notNull(),
    bindingId: text('binding_id')
      .notNull()
      .default('global')
      .references(() => binding.id),
    ladderId: text('ladder_id').notNull(),
    rung: smallint('rung').notNull(),
    note: text('note'),
    confirmedAt: timestamp('confirmed_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.capabilityId, t.bindingId, t.ladderId] }),
    foreignKey({
      columns: [t.capabilityId, t.ladderId, t.rung],
      foreignColumns: [capabilityRung.capabilityId, capabilityRung.ladderId, capabilityRung.pos],
    }),
  ],
);

export const graphSnapshot = pgTable('graph_snapshot', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  takenAt: timestamp('taken_at', { withTimezone: true }).notNull().defaultNow(),
  payload: jsonb('payload').notNull(),
});
