import { describe, expect, it } from 'vitest';

import { computeState } from '../src/lib/assessment/rollup';
import type {
  AssessmentRecord,
  CapabilityRecord,
  EdgeRecord,
  RegionCapabilityRecord,
} from '../src/lib/assessment/types';
import {
  NOW,
  REGIONS,
  assessment,
  atom,
  composition,
  group,
  makeGraph,
  membership,
} from './fixtures';

const solidAt = (id: string): AssessmentRecord => assessment(id, 3);
const partialAt = (id: string): AssessmentRecord => assessment(id, 2);
const staleAt = (id: string): AssessmentRecord =>
  assessment(id, 3, { confirmedAt: new Date('2024-01-01T00:00:00.000Z') });
const stalePartialAt = (id: string): AssessmentRecord =>
  assessment(id, 2, { confirmedAt: new Date('2024-01-01T00:00:00.000Z') });

function state(
  capabilities: CapabilityRecord[],
  edges: EdgeRecord[],
  assessments: AssessmentRecord[] = [],
  binding = 'global',
  regionCapabilities: RegionCapabilityRecord[] = [],
) {
  return computeState({
    graph: makeGraph(capabilities, edges),
    regions: REGIONS,
    regionCapabilities,
    binding,
    assessments,
    now: NOW,
  });
}

