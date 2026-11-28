import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { eq, sql } from 'drizzle-orm';
import { Client } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { userBinding } from '../src/db/schema';

const providedUrl = process.env.SKILL_TREE_TEST_DATABASE_URL;
const describeDb = providedUrl ? describe : describe.skip;

const dbName = `skill_tree_app_it_${process.pid}_${Date.now()}`;
const HIRAGANA_A2 =
  'reads any hiragana word aloud without a chart, slowly but correctly';
const NOVEL_CEFR =
  'reads a short chapter book for learners without stopping to look up every word';
const NOVEL_BLOOM =
  'summarises what happened in the last chapter when asked about it';

type Repository = typeof import('../src/lib/assessment/repository');
type DbClient = typeof import('../src/db/client');

let admin: Client | undefined;
let testUrl = '';
let repository: Repository | undefined;
let dbClient: DbClient | undefined;

function quoteIdent(value: string): string {
  return `"${value.replaceAll('"', '""')}"`;
}

function withDatabase(url: string, database: string): string {
  const parsed = new URL(url);
  parsed.pathname = `/${database}`;
  return parsed.toString();
}

function pipelineDir(): string {
  return fileURLToPath(new URL('../../pipeline/', import.meta.url));
}

function runPipeline(command: 'migrate' | 'seed'): void {
  execFileSync(
    'uv',
    ['run', 'skill-tree', command, '--database-url', testUrl],
    { cwd: pipelineDir(), stdio: 'pipe', encoding: 'utf8' },
  );
}

beforeAll(async () => {
  if (!providedUrl) return;
  admin = new Client({ connectionString: withDatabase(providedUrl, 'postgres') });
  await admin.connect();
  await admin.query(`create database ${quoteIdent(dbName)}`);
  testUrl = withDatabase(providedUrl, dbName);
  runPipeline('migrate');
  runPipeline('seed');
  process.env.DATABASE_URL = testUrl;
  repository = await import('../src/lib/assessment/repository');
  dbClient = await import('../src/db/client');
});

beforeEach(async () => {
  if (!dbClient) return;
  await dbClient.db.execute(sql`delete from assessment`);
  await dbClient.db.execute(sql`delete from user_binding`);
  await dbClient.db.execute(sql`delete from app_user`);
});

afterAll(async () => {
  if (dbClient) await dbClient.getPool().end();
  if (admin) {
    // Wait for pool sockets to close so the drop does not force-terminate a client.
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const { rows } = await admin.query(
        'select 1 from pg_stat_activity where datname = $1 limit 1',
        [dbName],
      );
      if (rows.length === 0) break;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    await admin.query(`drop database if exists ${quoteIdent(dbName)}`);
    await admin.end();
  }
});

