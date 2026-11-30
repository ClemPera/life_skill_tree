import ELK from 'elkjs/lib/elk.bundled.js';
import type { ELK as ElkInstance, ElkExtendedEdge, ElkNode } from 'elkjs/lib/elk-api';
import type { CanvasEdge, CapabilityNode, EdgeKind } from './skill-graph';

export const NODE_WIDTH = 232;
export const NODE_HEIGHT = 80;
export const GROUP_WIDTH = 244;
export const GROUP_HEIGHT = 86;

const BAND_PADDING = 16;
const BAND_HEADER = 42;
const REGION_GAP = 52;
const LAYOUT_TIMEOUT_MS = 2200;
const COMPOSITION_KINDS = new Set<EdgeKind>(['part_of', 'member_of']);

export interface PositionedNode {
  node: CapabilityNode;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface RegionBand {
  region: string;
  x: number;
  y: number;
  width: number;
  height: number;
  nodeIds: string[];
}

export interface CanvasLayout {
  nodes: Record<string, PositionedNode>;
  bands: RegionBand[];
  width: number;
  height: number;
}

export interface CanvasLayoutInput {
  nodes: CapabilityNode[];
  edges: CanvasEdge[];
  regionOrder: string[];
}

interface RegionLayout {
  region: string;
  nodes: PositionedNode[];
  width: number;
  height: number;
}

let elkInstance: ElkInstance | null = null;

function getElk(): ElkInstance {
  if (!elkInstance) elkInstance = new ELK();
  return elkInstance;
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('ELK layout timed out')), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

function nodeSize(node: CapabilityNode): { width: number; height: number } {
  return node.kind === 'group'
    ? { width: GROUP_WIDTH, height: GROUP_HEIGHT }
    : { width: NODE_WIDTH, height: NODE_HEIGHT };
}

async function layoutRegion(
  region: string,
  nodes: CapabilityNode[],
  edges: CanvasEdge[],
): Promise<RegionLayout> {
  if (nodes.length === 0) return { region, nodes: [], width: 0, height: 0 };

  const ids = new Set(nodes.map((node) => node.id));
  const rootId = `__root_${region}`;
  const children: ElkNode[] = nodes.map((node) => {
    const size = nodeSize(node);
    return { id: node.id, width: size.width, height: size.height };
  });
  children.push({ id: rootId, width: 1, height: 1 });

  const layoutEdges: ElkExtendedEdge[] = [];
  const hasParent = new Set<string>();
  for (const edge of edges) {
    if (!ids.has(edge.src) || !ids.has(edge.dst)) continue;
    hasParent.add(edge.src);
    layoutEdges.push({
      id: `__layout_${edge.id}`,
      sources: [edge.dst],
      targets: [edge.src],
    });
  }

  for (const node of nodes) {
    if (hasParent.has(node.id)) continue;
    layoutEdges.push({
      id: `__root_edge_${region}_${node.id}`,
      sources: [rootId],
      targets: [node.id],
    });
  }

  const graph: ElkNode = {
    id: `__graph_${region}`,
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': 'RIGHT',
      'elk.padding': '[top=0,left=0,bottom=0,right=0]',
      'elk.spacing.nodeNode': '10',
      'elk.layered.spacing.nodeNodeBetweenLayers': '52',
      'elk.layered.spacing.edgeNodeBetweenLayers': '14',
      'elk.layered.nodePlacement.strategy': 'BRANDES_KOEPF',
      'elk.layered.crossingMinimization.strategy': 'LAYER_SWEEP',
      'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
      'elk.edgeRouting': 'SPLINES',
      'elk.separateConnectedComponents': 'false',
    },
    children,
    edges: layoutEdges,
  };

  const result = await withTimeout(getElk().layout(graph), LAYOUT_TIMEOUT_MS);
  const resultChildren = result.children ?? [];

  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = 0;
  let maxY = 0;

