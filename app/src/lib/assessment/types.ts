export type CapabilityKind = 'atom' | 'group';

export type EdgeKind = 'part_of' | 'member_of' | 'specializes' | 'requires' | 'suggests';

export type EdgeRole = 'required' | 'optional' | 'alternative' | 'critical';

export type NodeStatus =
  | 'solid'
  | 'partial'
  | 'blocked'
  | 'unassessed'
  | 'stale'
  | 'not_applicable';

export type BaseStatus = 'solid' | 'partial';

export type GapStatus = 'unassessed' | 'partial' | 'blocked';

export interface CapabilityRung {
  ladderId: string;
  pos: number;
  descriptor: string;
}

export interface CapabilityRecord {
  id: string;
  kind: CapabilityKind;
  title: string;
  domainId: string;
  /** null means shared on the domain; set means owned by a template. */
  templateId: string | null;
  staleAfterMonths: number | null;
  primaryLadderId: string | null;
  rungs: CapabilityRung[];
}

export interface LadderRecord {
  id: string;
  name: string;
  family: string;
  solidPos: number;
  staleAfterMonths: number;
}

export interface EdgeRecord {
  src: string;
  dst: string;
  kind: EdgeKind;
  role: EdgeRole;
}

export interface DomainRecord {
  id: string;
  name: string;
  color: string | null;
  sort: number;
}

export interface DomainCapabilityRecord {
  domainId: string;
  capabilityId: string;
}

/** A branch the user has added. Only active branches produce instances. */
export interface BranchRecord {
  id: string;
  parentId: string | null;
  domainId: string;
  templateId: string;
}

export interface AssessmentRecord {
  capabilityId: string;
  /** null for a shared capability. */
  specificId: string | null;
  ladderId: string;
  rung: number;
  note: string | null;
  confirmedAt: Date;
}

export interface Graph {
  capabilities: CapabilityRecord[];
  ladders: LadderRecord[];
  edges: EdgeRecord[];
}

export interface AssessmentView {
  specificId: string | null;
  ladderId: string;
  descriptor: string;
  note: string | null;
  confirmedAt: string;
}

export interface GapView {
  capabilityId: string;
  role: EdgeRole;
  kind: EdgeKind;
  status: GapStatus;
  stale: boolean;
}

export interface NodeStateView {
  status: NodeStatus;
  baseStatus?: BaseStatus;
  stale: boolean;
  confirmedAt?: string;
  descriptor?: string;
  note?: string | null;
  assessments: AssessmentView[];
  gaps: GapView[];
  /** Stale required children that are otherwise solid. */
  staleChildren?: string[];
}

export interface StateResult {
  /** Keyed by instance key: `<capabilityId>` or `<capabilityId>@<branchId>`. */
  nodes: Record<string, NodeStateView>;
  domains: Record<string, Partial<Record<NodeStatus, number>>>;
}

export interface StateInput {
  graph: Graph;
  domains: DomainRecord[];
  domainCapabilities: DomainCapabilityRecord[];
  activeBranches: BranchRecord[];
  assessments: AssessmentRecord[];
  now: Date;
}
