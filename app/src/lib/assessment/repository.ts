import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';

import { db } from '@/db/client';
import {
  appUser,
  assessment,
  capability,
  capabilityLadder,
  capabilityRung,
  domain,
  domainCapability,
  edge,
  ladder,
  specific,
  template,
  userSpecific,
} from '@/db/schema';

import { ApiError } from './http';
import { computeState } from './rollup';
import type {
  BranchRecord,
  CapabilityKind,
  CapabilityRung,
  DomainCapabilityRecord,
  DomainRecord,
  EdgeKind,
  EdgeRecord,
  EdgeRole,
  Graph,
} from './types';
import type {
  AddBranchInput,
  AddBranchResult,
  AssessmentPayload,
  BranchCatalogPayload,
  BranchSummary,
  GraphPayload,
  RemoveBranchResult,
  StatePayload,
} from '@/lib/api/types';

const LOCAL_EMAIL = 'local@skill-tree.local';
const LOCAL_DISPLAY_NAME = 'You';

const EDGE_KINDS: EdgeKind[] = ['part_of', 'member_of', 'specializes', 'requires', 'suggests'];
const EDGE_ROLES: EdgeRole[] = ['required', 'optional', 'alternative', 'critical'];

function toCapabilityKind(value: string): CapabilityKind {
  return value === 'group' ? 'group' : 'atom';
}

function toEdgeKind(value: string): EdgeKind {
  if (!EDGE_KINDS.includes(value as EdgeKind)) throw new Error(`Unexpected edge kind "${value}"`);
  return value as EdgeKind;
}

function toEdgeRole(value: string): EdgeRole {
  if (!EDGE_ROLES.includes(value as EdgeRole)) throw new Error(`Unexpected edge role "${value}"`);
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
  domains: DomainRecord[];
  domainCapabilities: DomainCapabilityRecord[];
  templates: { id: string; domainId: string; label: string; kind: string; sort: number }[];
  branches: {
    id: string;
    parentId: string | null;
    domainId: string;
    templateId: string;
    label: string;
    isSuggested: boolean;
    defaultChildTemplateId: string | null;
    sort: number;
  }[];
  activeBranchIds: string[];
}

