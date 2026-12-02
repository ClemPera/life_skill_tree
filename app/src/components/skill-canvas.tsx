'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
} from 'react';
import { layoutTree, type LayoutNode } from '@/lib/canvas-layout';
import type { NodeState, SkillTree, TreeNode } from '@/lib/skill-graph';
import { usePrefersReducedMotion } from '@/lib/use-prefers-reduced-motion';
import { BranchToggle, CanvasNode } from './canvas-node';
import { CanvasControls } from './canvas-controls';
import { STATUS_LABELS } from './status';
import { buildParentMap, pathKeys } from './tree-utils';

const MIN_SCALE = 0.18;
const MAX_SCALE = 3;

interface Camera {
  x: number;
  y: number;
  k: number;
}

export interface FocusRequest {
  key: string;
  nonce: number;
}

interface SkillCanvasProps {
  tree: SkillTree;
  states: Record<string, NodeState>;
  selectedKey: string | null;
  searchHits: Set<string>;
  focusRequest: FocusRequest | null;
  onSelect: (key: string) => void;
  onToggleBranch: (branchId: string, expanded: boolean) => void;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function polar(radius: number, angle: number): string {
  return `${(Math.cos(angle) * radius).toFixed(2)} ${(Math.sin(angle) * radius).toFixed(2)}`;
}

function sectorPath(inner: number, outer: number, start: number, end: number): string {
  const large = end - start > Math.PI ? 1 : 0;
  return [
    `M ${polar(inner, start)}`,
    `L ${polar(outer, start)}`,
    `A ${outer} ${outer} 0 ${large} 1 ${polar(outer, end)}`,
    `L ${polar(inner, end)}`,
    `A ${inner} ${inner} 0 ${large} 0 ${polar(inner, start)}`,
    'Z',
  ].join(' ');
}

function kindWord(kind: TreeNode['kind']): string {
  if (kind === 'atom') return 'Capability';
  if (kind === 'group') return 'Group';
  if (kind === 'branch') return 'Branch';
  if (kind === 'domain') return 'Domain';
  return 'Center';
}

export function SkillCanvas({
  tree,
  states,
  selectedKey,
  searchHits,
  focusRequest,
  onSelect,
  onToggleBranch,
}: SkillCanvasProps) {
  const reduceMotion = usePrefersReducedMotion();
  const layout = useMemo(
    () =>
      layoutTree(tree, {
        ringGap: 148,
        centerRadius: 66,
        sectorGap: 0.024,
        domainGap: 0.08,
      }),
    [tree],
  );
  const parents = useMemo(() => buildParentMap(tree), [tree]);
  const selectedPath = useMemo(
    () => new Set(selectedKey ? pathKeys(parents, selectedKey) : []),
    [parents, selectedKey],
  );

  const [camera, setCamera] = useState<Camera>({ x: 0, y: 0, k: 1 });
  const [animating, setAnimating] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [hovered, setHovered] = useState<string | null>(null);
  const [activeKey, setActiveKey] = useState('you');
  const [viewportWidth, setViewportWidth] = useState(0);
  const compact = viewportWidth > 0 && viewportWidth < 640;

  const viewportRef = useRef<HTMLDivElement>(null);
  const cameraRef = useRef(camera);
  cameraRef.current = camera;
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const nodeRefs = useRef(new Map<string, SVGGElement>());
  const animationTimer = useRef<number | null>(null);
  const userAdjusted = useRef(false);
  const initialFit = useRef(false);
  const lastFocusNonce = useRef<number | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    scale: number;
  } | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinchRef = useRef<{
    startDistance: number;
    startCamera: Camera;
    anchorX: number;
    anchorY: number;
  } | null>(null);

  const stopAnimation = useCallback(() => {
    if (animationTimer.current !== null) {
      window.clearTimeout(animationTimer.current);
      animationTimer.current = null;
    }
    setAnimating(false);
  }, []);

  const moveCamera = useCallback(
    (next: Camera, animate: boolean) => {
      stopAnimation();
      setCamera(next);
      if (animate && !reduceMotion) {
        setAnimating(true);
        animationTimer.current = window.setTimeout(() => {
          animationTimer.current = null;
          setAnimating(false);
        }, 460);
      }
    },
    [reduceMotion, stopAnimation],
  );

