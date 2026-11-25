# Skill Tree pipeline

Python + uv + psycopg 3. No web framework.

```sh
cd pipeline
uv sync
uv run skill-tree migrate   # apply db/migrations/*.sql, skipping already-applied files
uv run skill-tree seed      # upsert seven ladders, their rungs, four bindings, seven regions, then apply content
uv run skill-tree lint      # offline; validate content against the seed constants
uv run skill-tree lint --strict          # warnings become errors
uv run skill-tree lint --require-regions # every seeded region must have a non-empty file
uv run skill-tree apply     # content -> database, single idempotent transaction
uv run skill-tree apply --allow-assessment-loss  # delete assessments for removed content
uv run skill-tree export    # database -> content/regions/*.json, deterministic
uv run pytest -q
```

`--database-url` overrides the connection string. Otherwise `DATABASE_URL` is used, then
`postgresql://skill_tree:skill_tree@localhost:5432/skill_tree` (the docker compose default).

`--content-dir` overrides the content directory, which defaults to `content/regions`. `--strict`
turns lint warnings into a non-zero exit. Both flags may appear before or after the subcommand.

`apply` and `seed` refuse to remove a capability or rung that still has assessment rows.
`--allow-assessment-loss` deletes those assessments first; use it only when the loss is intended.

Migrations are checksummed in `schema_migration`; editing an applied file is an error.

## Content authoring

Content is one JSON file per region under `content/regions/<region_id>.json`; the format and rules
are in [`CONTENT_FORMAT.md`](CONTENT_FORMAT.md). `lint` is fully offline and is safe to run in CI.
`apply` aborts on lint errors and refuses to run against an empty content directory. `export`
writes one file per region row, including empty regions, with stable ordering so an export can be
re-applied without changing rows.

`stale_after` is a positive integer number of months or null.

Database integration tests are skipped unless `SKILL_TREE_TEST_DATABASE_URL` points at a throwaway
Postgres database; the tests run migrations and seed it themselves.
