import type {
  AssessmentPayload,
  AssessmentView,
  DeleteAssessmentInput,
  DeleteAssessmentResult,
  EdgeKind,
  EdgeRole,
  GapStatus,
  GapView,
  GraphPayload,
  NodeState,
  NodeStatus,
  PutAssessmentInput,
  StatePayload,
} from './api/types';

export type {
  AssessmentPayload,
  AssessmentView,
  DeleteAssessmentInput,
  DeleteAssessmentResult,
  EdgeKind,
  EdgeRole,
  GapStatus,
  GapView,
  GraphPayload,
  NodeState,
  NodeStatus,
  PutAssessmentInput,
  StatePayload,
};

export type NodeKind = 'atom' | 'group';

export type TreeKind = 'you' | 'domain' | 'branch' | 'group' | 'atom';

export interface Ladder {
  id: string;
  name: string;
  family: string;
}

export interface Domain {
  id: string;
  name: string;
  color: string;
  ink: string;
  wash: string;
}

export interface Branch {
  id: string;
  parentId: string | null;
  domainId: string;
  templateId: string;
  label: string;
}

export interface CapabilityNode {
  /** Instance key: `<capabilityId>` or `<capabilityId>@<branchId>`. */
  key: string;
  id: string;
  specificId: string | null;
  kind: NodeKind;
  title: string;
  domainId: string;
  templateId: string | null;
  primaryLadderId: string | null;
  rungs: { ladderId: string; descriptor: string }[];
}

export interface TreeNode {
  key: string;
  kind: TreeKind;
  label: string;
  depth: number;
  domainId: string | null;
  /** Instance key used to look up the node state. */
  stateKey?: string;
  capability?: CapabilityNode;
  branch?: Branch;
  children: TreeNode[];
  /** Capability instances hidden inside a collapsed branch. */
  hiddenCount?: number;
  collapsed?: boolean;
}

export interface SkillTree {
  you: TreeNode;
  domains: TreeNode[];
  /** Every node by tree key, including the root. */
  byKey: Record<string, TreeNode>;
  branches: Record<string, Branch>;
  domainsById: Record<string, Domain>;
  ladders: Record<string, Ladder>;
  /** Cross-branch edges, used by the inspector only. */
  edges: GraphPayload['edges'];
}

export interface BuildTreeOptions {
  /** Whether a branch is expanded. Collapsed branches hide their capabilities. */
  isExpanded?: (branchId: string, depth: number) => boolean;
}

const COMPOSITION_KINDS = new Set<EdgeKind>(['part_of', 'member_of']);

const DOMAIN_PALETTE: Record<string, { ink: string; wash: string }> = {
  creative: { ink: '#a3b86c', wash: 'rgba(163, 184, 108, 0.10)' },
  domestic: { ink: '#c8a35a', wash: 'rgba(200, 163, 90, 0.10)' },
  knowledge: { ink: '#6fb3c9', wash: 'rgba(111, 179, 201, 0.10)' },
  language: { ink: '#7fa3d1', wash: 'rgba(127, 163, 209, 0.10)' },
  motor: { ink: '#cf8080', wash: 'rgba(207, 128, 128, 0.10)' },
  social: { ink: '#c88aa8', wash: 'rgba(200, 138, 168, 0.10)' },
};

const FALLBACK_INK = '#a99f92';
const FALLBACK_WASH = 'rgba(169, 159, 146, 0.10)';

export const STATUS_ORDER: NodeStatus[] = [
  'solid',
  'partial',
  'stale',
  'blocked',
  'unassessed',
  'not_applicable',
];

export const STATUS_LABELS: Record<NodeStatus, string> = {
  solid: 'Solid',
  partial: 'Partial',
  stale: 'Stale',
  blocked: 'Blocked',
  unassessed: 'Unassessed',
  not_applicable: 'Not applicable',
};

export const ROLE_LABELS: Record<EdgeRole, string> = {
  critical: 'Critical',
  required: 'Required',
  optional: 'Optional',
  alternative: 'Alternative',
};

export const EDGE_LABELS: Record<EdgeKind, string> = {
  part_of: 'Part of',
  member_of: 'Member of',
  requires: 'Needs',
  suggests: 'Suggested next',
  specializes: 'Specialises',
};

export function domainStyle(id: string, name: string, color: string | null): Domain {
  const palette = DOMAIN_PALETTE[id];
  return {
    id,
    name,
    color: color ?? palette?.ink ?? FALLBACK_INK,
    ink: palette?.ink ?? FALLBACK_INK,
    wash: palette?.wash ?? FALLBACK_WASH,
  };
}