async function loadGraphData(userId: string): Promise<GraphData> {
  const [
    capabilityRows,
    ladderRows,
    primaryRows,
    rungRows,
    edgeRows,
    domainRows,
    domainCapabilityRows,
    templateRows,
    branchRows,
    activeRows,
  ] = await Promise.all([
    db
      .select({
        id: capability.id,
        kind: capability.kind,
        title: capability.title,
        domainId: capability.domainId,
        templateId: capability.templateId,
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
      .select({ capabilityId: capabilityLadder.capabilityId, ladderId: capabilityLadder.ladderId })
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
      .select({ src: edge.src, dst: edge.dst, kind: edge.kind, role: edge.role })
      .from(edge),
    db
      .select({ id: domain.id, name: domain.name, color: domain.color, sort: domain.sort })
      .from(domain),
    db
      .select({
        domainId: domainCapability.domainId,
        capabilityId: domainCapability.capabilityId,
      })
      .from(domainCapability),
    db
      .select({
        id: template.id,
        domainId: template.domainId,
        label: template.label,
        kind: template.kind,
        sort: template.sort,
      })
      .from(template),
    db
      .select({
        id: specific.id,
        parentId: specific.parentId,
        domainId: specific.domainId,
        templateId: specific.templateId,
        label: specific.label,
        isSuggested: specific.isSuggested,
        defaultChildTemplateId: specific.defaultChildTemplateId,
        sort: specific.sort,
      })
      .from(specific),
    db
      .select({ specificId: userSpecific.specificId })
      .from(userSpecific)
      .where(and(eq(userSpecific.userId, userId), isNull(userSpecific.archivedAt))),
  ]);

  const primaryByCapability = new Map(primaryRows.map((row) => [row.capabilityId, row.ladderId]));
  const rungsByCapability = new Map<string, CapabilityRung[]>();
  for (const row of rungRows) {
    const list = rungsByCapability.get(row.capabilityId) ?? [];
    list.push({ ladderId: row.ladderId, pos: row.pos, descriptor: row.descriptor });
    rungsByCapability.set(row.capabilityId, list);
  }

  return {
    graph: {
      capabilities: capabilityRows
        .map((row) => ({
          id: row.id,
          kind: toCapabilityKind(row.kind),
          title: row.title,
          domainId: row.domainId,
          templateId: row.templateId,
          staleAfterMonths: row.staleAfterMonths,
          primaryLadderId: primaryByCapability.get(row.id) ?? null,
          rungs: rungsByCapability.get(row.id) ?? [],
        }))
        .sort((a, b) => a.id.localeCompare(b.id)),
      ladders: ladderRows.sort((a, b) => a.id.localeCompare(b.id)),
      edges: edgeRows
        .map<EdgeRecord>((row) => ({
          src: row.src,
          dst: row.dst,
          kind: toEdgeKind(row.kind),
          role: toEdgeRole(row.role),
        }))
        .sort(
          (a, b) =>
            a.src.localeCompare(b.src) ||
            a.dst.localeCompare(b.dst) ||
            a.kind.localeCompare(b.kind),
        ),
    },
    domains: domainRows
      .map((row) => ({ id: row.id, name: row.name, color: row.color, sort: row.sort }))
      .sort((a, b) => a.sort - b.sort || a.id.localeCompare(b.id)),
    domainCapabilities: domainCapabilityRows,
    templates: templateRows.sort((a, b) => a.sort - b.sort || a.id.localeCompare(b.id)),
    branches: branchRows.sort((a, b) => a.sort - b.sort || a.id.localeCompare(b.id)),
    activeBranchIds: activeRows.map((row) => row.specificId),
  };
}

function activeBranchesOf(data: GraphData): BranchRecord[] {
  const active = new Set(data.activeBranchIds);
  return data.branches
    .filter((branch) => active.has(branch.id))
    .map((branch) => ({
      id: branch.id,
      parentId: branch.parentId,
      domainId: branch.domainId,
      templateId: branch.templateId,
    }));
}

export async function getGraph(): Promise<GraphPayload> {
  const user = await getCurrentUser();
  const data = await loadGraphData(user.id);

  return {
    capabilities: data.graph.capabilities.map((item) => ({
      id: item.id,
      kind: item.kind,
      title: item.title,
      domainId: item.domainId,
      templateId: item.templateId,
      primaryLadderId: item.primaryLadderId,
      rungs: item.rungs.map((rung) => ({ ladderId: rung.ladderId, descriptor: rung.descriptor })),
      foundation: false,
    })),
    edges: data.graph.edges,
    ladders: data.graph.ladders.map((item) => ({
      id: item.id,
      name: item.name,
      family: item.family,
    })),
    domains: data.domains.map((item) => ({ ...item })),
    templates: data.templates,
    branches: data.branches,
    activeBranchIds: data.activeBranchIds,
  };
}

export async function getState(): Promise<StatePayload> {
  const user = await getCurrentUser();
  const data = await loadGraphData(user.id);

  const assessmentRows = await db
    .select({
      capabilityId: assessment.capabilityId,
      specificId: assessment.specificId,
      ladderId: assessment.ladderId,
      rung: assessment.rung,
      note: assessment.note,
      confirmedAt: assessment.confirmedAt,
    })
    .from(assessment)
    .where(eq(assessment.userId, user.id));

  const result = computeState({
    graph: data.graph,
    domains: data.domains,
    domainCapabilities: data.domainCapabilities,
    activeBranches: activeBranchesOf(data),
    assessments: assessmentRows,
    now: new Date(),
  });

  return { nodes: result.nodes, domains: result.domains };
}

function toBranchSummary(
  branch: GraphData['branches'][number],
  active: Set<string>,
): BranchSummary {
  return {
    id: branch.id,
    parentId: branch.parentId,
    domainId: branch.domainId,
    templateId: branch.templateId,
    label: branch.label,
    isSuggested: branch.isSuggested,
    active: active.has(branch.id),
  };
}

export async function listBranches(): Promise<BranchCatalogPayload> {
  const user = await getCurrentUser();
  const data = await loadGraphData(user.id);
  const active = new Set(data.activeBranchIds);
  return { branches: data.branches.map((branch) => toBranchSummary(branch, active)) };
}

function slugify(value: string): string {
  const slug = value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'branch';
}

async function addAncestors(userId: string, specificId: string): Promise<void> {
  await db.execute(sql`
    with recursive chain as (
      select id, parent_id from specific where id = ${specificId}
      union all
      select s.id, s.parent_id from specific s join chain c on s.id = c.parent_id
    )
    insert into user_specific (user_id, specific_id)
    select ${userId}::uuid, id from chain
    on conflict (user_id, specific_id) do update set archived_at = null
  `);
}

export async function addBranch(input: AddBranchInput): Promise<AddBranchResult> {
  const user = await getCurrentUser();

  let branchId = input.branchId ?? null;

  if (!branchId) {
    if (!input.label) throw new ApiError(400, 'Provide a branchId or a label');
    if (!input.domainId && !input.parentId) {
      throw new ApiError(400, 'Provide a domainId or a parentId');
    }

    let domainId = input.domainId ?? null;
    let templateId = input.templateId ?? null;

    if (input.parentId) {
      const [parent] = await db
        .select({
          domainId: specific.domainId,
          templateId: specific.templateId,
          defaultChildTemplateId: specific.defaultChildTemplateId,
        })
        .from(specific)
        .where(eq(specific.id, input.parentId))
        .limit(1);
      if (!parent) throw new ApiError(400, `Unknown parent branch "${input.parentId}"`);
      domainId = domainId ?? parent.domainId;
      templateId = templateId ?? parent.defaultChildTemplateId ?? parent.templateId;
    }

    if (!domainId) throw new ApiError(400, 'Could not resolve a domain for the new branch');
    if (!templateId) {
      const [fallback] = await db
        .select({ id: template.id })
        .from(template)
        .where(eq(template.domainId, domainId))
        .orderBy(asc(template.sort), asc(template.id))
        .limit(1);
      if (!fallback) throw new ApiError(400, `Domain "${domainId}" has no templates yet`);
      templateId = fallback.id;
    }

    branchId = `${input.parentId ?? domainId}/${slugify(input.label)}`;
    await db
      .insert(specific)
      .values({
        id: branchId,
        parentId: input.parentId ?? null,
        domainId,
        templateId,
        label: input.label,
        isSuggested: false,
      })
      .onConflictDoNothing({ target: specific.id });
  }

  const [branch] = await db.select().from(specific).where(eq(specific.id, branchId)).limit(1);
  if (!branch) throw new ApiError(404, `Unknown branch "${branchId}"`);

  await addAncestors(user.id, branch.id);

  return {
    branch: toBranchSummary(branch, new Set([branch.id])),
    added: true,
  };
}

export async function removeBranch(branchId: string): Promise<RemoveBranchResult> {
  const user = await getCurrentUser();
  await db.execute(sql`
    with recursive tree as (
      select id from specific where id = ${branchId}
      union all
      select s.id from specific s join tree t on s.parent_id = t.id
    )
    update user_specific set archived_at = now()
     where user_id = ${user.id}::uuid
       and specific_id in (select id from tree)
  `);
  return { branchId, archived: true };
}

export interface UpsertAssessmentInput {
  capabilityId: string;
  specificId: string | null;
  ladderId: string;
  descriptor: string;
  note?: string | null;
}

export async function upsertAssessment(input: UpsertAssessmentInput): Promise<AssessmentPayload> {
  const user = await getCurrentUser();
  const [capabilityRow] = await db
    .select({
      kind: capability.kind,
      domainId: capability.domainId,
      templateId: capability.templateId,
    })
    .from(capability)
    .where(eq(capability.id, input.capabilityId))
    .limit(1);

  if (!capabilityRow) throw new ApiError(400, `Unknown capability "${input.capabilityId}"`);
  if (capabilityRow.kind !== 'atom') throw new ApiError(400, 'Only atoms can be assessed');

  if (capabilityRow.templateId === null) {
    if (input.specificId !== null) {
      throw new ApiError(400, 'Shared capabilities are not assessed per branch');
    }
  } else {
    if (!input.specificId) throw new ApiError(400, 'Choose a branch before assessing');
    const [branch] = await db
      .select({ templateId: specific.templateId })
      .from(specific)
      .where(eq(specific.id, input.specificId))
      .limit(1);
    if (!branch) throw new ApiError(400, `Unknown branch "${input.specificId}"`);
    if (branch.templateId !== capabilityRow.templateId) {
      throw new ApiError(400, 'That capability does not belong to the chosen branch');
    }
    const [active] = await db
      .select({ specificId: userSpecific.specificId })
      .from(userSpecific)
      .where(
        and(
          eq(userSpecific.userId, user.id),
          eq(userSpecific.specificId, input.specificId),
          isNull(userSpecific.archivedAt),
        ),
      )
      .limit(1);
    if (!active) throw new ApiError(400, 'Add the branch before assessing it');
  }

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
          input.specificId === null
            ? isNull(assessment.specificId)
            : eq(assessment.specificId, input.specificId),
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
      specificId: input.specificId,
      domainId: capabilityRow.domainId,
      ladderId: input.ladderId,
      rung: rungRow.pos,
      note: input.note ?? null,
      confirmedAt: now,
    })
    .onConflictDoUpdate({
      target: [
        assessment.userId,
        assessment.capabilityId,
        assessment.specificId,
        assessment.ladderId,
      ],
      set: updateSet,
    })
    .returning({ note: assessment.note, confirmedAt: assessment.confirmedAt });

  if (!saved) throw new Error('Failed to save the assessment');

  return {
    capabilityId: input.capabilityId,
    specificId: input.specificId,
    ladderId: input.ladderId,
    descriptor: rungRow.descriptor,
    note: saved.note,
    confirmedAt: saved.confirmedAt.toISOString(),
  };
}

export interface DeleteAssessmentInput {
  capabilityId: string;
  specificId: string | null;
  ladderId: string;
}

export async function deleteAssessment(
  input: DeleteAssessmentInput,
): Promise<{ deleted: boolean }> {
  const user = await getCurrentUser();
  const deleted = await db
    .delete(assessment)
    .where(
      and(
        eq(assessment.userId, user.id),
        eq(assessment.capabilityId, input.capabilityId),
        input.specificId === null
          ? isNull(assessment.specificId)
          : eq(assessment.specificId, input.specificId),
        eq(assessment.ladderId, input.ladderId),
      ),
    )
    .returning({ capabilityId: assessment.capabilityId });

  return { deleted: deleted.length > 0 };
}