describe('group rollup truth table', () => {
  it('reports not_applicable when there are no applicable composition children', () => {
    const { nodes } = state([group('g')], []);
    expect(nodes.g.status).toBe('not_applicable');
    expect(nodes.g.gaps).toEqual([]);
  });

  it('reports unassessed when the only applicable child is optional and unassessed', () => {
    const { nodes } = state(
      [group('g'), atom('a')],
      [composition('g', 'a', { role: 'optional' })],
    );
    expect(nodes.g.status).toBe('unassessed');
    expect(nodes.g.gaps).toEqual([
      { capabilityId: 'a', role: 'optional', kind: 'member_of', status: 'unassessed', stale: false },
    ]);
  });

  it('reports unassessed when a required child is unassessed', () => {
    const { nodes } = state([group('g'), atom('a')], [composition('g', 'a')]);
    expect(nodes.g.status).toBe('unassessed');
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
      [
        composition('g', 'a'),
        composition('g', 'c', { role: 'critical' }),
      ],
      [solidAt('a'), partialAt('c')],
    );
    expect(nodes.g.status).toBe('blocked');
  });

  it('reports blocked when a critical child is unassessed', () => {
    const { nodes } = state(
      [group('g'), atom('a'), atom('c')],
      [
        composition('g', 'a'),
        composition('g', 'c', { role: 'critical' }),
      ],
      [solidAt('a')],
    );
    expect(nodes.g.status).toBe('blocked');
  });

  it('reports partial when a critical child is solid but a required child is partial', () => {
    const { nodes } = state(
      [group('g'), atom('a'), atom('c')],
      [
        composition('g', 'a'),
        composition('g', 'c', { role: 'critical' }),
      ],
      [partialAt('a'), solidAt('c')],
    );
    expect(nodes.g.status).toBe('partial');
  });

  it('skips a critical child that is not applicable to the binding', () => {
    const capabilities = [group('g'), atom('a'), atom('c'), group('p')];
    const edges = [
      composition('g', 'a'),
      composition('g', 'c', { role: 'critical' }),
      composition('p', 'c', { bindingId: 'ja' }),
    ];
    const assessments = [solidAt('a')];

    const ru = state(capabilities, edges, assessments, 'ru');
    expect(ru.nodes.g.status).toBe('solid');

    const ja = state(capabilities, edges, assessments, 'ja');
    expect(ja.nodes.g.status).toBe('blocked');
  });

  it('does not let an optional partial child block a solid group', () => {
    const { nodes } = state(
      [group('g'), atom('a'), atom('b')],
      [
        composition('g', 'a'),
        composition('g', 'b', { role: 'optional' }),
      ],
      [solidAt('a'), partialAt('b')],
    );
    expect(nodes.g.status).toBe('solid');
    expect(nodes.g.gaps).toEqual([
      { capabilityId: 'b', role: 'optional', kind: 'member_of', status: 'partial', stale: false },
    ]);
  });

  it('reports unassessed when every applicable child is optional even if assessed', () => {
    const { nodes } = state(
      [group('g'), atom('a')],
      [composition('g', 'a', { role: 'optional' })],
      [solidAt('a')],
    );
    expect(nodes.g.status).toBe('unassessed');
  });

  it('reports partial for a group whose required group child is blocked', () => {
    const capabilities = [group('outer'), group('inner'), atom('a'), atom('c')];
    const edges = [
      composition('outer', 'inner'),
      composition('inner', 'a'),
      composition('inner', 'c', { role: 'critical' }),
    ];
    const { nodes } = state(capabilities, edges, [solidAt('a')]);
    expect(nodes.inner.status).toBe('blocked');
    expect(nodes.outer.status).toBe('partial');
    expect(nodes.outer.gaps).toEqual([
      { capabilityId: 'inner', role: 'required', kind: 'member_of', status: 'blocked', stale: false },
    ]);
  });

  it('sorts gaps by role priority then capability id', () => {
    const capabilities = [group('g'), atom('c'), atom('r'), atom('o'), atom('alt')];
    const edges = [
      composition('g', 'c', { role: 'critical' }),
      composition('g', 'r'),
      composition('g', 'o', { role: 'optional' }),
      composition('g', 'alt', { role: 'alternative' }),
    ];
    const { nodes } = state(capabilities, edges, [partialAt('c'), partialAt('o')]);
    expect(nodes.g.status).toBe('blocked');
    expect(nodes.g.gaps.map((gap) => gap.capabilityId)).toEqual([
      'c',
      'r',
      'o',
      'alt',
    ]);
  });

  it('does not list stale children as gaps', () => {
    const { nodes } = state(
      [group('g'), atom('a')],
      [composition('g', 'a')],
      [staleAt('a')],
    );
    expect(nodes.g.status).toBe('stale');
    expect(nodes.g.gaps).toEqual([]);
  });

  it('reports blocked when a critical child is stale but only partial', () => {
    const { nodes } = state(
      [group('g'), atom('a'), atom('c')],
      [composition('g', 'a'), composition('g', 'c', { role: 'critical' })],
      [solidAt('a'), stalePartialAt('c')],
    );
    expect(nodes.g.status).toBe('blocked');
    expect(nodes.g.stale).toBe(true);
    expect(nodes.g.gaps).toEqual([
      { capabilityId: 'c', role: 'critical', kind: 'member_of', status: 'partial', stale: true },
    ]);
  });

  it('reports partial and stale when a required child is stale but only partial', () => {
    const { nodes } = state(
      [group('g'), atom('a'), atom('b')],
      [composition('g', 'a'), composition('g', 'b')],
      [solidAt('a'), stalePartialAt('b')],
    );
    expect(nodes.g.status).toBe('partial');
    expect(nodes.g.stale).toBe(true);
    expect(nodes.g.staleChildren).toBeUndefined();
    expect(nodes.g.gaps).toEqual([
      { capabilityId: 'b', role: 'required', kind: 'member_of', status: 'partial', stale: true },
    ]);
  });

  it('reports unassessed when required and critical children are both unassessed', () => {
    const { nodes } = state(
      [group('g'), atom('r'), atom('c')],
      [composition('g', 'r'), composition('g', 'c', { role: 'critical' })],
    );
    expect(nodes.g.status).toBe('unassessed');
  });

  it('ignores alternative children when rolling up status', () => {
    const { nodes } = state(
      [group('g'), atom('a'), atom('alt')],
      [composition('g', 'a'), composition('g', 'alt', { role: 'alternative' })],
      [solidAt('a'), partialAt('alt')],
    );
    expect(nodes.g.status).toBe('solid');
    expect(nodes.g.gaps).toEqual([
      { capabilityId: 'alt', role: 'alternative', kind: 'member_of', status: 'partial', stale: false },
    ]);
  });
});

describe('binding-scoped composition edges', () => {
  it('excludes a scoped group child from the parent rollup under another binding', () => {
    const capabilities = [group('g'), group('b'), atom('a'), atom('c')];
    const edges = [
      composition('g', 'b', { bindingId: 'A' }),
      composition('b', 'a'),
      composition('g', 'c'),
    ];
    const assessments = [solidAt('c')];

    const underB = state(capabilities, edges, assessments, 'B');
    expect(underB.nodes.b.status).toBe('unassessed');
    expect(underB.nodes.g.status).toBe('solid');
    expect(underB.nodes.g.gaps).toEqual([]);

    const underA = state(capabilities, edges, assessments, 'A');
    expect(underA.nodes.g.status).toBe('partial');
    expect(underA.nodes.g.gaps.map((gap) => gap.capabilityId)).toEqual(['b']);
  });
});

describe('fresh group staleness', () => {
  it('keeps fresh solid and partial groups not stale', () => {
    const solid = state(
      [group('g'), atom('a')],
      [composition('g', 'a')],
      [solidAt('a')],
    );
    expect(solid.nodes.g.status).toBe('solid');
    expect(solid.nodes.g.stale).toBe(false);

    const partial = state(
      [group('g'), atom('a')],
      [composition('g', 'a')],
      [partialAt('a')],
    );
    expect(partial.nodes.g.status).toBe('partial');
    expect(partial.nodes.g.stale).toBe(false);
  });
});