export function instanceKey(capabilityId: string, specificId: string | null): string {
  return specificId === null ? capabilityId : `${capabilityId}@${specificId}`;
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}

export function buildSkillTree(
  payload: GraphPayload,
  options: BuildTreeOptions = {},
): SkillTree {
  const isExpanded =
    options.isExpanded ?? ((_branchId: string, depth: number) => depth <= 2);

  const domainsById: Record<string, Domain> = {};
  const domainOrder: string[] = [];
  for (const domain of [...payload.domains].sort((a, b) => a.sort - b.sort || a.id.localeCompare(b.id))) {
    domainsById[domain.id] = domainStyle(domain.id, domain.name, domain.color);
    domainOrder.push(domain.id);
  }

  const ladders: Record<string, Ladder> = {};
  for (const ladder of payload.ladders) ladders[ladder.id] = ladder;

  const activeBranches = payload.branches.filter((branch) =>
    payload.activeBranchIds.includes(branch.id),
  );
  const branches: Record<string, Branch> = {};
  for (const branch of activeBranches) {
    branches[branch.id] = {
      id: branch.id,
      parentId: branch.parentId,
      domainId: branch.domainId,
      templateId: branch.templateId,
      label: branch.label,
    };
  }

  const capabilities: CapabilityNode[] = [];
  for (const capability of payload.capabilities) {
    const specificIds: (string | null)[] =
      capability.templateId === null
        ? [null]
        : activeBranches
            .filter((branch) => branch.templateId === capability.templateId)
            .map((branch) => branch.id);
    for (const specificId of specificIds) {
      capabilities.push({
        key: instanceKey(capability.id, specificId),
        id: capability.id,
        specificId,
        kind: capability.kind,
        title: capability.title,
        domainId: capability.domainId,
        templateId: capability.templateId,
        primaryLadderId: capability.primaryLadderId,
        rungs: capability.rungs,
      });
    }
  }

  const capabilityByKey: Record<string, CapabilityNode> = {};
  for (const capability of capabilities) capabilityByKey[capability.key] = capability;

  const compositionByDst = new Map<string, GraphPayload['edges']>();
  for (const edge of payload.edges) {
    if (!COMPOSITION_KINDS.has(edge.kind)) continue;
    const list = compositionByDst.get(edge.dst) ?? [];
    list.push(edge);
    compositionByDst.set(edge.dst, list);
  }

  const capabilityByKeyFor = (specificId: string | null) => {
    const map = new Map<string, CapabilityNode>();
    for (const capability of capabilities) {
      if (capability.specificId === specificId) map.set(capability.id, capability);
    }
    return map;
  };

  /** Instances of a capability id within one scope. */
  const instanceFor = (capabilityId: string, specificId: string | null): CapabilityNode | null => {
    const direct = capabilityByKey[instanceKey(capabilityId, specificId)];
    return direct ?? null;
  };

  const buildCapability = (
    capability: CapabilityNode,
    depth: number,
    seen: Set<string>,
  ): TreeNode => {
    const node: TreeNode = {
      key: capability.key,
      kind: capability.kind === 'group' ? 'group' : 'atom',
      label: capability.title,
      depth,
      domainId: capability.domainId,
      stateKey: capability.key,
      capability,
      children: [],
    };
    if (capability.kind === 'atom' || seen.has(capability.key)) return node;

    const nextSeen = new Set(seen).add(capability.key);
    const children: TreeNode[] = [];
    for (const edge of compositionByDst.get(capability.id) ?? []) {
      const child = instanceFor(edge.src, capability.specificId);
      if (!child) continue;
      children.push(buildCapability(child, depth + 1, nextSeen));
    }
    node.children = children.sort((a, b) => a.label.localeCompare(b.label));
    return node;
  };

  const rootCapabilities = (specificId: string | null, templateId: string | null): CapabilityNode[] => {
    const scope = capabilityByKeyFor(specificId);
    const hasParent = new Set<string>();
    for (const edge of payload.edges) {
      if (!COMPOSITION_KINDS.has(edge.kind)) continue;
      if (scope.has(edge.src) && scope.has(edge.dst)) hasParent.add(edge.src);
    }
    return [...scope.values()]
      .filter((capability) => {
        if (capability.templateId !== templateId) return false;
        return !hasParent.has(capability.id);
      })
      .sort((a, b) => a.title.localeCompare(b.title));
  };

  const capabilityCount = (node: TreeNode): number => {
    if (node.kind === 'atom' || node.kind === 'group') return 1;
    return node.children.reduce((total, child) => total + capabilityCount(child), 0);
  };

  const buildBranch = (branch: Branch, depth: number): TreeNode => {
    const expanded = isExpanded(branch.id, depth);
    const childBranches = activeBranches
      .filter((candidate) => candidate.parentId === branch.id)
      .sort((a, b) => a.label.localeCompare(b.label));
    const node: TreeNode = {
      key: `branch:${branch.id}`,
      kind: 'branch',
      label: branch.label,
      depth,
      domainId: branch.domainId,
      branch,
      children: [],
      collapsed: !expanded,
    };
    if (!expanded) {
      const roots = rootCapabilities(branch.id, branch.templateId);
      node.hiddenCount =
        roots.reduce(
          (total, capability) =>
            total + capabilityCount(buildCapability(capability, depth + 1, new Set())),
          0,
        ) + childBranches.reduce((total, child) => total + 1, 0);
      return node;
    }
    const children: TreeNode[] = childBranches.map((child) => buildBranch(child, depth + 1));
    for (const capability of rootCapabilities(branch.id, branch.templateId)) {
      children.push(buildCapability(capability, depth + 1, new Set()));
    }
    node.children = children;
    return node;
  };

  const domainNodes: TreeNode[] = [];
  for (const domainId of domainOrder) {
    const domain = domainsById[domainId];
    const domainBranches = activeBranches
      .filter((branch) => branch.domainId === domainId && branch.parentId === null)
      .sort((a, b) => a.label.localeCompare(b.label));
    const children: TreeNode[] = domainBranches.map((branch) => buildBranch(branches[branch.id], 2));
    for (const capability of rootCapabilities(null, null).filter(
      (candidate) => candidate.domainId === domainId,
    )) {
      children.push(buildCapability(capability, 2, new Set()));
    }
    domainNodes.push({
      key: `domain:${domainId}`,
      kind: 'domain',
      label: domain.name,
      depth: 1,
      domainId,
      children,
    });
  }

  const you: TreeNode = {
    key: 'you',
    kind: 'you',
    label: 'You',
    depth: 0,
    domainId: null,
    children: domainNodes,
  };

  const byKey: Record<string, TreeNode> = {};
  const walk = (node: TreeNode) => {
    byKey[node.key] = node;
    for (const child of node.children) walk(child);
  };
  walk(you);

  return { you, domains: domainNodes, byKey, branches, domainsById, ladders, edges: payload.edges };
}

