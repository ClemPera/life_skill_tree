import { describe, expect, it } from 'vitest';

import { indexGraph, isStale, solidityThreshold, addMonths } from '../src/lib/assessment/model';
import { computeState } from '../src/lib/assessment/rollup';
import type { AssessmentRecord, CapabilityRecord } from '../src/lib/assessment/types';
import {
  NOW,
  REGIONS,
  assessment,
  atom,
  composition,
  group,
  makeGraph,
} from './fixtures';

function stateOf(
  capabilities: CapabilityRecord[],
  assessments: AssessmentRecord[],
  binding = 'global',
) {
  return computeState({
    graph: makeGraph(capabilities, []),
    regions: REGIONS,
    regionCapabilities: [],
    binding,
    assessments,
    now: NOW,
  });
}

describe('calendar month arithmetic', () => {
  it('clamps to the last day of a shorter month', () => {
    expect(addMonths(new Date('2026-01-31T12:00:00.000Z'), 1).toISOString()).toBe(
      '2026-02-28T12:00:00.000Z',
    );
  });

  it('handles leap years', () => {
    expect(addMonths(new Date('2024-01-31T00:00:00.000Z'), 1).toISOString()).toBe(
      '2024-02-29T00:00:00.000Z',
    );
  });

  it('crosses year boundaries', () => {
    expect(addMonths(new Date('2025-11-15T00:00:00.000Z'), 3).toISOString()).toBe(
      '2026-02-15T00:00:00.000Z',
    );
  });
});

describe('staleness boundary', () => {
  it('is not stale exactly at the threshold', () => {
    expect(
      isStale(
        new Date('2026-05-01T00:00:00.000Z'),
        24,
        new Date('2028-05-01T00:00:00.000Z'),
      ),
    ).toBe(false);
  });

  it('is stale one millisecond past the threshold', () => {
    expect(
      isStale(
        new Date('2026-05-01T00:00:00.000Z'),
        24,
        new Date('2028-05-01T00:00:00.001Z'),
      ),
    ).toBe(true);
  });

  it('is not stale for a confirmation in the future', () => {
    expect(
      isStale(
        new Date('2026-07-01T00:00:00.000Z'),
        24,
        new Date('2026-06-01T00:00:00.000Z'),
      ),
    ).toBe(false);
  });
});

describe('capability threshold ceiling', () => {
  it('caps the ladder threshold at the highest authored rung', () => {
    const capabilities = [atom('a', { positions: [1, 2] })];
    const index = indexGraph(makeGraph(capabilities, []));
    const capability = index.capabilities.get('a');
    expect(capability).toBeDefined();
    expect(solidityThreshold(capability!, index.ladders)).toBe(2);
  });

  it('uses the ladder threshold when the atom has enough rungs', () => {
    const capabilities = [atom('a', { positions: [1, 2, 3, 4] })];
    const index = indexGraph(makeGraph(capabilities, []));
    expect(solidityThreshold(index.capabilities.get('a')!, index.ladders)).toBe(3);
  });

  it('makes a sparse atom solid at its ceiling rung', () => {
    const { nodes } = stateOf(
      [atom('a', { positions: [1, 2] })],
      [assessment('a', 2)],
    );
    expect(nodes.a.status).toBe('solid');
  });

  it('keeps a below-ceiling rung partial', () => {
    const { nodes } = stateOf([atom('a')], [assessment('a', 2)]);
    expect(nodes.a.status).toBe('partial');
  });
});

