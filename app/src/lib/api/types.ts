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

/**
 * A capability instance. Shared capabilities use the bare capability id;
 * branched capabilities append the branch: `can-write-code@cs/programming/rust`.
 */
export type InstanceKey = string;

export interface GraphCapability {
  id: string;
  kind: CapabilityKind;
  title: string;
  /** The domain (spoke) the capability hangs under. */
  domainId: string;
  /** null means shared on the domain; set means owned by a template. */
  templateId: string | null;
  primaryLadderId: string | null;
  rungs: { ladderId: string; descriptor: string }[];
  foundation: boolean;
}

export interface GraphEdge {
  src: string;
  dst: string;
  kind: EdgeKind;
  role: EdgeRole;
}

export interface GraphLadder {
  id: string;
  name: string;
  family: string;
}

export interface GraphDomain {
  id: string;
  name: string;
  color: string | null;
  sort: number;
}

export interface GraphTemplate {
  id: string;
  domainId: string;
  label: string;
  kind: string;
  sort: number;
}

/** A branch in the catalog. Branches nest through parentId. */
export interface GraphBranch {
  id: string;
  parentId: string | null;
  domainId: string;
  templateId: string;
  label: string;
  isSuggested: boolean;
  defaultChildTemplateId: string | null;
  sort: number;
}

export interface GraphPayload {
  capabilities: GraphCapability[];
  edges: GraphEdge[];
  ladders: GraphLadder[];
  domains: GraphDomain[];
  templates: GraphTemplate[];
  branches: GraphBranch[];
  /** Branch ids the user has added and not archived. */
  activeBranchIds: string[];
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
  /** Keyed by InstanceKey. */
  nodes: Record<string, NodeState>;
  domains: Record<string, Partial<Record<NodeStatus, number>>>;
}

export interface PutAssessmentInput {
  capabilityId: string;
  specificId: string | null;
  ladderId: string;
  descriptor: string;
  note?: string | null;
}

export interface AssessmentPayload {
  capabilityId: string;
  specificId: string | null;
  ladderId: string;
  descriptor: string;
  note: string | null;
  confirmedAt: string;
}

export interface DeleteAssessmentInput {
  capabilityId: string;
  specificId: string | null;
  ladderId: string;
}

export interface DeleteAssessmentResult {
  deleted: boolean;
}

export interface BranchSummary {
  id: string;
  parentId: string | null;
  domainId: string;
  templateId: string;
  label: string;
  isSuggested: boolean;
  active: boolean;
}

export interface BranchCatalogPayload {
  branches: BranchSummary[];
}

/** Add a catalog branch by id, or create one by label with an inherited template. */
export interface AddBranchInput {
  branchId?: string;
  parentId?: string | null;
  domainId?: string;
  label?: string;
  templateId?: string;
}

export interface AddBranchResult {
  branch: BranchSummary;
  added: boolean;
}

export interface RemoveBranchResult {
  branchId: string;
  archived: boolean;
}
