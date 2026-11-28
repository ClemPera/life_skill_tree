import { and, eq, inArray, sql } from 'drizzle-orm';

import { db } from '@/db/client';
import {
  appUser,
  assessment,
  binding,
  capability,
  capabilityLadder,
  capabilityRung,
  edge,
  ladder,
  region,
  regionCapability,
  userBinding,
} from '@/db/schema';

import { ApiError } from './http';
import { computeState } from './rollup';
import type {
  CapabilityKind,
  CapabilityRung,
  EdgeKind,
  EdgeRecord,
  EdgeRole,
  Graph,
  RegionCapabilityRecord,
  RegionRecord,
  StateResult,
} from './types';

const LOCAL_EMAIL = 'local@skill-tree.local';
const LOCAL_DISPLAY_NAME = 'You';

const EDGE_KINDS: EdgeKind[] = [
  'part_of',
  'member_of',
  'specializes',
  'requires',
  'suggests',
];

const EDGE_ROLES: EdgeRole[] = ['required', 'optional', 'alternative', 'critical'];

function toCapabilityKind(value: string): CapabilityKind {
  return value === 'group' ? 'group' : 'atom';
}

function toEdgeKind(value: string): EdgeKind {
  if (!EDGE_KINDS.includes(value as EdgeKind)) {
    throw new Error(`Unexpected edge kind "${value}"`);
  }
  return value as EdgeKind;
}

function toEdgeRole(value: string): EdgeRole {
  if (!EDGE_ROLES.includes(value as EdgeRole)) {
    throw new Error(`Unexpected edge role "${value}"`);
  }
  return value as EdgeRole;
}

export interface CurrentUser {
  id: string;
  email: string | null;
  displayName: string | null;
}

export async function getCurrentUser(): Promise<CurrentUser> {
  const selectUser = () =>
    db
      .select({ id: appUser.id, email: appUser.email, displayName: appUser.displayName })
      .from(appUser)
      .where(eq(appUser.email, LOCAL_EMAIL))
      .limit(1);

  const [existing] = await selectUser();
  if (existing) return existing;

  await db
    .insert(appUser)
    .values({ email: LOCAL_EMAIL, displayName: LOCAL_DISPLAY_NAME })
    .onConflictDoNothing({ target: appUser.email });

  const [created] = await selectUser();
  if (!created) throw new Error('Failed to create the local user');
  return created;
}

interface GraphData {
  graph: Graph;
  regions: RegionRecord[];
  regionCapabilities: RegionCapabilityRecord[];
}

