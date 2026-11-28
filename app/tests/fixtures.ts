import type {
  AssessmentRecord,
  CapabilityRecord,
  CapabilityRung,
  EdgeKind,
  EdgeRecord,
  EdgeRole,
  Graph,
  LadderRecord,
  RegionCapabilityRecord,
  RegionRecord,
} from '../src/lib/assessment/types';

export const CEFR: LadderRecord = {
  id: 'cefr',
  name: 'CEFR',
  family: 'language',
  solidPos: 3,
  staleAfterMonths: 24,
};

export const TOOL: LadderRecord = {
  id: 'tool',
  name: 'Tool',
  family: 'tool',
  solidPos: 2,
  staleAfterMonths: 18,
};

export const NOW = new Date('2026-06-01T00:00:00.000Z');

export const REGIONS: RegionRecord[] = [
  { id: 'language', name: 'Language', color: '#3b82f6' },
  { id: 'tool', name: 'Tool', color: '#8b5cf6' },
];

interface AtomOptions {
  ladderId?: string;
  positions?: number[];
  staleAfterMonths?: number | null;
}

export function atom(id: string, options: AtomOptions = {}): CapabilityRecord {
  const ladderId = options.ladderId ?? 'cefr';
  const positions = options.positions ?? [1, 2, 3, 4];
  const rungs: CapabilityRung[] = positions.map((pos) => ({
    ladderId,
    pos,
    descriptor: `${ladderId}-${pos}`,
  }));
  return {
    id,
    kind: 'atom',
    title: id,
    staleAfterMonths: options.staleAfterMonths ?? null,
    primaryLadderId: ladderId,
    rungs,
  };
}

export function group(id: string, ladderId = 'cefr'): CapabilityRecord {
  return {
    id,
    kind: 'group',
    title: id,
    staleAfterMonths: null,
    primaryLadderId: ladderId,
    rungs: [],
  };
}

interface CompositionOptions {
  kind?: EdgeKind;
  role?: EdgeRole;
  bindingId?: string | null;
}

export function composition(
  parentId: string,
  childId: string,
  options: CompositionOptions = {},
): EdgeRecord {
  return {
    src: childId,
    dst: parentId,
    kind: options.kind ?? 'member_of',
    role: options.role ?? 'required',
    bindingId: options.bindingId ?? null,
  };
}

export function makeGraph(
  capabilities: CapabilityRecord[],
  edges: EdgeRecord[] = [],
): Graph {
  return { capabilities, ladders: [CEFR, TOOL], edges };
}

interface AssessmentOptions {
  bindingId?: string;
  ladderId?: string;
  confirmedAt?: Date;
  note?: string | null;
}

export function assessment(
  capabilityId: string,
  rung: number,
  options: AssessmentOptions = {},
): AssessmentRecord {
  return {
    capabilityId,
    bindingId: options.bindingId ?? 'global',
    ladderId: options.ladderId ?? 'cefr',
    rung,
    note: options.note ?? null,
    confirmedAt: options.confirmedAt ?? new Date('2026-05-01T00:00:00.000Z'),
  };
}

export function membership(
  regionId: string,
  capabilityId: string,
): RegionCapabilityRecord {
  return { regionId, capabilityId };
}
