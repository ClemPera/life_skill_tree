# Skill Tree

A universal human skill tree. Capabilities form a DAG, people self-assess where they sit on each
node using descriptor text, and the result is one personal map covering personal and professional
life. No numeric levels, no percentiles, no comparison between people.

The full design lives in [`plan/v1.md`](plan/v1.md). Locked decisions there are not relitigated here.

## Layout

```
db/migrations/   plain SQL DDL, the source of truth for the schema
app/             Next.js + TypeScript + Drizzle (the canvas and assessment UI)
pipeline/        Python + uv + psycopg (content authoring, lint, seed, apply)
docker-compose.yml
```

## Quickstart

```sh
docker compose up -d                     # Postgres 17 on localhost:5432
cd pipeline && uv sync
uv run skill-tree migrate                # apply db/migrations/*.sql
uv run skill-tree seed                   # ladders, rungs, bindings, regions
cd ../app && npm install
npm run dev
```

Defaults are baked in, so no `.env` is needed. Docker compose reads a root `.env` if you create one
(copy `.env.example`), but the pipeline and the app do not: pass `--database-url` or export
`DATABASE_URL`, and keep the host port in sync if you change `POSTGRES_PORT`.

## Schema ownership

`db/migrations/*.sql` is the single source of truth for DDL. The Python pipeline applies it and
records checksums in `schema_migration`. `app/src/db/schema.ts` mirrors those tables for typed Drizzle
queries; it does not generate migrations. Keep the two in sync when the schema changes.

## Status

Phase 1.0 (foundation) is in place: repo scaffold, schema migration, seed data for seven ladders,
four bindings, and seven empty regions. Content authoring and the canvas follow in Phases 1.1+.

## Git

Local only. No remote is configured and nothing is pushed.
