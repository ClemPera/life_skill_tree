import type {
  AssessmentPayload,
  AssessmentView,
  BindingSummary,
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
  BindingSummary,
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
export type RegionCounts = StatePayload['regions'];

export interface Region {
  id: string;
  name: string;
  color: string;
  ink: string;
  wash: string;
}

export interface Ladder {
  id: string;
  name: string;
  family: string;
}

export interface CapabilityNode {
  id: string;
  kind: NodeKind;
  title: string;
  region: string;
  ladder: string;
  summary?: string;
  primaryLadderId: string | null;
  rungs: { ladderId: string; descriptor: string }[];
}

export interface CanvasEdge {
  id: string;
  src: string;
  dst: string;
  kind: EdgeKind;
  role: EdgeRole;
  bindingId: string | null;
}

export interface CanvasGraph {
  nodes: CapabilityNode[];
  byId: Record<string, CapabilityNode>;
  edges: CanvasEdge[];
  regions: Record<string, Region>;
  regionOrder: string[];
  ladders: Record<string, Ladder>;
  groupIds: string[];
  /** Composition edges grouped by child: the group a node belongs to. */
  parents: Record<string, CanvasEdge[]>;
  /** Composition edges grouped by group: the members it contains. */
  children: Record<string, CanvasEdge[]>;
  descendantsOf: (groupId: string) => Set<string>;
  ancestorsOf: (nodeId: string) => string[];
}

const COMPOSITION_KINDS = new Set<EdgeKind>(['part_of', 'member_of']);

const REGION_PALETTE: Record<string, { ink: string; wash: string }> = {
  creative: { ink: '#4d7c0f', wash: 'rgba(132, 204, 22, 0.07)' },
  domestic: { ink: '#9a6b12', wash: 'rgba(245, 158, 11, 0.07)' },
  knowledge: { ink: '#0e7490', wash: 'rgba(6, 182, 212, 0.07)' },
  language: { ink: '#2f5f94', wash: 'rgba(59, 130, 246, 0.07)' },
  motor: { ink: '#b03a3a', wash: 'rgba(239, 68, 68, 0.06)' },
  social: { ink: '#b0356f', wash: 'rgba(236, 72, 153, 0.06)' },
  tool: { ink: '#6d4fb3', wash: 'rgba(139, 92, 246, 0.07)' },
};

const BINDING_NATIVE: Record<string, string> = {
  global: 'Global',
  ja: '日本語',
  ru: 'Русский',
  guitar: 'Guitar',
};

const NODE_SUMMARIES: Record<string, string> = {
  'can-read-written-text': 'Getting meaning from signs, menus, manuals, and stories.',
  'can-hold-a-conversation': 'Holding your own in everyday exchanges.',
  'can-decode-a-script': 'Turning marks on the page into sounds and words.',
  'can-use-version-control': 'Keeping a history you can trust and share.',
  'can-work-in-a-terminal': 'Moving around a machine with words instead of clicks.',
  'can-write-code': 'Turning an intention into instructions a computer follows.',
  'can-debug-a-program': 'Finding out why a program does the wrong thing.',
};

export const STATUS_ORDER: NodeStatus[] = [
  'solid',
  'partial',
  'stale',
  'blocked',
  'unassessed',
  'not_applicable',
];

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

export function bindingNative(binding: BindingSummary): string {
  return BINDING_NATIVE[binding.id] ?? binding.label;
}

export function regionStyle(id: string, name: string, color: string | null): Region {
  const palette = REGION_PALETTE[id];
  return {
    id,
    name,
    color: color ?? palette?.ink ?? '#6b6157',
    ink: palette?.ink ?? '#6b6157',
    wash: palette?.wash ?? 'rgba(38, 33, 26, 0.05)',
  };
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}

export function buildCanvasGraph(payload: GraphPayload): CanvasGraph {
  const populated = new Set<string>();
  for (const capability of payload.capabilities) {
    for (const regionId of capability.regionIds) populated.add(regionId);
  }

  const regions: Record<string, Region> = {};
  const regionOrder: string[] = [];
  for (const region of payload.regions) {
    if (!populated.has(region.id)) continue;
    regions[region.id] = regionStyle(region.id, region.name, region.color);
    regionOrder.push(region.id);
  }
  for (const capability of payload.capabilities) {
    for (const regionId of capability.regionIds) {
      if (regions[regionId]) continue;
      regions[regionId] = regionStyle(regionId, regionId, null);
      regionOrder.push(regionId);
    }
  }

  const ladders: Record<string, Ladder> = {};
  for (const ladder of payload.ladders) ladders[ladder.id] = ladder;

  const nodes: CapabilityNode[] = [];
  for (const capability of payload.capabilities) {
    const region = capability.regionIds.find((id) => regions[id]) ?? regionOrder[0];
    if (!region) continue;
    const primaryLadder = capability.primaryLadderId
      ? ladders[capability.primaryLadderId]
      : undefined;
    nodes.push({
      id: capability.id,
      kind: capability.kind,
      title: capability.title,
      region,
      ladder: primaryLadder?.name ?? '',
      summary: NODE_SUMMARIES[capability.id],
      primaryLadderId: capability.primaryLadderId,
      rungs: capability.rungs.map((rung) => ({
        ladderId: rung.ladderId,
        descriptor: rung.descriptor,
      })),
    });
  }

  const byId: Record<string, CapabilityNode> = {};
  for (const node of nodes) byId[node.id] = node;

  const edges: CanvasEdge[] = payload.edges.map((edge, index) => ({
    id: `${edge.src}~${edge.dst}~${edge.kind}~${index}`,
    ...edge,
  }));

  const parents: Record<string, CanvasEdge[]> = {};
  const children: Record<string, CanvasEdge[]> = {};
  for (const edge of edges) {
    if (!COMPOSITION_KINDS.has(edge.kind)) continue;
    if (!byId[edge.src] || !byId[edge.dst]) continue;
    (parents[edge.src] ??= []).push(edge);
    (children[edge.dst] ??= []).push(edge);
  }

  const descendantsOf = (groupId: string): Set<string> => {
    const seen = new Set<string>();
    const stack = [...(children[groupId] ?? [])];
    while (stack.length > 0) {
      const item = stack.pop();
      if (!item || seen.has(item.src)) continue;
      seen.add(item.src);
      stack.push(...(children[item.src] ?? []));
    }
    return seen;
  };

  const ancestorsOf = (nodeId: string): string[] => {
    const seen = new Set<string>();
    const stack = [...(parents[nodeId] ?? [])];
    while (stack.length > 0) {
      const item = stack.pop();
      if (!item || seen.has(item.dst)) continue;
      seen.add(item.dst);
      stack.push(...(parents[item.dst] ?? []));
    }
    return [...seen];
  };

  return {
    nodes,
    byId,
    edges,
    regions,
    regionOrder,
    ladders,
    groupIds: nodes.filter((node) => node.kind === 'group').map((node) => node.id),
    parents,
    children,
    descendantsOf,
    ancestorsOf,
  };
}

/** Ladder ids that gate this node, walking down through groups. */
export function scopedBindingIds(graph: CanvasGraph, nodeId: string): string[] {
  const found = new Set<string>();
  const walk = (id: string) => {
    for (const edge of graph.parents[id] ?? []) {
      if (edge.bindingId) found.add(edge.bindingId);
    }
    for (const edge of graph.children[id] ?? []) walk(edge.src);
  };
  walk(nodeId);
  return [...found].sort();
}

export function descriptorsFor(node: CapabilityNode, ladderId: string): string[] {
  return node.rungs.filter((rung) => rung.ladderId === ladderId).map((rung) => rung.descriptor);
}

export function secondaryLadders(node: CapabilityNode): string[] {
  return unique(
    node.rungs
      .map((rung) => rung.ladderId)
      .filter((ladderId) => ladderId !== node.primaryLadderId),
  );
}

export function primaryAssessment(
  node: CapabilityNode,
  state: NodeState | undefined,
  bindingId?: string,
): AssessmentView | undefined {
  if (!state || !node.primaryLadderId) return undefined;
  const matches = state.assessments.filter((item) => item.ladderId === node.primaryLadderId);
  if (matches.length === 0) return undefined;
  if (bindingId) {
    const own = matches.find((item) => item.bindingId === bindingId);
    if (own) return own;
  }
  return matches.find((item) => item.bindingId === 'global') ?? matches[0];
}

export function hasPrimaryAssessment(
  node: CapabilityNode,
  state: NodeState | undefined,
): boolean {
  return primaryAssessment(node, state) !== undefined;
}

export function isAssessed(status: NodeStatus): boolean {
  return status !== 'unassessed' && status !== 'not_applicable';
}

export function getStatusCounts(
  states: Record<string, NodeState>,
  nodeIds: string[],
): Record<NodeStatus, number> {
  const counts: Record<NodeStatus, number> = {
    solid: 0,
    partial: 0,
    blocked: 0,
    unassessed: 0,
    stale: 0,
    not_applicable: 0,
  };
  for (const id of nodeIds) {
    const status = states[id]?.status ?? 'unassessed';
    counts[status] += 1;
  }
  return counts;
}

export function regionTotals(
  graph: CanvasGraph,
  counts: RegionCounts,
): Record<string, { assessed: number; total: number }> {
  const totals: Record<string, { assessed: number; total: number }> = {};
  for (const regionId of graph.regionOrder) {
    totals[regionId] = { assessed: 0, total: 0 };
  }
  for (const [regionId, byStatus] of Object.entries(counts)) {
    const entry = totals[regionId] ?? (totals[regionId] = { assessed: 0, total: 0 });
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
