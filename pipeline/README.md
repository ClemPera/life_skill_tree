# Skill Tree pipeline

Python + uv + psycopg 3. No web framework.

```sh
cd pipeline
uv sync
uv run skill-tree migrate   # apply db/migrations/*.sql, skipping already-applied files
uv run skill-tree seed      # upsert seven ladders, their rungs, four bindings, seven regions
```

`--database-url` overrides the connection string. Otherwise `DATABASE_URL` is used, then
`postgresql://skill_tree:skill_tree@localhost:5432/skill_tree` (the docker compose default).

Migrations are checksummed in `schema_migration`; editing an applied file is an error.
