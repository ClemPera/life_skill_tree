export type BindingId = 'global' | 'ja' | 'ru' | 'guitar';
export type RegionId = 'language' | 'tool';
export type NodeKind = 'atom' | 'group';
export type NodeStatus =
  | 'solid'
  | 'partial'
  | 'blocked'
  | 'unassessed'
  | 'stale'
  | 'not_applicable';
export type AssessedStatus = Exclude<NodeStatus, 'unassessed' | 'not_applicable'>;
export type EdgeKind = 'part_of' | 'member_of' | 'specializes' | 'requires' | 'suggests';
export type EdgeRole = 'required' | 'optional' | 'alternative' | 'critical';

export interface Binding {
  id: BindingId;
  label: string;
  native: string;
  description: string;
  color: string;
}

export interface Region {
  id: RegionId;
  name: string;
  color: string;
  ink: string;
  wash: string;
}

export interface CapabilityNode {
  id: string;
  kind: NodeKind;
  title: string;
  region: RegionId;
  ladder: string;
  summary?: string;
}

export interface CapabilityEdge {
  id: string;
  src: string;
  dst: string;
  kind: EdgeKind;
  role: EdgeRole;
  bindingId: BindingId | null;
}

export interface NodeState {
  status: NodeStatus;
  /** Status to show after a stale node is re-confirmed. */
  baseStatus?: AssessedStatus;
  confirmedAt?: string;
  descriptor?: string;
  note?: string;
}

export interface Gap {
  edge: CapabilityEdge;
  node: CapabilityNode;
}

export type StateMap = Record<string, NodeState>;
export type OverridesByBinding = Partial<Record<BindingId, Record<string, Partial<NodeState>>>>;

export const BINDINGS: Binding[] = [
  {
    id: 'global',
    label: 'Global',
    native: 'Global',
    description: 'Shared capabilities that do not depend on a language or instrument.',
    color: '#2b2620',
  },
  {
    id: 'ja',
    label: 'Japanese',
    native: '日本語',
    description: 'Reading and conversation in Japanese.',
    color: '#c2543a',
  },
  {
    id: 'ru',
    label: 'Russian',
    native: 'Русский',
    description: 'Reading and conversation in Russian.',
    color: '#2f6f6a',
  },
  {
    id: 'guitar',
    label: 'Guitar',
    native: 'Guitar',
    description: 'Practice at the instrument.',
    color: '#a8792c',
  },
];

export const REGIONS: Record<RegionId, Region> = {
  language: {
    id: 'language',
    name: 'Language',
    color: '#3b82f6',
    ink: '#2f5f94',
    wash: 'rgba(59, 130, 246, 0.07)',
  },
  tool: {
    id: 'tool',
    name: 'Tool',
    color: '#8b5cf6',
    ink: '#6d4fb3',
    wash: 'rgba(139, 92, 246, 0.07)',
  },
};

