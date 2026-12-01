# Content format

Content is authored as one JSON file per region under `content/regions/<region_id>.json`, keyed by
stable ids. The pipeline is the only writer of these tables; the app never authors content.

## File

```json
{
  "region": { "id": "language", "name": "Language", "color": "#3b82f6" },
  "capabilities": []
}
```

The file stem must equal `region.id`.

## Capability

```json
{
  "id": "can-read-an-easy-novel",
  "kind": "atom",
  "title": "can read an easy novel",
  "verb": "read",
  "object": "an easy novel",
  "conditions": null,
  "foundation": false,
  "stale_after": null,
  "regions": ["language"],
  "ladders": [
    {
      "ladder_id": "cefr",
      "is_primary": true,
      "rungs": [
        { "pos": 3, "descriptor": "reads a short chapter book without a dictionary" },
        { "pos": 4, "descriptor": "reads a contemporary novel at a steady pace" }
      ]
    }
  ],
  "edges": [
    { "dst": "can-read", "kind": "member_of", "role": "required", "binding_id": null }
  ]
}
```

Rules:

- `id` is unique across all files, kebab-case, prefixed `can-`.
- `title` is `can {verb} {object}`, or `can {verb} {object} under {conditions}` when `conditions` is set.
- `object` may start with a preposition for phrasal verbs (`navigate the filesystem from a shell`,
  `ssh into a remote machine`); the title grammar still holds.
- `atoms` have a one-word `verb` and a non-empty `object`. Atoms in fully authored regions need at
  least two rungs on their primary ladder; atoms in skeleton regions may carry none until deep
  authoring. Any rung that is present is still fully validated. `foundation` is only valid on atoms.
- `groups` are never assessed directly and therefore carry no rungs on any ladder.
- `ladders` has one or more entries and exactly one `is_primary`. `pos` must be a rung the ladder
  declares; sparse subsets are normal and expected.
- `regions[0]` is the home region and must equal the file's region. List the remaining regions in
  seed order (`language`, `tool`, `domestic`, ...): export sorts memberships, so the earliest region
  becomes the home and a later file listing an earlier region would be relocated.
- `edges` are outgoing from this capability. `binding_id: null` means binding-agnostic. `requires`
  and a `critical` child may target a group; both mean the group is `solid`. A group with no
  applicable children for the active binding is `not_applicable` and skips its gates.
- `stale_after` is an integer number of months, or `null` to inherit `ladder.stale_after`.
- Descriptors are concrete sentences about this capability at this rung. No level numbers, no rung
  labels, no "intermediate"-style words.

## Skeleton regions

`domestic`, `motor`, `knowledge`, `social`, `creative` are skeleton regions in V1: they carry groups
and atom titles but no descriptors. `lint` skips the two-rung minimum for atoms whose home file is a
skeleton region; every other rule still applies. Flip `skeleton=False` in `seed_data.REGIONS` in the
same commit that deep-authors a region, or the exemption will silently outlive the skeleton.

## Commands

```sh
uv run skill-tree lint            # offline; validates against the seeded ladders/rungs/bindings
uv run skill-tree lint --strict   # warnings become errors
uv run skill-tree apply           # content -> database, idempotent, single transaction
uv run skill-tree export          # database -> content files, deterministic
uv run skill-tree seed            # core seed (ladders, rungs, bindings, regions) then apply
```

`lint` never needs a database: it validates against `seed_data` so content can be checked in CI.

`export` sorts capabilities by id, ladders primary-first then by ladder id, rungs by pos, edges by
kind then dst then binding id, and writes two-space JSON with a trailing newline. Re-applying an
export must reproduce the same rows.

`apply` reconciles only the regions present in the content directory. Capabilities that also belong
to a region absent from that directory are upserted but never pruned, so authoring one region at a
time cannot delete another region's content.
