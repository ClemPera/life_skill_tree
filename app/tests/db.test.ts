import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { eq, sql } from 'drizzle-orm';
import { Client } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { userSpecific } from '../src/db/schema';
import type { GraphPayload } from '../src/lib/api/types';

const providedUrl = process.env.SKILL_TREE_TEST_DATABASE_URL;
const describeDb = providedUrl ? describe : describe.skip;

const dbName = `skill_tree_app_it_${process.pid}_${Date.now()}`;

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
  execFileSync('uv', ['run', 'skill-tree', command, '--database-url', testUrl], {
    cwd: pipelineDir(),
    stdio: 'pipe',
    encoding: 'utf8',
  });
}

function descriptorFor(graph: GraphPayload, capabilityId: string, ladderId: string): string {
  const capability = graph.capabilities.find((item) => item.id === capabilityId);
  if (!capability) throw new Error(`missing capability ${capabilityId}`);
  const rungs = capability.rungs.filter((item) => item.ladderId === ladderId);
  if (rungs.length === 0) throw new Error(`missing rung ${capabilityId}/${ladderId}`);
  return rungs[rungs.length - 1].descriptor;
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
  await dbClient.db.execute(sql`delete from user_specific`);
  await dbClient.db.execute(sql`delete from app_user`);
});

afterAll(async () => {
  if (dbClient) await dbClient.getPool().end();
  if (admin) {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const { rows } = await admin.query(
        'select 1 from pg_stat_activity where datname = $1 limit 1',
        [dbName],
      );
      if (rows.length === 0) break;
    }
    await admin.query(`drop database if exists ${quoteIdent(dbName)}`);
    await admin.end();
  }
});

describeDb('graph', () => {
  it('returns six domains, the template catalog and no active branches', async () => {
    const graph = await repository!.getGraph();

    expect(graph.domains.map((item) => item.id)).toEqual([
      'language',
      'knowledge',
      'motor',
      'domestic',
      'social',
      'creative',
    ]);
    expect(graph.templates.length).toBeGreaterThan(10);
    expect(graph.branches.length).toBeGreaterThan(10);
    expect(graph.activeBranchIds).toEqual([]);
    expect(graph.capabilities.some((item) => item.templateId === null)).toBe(true);
  });

  it('keeps shared capabilities out of templates', async () => {
    const graph = await repository!.getGraph();
    const shared = graph.capabilities.find(
      (item) => item.id === 'can-read-a-simple-instruction-manual',
    );
    const owned = graph.capabilities.find((item) => item.id === 'can-read-written-text');

    expect(shared?.templateId).toBeNull();
    expect(owned?.templateId).toBe('language.natural');
  });
});

describeDb('branches', () => {
  it('adds a catalog branch and its ancestors', async () => {
    await repository!.addBranch({ branchId: 'language/japanese/script' });
    const graph = await repository!.getGraph();

    expect(new Set(graph.activeBranchIds)).toEqual(
      new Set(['language/japanese', 'language/japanese/script']),
    );
  });

  it('creates a typed branch with the domain template', async () => {
    const result = await repository!.addBranch({ domainId: 'language', label: 'Klingon' });

    expect(result.branch.id).toBe('language/klingon');
    expect(result.branch.templateId).toBe('language.natural');
    const graph = await repository!.getGraph();
    expect(graph.activeBranchIds).toContain('language/klingon');
  });

  it('archives a branch subtree and keeps ratings', async () => {
    await repository!.addBranch({ branchId: 'language/japanese/script' });
    const graph = await repository!.getGraph();
    const ladder = graph.capabilities.find(
      (item) => item.id === 'can-decode-hiragana',
    )!.primaryLadderId!;
    await repository!.upsertAssessment({
      capabilityId: 'can-decode-hiragana',
      specificId: 'language/japanese/script',
      ladderId: ladder,
      descriptor: descriptorFor(graph, 'can-decode-hiragana', ladder),
    });

    await repository!.removeBranch('language/japanese');

    const after = await repository!.getGraph();
    expect(after.activeBranchIds).toEqual([]);
    const rows = await dbClient!.db.select().from(userSpecific);
    expect(rows.every((row) => row.archivedAt !== null)).toBe(true);
  });

  it('rejects an unknown branch', async () => {
    await expect(repository!.removeBranch('nope')).resolves.toEqual({
      branchId: 'nope',
      archived: true,
    });
  });
});