async function loadGraphData(): Promise<GraphData> {
  const [
    capabilityRows,
    ladderRows,
    primaryRows,
    rungRows,
    edgeRows,
    regionRows,
    regionCapabilityRows,
  ] = await Promise.all([
    db
      .select({
        id: capability.id,
        kind: capability.kind,
        title: capability.title,
        staleAfterMonths: sql<
          number | null
        >`case when ${capability.staleAfter} is null then null else (extract(year from ${capability.staleAfter}) * 12 + extract(month from ${capability.staleAfter}))::int end`,
      })
      .from(capability),
    db
      .select({
        id: ladder.id,
        name: ladder.name,
        family: ladder.family,
        solidPos: ladder.solidPos,
        staleAfterMonths:
          sql<number>`(extract(year from ${ladder.staleAfter}) * 12 + extract(month from ${ladder.staleAfter}))::int`,
      })
      .from(ladder),
    db
      .select({
        capabilityId: capabilityLadder.capabilityId,
        ladderId: capabilityLadder.ladderId,
      })
      .from(capabilityLadder)
      .where(eq(capabilityLadder.isPrimary, true)),
    db
      .select({
        capabilityId: capabilityRung.capabilityId,
        ladderId: capabilityRung.ladderId,
        pos: capabilityRung.pos,
        descriptor: capabilityRung.descriptor,
      })
      .from(capabilityRung),
    db
      .select({
        src: edge.src,
        dst: edge.dst,
        kind: edge.kind,
        role: edge.role,
        bindingId: edge.bindingId,
      })
      .from(edge),
    db.select({ id: region.id, name: region.name, color: region.color }).from(region),
    db
      .select({
        regionId: regionCapability.regionId,
        capabilityId: regionCapability.capabilityId,
      })
      .from(regionCapability),
  ]);

  const primaryByCapability = new Map(
    primaryRows.map((row) => [row.capabilityId, row.ladderId]),
  );
  const rungsByCapability = new Map<string, CapabilityRung[]>();
  for (const row of rungRows) {
    const list = rungsByCapability.get(row.capabilityId) ?? [];
    list.push({ ladderId: row.ladderId, pos: row.pos, descriptor: row.descriptor });
    rungsByCapability.set(row.capabilityId, list);
  }

  const graph: Graph = {
    capabilities: capabilityRows
      .map((row) => ({
        id: row.id,
        kind: toCapabilityKind(row.kind),
        title: row.title,
        staleAfterMonths: row.staleAfterMonths,
        primaryLadderId: primaryByCapability.get(row.id) ?? null,
        rungs: rungsByCapability.get(row.id) ?? [],
      }))
      .sort((a, b) => a.id.localeCompare(b.id)),
    ladders: ladderRows
      .map((row) => ({
        id: row.id,
        name: row.name,
        family: row.family,
        solidPos: row.solidPos,
        staleAfterMonths: row.staleAfterMonths,
      }))
      .sort((a, b) => a.id.localeCompare(b.id)),
    edges: edgeRows
      .map<EdgeRecord>((row) => ({
        src: row.src,
        dst: row.dst,
        kind: toEdgeKind(row.kind),
        role: toEdgeRole(row.role),
        bindingId: row.bindingId,
      }))
      .sort(
        (a, b) =>
          a.src.localeCompare(b.src) ||
          a.dst.localeCompare(b.dst) ||
          a.kind.localeCompare(b.kind),
      ),
  };

  return {
    graph,
    regions: regionRows
      .map((row) => ({ id: row.id, name: row.name, color: row.color }))
      .sort((a, b) => a.id.localeCompare(b.id)),
    regionCapabilities: regionCapabilityRows,
  };
}

export interface GraphCapability {
  id: string;
  kind: CapabilityKind;
  title: string;
  regionIds: string[];
  primaryLadderId: string | null;
  rungs: { ladderId: string; descriptor: string }[];
}

export interface GraphPayload {
  capabilities: GraphCapability[];
  edges: {
    src: string;
    dst: string;
    kind: EdgeKind;
    role: EdgeRole;
    bindingId: string | null;
  }[];
  ladders: { id: string; name: string; family: string }[];
  regions: { id: string; name: string; color: string | null }[];
}

export async function getGraph(): Promise<GraphPayload> {
  const data = await loadGraphData();
  const regionsByCapability = new Map<string, string[]>();
  for (const row of data.regionCapabilities) {
    const list = regionsByCapability.get(row.capabilityId) ?? [];
    list.push(row.regionId);
    regionsByCapability.set(row.capabilityId, list);
  }

  return {
    capabilities: data.graph.capabilities.map((item) => ({
      id: item.id,
      kind: item.kind,
      title: item.title,
      regionIds: (regionsByCapability.get(item.id) ?? []).sort(),
      primaryLadderId: item.primaryLadderId,
      rungs: [...item.rungs]
        .sort(
          (a, b) => a.ladderId.localeCompare(b.ladderId) || a.pos - b.pos,
        )
        .map((rung) => ({ ladderId: rung.ladderId, descriptor: rung.descriptor })),
    })),
    edges: data.graph.edges.map((item) => ({
      src: item.src,
      dst: item.dst,
      kind: item.kind,
      role: item.role,
      bindingId: item.bindingId,
    })),
    ladders: data.graph.ladders.map((item) => ({
      id: item.id,
      name: item.name,
      family: item.family,
    })),
    regions: data.regions.map((item) => ({
      id: item.id,
      name: item.name,
      color: item.color,
    })),
  };
}