export const CAPABILITIES: CapabilityNode[] = [
  {
    id: 'can-read-written-text',
    kind: 'group',
    title: 'can read written text',
    region: 'language',
    ladder: 'CEFR',
    summary: 'Getting meaning from signs, menus, manuals, and stories.',
  },
  {
    id: 'can-hold-a-conversation',
    kind: 'group',
    title: 'can hold a conversation',
    region: 'language',
    ladder: 'CEFR',
    summary: 'Holding your own in everyday exchanges.',
  },
  {
    id: 'can-decode-a-script',
    kind: 'group',
    title: 'can decode a script',
    region: 'language',
    ladder: 'CEFR',
    summary: 'Turning marks on the page into sounds and words.',
  },
  {
    id: 'can-read-an-easy-novel',
    kind: 'atom',
    title: 'can read an easy novel',
    region: 'language',
    ladder: 'CEFR',
  },
  {
    id: 'can-read-a-restaurant-menu',
    kind: 'atom',
    title: 'can read a restaurant menu',
    region: 'language',
    ladder: 'CEFR',
  },
  {
    id: 'can-read-a-simple-instruction-manual',
    kind: 'atom',
    title: 'can read a simple instruction manual',
    region: 'language',
    ladder: 'CEFR',
  },
  {
    id: 'can-decode-hiragana',
    kind: 'atom',
    title: 'can decode hiragana',
    region: 'language',
    ladder: 'CEFR',
  },
  {
    id: 'can-decode-katakana',
    kind: 'atom',
    title: 'can decode katakana',
    region: 'language',
    ladder: 'CEFR',
  },
  {
    id: 'can-introduce-yourself',
    kind: 'atom',
    title: 'can introduce yourself',
    region: 'language',
    ladder: 'CEFR',
  },
  {
    id: 'can-ask-for-directions',
    kind: 'atom',
    title: 'can ask for directions',
    region: 'language',
    ladder: 'CEFR',
  },
  {
    id: 'can-order-food',
    kind: 'atom',
    title: 'can order food',
    region: 'language',
    ladder: 'CEFR',
  },
  {
    id: 'can-make-small-talk',
    kind: 'atom',
    title: 'can make small talk',
    region: 'language',
    ladder: 'CEFR',
  },
  {
    id: 'can-hold-a-conversation-with-a-doctor',
    kind: 'atom',
    title: 'can hold a conversation with a doctor',
    region: 'language',
    ladder: 'CEFR',
  },
  {
    id: 'can-write-a-short-email',
    kind: 'atom',
    title: 'can write a short email',
    region: 'language',
    ladder: 'CEFR',
  },
  {
    id: 'can-understand-a-weather-forecast',
    kind: 'atom',
    title: 'can understand a weather forecast',
    region: 'language',
    ladder: 'CEFR',
  },
  {
    id: 'can-use-version-control',
    kind: 'group',
    title: 'can use version control',
    region: 'tool',
    ladder: 'Tool',
    summary: 'Keeping a history you can trust and share.',
  },
  {
    id: 'can-work-in-a-terminal',
    kind: 'group',
    title: 'can work in a terminal',
    region: 'tool',
    ladder: 'Tool',
    summary: 'Moving around a machine with words instead of clicks.',
  },
  {
    id: 'can-write-code',
    kind: 'group',
    title: 'can write code',
    region: 'tool',
    ladder: 'Tool',
    summary: 'Turning an intention into instructions a computer follows.',
  },
  {
    id: 'can-debug-a-program',
    kind: 'group',
    title: 'can debug a program',
    region: 'tool',
    ladder: 'Tool',
    summary: 'Finding out why a program does the wrong thing.',
  },
  {
    id: 'can-commit-changes',
    kind: 'atom',
    title: 'can commit changes',
    region: 'tool',
    ladder: 'Tool',
  },
  {
    id: 'can-resolve-a-merge-conflict',
    kind: 'atom',
    title: 'can resolve a merge conflict',
    region: 'tool',
    ladder: 'Tool',
  },
  {
    id: 'can-rebase-a-branch',
    kind: 'atom',
    title: 'can rebase a branch',
    region: 'tool',
    ladder: 'Tool',
  },
  {
    id: 'can-navigate-the-filesystem-from-a-shell',
    kind: 'atom',
    title: 'can navigate the filesystem from a shell',
    region: 'tool',
    ladder: 'Tool',
  },
  {
    id: 'can-write-a-shell-pipeline',
    kind: 'atom',
    title: 'can write a shell pipeline',
    region: 'tool',
    ladder: 'Tool',
  },
  {
    id: 'can-ssh-into-a-remote-machine',
    kind: 'atom',
    title: 'can ssh into a remote machine',
    region: 'tool',
    ladder: 'Tool',
  },
  {
    id: 'can-write-a-function',
    kind: 'atom',
    title: 'can write a function',
    region: 'tool',
    ladder: 'Tool',
  },
  {
    id: 'can-read-an-api-reference',
    kind: 'atom',
    title: 'can read an API reference',
    region: 'tool',
    ladder: 'Tool',
  },
  {
    id: 'can-write-a-dockerfile',
    kind: 'atom',
    title: 'can write a Dockerfile',
    region: 'tool',
    ladder: 'Tool',
  },
  {
    id: 'can-read-a-stack-trace',
    kind: 'atom',
    title: 'can read a stack trace',
    region: 'tool',
    ladder: 'Tool',
  },
  {
    id: 'can-set-a-breakpoint',
    kind: 'atom',
    title: 'can set a breakpoint',
    region: 'tool',
    ladder: 'Tool',
  },
];

function edge(
  src: string,
  dst: string,
  kind: EdgeKind,
  role: EdgeRole,
  bindingId: BindingId | null = null,
): CapabilityEdge {
  return { id: `${src}__${dst}__${kind}`, src, dst, kind, role, bindingId };
}

