import { describe, expect, it } from 'vitest';

import { indexGraph, isStale, solidityThreshold, addMonths } from '../src/lib/assessment/model';
import { computeState } from '../src/lib/assessment/rollup';
import type { AssessmentRecord, CapabilityRecord } from '../src/lib/assessment/types';
import { DOMAINS, NOW, assessment, atom, composition, group, makeGraph } from './fixtures';

function stateOf(capabilities: CapabilityRecord[], assessments: AssessmentRecord[]) {
  return computeState({
    graph: makeGraph(capabilities, []),
    domains: DOMAINS,
    domainCapabilities: [],
    activeBranches: [],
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
    const index = indexGraph(makeGraph([atom('a', { positions: [1, 2] })], []));
    expect(solidityThreshold(index.capabilities.get('a')!, index.ladders)).toBe(2);
  });

  it('uses the ladder threshold when the atom has enough rungs', () => {
    const index = indexGraph(makeGraph([atom('a', { positions: [1, 2, 3, 4] })], []));
    expect(solidityThreshold(index.capabilities.get('a')!, index.ladders)).toBe(3);
  });

  it('makes a sparse atom solid at its ceiling rung', () => {
    const { nodes } = stateOf([atom('a', { positions: [1, 2] })], [assessment('a', 2)]);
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
    const { nodes } = computeState({
      graph: makeGraph(
        [group('g'), atom('a')],
        [composition('g', 'a')],
      ),
      domains: DOMAINS,
      domainCapabilities: [],
      activeBranches: [],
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
