-- Phase 1.0 schema. DDL source of truth: applied by the Python pipeline
-- (`uv run skill-tree migrate`), mirrored by app/src/db/schema.ts for Drizzle.

create table app_user (
  id           uuid primary key default gen_random_uuid(),
  email        text unique,
  display_name text,
  created_at   timestamptz not null default now()
);

-- Axis 3
create table ladder (
  id          text primary key,
  name        text not null,
  family      text not null,
  solid_pos   smallint not null,
  stale_after interval not null default '24 months'
);

create table rung (
  ladder_id text not null references ladder(id) on delete cascade,
  pos       smallint not null,
  label     text not null,
  primary key (ladder_id, pos)
);

-- Axis 1
create table capability (
  id          text primary key,
  kind        text not null check (kind in ('atom', 'group')),
  title       text not null,
  verb        text,
  object      text,
  conditions  text,
  stale_after interval
);

create table capability_ladder (
  capability_id text not null references capability(id) on delete cascade,
  ladder_id     text not null references ladder(id),
  is_primary    boolean not null default false,
  primary key (capability_id, ladder_id)
);

-- Exactly one primary ladder per capability.
create unique index one_primary_ladder
  on capability_ladder (capability_id) where is_primary;

create table capability_rung (
  capability_id text not null,
  ladder_id     text not null,
  pos           smallint not null,
  descriptor    text not null,
  primary key (capability_id, ladder_id, pos),
  foreign key (capability_id, ladder_id)
    references capability_ladder (capability_id, ladder_id) on delete cascade,
  -- Sparse rungs: a descriptor must sit on a rung the ladder actually declares.
  foreign key (ladder_id, pos) references rung (ladder_id, pos)
);

-- Axis 2
create table binding (
  id    text primary key,
  label text not null,
  kind  text not null
);

create table user_binding (
  user_id    uuid not null references app_user(id) on delete cascade,
  binding_id text not null references binding(id),
  primary key (user_id, binding_id)
);

create table edge (
  src        text not null references capability(id) on delete cascade,
  dst        text not null references capability(id) on delete cascade,
  kind       text not null check (kind in ('part_of', 'member_of', 'specializes', 'requires', 'suggests')),
  role       text not null default 'required'
             check (role in ('required', 'optional', 'alternative', 'critical')),
  binding_id text references binding(id)
);

-- One binding-agnostic edge per (src, dst, kind), plus one per explicit binding.
create unique index edge_generic_key on edge (src, dst, kind) where binding_id is null;
create unique index edge_bound_key on edge (src, dst, kind, binding_id) where binding_id is not null;

create table region (
  id    text primary key,
  name  text not null,
  color text
);

create table region_capability (
  region_id     text not null references region(id) on delete cascade,
  capability_id text not null references capability(id) on delete cascade,
  primary key (region_id, capability_id)
);

create table assessment (
  user_id       uuid not null references app_user(id) on delete cascade,
  capability_id text not null,
  binding_id    text not null default 'global' references binding(id),
  ladder_id     text not null,
  rung          smallint not null,
  note          text,
  confirmed_at  timestamptz not null default now(),
  primary key (user_id, capability_id, binding_id, ladder_id),
  foreign key (capability_id, ladder_id, rung)
    references capability_rung (capability_id, ladder_id, pos)
);

create table graph_snapshot (
  id       bigserial primary key,
  taken_at timestamptz not null default now(),
  payload  jsonb not null
);