export const EDGES: CapabilityEdge[] = [
  edge('can-decode-a-script', 'can-read-written-text', 'part_of', 'critical'),
  edge('can-read-an-easy-novel', 'can-read-written-text', 'member_of', 'required'),
  edge('can-read-an-easy-novel', 'can-decode-a-script', 'requires', 'required'),
  edge('can-read-a-restaurant-menu', 'can-read-written-text', 'member_of', 'required'),
  edge('can-read-a-restaurant-menu', 'can-order-food', 'suggests', 'required'),
  edge('can-read-a-simple-instruction-manual', 'can-read-written-text', 'member_of', 'required'),
  edge('can-decode-hiragana', 'can-decode-a-script', 'part_of', 'required', 'ja'),
  edge('can-decode-katakana', 'can-decode-a-script', 'part_of', 'required', 'ja'),
  edge('can-introduce-yourself', 'can-hold-a-conversation', 'member_of', 'required'),
  edge('can-ask-for-directions', 'can-hold-a-conversation', 'member_of', 'optional'),
  edge('can-order-food', 'can-hold-a-conversation', 'member_of', 'required'),
  edge('can-make-small-talk', 'can-hold-a-conversation', 'member_of', 'required'),
  edge(
    'can-hold-a-conversation-with-a-doctor',
    'can-hold-a-conversation',
    'member_of',
    'required',
  ),
  edge(
    'can-hold-a-conversation-with-a-doctor',
    'can-introduce-yourself',
    'requires',
    'required',
  ),
  edge('can-commit-changes', 'can-use-version-control', 'member_of', 'required'),
  edge('can-resolve-a-merge-conflict', 'can-use-version-control', 'member_of', 'required'),
  edge('can-resolve-a-merge-conflict', 'can-commit-changes', 'requires', 'required'),
  edge('can-resolve-a-merge-conflict', 'can-rebase-a-branch', 'suggests', 'required'),
  edge('can-rebase-a-branch', 'can-use-version-control', 'member_of', 'optional'),
  edge('can-rebase-a-branch', 'can-commit-changes', 'requires', 'required'),
  edge(
    'can-navigate-the-filesystem-from-a-shell',
    'can-work-in-a-terminal',
    'member_of',
    'required',
  ),
  edge('can-write-a-shell-pipeline', 'can-work-in-a-terminal', 'member_of', 'required'),
  edge(
    'can-write-a-shell-pipeline',
    'can-navigate-the-filesystem-from-a-shell',
    'requires',
    'required',
  ),
  edge('can-ssh-into-a-remote-machine', 'can-work-in-a-terminal', 'member_of', 'optional'),
  edge(
    'can-ssh-into-a-remote-machine',
    'can-navigate-the-filesystem-from-a-shell',
    'requires',
    'required',
  ),
  edge('can-write-a-function', 'can-write-code', 'part_of', 'required'),
  edge('can-read-an-api-reference', 'can-write-code', 'member_of', 'required'),
  edge('can-read-an-api-reference', 'can-write-a-function', 'suggests', 'required'),
  edge('can-write-a-dockerfile', 'can-write-code', 'member_of', 'optional'),
  edge('can-read-a-stack-trace', 'can-debug-a-program', 'member_of', 'critical'),
  edge('can-set-a-breakpoint', 'can-debug-a-program', 'member_of', 'required'),
  edge('can-set-a-breakpoint', 'can-read-a-stack-trace', 'suggests', 'required'),
];

export const CAPABILITY_BY_ID: Record<string, CapabilityNode> = Object.fromEntries(
  CAPABILITIES.map((node) => [node.id, node]),
);

const STRUCTURAL_EDGES = EDGES.filter(
  (item) => item.kind === 'part_of' || item.kind === 'member_of',
);

const PARENT_EDGES: Record<string, CapabilityEdge[]> = {};
const CHILD_EDGES: Record<string, CapabilityEdge[]> = {};

for (const item of STRUCTURAL_EDGES) {
  (PARENT_EDGES[item.src] ??= []).push(item);
  (CHILD_EDGES[item.dst] ??= []).push(item);
}