describeDb('assessment repository', () => {
  it('creates one local user', async () => {
    const first = await repository!.getCurrentUser();
    const second = await repository!.getCurrentUser();
    expect(second.id).toBe(first.id);
    expect(first.email).toBe('local@skill-tree.local');
    expect(first.displayName).toBe('You');
  });

  it('lists bindings with global active and others inactive', async () => {
    const bindings = await repository!.listBindings();
    expect(bindings).toHaveLength(4);
    expect(bindings[0].id).toBe('global');
    expect(bindings[0].active).toBe(true);
    expect(bindings.find((item) => item.id === 'ja')?.active).toBe(false);
  });

  it('adds and removes bindings idempotently', async () => {
    const first = await repository!.addBinding('ja');
    expect(first.added).toBe(true);
    expect(first.binding.active).toBe(true);

    const second = await repository!.addBinding('ja');
    expect(second.added).toBe(false);

    const bindings = await repository!.listBindings();
    expect(bindings.find((item) => item.id === 'ja')?.active).toBe(true);

    const removed = await repository!.removeBinding('ja');
    expect(removed.deleted).toBe(true);
    const removedAgain = await repository!.removeBinding('ja');
    expect(removedAgain.deleted).toBe(false);
  });

  it('treats adding global as an idempotent no-op', async () => {
    const result = await repository!.addBinding('global');
    expect(result.added).toBe(false);
    expect(result.binding.active).toBe(true);

    const rows = await dbClient!.db
      .select()
      .from(userBinding)
      .where(eq(userBinding.bindingId, 'global'));
    expect(rows).toHaveLength(0);

    const bindings = await repository!.listBindings();
    expect(bindings.find((item) => item.id === 'global')?.active).toBe(true);
  });

  it('rejects removing global and unknown bindings', async () => {
    await expect(repository!.removeBinding('global')).rejects.toMatchObject({
      status: 400,
    });
    await expect(repository!.removeBinding('nope')).rejects.toMatchObject({
      status: 404,
    });
    await expect(repository!.addBinding('nope')).rejects.toMatchObject({
      status: 404,
    });
  });

  it('rejects state for an inactive or unknown binding', async () => {
    await expect(repository!.getState('ja')).rejects.toMatchObject({ status: 400 });
    await expect(repository!.getState('nope')).rejects.toMatchObject({ status: 404 });
  });

  it('upserts, re-confirms and deletes an assessment', async () => {
    await repository!.addBinding('ja');
    const saved = await repository!.upsertAssessment({
      capabilityId: 'can-decode-hiragana',
      bindingId: 'ja',
      ladderId: 'cefr',
      descriptor: HIRAGANA_A2,
      note: 'first',
    });
    expect(saved.descriptor).toBe(HIRAGANA_A2);
    expect(saved.note).toBe('first');
    expect(saved).not.toHaveProperty('rung');

    await dbClient!.db.execute(
      sql`update assessment set confirmed_at = '2020-01-01T00:00:00Z'`,
    );

    const reconfirmed = await repository!.upsertAssessment({
      capabilityId: 'can-decode-hiragana',
      bindingId: 'ja',
      ladderId: 'cefr',
      descriptor: HIRAGANA_A2,
      note: 'second',
    });
    expect(new Date(reconfirmed.confirmedAt).getTime()).toBeGreaterThan(
      new Date('2020-01-02T00:00:00Z').getTime(),
    );
    expect(reconfirmed.note).toBe('second');

    const withoutNote = await repository!.upsertAssessment({
      capabilityId: 'can-decode-hiragana',
      bindingId: 'ja',
      ladderId: 'cefr',
      descriptor: HIRAGANA_A2,
    });
    expect(withoutNote.note).toBe('second');

    const removed = await repository!.deleteAssessment({
      capabilityId: 'can-decode-hiragana',
      bindingId: 'ja',
      ladderId: 'cefr',
    });
    expect(removed.deleted).toBe(true);
    const removedAgain = await repository!.deleteAssessment({
      capabilityId: 'can-decode-hiragana',
      bindingId: 'ja',
      ladderId: 'cefr',
    });
    expect(removedAgain.deleted).toBe(false);
  });

  it('rejects invalid assessment input', async () => {
    await repository!.addBinding('ja');

    await expect(
      repository!.upsertAssessment({
        capabilityId: 'can-decode-hiragana',
        bindingId: 'ja',
        ladderId: 'cefr',
        descriptor: 'not an authored descriptor',
      }),
    ).rejects.toMatchObject({ status: 400 });

    await expect(
      repository!.upsertAssessment({
        capabilityId: 'can-decode-a-script',
        bindingId: 'ja',
        ladderId: 'cefr',
        descriptor: HIRAGANA_A2,
      }),
    ).rejects.toMatchObject({ status: 400 });

    await expect(
      repository!.upsertAssessment({
        capabilityId: 'does-not-exist',
        bindingId: 'ja',
        ladderId: 'cefr',
        descriptor: HIRAGANA_A2,
      }),
    ).rejects.toMatchObject({ status: 400 });

    await expect(
      repository!.upsertAssessment({
        capabilityId: 'can-decode-hiragana',
        bindingId: 'ru',
        ladderId: 'cefr',
        descriptor: HIRAGANA_A2,
      }),
    ).rejects.toMatchObject({ status: 400 });

    await expect(
      repository!.upsertAssessment({
        capabilityId: 'can-decode-hiragana',
        bindingId: 'nope',
        ladderId: 'cefr',
        descriptor: HIRAGANA_A2,
      }),
    ).rejects.toMatchObject({ status: 404 });
  });

  it('rejects a secondary-ladder assessment with no primary', async () => {
    await repository!.addBinding('ja');

    await expect(
      repository!.upsertAssessment({
        capabilityId: 'can-read-an-easy-novel',
        bindingId: 'ja',
        ladderId: 'bloom',
        descriptor: NOVEL_BLOOM,
      }),
    ).rejects.toMatchObject({
      status: 400,
      message: 'Confirm the primary ladder before a secondary ladder',
    });
  });

  it('accepts a secondary ladder when a global primary assessment exists', async () => {
    await repository!.addBinding('ja');
    await repository!.upsertAssessment({
      capabilityId: 'can-read-an-easy-novel',
      bindingId: 'global',
      ladderId: 'cefr',
      descriptor: NOVEL_CEFR,
    });

    const saved = await repository!.upsertAssessment({
      capabilityId: 'can-read-an-easy-novel',
      bindingId: 'ja',
      ladderId: 'bloom',
      descriptor: NOVEL_BLOOM,
    });
    expect(saved.ladderId).toBe('bloom');
    expect(saved.descriptor).toBe(NOVEL_BLOOM);
  });

  it('accepts a primary-ladder assessment without a prior primary', async () => {
    await repository!.addBinding('ja');
    const saved = await repository!.upsertAssessment({
      capabilityId: 'can-read-an-easy-novel',
      bindingId: 'ja',
      ladderId: 'cefr',
      descriptor: NOVEL_CEFR,
    });
    expect(saved.ladderId).toBe('cefr');
  });

  it('round-trips a non-null note through getState', async () => {
    await repository!.addBinding('ja');
    const saved = await repository!.upsertAssessment({
      capabilityId: 'can-decode-hiragana',
      bindingId: 'ja',
      ladderId: 'cefr',
      descriptor: HIRAGANA_A2,
      note: 'chart-free decoding',
    });
    expect(saved.note).toBe('chart-free decoding');

    const state = await repository!.getState('ja');
    const hiragana = state.nodes['can-decode-hiragana'];
    expect(hiragana.note).toBe('chart-free decoding');
    expect(hiragana.assessments[0].note).toBe('chart-free decoding');
  });

  it('rejects deleting on an inactive binding and keeps the row', async () => {
    await repository!.addBinding('ja');
    await repository!.upsertAssessment({
      capabilityId: 'can-decode-hiragana',
      bindingId: 'ja',
      ladderId: 'cefr',
      descriptor: HIRAGANA_A2,
    });
    await repository!.removeBinding('ja');

    await expect(
      repository!.deleteAssessment({
        capabilityId: 'can-decode-hiragana',
        bindingId: 'ja',
        ladderId: 'cefr',
      }),
    ).rejects.toMatchObject({ status: 400 });

    await expect(
      repository!.deleteAssessment({
        capabilityId: 'can-decode-hiragana',
        bindingId: 'nope',
        ladderId: 'cefr',
      }),
    ).rejects.toMatchObject({ status: 404 });

    await repository!.addBinding('ja');
    const state = await repository!.getState('ja');
    expect(state.nodes['can-decode-hiragana'].status).toBe('solid');
  });

  it('resolves hiragana as solid under ja and not applicable under ru', async () => {
    await repository!.addBinding('ja');
    await repository!.addBinding('ru');
    await repository!.upsertAssessment({
      capabilityId: 'can-decode-hiragana',
      bindingId: 'ja',
      ladderId: 'cefr',
      descriptor: HIRAGANA_A2,
    });

    const ja = await repository!.getState('ja');
    const hiragana = ja.nodes['can-decode-hiragana'];
    expect(hiragana.status).toBe('solid');
    expect(hiragana.descriptor).toBe(HIRAGANA_A2);
    expect(hiragana.assessments).toEqual([
      {
        bindingId: 'ja',
        ladderId: 'cefr',
        descriptor: HIRAGANA_A2,
        note: null,
        confirmedAt: expect.any(String),
      },
    ]);

    const ru = await repository!.getState('ru');
    expect(ru.nodes['can-decode-hiragana'].status).toBe('not_applicable');
    expect(ru.nodes['can-decode-hiragana'].stale).toBe(false);
  });

  it('rolls up real groups and region stats', async () => {
    await repository!.addBinding('ja');
    await repository!.addBinding('ru');
    await repository!.upsertAssessment({
      capabilityId: 'can-decode-hiragana',
      bindingId: 'ja',
      ladderId: 'cefr',
      descriptor: HIRAGANA_A2,
    });

    const ja = await repository!.getState('ja');
    expect(ja.nodes['can-decode-a-script'].status).toBe('partial');
    expect(ja.nodes['can-read-written-text'].status).toBe('blocked');
    expect(ja.regions.language).toBeDefined();
    expect(ja.regions.language.solid ?? 0).toBeGreaterThanOrEqual(1);
    expect(ja.regions.language.not_applicable).toBeUndefined();

    const ru = await repository!.getState('ru');
    expect(ru.nodes['can-decode-a-script'].status).toBe('not_applicable');
    expect(ru.nodes['can-read-written-text'].status).toBe('unassessed');
  });

  it('falls back to the global assessment when the binding has none', async () => {
    await repository!.addBinding('ja');
    await repository!.upsertAssessment({
      capabilityId: 'can-decode-hiragana',
      bindingId: 'global',
      ladderId: 'cefr',
      descriptor: HIRAGANA_A2,
    });

    const ja = await repository!.getState('ja');
    expect(ja.nodes['can-decode-hiragana'].status).toBe('solid');
    expect(ja.nodes['can-decode-hiragana'].assessments[0].confirmedAt).toEqual(
      expect.any(String),
    );
  });

  it('returns graph data without numeric rung positions', async () => {
    const graph = await repository!.getGraph();
    expect(graph.regions).toHaveLength(7);
    expect(graph.ladders.every((item) => !('solidPos' in item))).toBe(true);

    const hiragana = graph.capabilities.find(
      (item) => item.id === 'can-decode-hiragana',
    );
    expect(hiragana?.rungs.map((rung) => rung.descriptor)).toContain(HIRAGANA_A2);
    expect(JSON.stringify(graph)).not.toContain('"pos"');
  });
});
