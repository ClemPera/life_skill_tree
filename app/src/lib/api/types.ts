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

export interface GraphCapability {
  id: string;
  kind: CapabilityKind;
  title: string;
  regionIds: string[];
  primaryLadderId: string | null;
  rungs: { ladderId: string; descriptor: string }[];
}

export interface GraphEdge {
  src: string;
  dst: string;
  kind: EdgeKind;
  role: EdgeRole;
  bindingId: string | null;
}

export interface GraphLadder {
  id: string;
  name: string;
  family: string;
}

export interface GraphRegion {
  id: string;
  name: string;
  color: string | null;
}

export interface GraphPayload {
  capabilities: GraphCapability[];
  edges: GraphEdge[];
  ladders: GraphLadder[];
  regions: GraphRegion[];
}

export interface AssessmentView {
  bindingId: string;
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

export interface NodeState {
  status: NodeStatus;
  baseStatus?: BaseStatus;
  stale: boolean;
  confirmedAt?: string;
  descriptor?: string;
  note?: string | null;
  assessments: AssessmentView[];
  gaps: GapView[];
  staleChildren?: string[];
}

export interface StatePayload {
  binding: string;
  nodes: Record<string, NodeState>;
  regions: Record<string, Partial<Record<NodeStatus, number>>>;
}

export interface BindingSummary {
  id: string;
  label: string;
  kind: string;
  active: boolean;
}

export interface PutAssessmentInput {
  capabilityId: string;
  bindingId: string;
  ladderId: string;
  descriptor: string;
  note?: string | null;
}

export interface AssessmentPayload {
  capabilityId: string;
  bindingId: string;
  ladderId: string;
  descriptor: string;
  note: string | null;
  confirmedAt: string;
}

export interface DeleteAssessmentInput {
  capabilityId: string;
  bindingId: string;
  ladderId: string;
}

export interface DeleteAssessmentResult {
  deleted: boolean;
}

export interface BindingsPayload {
  bindings: BindingSummary[];
}

export interface AddBindingResult {
  binding: BindingSummary;
  added: boolean;
}

export interface RemoveBindingResult {
  bindingId: string;
  deleted: boolean;
}
