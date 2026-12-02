import type { SkillTree, TreeNode } from './skill-graph';

export interface LayoutNode {
  key: string;
  node: TreeNode;
  depth: number;
  /** Mid-angle of the node's sector, radians, 0 = east, clockwise. */
  angle: number;
  /** Angular width of the node's sector, radians. */
  span: number;
  radius: number;
  x: number;
  y: number;
  parentKey: string | null;
}

export interface LayoutEdge {
  from: string;
  to: string;
}

export interface Layout {
  nodes: LayoutNode[];
  byKey: Record<string, LayoutNode>;
  edges: LayoutEdge[];
  bounds: { minX: number; minY: number; maxX: number; maxY: number; width: number; height: number };
}

export interface LayoutOptions {
  ringGap?: number;
  centerRadius?: number;
  /** Gap between sibling sectors, radians. */
  sectorGap?: number;
  /** Share of the circle left empty between domain sectors, radians. */
  domainGap?: number;
}

const TAU = Math.PI * 2;

function leafWeight(node: TreeNode): number {
  if (node.children.length === 0) return 1;
  return node.children.reduce((total, child) => total + leafWeight(child), 0);
}

/**
 * Deterministic center-out layout: domains own equal sectors, and each subtree
 * subdivides its parent's sector by leaf count. Radius is depth, so rings stay
 * stable when a branch expands.
 */
export function layoutTree(tree: SkillTree, options: LayoutOptions = {}): Layout {
  const ringGap = options.ringGap ?? 150;
  const centerRadius = options.centerRadius ?? 64;
  const sectorGap = options.sectorGap ?? 0.02;
  const domainGap = options.domainGap ?? 0.05;

  const nodes: LayoutNode[] = [];
  const byKey: Record<string, LayoutNode> = {};
  const edges: LayoutEdge[] = [];

  const radiusFor = (depth: number) => (depth === 0 ? 0 : centerRadius + depth * ringGap);
  const place = (
    node: TreeNode,
    start: number,
    span: number,
    depth: number,
    parentKey: string | null,
  ): LayoutNode => {
    const angle = start + span / 2;
    const radius = radiusFor(depth);
    const layoutNode: LayoutNode = {
      key: node.key,
      node,
      depth,
      angle,
      span,
      radius,
      x: Math.cos(angle) * radius,
      y: Math.sin(angle) * radius,
      parentKey,
    };
    nodes.push(layoutNode);
    byKey[node.key] = layoutNode;
    if (parentKey) edges.push({ from: parentKey, to: node.key });
    return layoutNode;
  };

  const root = place(tree.you, 0, TAU, 0, null);

  const domainCount = tree.domains.length;
  if (domainCount === 0) return finish(nodes, byKey, edges, root);

  const available = TAU - domainGap * domainCount;
  const domainSpan = available / domainCount;

  tree.domains.forEach((domain, index) => {
    const start = -Math.PI / 2 + index * (domainSpan + domainGap);
    placeDomain(domain, start, domainSpan, 1, root.key);
  });

  function placeDomain(
    domain: TreeNode,
    start: number,
    span: number,
    depth: number,
    parentKey: string,
  ): void {
    const domainNode = place(domain, start, span, depth, parentKey);
    if (domain.children.length === 0) return;
    const inner = span - sectorGap * 2;
    const weight = domain.children.reduce((total, child) => total + leafWeight(child), 0);
    let cursor = start + sectorGap;
    for (const child of domain.children) {
      const childSpan = (leafWeight(child) / weight) * inner;
      placeSubtree(child, cursor, childSpan, depth + 1, domainNode.key);
      cursor += childSpan;
    }
  }

  function placeSubtree(
    node: TreeNode,
    start: number,
    span: number,
    depth: number,
    parentKey: string,
  ): void {
    const placed = place(node, start, span, depth, parentKey);
    if (node.children.length === 0) return;
    const gap = Math.min(sectorGap, span / (node.children.length * 4));
    const inner = span - gap * 2;
    const weight = node.children.reduce((total, child) => total + leafWeight(child), 0);
    let cursor = start + gap;
    for (const child of node.children) {
      const childSpan = (leafWeight(child) / weight) * inner;
      placeSubtree(child, cursor, childSpan, depth + 1, placed.key);
      cursor += childSpan;
    }
  }

  return finish(nodes, byKey, edges, root);
}

function finish(
  nodes: LayoutNode[],
  byKey: Record<string, LayoutNode>,
  edges: LayoutEdge[],
  root: LayoutNode,
): Layout {
  let minX = root.x;
  let minY = root.y;
  let maxX = root.x;
  let maxY = root.y;
  for (const node of nodes) {
    minX = Math.min(minX, node.x);
    minY = Math.min(minY, node.y);
    maxX = Math.max(maxX, node.x);
    maxY = Math.max(maxY, node.y);
  }
  return {
    nodes,
    byKey,
    edges,
    bounds: { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY },
  };
}
