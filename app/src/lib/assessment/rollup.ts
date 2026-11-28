import { computeApplicability } from './applicability';
import { indexGraph, isStale, solidityThreshold, type GraphIndex } from './model';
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

const COUNTED_STATUSES: NodeStatus[] = [
  'solid',
  'partial',
  'blocked',
  'unassessed',
  'stale',
];

function descriptorFor(
  capability: CapabilityRecord,
  ladderId: string,
  pos: number,
): string {
  return (
    capability.rungs.find((rung) => rung.ladderId === ladderId && rung.pos === pos)
      ?.descriptor ?? ''
  );
}

function effectiveAssessments(
  assessments: AssessmentRecord[],
  binding: string,
): Map<string, Map<string, AssessmentRecord>> {
  const result = new Map<string, Map<string, AssessmentRecord>>();
  for (const item of assessments) {
    if (item.bindingId !== binding && item.bindingId !== 'global') continue;
    const perCapability = result.get(item.capabilityId) ?? new Map<string, AssessmentRecord>();
    const existing = perCapability.get(item.ladderId);
    // Binding rows win per ladder; global is the fallback for each ladder.
    if (!existing || (existing.bindingId === 'global' && item.bindingId === binding)) {
      perCapability.set(item.ladderId, item);
    }
    result.set(item.capabilityId, perCapability);
  }
  return result;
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

function assessmentViews(
  capability: CapabilityRecord,
  perCapability: Map<string, AssessmentRecord> | undefined,
): AssessmentView[] {
  if (!perCapability) return [];
  return [...perCapability.values()]
    .sort((a, b) => {
      const primary = (ladderId: string) =>
        ladderId === capability.primaryLadderId ? 0 : 1;
      return primary(a.ladderId) - primary(b.ladderId) || a.ladderId.localeCompare(b.ladderId);
    })
    .map((item) => ({
      bindingId: item.bindingId,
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

export function computeState(input: StateInput): StateResult {
  const index: GraphIndex = indexGraph(input.graph);
  const applicability = computeApplicability(index, input.binding);
  const effective = effectiveAssessments(input.assessments, input.binding);
  const memo = new Map<string, NodeStateView>();

  const computeNode = (id: string): NodeStateView => {
    const cached = memo.get(id);
    if (cached) return cached;
    const capability = index.capabilities.get(id);
    if (!capability) throw new Error(`Unknown capability "${id}"`);

    const perCapability = effective.get(id);
    const views = assessmentViews(capability, perCapability);
    const isApplicable = applicability.get(id) ?? false;

    if (!isApplicable) {
      const view: NodeStateView = {
        status: 'not_applicable',
        stale: false,
        assessments: views,
        gaps: [],
      };
      memo.set(id, view);
      return view;
    }

    if (capability.kind === 'atom') {
      const primary = capability.primaryLadderId
        ? perCapability?.get(capability.primaryLadderId)
        : undefined;
      const ladder = capability.primaryLadderId
        ? index.ladders.get(capability.primaryLadderId)
        : undefined;
      const threshold = solidityThreshold(capability, index.ladders);

      if (!primary || !ladder || threshold === null) {
        const view: NodeStateView = {
          status: 'unassessed',
          stale: false,
          assessments: views,
          gaps: [],
        };
        memo.set(id, view);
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
      memo.set(id, view);
      return view;
    }

    const childEdges = (index.compositionByDst.get(id) ?? []).filter(
      (edge) =>
        (edge.bindingId === null || edge.bindingId === input.binding) &&
        (applicability.get(edge.src) ?? false),
    );

    if (childEdges.length === 0) {
      const view: NodeStateView = {
        status: 'not_applicable',
        stale: false,
        assessments: views,
        gaps: [],
      };
      memo.set(id, view);
      return view;
    }

    const children = childEdges.map((edge) => ({ edge, state: computeNode(edge.src) }));
    const required = children.filter(
      (child) => child.edge.role === 'required' || child.edge.role === 'critical',
    );
    const staleRequired = required.filter((child) => child.state.stale);
    // Group stale_after is inert; staleness comes only from required children.
    // Stale-solid required children; stale gaps are surfaced in `gaps`.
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
        (child) =>
          child.edge.role === 'critical' && effectiveStatus(child.state) !== 'solid',
      )
    ) {
      status = 'blocked';
    } else if (required.every((child) => effectiveStatus(child.state) === 'solid')) {
      status = staleRequired.length > 0 ? 'stale' : 'solid';
    } else {
      status = 'partial';
    }

    const stale = staleRequired.length > 0;

    const gaps = children
      .flatMap<GapView>((child) => {
        const status = gapStatusOf(child.state);
        if (status === null) return [];
        return [
          {
            capabilityId: child.edge.src,
            role: child.edge.role,
            kind: child.edge.kind,
            status,
            stale: child.state.stale,
          },
        ];
      })
      .sort(gapSort);

    const view: NodeStateView = {
      status,
      ...(status === 'stale' ? { baseStatus: 'solid' as const } : {}),
      stale,
      assessments: views,
      gaps,
      ...(staleChildren.length > 0
        ? { staleChildren: staleChildren.map((child) => child.edge.src).sort() }
        : {}),
    };
    memo.set(id, view);
    return view;
  };

  const nodes: Record<string, NodeStateView> = {};
  for (const id of [...index.capabilities.keys()].sort()) nodes[id] = computeNode(id);

  const regions: Record<string, Partial<Record<NodeStatus, number>>> = {};
  for (const region of input.regions) {
    regions[region.id] = Object.fromEntries(COUNTED_STATUSES.map((status) => [status, 0]));
  }
  for (const membership of input.regionCapabilities) {
    const state = computeNode(membership.capabilityId);
    if (state.status === 'not_applicable') continue;
    const counts = regions[membership.regionId] ?? {};
    counts[state.status] = (counts[state.status] ?? 0) + 1;
    regions[membership.regionId] = counts;
  }

  return { nodes, regions };
}