const languageJa: StateMap = {
  'can-read-written-text': {
    status: 'stale',
    baseStatus: 'partial',
    confirmedAt: '2024-09-18',
  },
  'can-hold-a-conversation': { status: 'partial', confirmedAt: '2026-07-22' },
  'can-decode-a-script': { status: 'solid', confirmedAt: '2026-08-02' },
  'can-read-an-easy-novel': {
    status: 'partial',
    confirmedAt: '2026-03-04',
    descriptor:
      'reads a short chapter book for learners without stopping to look up every word',
  },
  'can-read-a-restaurant-menu': {
    status: 'solid',
    confirmedAt: '2026-06-19',
    descriptor:
      'reads a menu with unfamiliar dishes and picks one after checking the ingredients',
  },
  'can-read-a-simple-instruction-manual': {
    status: 'stale',
    baseStatus: 'partial',
    confirmedAt: '2024-09-18',
    descriptor: 'follows the steps on a package insert with a dictionary within reach',
  },
  'can-decode-hiragana': {
    status: 'solid',
    confirmedAt: '2026-08-02',
    descriptor: 'reads any hiragana word aloud without a chart, slowly but correctly',
  },
  'can-decode-katakana': {
    status: 'solid',
    confirmedAt: '2026-08-02',
    descriptor: 'reads a loanword in katakana aloud and matches it to the English word',
  },
  'can-introduce-yourself': {
    status: 'solid',
    confirmedAt: '2026-05-30',
    descriptor: 'answers follow-up questions about work and hobbies in simple sentences',
  },
  'can-ask-for-directions': { status: 'unassessed' },
  'can-order-food': {
    status: 'solid',
    confirmedAt: '2026-06-19',
    descriptor:
      "changes a dish to remove an ingredient and handles the server's follow-up question",
  },
  'can-make-small-talk': {
    status: 'partial',
    confirmedAt: '2026-04-11',
    descriptor: 'asks and answers a simple question about the weather or the weekend',
  },
  'can-hold-a-conversation-with-a-doctor': { status: 'unassessed' },
  'can-write-a-short-email': { status: 'unassessed' },
  'can-understand-a-weather-forecast': { status: 'unassessed' },
};

const languageRu: StateMap = {
  'can-read-written-text': { status: 'unassessed' },
  'can-hold-a-conversation': { status: 'partial', confirmedAt: '2026-09-14' },
  'can-decode-a-script': {
    status: 'not_applicable',
    note: 'This slice has no Cyrillic script capabilities.',
  },
  'can-read-an-easy-novel': { status: 'unassessed' },
  'can-read-a-restaurant-menu': { status: 'unassessed' },
  'can-read-a-simple-instruction-manual': { status: 'unassessed' },
  'can-decode-hiragana': {
    status: 'not_applicable',
    note: 'Hiragana belongs to the Japanese context.',
  },
  'can-decode-katakana': {
    status: 'not_applicable',
    note: 'Katakana belongs to the Japanese context.',
  },
  'can-introduce-yourself': {
    status: 'solid',
    confirmedAt: '2026-09-14',
    descriptor: 'answers follow-up questions about work and hobbies in simple sentences',
  },
  'can-ask-for-directions': {
    status: 'solid',
    confirmedAt: '2026-09-14',
    descriptor: 'follows a multi-step answer and repeats the route back to confirm it',
  },
  'can-order-food': {
    status: 'partial',
    confirmedAt: '2026-09-14',
    descriptor: 'orders a dish from the menu and answers a question about drinks',
  },
  'can-make-small-talk': { status: 'unassessed' },
  'can-hold-a-conversation-with-a-doctor': { status: 'unassessed' },
  'can-write-a-short-email': {
    status: 'partial',
    confirmedAt: '2026-08-28',
    descriptor: 'writes a short message with a greeting, one request, and a closing',
  },
  'can-understand-a-weather-forecast': {
    status: 'stale',
    baseStatus: 'solid',
    confirmedAt: '2025-01-20',
    descriptor: 'follows a forecast with a change mid-week and understands the reason given',
  },
};

const languageGlobal: StateMap = Object.fromEntries(
  CAPABILITIES.filter((node) => node.region === 'language').map((node) => [
    node.id,
    { status: 'unassessed' } satisfies NodeState,
  ]),
);

const languageGuitar: StateMap = Object.fromEntries(
  CAPABILITIES.filter((node) => node.region === 'language').map((node) => [
    node.id,
    {
      status: 'not_applicable',
      note: 'Language capabilities are not part of the guitar context.',
    } satisfies NodeState,
  ]),
);

