import type {
  AssessmentRecord,
  BranchRecord,
  CapabilityRecord,
  CapabilityRung,
  DomainCapabilityRecord,
  DomainRecord,
  EdgeKind,
  EdgeRecord,
  EdgeRole,
  Graph,
  LadderRecord,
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

export const DOMAINS: DomainRecord[] = [
  { id: 'language', name: 'Language', color: '#3b82f6', sort: 1 },
  { id: 'knowledge', name: 'Knowledge', color: '#06b6d4', sort: 2 },
];

interface AtomOptions {
  ladderId?: string;
  positions?: number[];
  staleAfterMonths?: number | null;
  domainId?: string;
  templateId?: string | null;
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
    domainId: options.domainId ?? 'language',
    templateId: options.templateId ?? null,
    staleAfterMonths: options.staleAfterMonths ?? null,
    primaryLadderId: ladderId,
    rungs,
  };
}

export function group(id: string, options: AtomOptions = {}): CapabilityRecord {
  return {
    id,
    kind: 'group',
    title: id,
    domainId: options.domainId ?? 'language',
    templateId: options.templateId ?? null,
    staleAfterMonths: null,
    primaryLadderId: options.ladderId ?? 'cefr',
    rungs: [],
  };
}

interface CompositionOptions {
  kind?: EdgeKind;
  role?: EdgeRole;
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
  };
}

export function makeGraph(
  capabilities: CapabilityRecord[],
  edges: EdgeRecord[] = [],
): Graph {
  return { capabilities, ladders: [CEFR, TOOL], edges };
}

interface AssessmentOptions {
  specificId?: string | null;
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
    specificId: options.specificId ?? null,
    ladderId: options.ladderId ?? 'cefr',
    rung,
    note: options.note ?? null,
    confirmedAt: options.confirmedAt ?? new Date('2026-05-01T00:00:00.000Z'),
  };
}

export function branch(
  id: string,
  templateId: string,
  options: { parentId?: string | null; domainId?: string } = {},
): BranchRecord {
  return {
    id,
    parentId: options.parentId ?? null,
    domainId: options.domainId ?? 'language',
    templateId,
  };
}

export function membership(
  domainId: string,
  capabilityId: string,
): DomainCapabilityRecord {
  return { domainId, capabilityId };
}