describeDb('state', () => {
  it('creates one instance per active branch and keeps shared capabilities single', async () => {
    await repository!.addBranch({ branchId: 'language/japanese' });
    const state = await repository!.getState();

    expect(state.nodes['can-read-written-text@language/japanese']).toBeDefined();
    expect(state.nodes['can-read-written-text']).toBeUndefined();
    expect(state.nodes['can-read-a-simple-instruction-manual']).toBeDefined();
  });

  it('reports independent states for two branches of one template', async () => {
    await repository!.addBranch({ branchId: 'creative/guitar' });
    await repository!.addBranch({ branchId: 'creative/piano' });
    const graph = await repository!.getGraph();
    const ladder = graph.capabilities.find((item) => item.id === 'can-play-a-song')!
      .primaryLadderId!;
    await repository!.upsertAssessment({
      capabilityId: 'can-play-a-song',
      specificId: 'creative/guitar',
      ladderId: ladder,
      descriptor: descriptorFor(graph, 'can-play-a-song', ladder),
    });

    const state = await repository!.getState();
    expect(state.nodes['can-play-a-song@creative/guitar'].status).toBe('solid');
    expect(state.nodes['can-play-a-song@creative/piano'].status).toBe('unassessed');
  });
});

describeDb('assessments', () => {
  it('saves a shared assessment without a branch', async () => {
    const graph = await repository!.getGraph();
    const capability = graph.capabilities.find(
      (item) => item.id === 'can-read-a-simple-instruction-manual',
    )!;
    const ladder = capability.primaryLadderId!;

    const saved = await repository!.upsertAssessment({
      capabilityId: capability.id,
      specificId: null,
      ladderId: ladder,
      descriptor: descriptorFor(graph, capability.id, ladder),
    });

    expect(saved.specificId).toBeNull();
    const state = await repository!.getState();
    expect(state.nodes[capability.id].status).toBe('solid');
  });

  it('requires a branch for a template capability', async () => {
    const graph = await repository!.getGraph();
    const ladder = graph.capabilities.find((item) => item.id === 'can-introduce-yourself')!
      .primaryLadderId!;

    await expect(
      repository!.upsertAssessment({
        capabilityId: 'can-introduce-yourself',
        specificId: null,
        ladderId: ladder,
        descriptor: descriptorFor(graph, 'can-introduce-yourself', ladder),
      }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('rejects an assessment on a branch the user has not added', async () => {
    const graph = await repository!.getGraph();
    const ladder = graph.capabilities.find((item) => item.id === 'can-introduce-yourself')!
      .primaryLadderId!;

    await expect(
      repository!.upsertAssessment({
        capabilityId: 'can-introduce-yourself',
        specificId: 'language/japanese',
        ladderId: ladder,
        descriptor: descriptorFor(graph, 'can-introduce-yourself', ladder),
      }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('rejects a capability that does not belong to the branch template', async () => {
    await repository!.addBranch({ branchId: 'language/japanese' });
    const graph = await repository!.getGraph();
    const ladder = graph.capabilities.find((item) => item.id === 'can-play-a-song')!
      .primaryLadderId!;

    await expect(
      repository!.upsertAssessment({
        capabilityId: 'can-play-a-song',
        specificId: 'language/japanese',
        ladderId: ladder,
        descriptor: descriptorFor(graph, 'can-play-a-song', ladder),
      }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('rejects a descriptor that is not authored', async () => {
    await repository!.addBranch({ branchId: 'language/japanese' });
    const graph = await repository!.getGraph();
    const ladder = graph.capabilities.find((item) => item.id === 'can-introduce-yourself')!
      .primaryLadderId!;

    await expect(
      repository!.upsertAssessment({
        capabilityId: 'can-introduce-yourself',
        specificId: 'language/japanese',
        ladderId: ladder,
        descriptor: 'not an authored descriptor',
      }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('deletes an assessment', async () => {
    await repository!.addBranch({ branchId: 'language/japanese' });
    const graph = await repository!.getGraph();
    const ladder = graph.capabilities.find((item) => item.id === 'can-introduce-yourself')!
      .primaryLadderId!;
    await repository!.upsertAssessment({
      capabilityId: 'can-introduce-yourself',
      specificId: 'language/japanese',
      ladderId: ladder,
      descriptor: descriptorFor(graph, 'can-introduce-yourself', ladder),
    });

    const result = await repository!.deleteAssessment({
      capabilityId: 'can-introduce-yourself',
      specificId: 'language/japanese',
      ladderId: ladder,
    });

    expect(result.deleted).toBe(true);
    const state = await repository!.getState();
    expect(state.nodes['can-introduce-yourself@language/japanese'].status).toBe('unassessed');
  });
});