describe('atom staleness paths', () => {
  it('reports a fresh assessment as solid', () => {
    const { nodes } = stateOf([atom('a')], [assessment('a', 3)]);
    expect(nodes.a.status).toBe('solid');
    expect(nodes.a.stale).toBe(false);
    expect(nodes.a.baseStatus).toBeUndefined();
  });

  it('reports a stale solid assessment as stale with baseStatus solid', () => {
    const { nodes } = stateOf(
      [atom('a')],
      [assessment('a', 3, { confirmedAt: new Date('2024-01-01T00:00:00.000Z') })],
    );
    expect(nodes.a.status).toBe('stale');
    expect(nodes.a.baseStatus).toBe('solid');
    expect(nodes.a.stale).toBe(true);
  });

  it('reports a stale partial assessment as stale with baseStatus partial', () => {
    const { nodes } = stateOf(
      [atom('a')],
      [assessment('a', 2, { confirmedAt: new Date('2024-01-01T00:00:00.000Z') })],
    );
    expect(nodes.a.status).toBe('stale');
    expect(nodes.a.baseStatus).toBe('partial');
  });

  it('uses a capability stale_after override over the ladder default', () => {
    const capability = atom('a', { staleAfterMonths: 1 });
    const fresh = stateOf(
      [capability],
      [assessment('a', 3, { confirmedAt: new Date('2026-05-15T00:00:00.000Z') })],
    );
    expect(fresh.nodes.a.status).toBe('solid');

    const stale = stateOf(
      [capability],
      [assessment('a', 3, { confirmedAt: new Date('2026-04-15T00:00:00.000Z') })],
    );
    expect(stale.nodes.a.status).toBe('stale');
  });

  it('falls back to the ladder stale_after default', () => {
    const capability = atom('a', { ladderId: 'tool' });
    const stale = stateOf(
      [capability],
      [
        assessment('a', 2, {
          ladderId: 'tool',
          confirmedAt: new Date('2024-11-01T00:00:00.000Z'),
        }),
      ],
    );
    expect(stale.nodes.a.status).toBe('stale');
    expect(stale.nodes.a.baseStatus).toBe('solid');

    const fresh = stateOf(
      [capability],
      [
        assessment('a', 2, {
          ladderId: 'tool',
          confirmedAt: new Date('2025-06-01T00:00:00.000Z'),
        }),
      ],
    );
    expect(fresh.nodes.a.status).toBe('solid');
  });

  it('propagates staleness from a required child to its group', () => {
    const capabilities = [group('g'), atom('a')];
    const { nodes } = computeState({
      graph: makeGraph(capabilities, [composition('g', 'a')]),
      regions: REGIONS,
      regionCapabilities: [],
      binding: 'global',
      assessments: [
        assessment('a', 3, { confirmedAt: new Date('2024-01-01T00:00:00.000Z') }),
      ],
      now: NOW,
    });
    expect(nodes.a.status).toBe('stale');
    expect(nodes.g.status).toBe('stale');
    expect(nodes.g.staleChildren).toEqual(['a']);
  });
});

describe('binding fallback', () => {
  it('falls back to a global assessment when the binding has none', () => {
    const { nodes } = stateOf(
      [atom('a')],
      [assessment('a', 3, { bindingId: 'global' })],
      'ja',
    );
    expect(nodes.a.status).toBe('solid');
    expect(nodes.a.confirmedAt).toBe('2026-05-01T00:00:00.000Z');
  });

  it('prefers the binding assessment over the global one', () => {
    const assessments = [
      assessment('a', 2, { bindingId: 'global' }),
      assessment('a', 3, { bindingId: 'ja' }),
    ];
    const ja = stateOf([atom('a')], assessments, 'ja');
    const global = stateOf([atom('a')], assessments, 'global');
    expect(ja.nodes.a.status).toBe('solid');
    expect(global.nodes.a.status).toBe('partial');
  });

  it('falls back per ladder when the binding only assesses a secondary ladder', () => {
    const multi: CapabilityRecord = {
      id: 'a',
      kind: 'atom',
      title: 'a',
      staleAfterMonths: null,
      primaryLadderId: 'cefr',
      rungs: [
        { ladderId: 'cefr', pos: 1, descriptor: 'cefr-1' },
        { ladderId: 'cefr', pos: 2, descriptor: 'cefr-2' },
        { ladderId: 'cefr', pos: 3, descriptor: 'cefr-3' },
        { ladderId: 'bloom', pos: 5, descriptor: 'bloom-5' },
      ],
    };
    const assessments = [
      assessment('a', 3, { bindingId: 'global', ladderId: 'cefr' }),
      assessment('a', 5, { bindingId: 'ja', ladderId: 'bloom' }),
    ];
    const { nodes } = stateOf([multi], assessments, 'ja');
    expect(nodes.a.status).toBe('solid');
    expect(nodes.a.assessments.map((view) => view.ladderId)).toEqual(['cefr', 'bloom']);
    expect(nodes.a.assessments.map((view) => view.bindingId)).toEqual(['global', 'ja']);
  });

  it('keeps a not-applicable atom not applicable even when assessed', () => {
    const capabilities = [atom('a'), group('p')];
    const graph = makeGraph(capabilities, [
      composition('p', 'a', { bindingId: 'ja' }),
    ]);
    const { nodes } = computeState({
      graph,
      regions: REGIONS,
      regionCapabilities: [],
      binding: 'ru',
      assessments: [assessment('a', 3)],
      now: NOW,
    });
    expect(nodes.a.status).toBe('not_applicable');
    expect(nodes.a.stale).toBe(false);
  });
});