/** Ladder ids referenced by a node's rungs, primary first. */
export function laddersFor(node: CapabilityNode): string[] {
  const ids = unique(node.rungs.map((rung) => rung.ladderId));
  if (!node.primaryLadderId) return ids.sort();
  return [
    node.primaryLadderId,
    ...ids.filter((id) => id !== node.primaryLadderId).sort(),
  ];
}

export function descriptorsFor(node: CapabilityNode, ladderId: string): string[] {
  return node.rungs.filter((rung) => rung.ladderId === ladderId).map((rung) => rung.descriptor);
}

export function isAssessed(status: NodeStatus | undefined): boolean {
  return status !== undefined && status !== 'unassessed' && status !== 'not_applicable';
}

export function getStatusCounts(
  states: Record<string, NodeState>,
  stateKeys: string[],
): Record<NodeStatus, number> {
  const counts: Record<NodeStatus, number> = {
    solid: 0,
    partial: 0,
    blocked: 0,
    unassessed: 0,
    stale: 0,
    not_applicable: 0,
  };
  for (const key of stateKeys) {
    counts[states[key]?.status ?? 'unassessed'] += 1;
  }
  return counts;
}

/** Assessable instances under a node: atoms only, groups roll up. */
export function assessableKeys(node: TreeNode): string[] {
  if (node.kind === 'atom') return node.stateKey ? [node.stateKey] : [];
  if (node.kind === 'group') {
    return node.children.flatMap((child) => assessableKeys(child));
  }
  return node.children.flatMap((child) => assessableKeys(child));
}

export function domainTotals(
  tree: SkillTree,
  counts: StatePayload['domains'],
): Record<string, { assessed: number; total: number }> {
  const totals: Record<string, { assessed: number; total: number }> = {};
  for (const domain of Object.values(tree.domainsById)) {
    totals[domain.id] = { assessed: 0, total: 0 };
  }
  for (const [domainId, byStatus] of Object.entries(counts)) {
    const entry = totals[domainId] ?? (totals[domainId] = { assessed: 0, total: 0 });
    for (const [status, count] of Object.entries(byStatus)) {
      if (!count) continue;
      entry.total += count;
      if (status !== 'unassessed' && status !== 'not_applicable') entry.assessed += count;
    }
  }
  return totals;
}

export function formatConfirmed(iso: string | undefined): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}