  for (const child of resultChildren) {
    if (child.id === rootId) continue;
    const x = child.x ?? 0;
    const y = child.y ?? 0;
    const width = child.width ?? NODE_WIDTH;
    const height = child.height ?? NODE_HEIGHT;
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x + width);
    maxY = Math.max(maxY, y + height);
  }

  if (!Number.isFinite(minX) || !Number.isFinite(minY)) {
    return { region, nodes: [], width: 0, height: 0 };
  }

  const byId = new Map(nodes.map((node) => [node.id, node]));
  const positioned: PositionedNode[] = [];
  for (const child of resultChildren) {
    if (child.id === rootId) continue;
    const node = byId.get(child.id);
    if (!node) continue;
    positioned.push({
      node,
      x: (child.x ?? 0) - minX,
      y: (child.y ?? 0) - minY,
      width: child.width ?? NODE_WIDTH,
      height: child.height ?? NODE_HEIGHT,
    });
  }

  return { region, nodes: positioned, width: maxX - minX, height: maxY - minY };
}

function fallbackLayout(input: CanvasLayoutInput): CanvasLayout {
  const nodes: Record<string, PositionedNode> = {};
  const bands: RegionBand[] = [];
  let cursorX = 0;

  for (const region of input.regionOrder) {
    const regionNodes = input.nodes.filter((node) => node.region === region);
    if (regionNodes.length === 0) continue;
    const columns = 3;
    let maxX = 0;
    let maxY = 0;
    const placed: PositionedNode[] = [];
    regionNodes.forEach((node, index) => {
      const size = nodeSize(node);
      const column = index % columns;
      const row = Math.floor(index / columns);
      const x = column * (NODE_WIDTH + 32);
      const y = row * (NODE_HEIGHT + 24);
      placed.push({ node, x, y, width: size.width, height: size.height });
      maxX = Math.max(maxX, x + size.width);
      maxY = Math.max(maxY, y + size.height);
    });
    const bandX = cursorX;
    for (const item of placed) {
      nodes[item.node.id] = {
        ...item,
        x: bandX + BAND_PADDING + item.x,
        y: BAND_HEADER + item.y,
      };
    }
    const bandWidth = maxX + BAND_PADDING * 2;
    bands.push({
      region,
      x: bandX,
      y: 0,
      width: bandWidth,
      height: BAND_HEADER + maxY + BAND_PADDING,
      nodeIds: regionNodes.map((node) => node.id),
    });
    cursorX += bandWidth + REGION_GAP;
  }

  return {
    nodes,
    bands,
    width: Math.max(0, cursorX - REGION_GAP),
    height: Math.max(0, ...bands.map((band) => band.height)),
  };
}

export async function computeCanvasLayout(input: CanvasLayoutInput): Promise<CanvasLayout> {
  try {
    const structuralEdges = input.edges.filter((edge) =>
      COMPOSITION_KINDS.has(edge.kind),
    );
    const regionLayouts = await Promise.all(
      input.regionOrder.map((region) =>
        layoutRegion(
          region,
          input.nodes.filter((node) => node.region === region),
          structuralEdges,
        ),
      ),
    );

    const nodes: Record<string, PositionedNode> = {};
    const bands: RegionBand[] = [];
    let cursorX = 0;

    for (const layout of regionLayouts) {
      if (layout.nodes.length === 0) continue;
      const bandX = cursorX;
      for (const item of layout.nodes) {
        nodes[item.node.id] = {
          ...item,
          x: bandX + BAND_PADDING + item.x,
          y: BAND_HEADER + item.y,
        };
      }
      const bandWidth = layout.width + BAND_PADDING * 2;
      bands.push({
        region: layout.region,
        x: bandX,
        y: 0,
        width: bandWidth,
        height: BAND_HEADER + layout.height + BAND_PADDING,
        nodeIds: layout.nodes.map((item) => item.node.id),
      });
      cursorX += bandWidth + REGION_GAP;
    }

    const result: CanvasLayout = {
      nodes,
      bands,
      width: Math.max(0, cursorX - REGION_GAP),
      height: Math.max(0, ...bands.map((band) => band.height)),
    };

    if (input.nodes.length > 0 && Object.keys(nodes).length === 0) {
      return fallbackLayout(input);
    }

    return result;
  } catch {
    return fallbackLayout(input);
  }
}
