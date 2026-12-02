import { describe, expect, it } from 'vitest';

import { computeState } from '../src/lib/assessment/rollup';
import type {
  AssessmentRecord,
  BranchRecord,
  CapabilityRecord,
  DomainCapabilityRecord,
  EdgeRecord,
} from '../src/lib/assessment/types';
import {
  DOMAINS,
  NOW,
  assessment,
  atom,
  branch,
  composition,
  group,
  makeGraph,
  membership,
} from './fixtures';

const solidAt = (id: string, specificId: string | null = null): AssessmentRecord =>
  assessment(id, 3, { specificId });
const partialAt = (id: string, specificId: string | null = null): AssessmentRecord =>
  assessment(id, 2, { specificId });
const staleAt = (id: string, specificId: string | null = null): AssessmentRecord =>
  assessment(id, 3, { specificId, confirmedAt: new Date('2024-01-01T00:00:00.000Z') });

function state(
  capabilities: CapabilityRecord[],
  edges: EdgeRecord[],
  assessments: AssessmentRecord[] = [],
  activeBranches: BranchRecord[] = [],
  domainCapabilities: DomainCapabilityRecord[] = [],
) {
  return computeState({
    graph: makeGraph(capabilities, edges),
    domains: DOMAINS,
    domainCapabilities,
    activeBranches,
    assessments,
    now: NOW,
  });
}

describe('atom states', () => {
  it('reports unassessed without an assessment', () => {
    const { nodes } = state([atom('a')], []);
    expect(nodes.a.status).toBe('unassessed');
    expect(nodes.a.stale).toBe(false);
    expect(nodes.a.gaps).toEqual([]);
  });

  it('reports partial below the solid threshold', () => {
    const { nodes } = state([atom('a')], [], [partialAt('a')]);
    expect(nodes.a.status).toBe('partial');
    expect(nodes.a.descriptor).toBe('cefr-2');
  });

  it('reports solid at the solid threshold', () => {
    const { nodes } = state([atom('a')], [], [solidAt('a')]);
    expect(nodes.a.status).toBe('solid');
    expect(nodes.a.baseStatus).toBeUndefined();
  });

  it('reports stale with the base status preserved', () => {
    const { nodes } = state([atom('a')], [], [staleAt('a')]);
    expect(nodes.a.status).toBe('stale');
    expect(nodes.a.baseStatus).toBe('solid');
    expect(nodes.a.stale).toBe(true);
  });

  it('keeps a stale partial partial', () => {
    const { nodes } = state([atom('a')], [], [
      assessment('a', 2, { confirmedAt: new Date('2024-01-01T00:00:00.000Z') }),
    ]);
    expect(nodes.a.status).toBe('stale');
    expect(nodes.a.baseStatus).toBe('partial');
  });

  it('uses a capability stale override', () => {
    const { nodes } = state([atom('a', { staleAfterMonths: 1 })], [], [
      assessment('a', 3, { confirmedAt: new Date('2026-04-01T00:00:00.000Z') }),
    ]);
    expect(nodes.a.status).toBe('stale');
  });
});

describe('group rollup truth table', () => {
  it('reports not_applicable when there are no composition children', () => {
    const { nodes } = state([group('g')], []);
    expect(nodes.g.status).toBe('not_applicable');
  });

  it('reports unassessed when a required child is unassessed', () => {
    const { nodes } = state([group('g'), atom('a')], [composition('g', 'a')]);
    expect(nodes.g.status).toBe('unassessed');
    expect(nodes.g.gaps).toEqual([
      { capabilityId: 'a', role: 'required', kind: 'member_of', status: 'unassessed', stale: false },
    ]);
  });

  it('reports solid when every required child is solid', () => {
    const { nodes } = state(
      [group('g'), atom('a'), atom('b')],
      [composition('g', 'a'), composition('g', 'b')],
      [solidAt('a'), solidAt('b')],
    );
    expect(nodes.g.status).toBe('solid');
    expect(nodes.g.gaps).toEqual([]);
  });

  it('reports partial when a required child is partial', () => {
    const { nodes } = state(
      [group('g'), atom('a'), atom('b')],
      [composition('g', 'a'), composition('g', 'b')],
      [solidAt('a'), partialAt('b')],
    );
    expect(nodes.g.status).toBe('partial');
    expect(nodes.g.gaps).toEqual([
      { capabilityId: 'b', role: 'required', kind: 'member_of', status: 'partial', stale: false },
    ]);
  });

  it('reports blocked when a critical child is partial', () => {
    const { nodes } = state(
      [group('g'), atom('a'), atom('c')],
      [composition('g', 'a'), composition('g', 'c', { role: 'critical' })],
      [solidAt('a'), partialAt('c')],
    );
    expect(nodes.g.status).toBe('blocked');
  });

  it('reports blocked when a critical child is unassessed', () => {
    const { nodes } = state(
      [group('g'), atom('a'), atom('c')],
      [composition('g', 'a'), composition('g', 'c', { role: 'critical' })],
      [solidAt('a')],
    );
    expect(nodes.g.status).toBe('blocked');
  });

  it('reports stale when all required children are solid but one is stale', () => {
    const { nodes } = state(
      [group('g'), atom('a'), atom('b')],
      [composition('g', 'a'), composition('g', 'b')],
      [solidAt('a'), staleAt('b')],
    );
    expect(nodes.g.status).toBe('stale');
    expect(nodes.g.staleChildren).toEqual(['b']);
  });

  it('ignores children owned by another template', () => {
    const active = [branch('language/x', 'language.natural')];
    const { nodes } = state(
      [group('g', { templateId: 'language.natural' }), atom('a', { templateId: 'other' })],
      [composition('g', 'a')],
      [solidAt('a')],
      active,
    );
    expect(nodes['g@language/x'].status).toBe('not_applicable');
  });
});

describe('branched instances', () => {
  const capabilities = [
    atom('can-play', { ladderId: 'tool', templateId: 'creative.music' }),
  ];
  const branches = [
    branch('creative/guitar', 'creative.music'),
    branch('creative/piano', 'creative.music'),
  ];

  it('creates one instance per active branch with independent state', () => {
    const { nodes } = state(
      capabilities,
      [],
      [assessment('can-play', 2, { specificId: 'creative/guitar', ladderId: 'tool' })],
      branches,
    );
    expect(Object.keys(nodes).sort()).toEqual(['can-play@creative/guitar', 'can-play@creative/piano']);
    expect(nodes['can-play@creative/guitar'].status).toBe('solid');
    expect(nodes['can-play@creative/piano'].status).toBe('unassessed');
  });

  it('creates no instance without an active branch', () => {
    const { nodes } = state(capabilities, []);
    expect(Object.keys(nodes)).toEqual([]);
  });

  it('keeps shared capabilities single', () => {
    const { nodes } = state([atom('can-read')], [], [], branches);
    expect(Object.keys(nodes)).toEqual(['can-read']);
  });
});

describe('domain counts', () => {
  it('counts instances per domain and skips not_applicable', () => {
    const { domains } = state(
      [atom('a'), atom('b'), group('g'), atom('c', { domainId: 'knowledge' })],
      [composition('g', 'c')],
      [solidAt('a'), partialAt('b')],
      [],
      [membership('language', 'a'), membership('language', 'b'), membership('language', 'g')],
    );
    expect(domains.language.solid).toBe(1);
    expect(domains.language.partial).toBe(1);
    expect(domains.language.not_applicable).toBeUndefined();
  });
});
