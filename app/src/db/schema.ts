import { sql } from 'drizzle-orm';
import {
  bigserial,
  boolean,
  check,
  foreignKey,
  index,
  integer,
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

/** A domain is a top-level spoke: Language, Knowledge, Motor, ... */
export const domain = pgTable('domain', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  color: text('color'),
  sort: integer('sort').notNull().default(0),
});

/** A template owns a reusable capability subtree. */
export const template = pgTable(
  'template',
  {
    id: text('id').primaryKey(),
    domainId: text('domain_id')
      .notNull()
      .references(() => domain.id, { onDelete: 'cascade' }),
    label: text('label').notNull(),
    kind: text('kind').notNull(),
    sort: integer('sort').notNull().default(0),
  },
  (t) => [index('template_domain_idx').on(t.domainId)],
);

/** The branch catalog. Branches nest through parent_id. */
export const specific = pgTable(
  'specific',
  {
    id: text('id').primaryKey(),
    parentId: text('parent_id'),
    domainId: text('domain_id')
      .notNull()
      .references(() => domain.id, { onDelete: 'cascade' }),
    templateId: text('template_id')
      .notNull()
      .references(() => template.id),
    label: text('label').notNull(),
    isSuggested: boolean('is_suggested').notNull().default(false),
    defaultChildTemplateId: text('default_child_template_id').references(() => template.id),
    sort: integer('sort').notNull().default(0),
  },
  (t) => [
    uniqueIndex('specific_parent_label_key').on(t.parentId, t.label).nullsNotDistinct(),
    uniqueIndex('specific_domain_key').on(t.id, t.domainId),
    index('specific_parent_idx').on(t.parentId),
    index('specific_domain_idx').on(t.domainId),
  ],
);

export const userSpecific = pgTable(
  'user_specific',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => appUser.id, { onDelete: 'cascade' }),
    specificId: text('specific_id')
      .notNull()
      .references(() => specific.id, { onDelete: 'cascade' }),
    addedAt: timestamp('added_at', { withTimezone: true }).notNull().defaultNow(),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
  },
  (t) => [primaryKey({ columns: [t.userId, t.specificId] })],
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
    domainId: text('domain_id')
      .notNull()
      .references(() => domain.id),
    /** null means shared on the domain; set means owned by a template. */
    templateId: text('template_id').references(() => template.id),
  },
  (t) => [
    check('capability_kind_check', sql`${t.kind} in ('atom','group')`),
    uniqueIndex('capability_domain_key').on(t.id, t.domainId),
    index('capability_domain_idx').on(t.domainId),
    index('capability_template_idx').on(t.templateId),
  ],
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
    foreignKey({
      columns: [t.ladderId, t.pos],
      foreignColumns: [rung.ladderId, rung.pos],
    }),
  ],
);

export const domainCapability = pgTable(
  'domain_capability',
  {
    domainId: text('domain_id')
      .notNull()
      .references(() => domain.id, { onDelete: 'cascade' }),
    capabilityId: text('capability_id')
      .notNull()
      .references(() => capability.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.domainId, t.capabilityId] })],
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
  },
  (t) => [
    primaryKey({ columns: [t.src, t.dst, t.kind] }),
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

export const assessment = pgTable(
  'assessment',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => appUser.id, { onDelete: 'cascade' }),
    capabilityId: text('capability_id').notNull(),
    /** null means a shared capability; set means a branch instance. */
    specificId: text('specific_id'),
    domainId: text('domain_id')
      .notNull()
      .references(() => domain.id),
    ladderId: text('ladder_id').notNull(),
    rung: smallint('rung').notNull(),
    note: text('note'),
    confirmedAt: timestamp('confirmed_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('assessment_identity')
      .on(t.userId, t.capabilityId, t.specificId, t.ladderId)
      .nullsNotDistinct(),
    foreignKey({
      columns: [t.capabilityId, t.ladderId, t.rung],
      foreignColumns: [capabilityRung.capabilityId, capabilityRung.ladderId, capabilityRung.pos],
    }),
    foreignKey({
      columns: [t.capabilityId, t.domainId],
      foreignColumns: [capability.id, capability.domainId],
    }),
    foreignKey({
      columns: [t.specificId, t.domainId],
      foreignColumns: [specific.id, specific.domainId],
    }),
  ],
);

export const graphSnapshot = pgTable('graph_snapshot', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  takenAt: timestamp('taken_at', { withTimezone: true }).notNull().defaultNow(),
  payload: jsonb('payload').notNull(),
});
