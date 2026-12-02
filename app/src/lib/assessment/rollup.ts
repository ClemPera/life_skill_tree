import { indexGraph, instancesFor, instanceKey, isStale, solidityThreshold } from './model';
import type {
  AssessmentRecord,
  AssessmentView,
  BaseStatus,
  CapabilityRecord,
  EdgeRole,
  GapStatus,
  GapView,
  NodeStateView,
  NodeStatus,
  StateInput,
  StateResult,
} from './types';

const ROLE_ORDER: Record<EdgeRole, number> = {
  critical: 0,
  required: 1,
  optional: 2,
  alternative: 3,
};

const COUNTED_STATUSES: NodeStatus[] = ['solid', 'partial', 'blocked', 'unassessed', 'stale'];

function descriptorFor(capability: CapabilityRecord, ladderId: string, pos: number): string {
  return (
    capability.rungs.find((rung) => rung.ladderId === ladderId && rung.pos === pos)?.descriptor ??
    ''
  );
}

function assessmentViews(
  capability: CapabilityRecord,
  perLadder: Map<string, AssessmentRecord> | undefined,
): AssessmentView[] {
  if (!perLadder) return [];
  return [...perLadder.values()]
    .sort((a, b) => {
      const primary = (ladderId: string) => (ladderId === capability.primaryLadderId ? 0 : 1);
      return primary(a.ladderId) - primary(b.ladderId) || a.ladderId.localeCompare(b.ladderId);
    })
    .map((item) => ({
      specificId: item.specificId,
      ladderId: item.ladderId,
      descriptor: descriptorFor(capability, item.ladderId, item.rung),
      note: item.note,
      confirmedAt: item.confirmedAt.toISOString(),
    }));
}

function gapSort(a: GapView, b: GapView): number {
  const role = ROLE_ORDER[a.role] - ROLE_ORDER[b.role];
  return role !== 0 ? role : a.capabilityId.localeCompare(b.capabilityId);
}

function effectiveStatus(state: NodeStateView): NodeStatus {
  return state.baseStatus ?? state.status;
}

function gapStatusOf(state: NodeStateView): GapStatus | null {
  const effective = effectiveStatus(state);
  return effective === 'unassessed' || effective === 'partial' || effective === 'blocked'
    ? effective
    : null;
}

export function computeState(input: StateInput): StateResult {
  const index = indexGraph(input.graph);

  // instance key -> ladder id -> assessment. No fallback: an instance has its own state.
  const effective = new Map<string, Map<string, AssessmentRecord>>();
  for (const item of input.assessments) {
    const key = instanceKey(item.capabilityId, item.specificId);
    const per = effective.get(key) ?? new Map<string, AssessmentRecord>();
    per.set(item.ladderId, item);
    effective.set(key, per);
  }

  const memo = new Map<string, NodeStateView>();

  const computeNode = (id: string, specificId: string | null): NodeStateView => {
    const key = instanceKey(id, specificId);
    const cached = memo.get(key);
    if (cached) return cached;
    const capability = index.capabilities.get(id);
    if (!capability) throw new Error(`Unknown capability "${id}"`);

    const perCapability = effective.get(key);
    const views = assessmentViews(capability, perCapability);

    if (capability.kind === 'atom') {
      const primary = capability.primaryLadderId
        ? perCapability?.get(capability.primaryLadderId)
        : undefined;
      const ladder = capability.primaryLadderId
        ? index.ladders.get(capability.primaryLadderId)
        : undefined;
      const threshold = solidityThreshold(capability, index.ladders);

      if (!primary || !ladder || threshold === null) {
        const view: NodeStateView = { status: 'unassessed', stale: false, assessments: views, gaps: [] };
        memo.set(key, view);
        return view;
      }

      const months = capability.staleAfterMonths ?? ladder.staleAfterMonths;
      const stale = isStale(primary.confirmedAt, months, input.now);
      const baseStatus: BaseStatus = primary.rung >= threshold ? 'solid' : 'partial';
      const view: NodeStateView = {
        status: stale ? 'stale' : baseStatus,
        ...(stale ? { baseStatus } : {}),
        stale,
        confirmedAt: primary.confirmedAt.toISOString(),
        descriptor: descriptorFor(capability, primary.ladderId, primary.rung),
        note: primary.note,
        assessments: views,
        gaps: [],
      };
      memo.set(key, view);
      return view;
    }

    // Composition never crosses templates, so every child shares this instance's scope.
    const childEdges = (index.compositionByDst.get(id) ?? []).filter((edge) => {
      const child = index.capabilities.get(edge.src);
      return child !== undefined && child.templateId === capability.templateId;
    });

    if (childEdges.length === 0) {
      const view: NodeStateView = {
        status: 'not_applicable',
        stale: false,
        assessments: views,
        gaps: [],
      };
      memo.set(key, view);
      return view;
    }

    const children = childEdges.map((edge) => ({
      edge,
      state: computeNode(edge.src, specificId),
    }));
    const required = children.filter(
      (child) => child.edge.role === 'required' || child.edge.role === 'critical',
    );
    const staleRequired = required.filter((child) => child.state.stale);
    const staleChildren = staleRequired.filter(
      (child) => effectiveStatus(child.state) === 'solid',
    );

    let status: NodeStatus;
    if (required.length === 0) {
      status = 'unassessed';
    } else if (!required.some((child) => effectiveStatus(child.state) !== 'unassessed')) {
      status = 'unassessed';
    } else if (
      children.some(
        (child) => child.edge.role === 'critical' && effectiveStatus(child.state) !== 'solid',
      )
    ) {
      status = 'blocked';
    } else if (required.every((child) => effectiveStatus(child.state) === 'solid')) {
      status = staleRequired.length > 0 ? 'stale' : 'solid';
    } else {
      status = 'partial';
    }

    const gaps = children
      .flatMap<GapView>((child) => {
        const gapStatus = gapStatusOf(child.state);
        if (gapStatus === null) return [];
        return [
          {
            capabilityId: child.edge.src,
            role: child.edge.role,
            kind: child.edge.kind,
            status: gapStatus,
            stale: child.state.stale,
          },
        ];
      })
      .sort(gapSort);

    const view: NodeStateView = {
      status,
      ...(status === 'stale' ? { baseStatus: 'solid' as const } : {}),
      stale: staleRequired.length > 0,
      assessments: views,
      gaps,
      ...(staleChildren.length > 0
        ? { staleChildren: staleChildren.map((child) => child.edge.src).sort() }
        : {}),
    };
    memo.set(key, view);
    return view;
  };

  const nodes: Record<string, NodeStateView> = {};
  for (const capability of [...index.capabilities.values()].sort((a, b) => a.id.localeCompare(b.id))) {
    for (const specificId of instancesFor(capability, input.activeBranches)) {
      nodes[instanceKey(capability.id, specificId)] = computeNode(capability.id, specificId);
    }
  }

  const domains: Record<string, Partial<Record<NodeStatus, number>>> = {};
  for (const domain of input.domains) {
    domains[domain.id] = Object.fromEntries(COUNTED_STATUSES.map((status) => [status, 0]));
  }
  for (const membership of input.domainCapabilities) {
    const capability = index.capabilities.get(membership.capabilityId);
    if (!capability) continue;
    for (const specificId of instancesFor(capability, input.activeBranches)) {
      const state = nodes[instanceKey(capability.id, specificId)];
      if (!state || state.status === 'not_applicable') continue;
      const counts = domains[membership.domainId] ?? {};
      counts[state.status] = (counts[state.status] ?? 0) + 1;
      domains[membership.domainId] = counts;
    }
  }

  return { nodes, domains };
}