  const fit = useCallback(
    (animate: boolean) => {
      const viewport = viewportRef.current;
      const current = layoutRef.current;
      if (!viewport) return;
      const width = viewport.clientWidth;
      const height = viewport.clientHeight;
      if (width === 0 || height === 0) return;
      const { minX, minY, width: worldWidth, height: worldHeight } = current.bounds;
      const pad = width < 640 ? 64 : 120;
      const scale = clamp(
        Math.min(
          (width - pad * 2) / Math.max(worldWidth, 1),
          (height - pad * 2) / Math.max(worldHeight, 1),
        ),
        MIN_SCALE,
        MAX_SCALE,
      );
      const cx = minX + worldWidth / 2;
      const cy = minY + worldHeight / 2;
      moveCamera(
        { x: width / 2 - cx * scale, y: height / 2 - cy * scale, k: scale },
        animate,
      );
    },
    [moveCamera],
  );

  const reset = useCallback(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    userAdjusted.current = true;
    moveCamera(
      { x: viewport.clientWidth / 2, y: viewport.clientHeight / 2, k: 1 },
      true,
    );
  }, [moveCamera]);

  const zoomAt = useCallback(
    (clientX: number, clientY: number, factor: number) => {
      const viewport = viewportRef.current;
      if (!viewport) return;
      const rect = viewport.getBoundingClientRect();
      const cx = clientX - rect.left;
      const cy = clientY - rect.top;
      userAdjusted.current = true;
      stopAnimation();
      setCamera((previous) => {
        const nextScale = clamp(previous.k * factor, MIN_SCALE, MAX_SCALE);
        const ratio = nextScale / previous.k;
        return {
          x: cx - (cx - previous.x) * ratio,
          y: cy - (cy - previous.y) * ratio,
          k: nextScale,
        };
      });
    },
    [stopAnimation],
  );

  const zoomFromCenter = useCallback(
    (factor: number) => {
      const viewport = viewportRef.current;
      if (!viewport) return;
      const rect = viewport.getBoundingClientRect();
      zoomAt(rect.left + rect.width / 2, rect.top + rect.height / 2, factor);
    },
    [zoomAt],
  );

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const observer = new ResizeObserver(() => {
      setViewportWidth(viewport.clientWidth);
      if (!userAdjusted.current || !initialFit.current) {
        initialFit.current = true;
        fit(false);
      }
    });
    observer.observe(viewport);
    setViewportWidth(viewport.clientWidth);
    initialFit.current = true;
    fit(false);
    return () => observer.disconnect();
  }, [fit]);

  useEffect(() => {
    if (!userAdjusted.current) fit(false);
  }, [layout, fit]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? viewport.clientHeight : 1;
      const factor = Math.exp(-event.deltaY * unit * 0.0019);
      zoomAt(event.clientX, event.clientY, factor);
    };
    viewport.addEventListener('wheel', onWheel, { passive: false });
    return () => viewport.removeEventListener('wheel', onWheel);
  }, [zoomAt]);

  useEffect(() => {
    if (!tree.byKey[activeKey]) setActiveKey('you');
    if (hovered && !tree.byKey[hovered]) setHovered(null);
  }, [tree, activeKey, hovered]);

  useEffect(() => {
    if (!focusRequest) return;
    if (lastFocusNonce.current === focusRequest.nonce) return;
    const entry = layout.byKey[focusRequest.key];
    const viewport = viewportRef.current;
    if (!entry || !viewport) return;
    lastFocusNonce.current = focusRequest.nonce;
    userAdjusted.current = true;
    const scale = Math.max(cameraRef.current.k, 0.8);
    moveCamera(
      {
        x: viewport.clientWidth / 2 - entry.x * scale,
        y: viewport.clientHeight / 2 - entry.y * scale,
        k: scale,
      },
      true,
    );
    setActiveKey(focusRequest.key);
    window.requestAnimationFrame(() => nodeRefs.current.get(focusRequest.key)?.focus());
  }, [focusRequest, layout, moveCamera]);

  useEffect(() => {
    return () => {
      if (animationTimer.current !== null) window.clearTimeout(animationTimer.current);
    };
  }, []);

  const registerRef = useCallback((key: string, element: SVGGElement | null) => {
    if (element) nodeRefs.current.set(key, element);
    else nodeRefs.current.delete(key);
  }, []);

  const focusNode = useCallback((key: string) => {
    setActiveKey(key);
    window.requestAnimationFrame(() => nodeRefs.current.get(key)?.focus());
  }, []);

  const onNodeKeyDown = useCallback(
    (event: ReactKeyboardEvent<SVGGElement>, key: string) => {
      const node = tree.byKey[key];
      if (!node) return;
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        const child = node.children[0];
        if (child) focusNode(child.key);
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        const parent = parents.get(key);
        if (parent) focusNode(parent);
      } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        const index = layout.nodes.findIndex((entry) => entry.key === key);
        const next = layout.nodes[index + (event.key === 'ArrowDown' ? 1 : -1)];
        if (next) focusNode(next.key);
      } else if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        onSelect(key);
      } else if (event.key === 'e' || event.key === 'E') {
        if (node.kind === 'branch' && node.branch) {
          event.preventDefault();
          const expanded = !node.collapsed;
          onToggleBranch(node.branch.id, !expanded);
        }
      }
    },
    [tree, parents, layout, focusNode, onSelect, onToggleBranch],
  );

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const target = event.target as Element | null;
    const interactive = Boolean(
      target?.closest('[data-canvas-interactive], [data-canvas-control]'),
    );
    const viewport = viewportRef.current;
    if (!viewport) return;

    if (event.pointerType !== 'mouse') {
      pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pointers.current.size >= 2) {
        const [first, second] = [...pointers.current.values()];
        const rect = viewport.getBoundingClientRect();
        stopAnimation();
        userAdjusted.current = true;
        pinchRef.current = {
          startDistance: Math.max(
            Math.hypot(first.x - second.x, first.y - second.y),
            1,
          ),
          startCamera: cameraRef.current,
          anchorX: (first.x + second.x) / 2 - rect.left,
          anchorY: (first.y + second.y) / 2 - rect.top,
        };
        dragRef.current = null;
        setDragging(false);
        return;
      }
    }

    if (interactive) return;
    stopAnimation();
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: cameraRef.current.x,
      originY: cameraRef.current.y,
      scale: cameraRef.current.k,
    };
    if (event.pointerType !== 'touch') viewport.setPointerCapture(event.pointerId);
    setDragging(true);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (pointers.current.has(event.pointerId)) {
      pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    }

    const pinch = pinchRef.current;
    if (pinch && pointers.current.size >= 2) {
      const [first, second] = [...pointers.current.values()];
      const distance = Math.hypot(first.x - second.x, first.y - second.y);
      const nextScale = clamp(
        pinch.startCamera.k * (distance / pinch.startDistance),
        MIN_SCALE,
        MAX_SCALE,
      );
      const ratio = nextScale / pinch.startCamera.k;
      userAdjusted.current = true;
      setCamera({
        x: pinch.anchorX - (pinch.anchorX - pinch.startCamera.x) * ratio,
        y: pinch.anchorY - (pinch.anchorY - pinch.startCamera.y) * ratio,
        k: nextScale,
      });
      return;
    }

    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    userAdjusted.current = true;
    setCamera({
      x: drag.originX + event.clientX - drag.startX,
      y: drag.originY + event.clientY - drag.startY,
      k: drag.scale,
    });
  };

  const endDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    pointers.current.delete(event.pointerId);
    if (pointers.current.size < 2) pinchRef.current = null;

    const viewport = viewportRef.current;
    if (viewport?.hasPointerCapture(event.pointerId)) {
      viewport.releasePointerCapture(event.pointerId);
    }

    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    setDragging(false);
  };

  const wedges = useMemo(() => {
    const inner = 82;
    return tree.domains.flatMap((node) => {
      const domain = node.domainId ? tree.domainsById[node.domainId] : null;
      if (!domain) return [];
      const entry = layout.byKey[node.key];
      if (!entry) return [];
      let outer = entry.radius + 100;
      for (const layer of layout.nodes) {
        if (layer.node.domainId === domain.id) outer = Math.max(outer, layer.radius + 34);
      }
      return [
        {
          id: domain.id,
          path: sectorPath(inner, outer, entry.angle - entry.span / 2, entry.angle + entry.span / 2),
          wash: domain.wash,
          ink: domain.ink,
        },
      ];
    });
  }, [layout, tree.domains, tree.domainsById]);

  const hoveredEntry: LayoutNode | null = hovered ? layout.byKey[hovered] ?? null : null;
  const hoveredNode: TreeNode | null = hovered ? tree.byKey[hovered] ?? null : null;
  const hoveredStatus = hovered && hoveredNode?.stateKey
    ? states[hoveredNode.stateKey]?.status ?? 'unassessed'
    : null;

  const shouldLabel = (entry: LayoutNode): boolean => {
    const node = entry.node;
    if (node.kind === 'you' || node.kind === 'domain') return true;
    if (selectedKey === node.key || hovered === node.key || searchHits.has(node.key)) return true;
    if (compact) return false;
    if (node.kind === 'branch') return true;
    const arc = entry.span * entry.radius * camera.k;
    if (node.kind === 'group') return camera.k >= 0.5 || arc > 32;
    return camera.k >= 0.82 && arc > 52;
  };

  return (
    <div
      ref={viewportRef}
      className={`canvas-viewport ${dragging ? 'is-dragging' : ''}`}
      role="group"
      aria-label="Radial skill map. Drag to pan, scroll to zoom. Tab into the map, then use arrow keys to move between nodes. Press E on a branch to expand or collapse it."
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onLostPointerCapture={endDrag}
    >
      <div className="canvas-vignette" aria-hidden="true" />
      <svg className="canvas-svg" role="group" aria-label="Skill map nodes">
        <g
          className={`canvas-world ${animating && !reduceMotion ? 'is-animating' : ''}`}
          style={{
            transform: `translate(${camera.x}px, ${camera.y}px) scale(${camera.k})`,
            transformOrigin: '0 0',
          }}
        >
          <g className="canvas-wedges">
            {wedges.map((wedge) => (
              <path
                key={wedge.id}
                d={wedge.path}
                fill={wedge.wash}
                stroke={wedge.ink}
                className="domain-wedge"
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </g>

          <g className="canvas-edges">
            {layout.edges.map((edge) => {
              const from = layout.byKey[edge.from];
              const to = layout.byKey[edge.to];
              if (!from || !to) return null;
              const active = selectedPath.has(edge.from) && selectedPath.has(edge.to);
              const domain = to.node.domainId ? tree.domainsById[to.node.domainId] : null;
              return (
                <line
                  key={`${edge.from}→${edge.to}`}
                  x1={from.x}
                  y1={from.y}
                  x2={to.x}
                  y2={to.y}
                  className={`map-edge ${active ? 'is-active' : ''} ${
                    selectedKey && !active ? 'is-dim' : ''
                  }`}
                  style={{ stroke: domain?.ink ?? 'var(--line-strong)' }}
                  vectorEffect="non-scaling-stroke"
                />
              );
            })}
          </g>

          {layout.nodes.map((entry) => {
            const node = entry.node;
            const domain = node.domainId ? tree.domainsById[node.domainId] ?? null : null;
            const state = node.stateKey ? states[node.stateKey] : undefined;
            return (
              <CanvasNode
                key={node.key}
                entry={entry}
                domain={domain}
                state={state}
                selected={selectedKey === node.key}
                hovered={hovered === node.key}
                searchHit={searchHits.has(node.key)}
                showLabel={shouldLabel(entry)}
                zoom={camera.k}
                focused={activeKey === node.key}
                expanded={!node.collapsed}
                registerRef={registerRef}
                onSelect={() => onSelect(node.key)}
                onHover={setHovered}
                onFocusKey={setActiveKey}
                onKeyDown={onNodeKeyDown}
              />
            );
          })}

          {layout.nodes.map((entry) => {
            const node = entry.node;
            if (node.kind !== 'branch' || !node.branch) return null;
            const hasBody = node.children.length > 0 || (node.hiddenCount ?? 0) > 0;
            if (!hasBody) return null;
            const expanded = !node.collapsed;
            return (
              <BranchToggle
                key={`toggle:${node.key}`}
                entry={entry}
                zoom={camera.k}
                expanded={expanded}
                hiddenCount={node.hiddenCount}
                onToggle={() => onToggleBranch(node.branch!.id, !expanded)}
              />
            );
          })}
        </g>
      </svg>

      {hoveredEntry && hoveredNode && (
        <div
          className="node-tooltip"
          style={{
            left: camera.x + hoveredEntry.x * camera.k,
            top: camera.y + hoveredEntry.y * camera.k,
          }}
          aria-hidden="true"
        >
          <span className="node-tooltip-kind">{kindWord(hoveredNode.kind)}</span>
          <span className="node-tooltip-label">{hoveredNode.label}</span>
          {hoveredStatus ? (
            <span className={`node-tooltip-status status-${hoveredStatus}`}>
              <span className="status-dot" />
              {STATUS_LABELS[hoveredStatus]}
            </span>
          ) : null}
          {hoveredNode.kind === 'branch' && hoveredNode.hiddenCount ? (
            <span className="node-tooltip-meta">{hoveredNode.hiddenCount} hidden</span>
          ) : null}
        </div>
      )}

      <CanvasControls
        zoom={camera.k}
        onZoomIn={() => zoomFromCenter(1.2)}
        onZoomOut={() => zoomFromCenter(1 / 1.2)}
        onFit={() => {
          userAdjusted.current = true;
          fit(true);
        }}
        onReset={reset}
      />

      <p className="canvas-hint" aria-hidden="true">
        Drag to pan · scroll to zoom · <kbd>E</kbd> expands a branch
      </p>
    </div>
  );
}