async function isBindingActive(userId: string, bindingId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: binding.id, userId: userBinding.userId })
    .from(binding)
    .leftJoin(
      userBinding,
      and(eq(userBinding.bindingId, binding.id), eq(userBinding.userId, userId)),
    )
    .where(eq(binding.id, bindingId))
    .limit(1);

  if (!row) return false;
  return bindingId === 'global' || row.userId !== null;
}

async function requireActiveBinding(userId: string, bindingId: string): Promise<void> {
  const [row] = await db
    .select({ id: binding.id })
    .from(binding)
    .where(eq(binding.id, bindingId))
    .limit(1);
  if (!row) throw new ApiError(404, `Unknown binding "${bindingId}"`);
  if (!(await isBindingActive(userId, bindingId))) {
    throw new ApiError(400, `Binding "${bindingId}" is not active`);
  }
}

export interface StatePayload extends StateResult {
  binding: string;
}

export async function getState(bindingId: string): Promise<StatePayload> {
  const user = await getCurrentUser();
  await requireActiveBinding(user.id, bindingId);

  const data = await loadGraphData();
  const bindingIds = bindingId === 'global' ? ['global'] : [bindingId, 'global'];
  const assessmentRows = await db
    .select({
      capabilityId: assessment.capabilityId,
      bindingId: assessment.bindingId,
      ladderId: assessment.ladderId,
      rung: assessment.rung,
      note: assessment.note,
      confirmedAt: assessment.confirmedAt,
    })
    .from(assessment)
    .where(
      and(eq(assessment.userId, user.id), inArray(assessment.bindingId, bindingIds)),
    );

  const result = computeState({
    graph: data.graph,
    regions: data.regions,
    regionCapabilities: data.regionCapabilities,
    binding: bindingId,
    assessments: assessmentRows,
    now: new Date(),
  });

  return { binding: bindingId, ...result };
}

export interface BindingSummary {
  id: string;
  label: string;
  kind: string;
  active: boolean;
}

export async function listBindings(): Promise<BindingSummary[]> {
  const user = await getCurrentUser();
  const rows = await db
    .select({
      id: binding.id,
      label: binding.label,
      kind: binding.kind,
      userId: userBinding.userId,
    })
    .from(binding)
    .leftJoin(
      userBinding,
      and(eq(userBinding.bindingId, binding.id), eq(userBinding.userId, user.id)),
    )
    .orderBy(sql`case when ${binding.id} = 'global' then 0 else 1 end`, binding.id);

  return rows.map((row) => ({
    id: row.id,
    label: row.label,
    kind: row.kind,
    active: row.id === 'global' || row.userId !== null,
  }));
}

export async function addBinding(
  bindingId: string,
): Promise<{ binding: BindingSummary; added: boolean }> {
  const user = await getCurrentUser();
  const [row] = await db
    .select({ id: binding.id, label: binding.label, kind: binding.kind })
    .from(binding)
    .where(eq(binding.id, bindingId))
    .limit(1);
  if (!row) throw new ApiError(404, `Unknown binding "${bindingId}"`);

  if (bindingId === 'global') {
    return {
      binding: { id: row.id, label: row.label, kind: row.kind, active: true },
      added: false,
    };
  }

  const inserted = await db
    .insert(userBinding)
    .values({ userId: user.id, bindingId })
    .onConflictDoNothing()
    .returning({ bindingId: userBinding.bindingId });

  return {
    binding: { id: row.id, label: row.label, kind: row.kind, active: true },
    added: inserted.length > 0,
  };
}

export async function removeBinding(
  bindingId: string,
): Promise<{ bindingId: string; deleted: boolean }> {
  if (bindingId === 'global') {
    throw new ApiError(400, 'The global binding cannot be removed');
  }

  const user = await getCurrentUser();
  const [row] = await db
    .select({ id: binding.id })
    .from(binding)
    .where(eq(binding.id, bindingId))
    .limit(1);
  if (!row) throw new ApiError(404, `Unknown binding "${bindingId}"`);

  const deleted = await db
    .delete(userBinding)
    .where(
      and(eq(userBinding.userId, user.id), eq(userBinding.bindingId, bindingId)),
    )
    .returning({ bindingId: userBinding.bindingId });

  return { bindingId, deleted: deleted.length > 0 };
}

