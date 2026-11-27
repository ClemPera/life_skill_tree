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

export interface CapabilityRung {
  ladderId: string;
  pos: number;
  descriptor: string;
}

export interface CapabilityRecord {
  id: string;
  kind: CapabilityKind;
  title: string;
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
  bindingId: string | null;
}

export interface RegionRecord {
  id: string;
  name: string;
  color: string | null;
}

export interface RegionCapabilityRecord {
  regionId: string;
  capabilityId: string;
}

export interface AssessmentRecord {
  capabilityId: string;
  bindingId: string;
  ladderId: string;
  rung: number;
  confirmedAt: Date;
}

export interface Graph {
  capabilities: CapabilityRecord[];
  ladders: LadderRecord[];
  edges: EdgeRecord[];
}

export interface AssessmentView {
  ladderId: string;
  descriptor: string;
  confirmedAt: string;
}

export interface GapView {
  capabilityId: string;
  role: EdgeRole;
  kind: EdgeKind;
  status: NodeStatus;
}

export interface NodeStateView {
  status: NodeStatus;
  baseStatus?: BaseStatus;
  stale: boolean;
  confirmedAt?: string;
  descriptor?: string;
  assessments: AssessmentView[];
  gaps: GapView[];
  staleChildren?: string[];
}

export interface StateResult {
  nodes: Record<string, NodeStateView>;
  regions: Record<string, Partial<Record<NodeStatus, number>>>;
}

export interface StateInput {
  graph: Graph;
  regions: RegionRecord[];
  regionCapabilities: RegionCapabilityRecord[];
  binding: string;
  assessments: AssessmentRecord[];
  now: Date;
}