const toolStates: StateMap = {
  'can-use-version-control': { status: 'solid', confirmedAt: '2026-08-12' },
  'can-work-in-a-terminal': {
    status: 'stale',
    baseStatus: 'solid',
    confirmedAt: '2024-12-14',
  },
  'can-write-code': { status: 'solid', confirmedAt: '2026-09-02' },
  'can-debug-a-program': { status: 'blocked', confirmedAt: '2026-09-02' },
  'can-commit-changes': {
    status: 'solid',
    confirmedAt: '2026-08-12',
    descriptor:
      'splits work into commits that each build and pass tests, and rewrites a message before sharing it',
  },
  'can-resolve-a-merge-conflict': {
    status: 'solid',
    confirmedAt: '2026-07-08',
    descriptor:
      'resolves a conflict across several files and confirms the result by running the affected tests',
  },
  'can-rebase-a-branch': { status: 'unassessed' },
  'can-navigate-the-filesystem-from-a-shell': {
    status: 'solid',
    confirmedAt: '2026-06-21',
    descriptor: 'finds a file by name or content across a deep directory tree and acts on the result',
  },
  'can-write-a-shell-pipeline': {
    status: 'stale',
    baseStatus: 'solid',
    confirmedAt: '2024-12-14',
    descriptor: 'builds a pipeline that handles a failure partway through and reports it clearly',
  },
  'can-ssh-into-a-remote-machine': { status: 'unassessed' },
  'can-write-a-function': {
    status: 'solid',
    confirmedAt: '2026-09-02',
    descriptor:
      'gives the function a clear name, handles empty or invalid input, and removes repeated blocks',
  },
  'can-read-an-api-reference': {
    status: 'solid',
    confirmedAt: '2026-08-19',
    descriptor: 'reads the error semantics of an endpoint and handles the failure it documents',
  },
  'can-write-a-dockerfile': {
    status: 'partial',
    confirmedAt: '2026-05-02',
    descriptor: 'writes a Dockerfile that builds and runs a small service from a clean checkout',
  },
  'can-read-a-stack-trace': { status: 'unassessed' },
  'can-set-a-breakpoint': {
    status: 'solid',
    confirmedAt: '2026-08-19',
    descriptor: 'uses a conditional breakpoint to stop only when a specific value appears',
  },
};

export const STATES: Record<BindingId, StateMap> = {
  global: { ...languageGlobal, ...toolStates },
  ja: { ...languageJa, ...toolStates },
  ru: { ...languageRu, ...toolStates },
  guitar: { ...languageGuitar, ...toolStates },
};

export function resolveStates(binding: BindingId, overrides: OverridesByBinding): StateMap {
  const base = STATES[binding];
  const bindingOverrides = overrides[binding];
  if (!bindingOverrides) return base;
  const merged: StateMap = { ...base };
  for (const [id, patch] of Object.entries(bindingOverrides)) {
    merged[id] = { ...base[id], ...patch };
  }
  return merged;
}

export function getParents(nodeId: string): CapabilityEdge[] {
  return PARENT_EDGES[nodeId] ?? [];
}

export function getChildren(nodeId: string): CapabilityEdge[] {
  return CHILD_EDGES[nodeId] ?? [];
}

export function getRegionNodes(regionId: RegionId): CapabilityNode[] {
  return CAPABILITIES.filter((node) => node.region === regionId);
}

export function getTopLevelNodes(regionId: RegionId): CapabilityNode[] {
  return getRegionNodes(regionId).filter((node) => getParents(node.id).length === 0);
}

export function getDescendantIds(groupId: string): Set<string> {
  const seen = new Set<string>();
  const stack = [...getChildren(groupId)];
  while (stack.length > 0) {
    const item = stack.pop();
    if (!item || seen.has(item.src)) continue;
    seen.add(item.src);
    stack.push(...getChildren(item.src));
  }
  return seen;
}

export function getAncestorIds(nodeId: string): string[] {
  const seen = new Set<string>();
  const stack = [...getParents(nodeId)];
  while (stack.length > 0) {
    const item = stack.pop();
    if (!item || seen.has(item.dst)) continue;
    seen.add(item.dst);
    stack.push(...getParents(item.dst));
  }
  return [...seen];
}

export function isAssessed(status: NodeStatus): boolean {
  return status !== 'unassessed' && status !== 'not_applicable';
}

export function getGaps(groupId: string, states: StateMap): Gap[] {
  const roleOrder: Record<EdgeRole, number> = {
    critical: 0,
    required: 1,
    optional: 2,
    alternative: 3,
  };
  return getChildren(groupId)
    .filter((item) => states[item.src]?.status === 'unassessed')
    .sort((a, b) => roleOrder[a.role] - roleOrder[b.role])
    .map((item) => ({ edge: item, node: CAPABILITY_BY_ID[item.src] }));
}

export function getStaleChildren(groupId: string, states: StateMap): CapabilityNode[] {
  return getChildren(groupId)
    .filter(
      (item) =>
        (item.role === 'required' || item.role === 'critical') &&
        states[item.src]?.status === 'stale',
    )
    .map((item) => CAPABILITY_BY_ID[item.src]);
}

export function getStatusCounts(states: StateMap): Record<NodeStatus, number> {
  const counts: Record<NodeStatus, number> = {
    solid: 0,
    partial: 0,
    blocked: 0,
    unassessed: 0,
    stale: 0,
    not_applicable: 0,
  };
  for (const node of CAPABILITIES) {
    const status = states[node.id]?.status ?? 'unassessed';
    counts[status] += 1;
  }
  return counts;
}

export function formatConfirmed(iso: string | undefined): string | null {
  if (!iso) return null;
  const date = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}