export interface UpsertAssessmentInput {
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

export async function upsertAssessment(
  input: UpsertAssessmentInput,
): Promise<AssessmentPayload> {
  const user = await getCurrentUser();
  const [capabilityRow] = await db
    .select({ kind: capability.kind })
    .from(capability)
    .where(eq(capability.id, input.capabilityId))
    .limit(1);
  if (!capabilityRow) {
    throw new ApiError(400, `Unknown capability "${input.capabilityId}"`);
  }
  if (capabilityRow.kind !== 'atom') {
    throw new ApiError(400, 'Only atoms can be assessed');
  }

  await requireActiveBinding(user.id, input.bindingId);

  const [primaryRow] = await db
    .select({ ladderId: capabilityLadder.ladderId })
    .from(capabilityLadder)
    .where(
      and(
        eq(capabilityLadder.capabilityId, input.capabilityId),
        eq(capabilityLadder.isPrimary, true),
      ),
    )
    .limit(1);

  if (primaryRow && input.ladderId !== primaryRow.ladderId) {
    const [primaryAssessment] = await db
      .select({ capabilityId: assessment.capabilityId })
      .from(assessment)
      .where(
        and(
          eq(assessment.userId, user.id),
          eq(assessment.capabilityId, input.capabilityId),
          eq(assessment.ladderId, primaryRow.ladderId),
          inArray(assessment.bindingId, [input.bindingId, 'global']),
        ),
      )
      .limit(1);
    if (!primaryAssessment) {
      throw new ApiError(400, 'Confirm the primary ladder before a secondary ladder');
    }
  }

  const [rungRow] = await db
    .select({ pos: capabilityRung.pos, descriptor: capabilityRung.descriptor })
    .from(capabilityRung)
    .where(
      and(
        eq(capabilityRung.capabilityId, input.capabilityId),
        eq(capabilityRung.ladderId, input.ladderId),
        eq(capabilityRung.descriptor, input.descriptor),
      ),
    )
    .orderBy(capabilityRung.pos)
    .limit(1);
  if (!rungRow) {
    throw new ApiError(400, 'Descriptor is not authored for that capability and ladder');
  }

  const now = new Date();
  const updateSet: { rung: number; confirmedAt: Date; note?: string | null } = {
    rung: rungRow.pos,
    confirmedAt: now,
  };
  if (input.note !== undefined) updateSet.note = input.note;

  const [saved] = await db
    .insert(assessment)
    .values({
      userId: user.id,
      capabilityId: input.capabilityId,
      bindingId: input.bindingId,
      ladderId: input.ladderId,
      rung: rungRow.pos,
      note: input.note ?? null,
      confirmedAt: now,
    })
    .onConflictDoUpdate({
      target: [
        assessment.userId,
        assessment.capabilityId,
        assessment.bindingId,
        assessment.ladderId,
      ],
      set: updateSet,
    })
    .returning({ note: assessment.note, confirmedAt: assessment.confirmedAt });

  if (!saved) throw new Error('Failed to save the assessment');

  return {
    capabilityId: input.capabilityId,
    bindingId: input.bindingId,
    ladderId: input.ladderId,
    descriptor: rungRow.descriptor,
    note: saved.note,
    confirmedAt: saved.confirmedAt.toISOString(),
  };
}

export interface DeleteAssessmentInput {
  capabilityId: string;
  bindingId: string;
  ladderId: string;
}

export async function deleteAssessment(
  input: DeleteAssessmentInput,
): Promise<{ deleted: boolean }> {
  const user = await getCurrentUser();
  await requireActiveBinding(user.id, input.bindingId);
  const deleted = await db
    .delete(assessment)
    .where(
      and(
        eq(assessment.userId, user.id),
        eq(assessment.capabilityId, input.capabilityId),
        eq(assessment.bindingId, input.bindingId),
        eq(assessment.ladderId, input.ladderId),
      ),
    )
    .returning({ capabilityId: assessment.capabilityId });

  return { deleted: deleted.length > 0 };
}
