-- v2 tree: domains, templates, recursive branches, per-branch assessment.
-- Safe to run destructively: the database has zero assessments and zero user bindings.

-- 1. Region becomes domain.
alter table region rename to domain;
alter table region_capability rename to domain_capability;
alter table domain_capability rename column region_id to domain_id;

alter table domain add column sort int not null default 0;
update domain set sort = case id
  when 'language'  then 1
  when 'knowledge' then 2
  when 'motor'     then 3
  when 'domestic'  then 4
  when 'social'    then 5
  when 'creative'  then 6
  else 99 end;

-- 2. Templates own capability subtrees.
create table template (
  id        text primary key,
  domain_id text not null references domain(id) on delete cascade,
  label     text not null,
  kind      text not null,
  sort      int not null default 0
);

create index template_domain_idx on template (domain_id);

-- 3. Branches are a recursive catalog.
create table specific (
  id                        text primary key,
  parent_id                 text references specific(id) on delete cascade,
  domain_id                 text not null references domain(id) on delete cascade,
  template_id               text not null references template(id),
  label                     text not null,
  is_suggested              boolean not null default false,
  default_child_template_id text references template(id),
  sort                      int not null default 0,
  unique nulls not distinct (parent_id, label),
  unique (id, domain_id)
);

create index specific_parent_idx on specific (parent_id);
create index specific_domain_idx on specific (domain_id);

create table user_specific (
  user_id     uuid not null references app_user(id) on delete cascade,
  specific_id text not null references specific(id) on delete cascade,
  added_at    timestamptz not null default now(),
  archived_at timestamptz,
  primary key (user_id, specific_id)
);

-- 4. Capability ownership: template_id null means shared on the domain.
alter table capability
  add column domain_id   text references domain(id),
  add column template_id text references template(id);

update capability c
   set domain_id = d.domain_id
  from (
    select dc.capability_id, dc.domain_id,
           row_number() over (
             partition by dc.capability_id
             order by dom.sort, dc.domain_id
           ) as rn
      from domain_capability dc
      join domain dom on dom.id = dc.domain_id
  ) d
 where d.capability_id = c.id
   and d.rn = 1
   and c.domain_id is null;

-- Orphans fall back to the first domain so the column can be made not null.
update capability set domain_id = 'language' where domain_id is null;

alter table capability alter column domain_id set not null;
alter table capability add constraint capability_domain_key unique (id, domain_id);
create index capability_domain_idx on capability (domain_id);
create index capability_template_idx on capability (template_id);

-- 5. Edges are template-level; binding scope is gone.
drop index if exists edge_generic_key;
drop index if exists edge_bound_key;
delete from edge a
 using edge b
 where a.ctid < b.ctid
   and a.src = b.src
   and a.dst = b.dst
   and a.kind = b.kind;
alter table edge drop column binding_id;
alter table edge add primary key (src, dst, kind);

-- 6. Assessment is per (capability, branch). Shared rows use a null branch.
-- Pre-v2 ratings are keyed to bindings that have no branch yet, so they cannot be
-- carried across. The branch catalog is authored after this migration.
delete from assessment;

alter table assessment drop constraint assessment_pkey;
alter table assessment drop constraint assessment_binding_id_fkey;
alter table assessment rename column binding_id to specific_id;
alter table assessment alter column specific_id drop not null;
alter table assessment alter column specific_id drop default;

alter table assessment add column domain_id text;
update assessment a
   set domain_id = c.domain_id
  from capability c
 where c.id = a.capability_id;
alter table assessment alter column domain_id set not null;

alter table assessment
  add constraint assessment_capability_domain_fkey
  foreign key (capability_id, domain_id) references capability (id, domain_id);
alter table assessment
  add constraint assessment_specific_domain_fkey
  foreign key (specific_id, domain_id) references specific (id, domain_id);
alter table assessment
  add constraint assessment_domain_fkey
  foreign key (domain_id) references domain(id);

-- PostgreSQL 15+: null branches compare equal, so one shared row per ladder.
create unique index assessment_identity
  on assessment (user_id, capability_id, specific_id, ladder_id) nulls not distinct;

-- 7. The context tables are gone.
drop table user_binding;
drop table binding;
