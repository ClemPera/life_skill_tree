import {
  assessableKeys,
  getStatusCounts,
  isAssessed,
  type EdgeRole,
  type GapView,
  type NodeState,
  type NodeStatus,
  type SkillTree,
  type TreeNode,
} from '@/lib/skill-graph';

export type BranchContext = {
  branch: NonNullable<TreeNode['branch']> | null;
  domain: SkillTree['domainsById'][string] | null;
};

export type RollupGap = GapView & {
  title: string;
  targetKey: string | null;
};

export type Rollup = {
  counts: Record<NodeStatus, number>;
  total: number;
  assessed: number;
  gaps: RollupGap[];
};

const ROLE_RANK: Record<EdgeRole, number> = {
  critical: 0,
  required: 1,
  optional: 2,
  alternative: 3,
};

export function buildParentMap(tree: SkillTree): Map<string, string | null> {
  const parents = new Map<string, string | null>();
  const walk = (node: TreeNode, parent: string | null) => {
    parents.set(node.key, parent);
    for (const child of node.children) walk(child, node.key);
  };
  walk(tree.you, null);
  return parents;
}

export function pathKeys(
  parents: Map<string, string | null>,
  key: string,
): string[] {
  const keys: string[] = [];
  let current: string | null = key;
  while (current !== null) {
    keys.push(current);
    current = parents.get(current) ?? null;
  }
  return keys.reverse();
}

export function branchAncestorIds(
  tree: SkillTree,
  parents: Map<string, string | null>,
  key: string,
): string[] {
  return pathKeys(parents, key).flatMap((candidate) => {
    const node = tree.byKey[candidate];
    return node?.kind === 'branch' && node.branch ? [node.branch.id] : [];
  });
}

export function branchContextFor(
  tree: SkillTree,
  parents: Map<string, string | null>,
  key: string,
): BranchContext {
  let branch: BranchContext['branch'] = null;
  let domain: BranchContext['domain'] = null;
  for (const candidate of pathKeys(parents, key)) {
    const node = tree.byKey[candidate];
    if (!node) continue;
    if (node.kind === 'branch' && node.branch) branch = node.branch;
    if (node.domainId && tree.domainsById[node.domainId]) {
      domain = tree.domainsById[node.domainId];
    }
  }
  return { branch, domain };
}

export function capabilityKeyIndex(tree: SkillTree): Record<string, string[]> {
  const index: Record<string, string[]> = {};
  for (const node of Object.values(tree.byKey)) {
    if (!node.capability) continue;
    const list = index[node.capability.id] ?? (index[node.capability.id] = []);
    list.push(node.key);
  }
  return index;
}

export function capabilityTitleIndex(
  tree: SkillTree,
): Record<string, string> {
  const index: Record<string, string> = {};
  for (const node of Object.values(tree.byKey)) {
    if (node.capability) index[node.capability.id] = node.capability.title;
  }
  return index;
}

function instanceSuffix(key: string): string {
  const at = key.indexOf('@');
  return at === -1 ? '' : key.slice(at);
}

export function rollupFor(
  node: TreeNode,
  states: Record<string, NodeState>,
  capabilityKeys: Record<string, string[]>,
  titles: Record<string, string>,
): Rollup {
  const counts = getStatusCounts(states, assessableKeys(node));
  const total = assessableKeys(node).length;
  const assessed = Object.entries(counts)
    .filter(([status]) => isAssessed(status as NodeStatus))
    .reduce((sum, [, count]) => sum + count, 0);

  const byCapability = new Map<string, RollupGap>();
  const visit = (current: TreeNode) => {
    if (current.stateKey) {
      const suffix = instanceSuffix(current.stateKey);
      for (const gap of states[current.stateKey]?.gaps ?? []) {
        const candidates = capabilityKeys[gap.capabilityId] ?? [];
        const targetKey =
          candidates.find((key) => key.endsWith(suffix)) ?? candidates[0] ?? null;
        const existing = byCapability.get(gap.capabilityId);
        if (existing && ROLE_RANK[gap.role] >= ROLE_RANK[existing.role]) continue;
        byCapability.set(gap.capabilityId, {
          ...gap,
          title: titles[gap.capabilityId] ?? gap.capabilityId,
          targetKey,
        });
      }
    }
    for (const child of current.children) visit(child);
  };
  visit(node);

  const gaps = [...byCapability.values()].sort(
    (a, b) => ROLE_RANK[a.role] - ROLE_RANK[b.role] || a.title.localeCompare(b.title),
  );

  return { counts, total, assessed, gaps };
}

function matchScore(node: TreeNode, text: string, query: string): number | null {
  const label = node.label.toLowerCase();
  const inPath = text.includes(query);
  if (label === query) return 0;
  if (label.startsWith(query)) return 1;
  if (label.includes(query)) return 2;
  return inPath ? 4 : null;
}

const KIND_RANK: Record<TreeNode['kind'], number> = {
  branch: 0,
  domain: 0,
  group: 1,
  atom: 2,
  you: 3,
};

export function searchTree(
  tree: SkillTree,
  parents: Map<string, string | null>,
  query: string,
  limit = 8,
): TreeNode[] {
  const needle = query.trim().toLowerCase();
  if (needle === '') return [];

  const scored: Array<{ node: TreeNode; score: number }> = [];
  for (const node of Object.values(tree.byKey)) {
    const path = pathKeys(parents, node.key)
      .map((key) => tree.byKey[key]?.label ?? '')
      .join(' ');
    const score = matchScore(node, path.toLowerCase(), needle);
    if (score !== null) scored.push({ node, score });
  }

  scored.sort(
    (a, b) =>
      a.score - b.score ||
      KIND_RANK[a.node.kind] - KIND_RANK[b.node.kind] ||
      a.node.depth - b.node.depth ||
      a.node.label.localeCompare(b.node.label),
  );
  return scored.slice(0, limit).map((entry) => entry.node);
}

export function countLabel(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`;
}
