import type { BranchRecord, CapabilityRecord, EdgeRecord, Graph, LadderRecord } from './types';

const COMPOSITION_KINDS = new Set(['part_of', 'member_of']);

export interface GraphIndex {
  capabilities: Map<string, CapabilityRecord>;
  ladders: Map<string, LadderRecord>;
  compositionBySrc: Map<string, EdgeRecord[]>;
  compositionByDst: Map<string, EdgeRecord[]>;
}

export function indexGraph(graph: Graph): GraphIndex {
  const capabilities = new Map(graph.capabilities.map((item) => [item.id, item]));
  const ladders = new Map(graph.ladders.map((item) => [item.id, item]));
  const compositionBySrc = new Map<string, EdgeRecord[]>();
  const compositionByDst = new Map<string, EdgeRecord[]>();
  for (const edge of graph.edges) {
    if (!COMPOSITION_KINDS.has(edge.kind)) continue;
    const bySrc = compositionBySrc.get(edge.src) ?? [];
    bySrc.push(edge);
    compositionBySrc.set(edge.src, bySrc);
    const byDst = compositionByDst.get(edge.dst) ?? [];
    byDst.push(edge);
    compositionByDst.set(edge.dst, byDst);
  }
  return { capabilities, ladders, compositionBySrc, compositionByDst };
}

/** Shared capabilities use the bare id; branched ones append the branch. */
export function instanceKey(capabilityId: string, specificId: string | null): string {
  return specificId === null ? capabilityId : `${capabilityId}@${specificId}`;
}

/** Which branch instances a capability exists in. */
export function instancesFor(
  capability: CapabilityRecord,
  activeBranches: BranchRecord[],
): (string | null)[] {
  if (capability.templateId === null) return [null];
  return activeBranches
    .filter((branch) => branch.templateId === capability.templateId)
    .map((branch) => branch.id);
}

export function solidityThreshold(
  capability: CapabilityRecord,
  ladders: Map<string, LadderRecord>,
): number | null {
  if (!capability.primaryLadderId) return null;
  const ladder = ladders.get(capability.primaryLadderId);
  if (!ladder) return null;
  const positions = capability.rungs
    .filter((rung) => rung.ladderId === ladder.id)
    .map((rung) => rung.pos);
  const ceiling = positions.length > 0 ? Math.max(...positions) : ladder.solidPos;
  return Math.min(ladder.solidPos, ceiling);
}

export function addMonths(date: Date, months: number): Date {
  const result = new Date(
    Date.UTC(
      date.getUTCFullYear(),
      date.getUTCMonth() + months,
      1,
      date.getUTCHours(),
      date.getUTCMinutes(),
      date.getUTCSeconds(),
      date.getUTCMilliseconds(),
    ),
  );
  const lastDay = new Date(Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0)).getUTCDate();
  result.setUTCDate(Math.min(date.getUTCDate(), lastDay));
  return result;
}

export function isStale(confirmedAt: Date, thresholdMonths: number, now: Date): boolean {
  return now.getTime() > addMonths(confirmedAt, thresholdMonths).getTime();
}
