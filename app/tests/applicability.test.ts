import { describe, expect, it } from 'vitest';

import { computeApplicability } from '../src/lib/assessment/applicability';
import { indexGraph } from '../src/lib/assessment/model';
import type { CapabilityRecord, EdgeRecord } from '../src/lib/assessment/types';
import { atom, composition, group, makeGraph } from './fixtures';

function applicable(
  capabilities: CapabilityRecord[],
  edges: EdgeRecord[],
  binding: string,
): Map<string, boolean> {
  return computeApplicability(indexGraph(makeGraph(capabilities, edges)), binding);
}

describe('atom applicability', () => {
  it('treats a root atom with no composition edges as applicable to every binding', () => {
    const result = applicable([atom('a')], [], 'ru');
    expect(result.get('a')).toBe(true);
  });

  it('keeps an atom applicable when its only composition edge is unscoped', () => {
    const result = applicable(
      [atom('a'), group('p')],
      [composition('p', 'a')],
      'guitar',
    );
    expect(result.get('a')).toBe(true);
  });

  it('scopes an atom with a single ja composition edge to ja', () => {
    const capabilities = [atom('a'), group('p')];
    const edges = [composition('p', 'a', { bindingId: 'ja' })];
    expect(applicable(capabilities, edges, 'ja').get('a')).toBe(true);
    expect(applicable(capabilities, edges, 'ru').get('a')).toBe(false);
    expect(applicable(capabilities, edges, 'global').get('a')).toBe(false);
  });

  it('keeps an atom applicable when any scoped composition edge matches', () => {
    const capabilities = [atom('a'), group('p')];
    const edges = [
      composition('p', 'a', { bindingId: 'ja' }),
      composition('p', 'a', { bindingId: 'ru' }),
    ];
    expect(applicable(capabilities, edges, 'ja').get('a')).toBe(true);
    expect(applicable(capabilities, edges, 'ru').get('a')).toBe(true);
    expect(applicable(capabilities, edges, 'guitar').get('a')).toBe(false);
  });
});

describe('group applicability', () => {
  it('is applicable when at least one composition child is applicable', () => {
    const result = applicable(
      [group('g'), atom('a')],
      [composition('g', 'a')],
      'ru',
    );
    expect(result.get('g')).toBe(true);
  });

  it('is not applicable when every composition child is scoped elsewhere', () => {
    const capabilities = [group('g'), atom('a'), group('p')];
    const edges = [
      composition('g', 'a'),
      composition('p', 'a', { bindingId: 'ja' }),
    ];
    expect(applicable(capabilities, edges, 'ja').get('g')).toBe(true);
    expect(applicable(capabilities, edges, 'ru').get('g')).toBe(false);
  });

  it('is not applicable under another binding when its composition edge is ru-scoped', () => {
    const capabilities = [group('g'), atom('a')];
    const edges = [composition('g', 'a', { bindingId: 'ru' })];
    expect(applicable(capabilities, edges, 'ru').get('g')).toBe(true);
    expect(applicable(capabilities, edges, 'ja').get('g')).toBe(false);
  });

  it('is not applicable when it has no composition children', () => {
    const result = applicable([group('g')], [], 'global');
    expect(result.get('g')).toBe(false);
  });

  it('resolves nested groups recursively', () => {
    const capabilities = [group('outer'), group('inner'), atom('a')];
    const edges = [composition('outer', 'inner'), composition('inner', 'a')];
    expect(applicable(capabilities, edges, 'ru').get('outer')).toBe(true);
  });

  it('treats a missing child as not applicable', () => {
    const result = applicable([group('g')], [composition('g', 'missing')], 'global');
    expect(result.get('g')).toBe(false);
  });

  it('throws on a composition cycle', () => {
    const capabilities = [group('a'), group('b')];
    const edges = [composition('a', 'b'), composition('b', 'a')];
    expect(() => applicable(capabilities, edges, 'global')).toThrow(
      /Composition cycle/,
    );
  });
});