describe('stale propagation through groups', () => {
  it('reports stale when every required child is stale', () => {
    const { nodes } = state(
      [group('g'), atom('a'), atom('b')],
      [composition('g', 'a'), composition('g', 'b')],
      [staleAt('a'), staleAt('b')],
    );
    expect(nodes.g.status).toBe('stale');
    expect(nodes.g.baseStatus).toBe('solid');
    expect(nodes.g.stale).toBe(true);
    expect(nodes.g.staleChildren).toEqual(['a', 'b']);
  });

  it('keeps partial and exposes stale when a required child is stale', () => {
    const { nodes } = state(
      [group('g'), atom('a'), atom('b')],
      [composition('g', 'a'), composition('g', 'b')],
      [partialAt('a'), staleAt('b')],
    );
    expect(nodes.g.status).toBe('partial');
    expect(nodes.g.stale).toBe(true);
    expect(nodes.g.staleChildren).toEqual(['b']);
  });

  it('keeps blocked and exposes stale when a required child is stale', () => {
    const { nodes } = state(
      [group('g'), atom('a'), atom('c')],
      [
        composition('g', 'a'),
        composition('g', 'c', { role: 'critical' }),
      ],
      [staleAt('a'), partialAt('c')],
    );
    expect(nodes.g.status).toBe('blocked');
    expect(nodes.g.stale).toBe(true);
    expect(nodes.g.staleChildren).toEqual(['a']);
  });

  it('reports stale when a critical child is stale and required children are solid', () => {
    const { nodes } = state(
      [group('g'), atom('a'), atom('c')],
      [
        composition('g', 'a'),
        composition('g', 'c', { role: 'critical' }),
      ],
      [solidAt('a'), staleAt('c')],
    );
    expect(nodes.g.status).toBe('stale');
    expect(nodes.g.staleChildren).toEqual(['c']);
  });

  it('propagates staleness through nested groups', () => {
    const { nodes } = state(
      [group('outer'), group('inner'), atom('a')],
      [composition('outer', 'inner'), composition('inner', 'a')],
      [staleAt('a')],
    );
    expect(nodes.inner.status).toBe('stale');
    expect(nodes.inner.baseStatus).toBe('solid');
    expect(nodes.outer.status).toBe('stale');
    expect(nodes.outer.baseStatus).toBe('solid');
    expect(nodes.outer.staleChildren).toEqual(['inner']);
  });

  it('does not mark an unassessed group as stale', () => {
    const { nodes } = state(
      [group('g'), atom('a')],
      [composition('g', 'a')],
    );
    expect(nodes.g.status).toBe('unassessed');
    expect(nodes.g.stale).toBe(false);
    expect(nodes.g.staleChildren).toBeUndefined();
  });
});

describe('atom state shape', () => {
  it('does not expose baseStatus for a fresh atom', () => {
    const { nodes } = state([atom('a')], [], [solidAt('a')]);
    expect(nodes.a.status).toBe('solid');
    expect(nodes.a.baseStatus).toBeUndefined();
    expect(nodes.a.stale).toBe(false);
  });

  it('returns the primary descriptor and assessment list without rung positions', () => {
    const { nodes } = state([atom('a')], [], [solidAt('a')]);
    expect(nodes.a.descriptor).toBe('cefr-3');
    expect(nodes.a.assessments).toEqual([
      {
        bindingId: 'global',
        ladderId: 'cefr',
        descriptor: 'cefr-3',
        note: null,
        confirmedAt: '2026-05-01T00:00:00.000Z',
      },
    ]);
    expect(nodes.a).not.toHaveProperty('rung');
  });
});

describe('region stats', () => {
  it('counts only applicable nodes, per status and region', () => {
    const capabilities = [group('g'), atom('a'), atom('b'), atom('c'), group('p')];
    const edges = [
      composition('g', 'a'),
      composition('p', 'b', { bindingId: 'ja' }),
    ];
    const regionCapabilities = [
      membership('language', 'g'),
      membership('language', 'a'),
      membership('language', 'b'),
      membership('tool', 'c'),
    ];
    const { regions } = state(
      capabilities,
      edges,
      [solidAt('a'), solidAt('c')],
      'ru',
      regionCapabilities,
    );

    expect(regions.language).toMatchObject({
      solid: 2,
      partial: 0,
      blocked: 0,
      unassessed: 0,
      stale: 0,
    });
    expect(regions.language.not_applicable).toBeUndefined();
    expect(regions.tool).toMatchObject({ solid: 1 });
  });
});
