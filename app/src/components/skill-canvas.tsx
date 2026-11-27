'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  CSSProperties,
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
} from 'react';
import {
  computeCanvasLayout,
  type CanvasLayout,
  type PositionedNode,
} from '@/lib/canvas-layout';
import {
  BINDINGS,
  CAPABILITIES,
  CAPABILITY_BY_ID,
  EDGES,
  REGIONS,
  STATES,
  getAncestorIds,
  getChildren,
  getDescendantIds,
  getGaps,
  isAssessed,
  resolveStates,
  todayIso,
  type BindingId,
  type EdgeKind,
  type NodeState,
  type NodeStatus,
  type OverridesByBinding,
  type RegionId,
} from '@/lib/skill-graph';
import { usePrefersReducedMotion } from '@/lib/use-prefers-reduced-motion';
import { BindingSelector } from './binding-selector';
import { CanvasToolbar } from './canvas-toolbar';
import { CanvasLegend } from './canvas-legend';
import { CanvasNode } from './canvas-node';
import { Inspector } from './canvas-inspector';
import { STATUS_LABELS } from './status-pill';

const MIN_SCALE = 0.28;
const MAX_SCALE = 2.2;
const ZOOM_STEP = 1.18;
const GROUP_IDS = CAPABILITIES.filter((node) => node.kind === 'group').map((node) => node.id);

interface Camera {
  x: number;
  y: number;
  scale: number;
}

interface EdgePath {
  id: string;
  d: string;
  kind: EdgeKind;
  region: RegionId;
  active: boolean;
  dimmed: boolean;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function structuralPath(from: PositionedNode, to: PositionedNode): string {
  const sx = from.x;
  const sy = from.y + from.height / 2;
  const tx = to.x + to.width;
  const ty = to.y + to.height / 2;
  const dx = Math.max(36, Math.abs(sx - tx) * 0.5);
  return `M ${sx} ${sy} C ${sx - dx} ${sy}, ${tx + dx} ${ty}, ${tx} ${ty}`;
}

function relationPath(from: PositionedNode, to: PositionedNode): string {
  const forward = to.x >= from.x + from.width;
  const sx = forward ? from.x + from.width : from.x;
  const tx = forward ? to.x : to.x + to.width;
  const sy = from.y + from.height / 2;
  const ty = to.y + to.height / 2;
  const dx = Math.max(48, Math.abs(tx - sx) * 0.45);
  const c1 = forward ? sx + dx : sx - dx;
  const c2 = forward ? tx - dx : tx + dx;
  return `M ${sx} ${sy} C ${c1} ${sy}, ${c2} ${ty}, ${tx} ${ty}`;
}

export function SkillCanvas() {
  const [binding, setBinding] = useState<BindingId>('global');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [assessedOnly, setAssessedOnly] = useState(false);
  const [overrides, setOverrides] = useState<OverridesByBinding>({});
  const [layout, setLayout] = useState<CanvasLayout | null>(null);
  const [isLayingOut, setIsLayingOut] = useState(true);
  const [camera, setCamera] = useState<Camera>({ x: 0, y: 0, scale: 1 });
  const [cameraAnimating, setCameraAnimating] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [liveMessage, setLiveMessage] = useState('');

  const viewportRef = useRef<HTMLDivElement>(null);
  const cameraRef = useRef(camera);
  cameraRef.current = camera;
  const layoutCache = useRef<Map<string, CanvasLayout>>(new Map());
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);
  const initialFitDone = useRef(false);
  const fitOnNextLayout = useRef(false);
  const userAdjusted = useRef(false);
  const animationTimer = useRef<number | null>(null);

  const reduceMotion = usePrefersReducedMotion();
  const bindingMeta = BINDINGS.find((item) => item.id === binding) ?? BINDINGS[0];
  const states = useMemo(() => resolveStates(binding, overrides), [binding, overrides]);

  const hiddenIds = useMemo(() => {
    const hidden = new Set<string>();
    for (const groupId of collapsed) {
      for (const id of getDescendantIds(groupId)) hidden.add(id);
    }
    return hidden;
  }, [collapsed]);

  const shapeNodes = useMemo(
    () => CAPABILITIES.filter((node) => !hiddenIds.has(node.id)),
    [hiddenIds],
  );
  const shapeKey = useMemo(
    () => shapeNodes.map((node) => node.id).sort().join('|'),
    [shapeNodes],
  );
  const visibleEdges = useMemo(
    () => EDGES.filter((edge) => !hiddenIds.has(edge.src) && !hiddenIds.has(edge.dst)),
    [hiddenIds],
  );

  const assessedSet = useMemo(() => {
    if (!assessedOnly) return new Set(shapeNodes.map((node) => node.id));
    const keep = new Set<string>();
    const addWithAncestors = (id: string) => {
      keep.add(id);
      for (const ancestorId of getAncestorIds(id)) {
        if (!hiddenIds.has(ancestorId)) keep.add(ancestorId);
      }
    };
    for (const node of shapeNodes) {
      if (isAssessed(states[node.id]?.status ?? 'unassessed')) {
        addWithAncestors(node.id);
      }
    }
    for (const node of shapeNodes) {
      if ((states[node.id]?.status ?? 'unassessed') !== 'blocked') continue;
      for (const edge of getChildren(node.id)) {
        if (edge.role !== 'critical') continue;
        if ((states[edge.src]?.status ?? 'unassessed') !== 'unassessed') continue;
        if (!hiddenIds.has(edge.src)) keep.add(edge.src);
      }
    }
    return keep;
  }, [assessedOnly, shapeNodes, states, hiddenIds]);

  const filteredNodes = useMemo(
    () => shapeNodes.filter((node) => assessedSet.has(node.id)),
    [shapeNodes, assessedSet],
  );
  const filteredNodeIds = useMemo(
    () => new Set(filteredNodes.map((node) => node.id)),
    [filteredNodes],
  );
  const filteredEdges = useMemo(
    () =>
      visibleEdges.filter(
        (edge) => filteredNodeIds.has(edge.src) && filteredNodeIds.has(edge.dst),
      ),
    [visibleEdges, filteredNodeIds],
  );
  const visibleBands = useMemo(
    () =>
      layout
        ? layout.bands.filter((band) =>
            band.nodeIds.some((id) => filteredNodeIds.has(id)),
          )
        : [],
    [layout, filteredNodeIds],
  );
  const positionedNodes = useMemo(() => {
    if (!layout) return [];
    return filteredNodes.flatMap((node) => {
      const positioned = layout.nodes[node.id];
      return positioned ? [positioned] : [];
    });
  }, [layout, filteredNodes]);

  const activeId = hoveredId ?? selectedId;
  const allCollapsed = GROUP_IDS.every((id) => collapsed.has(id));

  const edgePaths = useMemo<EdgePath[]>(() => {
    if (!layout) return [];
    const paths: EdgePath[] = [];
    for (const edge of filteredEdges) {
      const from = layout.nodes[edge.src];
      const to = layout.nodes[edge.dst];
      if (!from || !to) continue;
      const isStructural = edge.kind === 'part_of' || edge.kind === 'member_of';
      const connected = activeId ? edge.src === activeId || edge.dst === activeId : false;
      paths.push({
        id: edge.id,
        d: isStructural ? structuralPath(from, to) : relationPath(from, to),
        kind: edge.kind,
        region: from.node.region,
        active: connected,
        dimmed: activeId !== null && !connected,
      });
    }
    return paths;
  }, [layout, filteredEdges, activeId]);

  const clampCamera = useCallback(
    (next: Camera): Camera => {
      const viewport = viewportRef.current;
      if (!viewport) return next;
      const vw = viewport.clientWidth;
      const vh = viewport.clientHeight;
      const margin = 110;
      const scaledW = (layout?.width ?? 0) * next.scale;
      const scaledH = (layout?.height ?? 0) * next.scale;
      const clampAxis = (pos: number, scaled: number, size: number) => {
        if (scaled <= size - margin * 2) {
          const centered = (size - scaled) / 2;
          return clamp(pos, centered - 64, centered + 64);
        }
        return clamp(pos, size - scaled - margin, margin);
      };
      return {
        x: clampAxis(next.x, scaledW, vw),
        y: clampAxis(next.y, scaledH, vh),
        scale: clamp(next.scale, MIN_SCALE, MAX_SCALE),
      };
    },
    [layout],
  );

  const cancelCameraAnimation = useCallback(() => {
    if (animationTimer.current !== null) {
      window.clearTimeout(animationTimer.current);
      animationTimer.current = null;
    }
    setCameraAnimating(false);
  }, []);

  const applyCamera = useCallback(
    (next: Camera, animate: boolean) => {
      cancelCameraAnimation();
      setCamera(next);
      if (animate && !reduceMotion) {
        setCameraAnimating(true);
        animationTimer.current = window.setTimeout(() => {
          setCameraAnimating(false);
          animationTimer.current = null;
        }, 420);
      }
    },
    [cancelCameraAnimation, reduceMotion],
  );

  const fitWorld = useCallback(
    (
      target: { x: number; y: number; width: number; height: number },
      animate: boolean,
    ) => {
      const viewport = viewportRef.current;
      if (!viewport) return;
      userAdjusted.current = false;
      const vw = viewport.clientWidth;
      const vh = viewport.clientHeight;
      const padding = 34;
      const scale = clamp(
        Math.min(
          (vw - padding * 2) / Math.max(target.width, 1),
          (vh - padding * 2) / Math.max(target.height, 1),
          1.12,
        ),
        MIN_SCALE,
        MAX_SCALE,
      );
      applyCamera(
        {
          x: (vw - target.width * scale) / 2 - target.x * scale,
          y: (vh - target.height * scale) / 2 - target.y * scale,
          scale,
        },
        animate,
      );
    },
    [applyCamera],
  );

  const fitWorldRef = useRef(fitWorld);
  fitWorldRef.current = fitWorld;

  const fitVisible = useCallback(
    (animate = true) => {
      if (!layout) return;
      if (visibleBands.length === 0) {
        fitWorld({ x: 0, y: 0, width: layout.width, height: layout.height }, animate);
        return;
      }
      const minX = Math.min(...visibleBands.map((band) => band.x));
      const minY = Math.min(...visibleBands.map((band) => band.y));
      const maxX = Math.max(...visibleBands.map((band) => band.x + band.width));
      const maxY = Math.max(...visibleBands.map((band) => band.y + band.height));
      fitWorld({ x: minX, y: minY, width: maxX - minX, height: maxY - minY }, animate);
    },
    [layout, visibleBands, fitWorld],
  );

  const fitVisibleRef = useRef(fitVisible);
  fitVisibleRef.current = fitVisible;

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    let frame = 0;
    const observer = new ResizeObserver(() => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        if (userAdjusted.current) return;
        fitVisibleRef.current(false);
      });
    });
    observer.observe(viewport);
    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, []);

  const zoomAt = useCallback(
    (cursorX: number, cursorY: number, factor: number) => {
      userAdjusted.current = true;
      setCamera((prev) => {
        const nextScale = clamp(prev.scale * factor, MIN_SCALE, MAX_SCALE);
        const ratio = nextScale / prev.scale;
        return clampCamera({
          x: cursorX - (cursorX - prev.x) * ratio,
          y: cursorY - (cursorY - prev.y) * ratio,
          scale: nextScale,
        });
      });
    },
    [clampCamera],
  );

  const zoomBy = useCallback(
    (factor: number) => {
      const viewport = viewportRef.current;
      if (!viewport) return;
      zoomAt(viewport.clientWidth / 2, viewport.clientHeight / 2, factor);
    },
    [zoomAt],
  );

  useEffect(() => {
    let cancelled = false;
    const cached = layoutCache.current.get(shapeKey);
    if (cached) {
      setLayout(cached);
      setIsLayingOut(false);
      return () => {
        cancelled = true;
      };
    }
    setIsLayingOut(true);
    const ids = new Set(shapeNodes.map((node) => node.id));
    (async () => {
      try {
        const result = await computeCanvasLayout(ids);
        if (cancelled) return;
        layoutCache.current.set(shapeKey, result);
        setLayout(result);
        if (!initialFitDone.current) {
          initialFitDone.current = true;
          fitWorldRef.current({ x: 0, y: 0, width: result.width, height: result.height }, false);
        }
      } finally {
        if (!cancelled) setIsLayingOut(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [shapeKey, shapeNodes]);

  useEffect(() => {
    if (!layout || !fitOnNextLayout.current) return;
    fitOnNextLayout.current = false;
    const frame = window.requestAnimationFrame(() => fitVisible());
    return () => window.cancelAnimationFrame(frame);
  }, [layout, fitVisible]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const observer = new ResizeObserver(() => {
      setCamera((prev) => clampCamera(prev));
    });
    observer.observe(viewport);
    return () => observer.disconnect();
  }, [clampCamera]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      cancelCameraAnimation();
      userAdjusted.current = true;
      const rect = viewport.getBoundingClientRect();
      if (event.ctrlKey || event.metaKey) {
        const factor = Math.exp(-event.deltaY * 0.0022);
        zoomAt(event.clientX - rect.left, event.clientY - rect.top, factor);
      } else {
        setCamera((prev) =>
          clampCamera({
            x: prev.x - event.deltaX,
            y: prev.y - event.deltaY,
            scale: prev.scale,
          }),
        );
      }
    };
    viewport.addEventListener('wheel', onWheel, { passive: false });
    return () => viewport.removeEventListener('wheel', onWheel);
  }, [clampCamera, zoomAt, cancelCameraAnimation]);

  useEffect(() => {
    return () => {
      if (animationTimer.current !== null) {
        window.clearTimeout(animationTimer.current);
      }
    };
  }, []);

  useEffect(() => {
    if (selectedId && hiddenIds.has(selectedId)) setSelectedId(null);
  }, [hiddenIds, selectedId]);

  useEffect(() => {
    if (assessedOnly && selectedId && !assessedSet.has(selectedId)) {
      setSelectedId(null);
    }
  }, [assessedOnly, assessedSet, selectedId]);

  const announce = useCallback((message: string) => {
    setLiveMessage(message);
  }, []);

  const ensureNodeVisible = useCallback(
    (nodeId: string) => {
      const positioned = layout?.nodes[nodeId];
      const viewport = viewportRef.current;
      if (!positioned || !viewport) return;
      const vw = viewport.clientWidth;
      const vh = viewport.clientHeight;
      const pad = 76;
      setCamera((prev) => {
        const left = prev.x + positioned.x * prev.scale;
        const top = prev.y + positioned.y * prev.scale;
        const right = left + positioned.width * prev.scale;
        const bottom = top + positioned.height * prev.scale;
        let dx = 0;
        let dy = 0;
        if (left < pad) dx = pad - left;
        else if (right > vw - pad) dx = vw - pad - right;
        if (top < pad) dy = pad - top;
        else if (bottom > vh - pad) dy = vh - pad - bottom;
        if (dx === 0 && dy === 0) return prev;
        return clampCamera({ x: prev.x + dx, y: prev.y + dy, scale: prev.scale });
      });
    },
    [layout, clampCamera],
  );

  const onSelect = useCallback(
    (id: string) => {
      setSelectedId(id);
      ensureNodeVisible(id);
      const node = CAPABILITY_BY_ID[id];
      const state = states[id];
      if (node && state) {
        announce(`${node.title}. ${STATUS_LABELS[state.status]}.`);
      }
    },
    [ensureNodeVisible, states, announce],
  );

  const onClear = useCallback(() => {
    const id = selectedId;
    setSelectedId(null);
    if (!id) return;
    window.requestAnimationFrame(() => {
      document
        .querySelector<HTMLButtonElement>(`#node-${id} .node-main`)
        ?.focus();
    });
  }, [selectedId]);

  const onToggleCollapse = useCallback(
    (id: string) => {
      const collapsing = !collapsed.has(id);
      const title = CAPABILITY_BY_ID[id]?.title ?? id;
      if (collapsing) {
        const descendants = getDescendantIds(id);
        if (selectedId && descendants.has(selectedId)) setSelectedId(null);
      }
      setCollapsed((prev) => {
        const next = new Set(prev);
        if (collapsing) next.add(id);
        else next.delete(id);
        return next;
      });
      announce(`${collapsing ? 'Collapsed' : 'Expanded'} ${title}.`);
    },
    [collapsed, selectedId, announce],
  );

  const onActivate = useCallback(
    (id: string) => {
      const node = CAPABILITY_BY_ID[id];
      if (!node) return;
      setSelectedId(id);
      ensureNodeVisible(id);
      if (node.kind === 'group') {
        const collapsing = !collapsed.has(id);
        setCollapsed((prev) => {
          const next = new Set(prev);
          if (collapsing) next.add(id);
          else next.delete(id);
          return next;
        });
        announce(`${collapsing ? 'Collapsed' : 'Expanded'} ${node.title}.`);
        return;
      }
      const state = states[id];
      if (state) announce(`${node.title}. ${STATUS_LABELS[state.status]}.`);
    },
    [collapsed, ensureNodeVisible, states, announce],
  );

  const expandAll = useCallback(() => {
    if (collapsed.size === 0) {
      fitVisible();
      return;
    }
    setCollapsed(new Set());
    fitOnNextLayout.current = true;
    announce('All groups expanded.');
  }, [collapsed, fitVisible, announce]);

  const collapseAll = useCallback(() => {
    if (allCollapsed) {
      fitVisible();
      return;
    }
    setCollapsed(new Set(GROUP_IDS));
    fitOnNextLayout.current = true;
    if (selectedId && !GROUP_IDS.includes(selectedId)) setSelectedId(null);
    announce('All groups collapsed.');
  }, [allCollapsed, fitVisible, selectedId, announce]);

  const onToggleAssessedOnly = useCallback(() => {
    const next = !assessedOnly;
    setAssessedOnly(next);
    announce(next ? 'Showing only your assessed path.' : 'Showing the full map.');
    window.requestAnimationFrame(() => fitVisibleRef.current(true));
  }, [assessedOnly, announce]);

  const onBindingChange = useCallback(
    (next: BindingId) => {
      setBinding(next);
      const meta = BINDINGS.find((item) => item.id === next);
      announce(`Context changed to ${meta?.label ?? next}.`);
    },
    [announce],
  );

  const onReconfirm = useCallback(
    (id: string) => {
      const base = STATES[binding][id];
      const current = states[id];
      if (!base || !current || current.status !== 'stale') return;
      const today = todayIso();
      const nextStatus: NodeStatus = base.baseStatus ?? 'solid';
      const draft: OverridesByBinding = {
        ...overrides,
        [binding]: {
          ...(overrides[binding] ?? {}),
          [id]: { status: nextStatus, confirmedAt: today },
        },
      };
      for (const ancestorId of getAncestorIds(id)) {
        const ancestorBase = STATES[binding][ancestorId];
        if (!ancestorBase || ancestorBase.status !== 'stale') continue;
        const draftStates = resolveStates(binding, draft);
        const stillStale = getChildren(ancestorId).some(
          (edge) =>
            (edge.role === 'required' || edge.role === 'critical') &&
            draftStates[edge.src]?.status === 'stale',
        );
        if (stillStale) continue;
        draft[binding] = {
          ...(draft[binding] ?? {}),
          [ancestorId]: {
            status: ancestorBase.baseStatus ?? 'partial',
            confirmedAt: today,
          },
        };
      }
      setOverrides(draft);
      const title = CAPABILITY_BY_ID[id]?.title ?? id;
      announce(`${title} re-confirmed today. ${STATUS_LABELS[nextStatus]}.`);
    },
    [binding, states, overrides, announce],
  );

  const focusRegion = useCallback(
    (regionId: RegionId) => {
      const band = visibleBands.find((item) => item.region === regionId);
      if (!band) return;
      fitWorld(
        {
          x: band.x - 18,
          y: band.y - 8,
          width: band.width + 36,
          height: band.height + 16,
        },
        true,
      );
      announce(`Focused the ${REGIONS[regionId].name} region.`);
    },
    [visibleBands, fitWorld, announce],
  );

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    const target = event.target as HTMLElement;
    if (target.closest('button, a, input, [data-canvas-interactive]')) return;
    const viewport = viewportRef.current;
    if (!viewport) return;
    cancelCameraAnimation();
    const current = cameraRef.current;
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: current.x,
      originY: current.y,
    };
    viewport.setPointerCapture(event.pointerId);
    setIsDragging(true);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    userAdjusted.current = true;
    setCamera((prev) =>
      clampCamera({
        x: drag.originX + event.clientX - drag.startX,
        y: drag.originY + event.clientY - drag.startY,
        scale: prev.scale,
      }),
    );
  };

  const onPointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    setIsDragging(false);
    const viewport = viewportRef.current;
    if (viewport?.hasPointerCapture(event.pointerId)) {
      viewport.releasePointerCapture(event.pointerId);
    }
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    if (event.key.startsWith('Arrow')) userAdjusted.current = true;
    const step = event.shiftKey ? 160 : 56;
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      setCamera((prev) => clampCamera({ ...prev, x: prev.x + step }));
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      setCamera((prev) => clampCamera({ ...prev, x: prev.x - step }));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setCamera((prev) => clampCamera({ ...prev, y: prev.y + step }));
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      setCamera((prev) => clampCamera({ ...prev, y: prev.y - step }));
    } else if (event.key === '+' || event.key === '=') {
      event.preventDefault();
      zoomBy(ZOOM_STEP);
    } else if (event.key === '-' || event.key === '_') {
      event.preventDefault();
      zoomBy(1 / ZOOM_STEP);
    } else if (event.key === '0') {
      event.preventDefault();
      fitVisible();
    }
  };

  return (
    <main className="app">
      <header className="masthead">
        <div className="masthead-brand">
          <h1 className="masthead-title">
            Skill <em>Tree</em>
          </h1>
          <div className="masthead-words">
            <span className="eyebrow">Personal skill atlas</span>
            <p className="masthead-subtitle">
              One map of what you can do. Descriptors, not scores.
            </p>
          </div>
        </div>
        <div className="masthead-context">
          <span className="masthead-label">Context</span>
          <BindingSelector value={binding} onChange={onBindingChange} />
        </div>
      </header>

      <div className="workspace">
        <section className="canvas-shell" aria-label="Skill map">
          <CanvasToolbar
            zoom={camera.scale}
            assessedOnly={assessedOnly}
            visibleCount={filteredNodeIds.size}
            totalCount={CAPABILITIES.length}
            isLayingOut={isLayingOut}
            onZoomIn={() => zoomBy(ZOOM_STEP)}
            onZoomOut={() => zoomBy(1 / ZOOM_STEP)}
            onFit={fitVisible}
            onToggleAssessedOnly={onToggleAssessedOnly}
            onExpandAll={expandAll}
            onCollapseAll={collapseAll}
            allCollapsed={allCollapsed}
          />

          <div
            className={`canvas-viewport ${isDragging ? 'is-dragging' : ''}`}
            ref={viewportRef}
            role="region"
            aria-label="Skill map canvas. Drag to pan. Use arrow keys to pan, plus and minus to zoom, zero to fit."
            tabIndex={0}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerEnd}
            onPointerCancel={onPointerEnd}
            onLostPointerCapture={onPointerEnd}
            onKeyDown={onKeyDown}
          >
            <div className="canvas-vignette" aria-hidden="true" />

            {!layout ? (
              <div className="canvas-loading" role="status">
                <span className="spinner" aria-hidden="true" />
                Laying out the map
              </div>
            ) : (
              <div
                className={`canvas-world ${cameraAnimating ? 'is-animating' : ''}`}
                style={{
                  width: layout.width,
                  height: layout.height,
                  transform: `translate3d(${camera.x}px, ${camera.y}px, 0) scale(${camera.scale})`,
                }}
              >
                {visibleBands.map((band) => {
                  const region = REGIONS[band.region];
                  const count = band.nodeIds.filter((id) => filteredNodeIds.has(id)).length;
                  return (
                    <div
                      key={band.region}
                      className="region-band"
                      style={
                        {
                          left: band.x,
                          top: band.y,
                          width: band.width,
                          height: band.height,
                          '--band-color': region.color,
                          '--band-ink': region.ink,
                          '--band-wash': region.wash,
                        } as CSSProperties
                      }
                      aria-hidden="true"
                    >
                      <div className="region-band-label">
                        <span className="region-band-swatch" />
                        <span className="region-band-name">{region.name}</span>
                        <span className="region-band-count">
                          {count} {count === 1 ? 'capability' : 'capabilities'}
                        </span>
                      </div>
                      <span className="region-band-watermark">{region.name}</span>
                    </div>
                  );
                })}

                <svg
                  className="canvas-edges"
                  width={layout.width}
                  height={layout.height}
                  viewBox={`0 0 ${layout.width} ${layout.height}`}
                  aria-hidden="true"
                  focusable="false"
                >
                  <defs>
                    <marker
                      id="edge-arrow"
                      viewBox="0 0 8 8"
                      refX="7"
                      refY="4"
                      markerWidth="7"
                      markerHeight="7"
                      orient="auto-start-reverse"
                    >
                      <path d="M0,0 L8,4 L0,8 Z" fill="#9a8f81" />
                    </marker>
                  </defs>
                  {edgePaths.map((edge) => (
                    <path
                      key={edge.id}
                      d={edge.d}
                      className={[
                        'edge',
                        `edge-${edge.kind}`,
                        edge.active ? 'is-active' : '',
                        edge.dimmed ? 'is-dimmed' : '',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                      style={
                        {
                          '--edge-color': REGIONS[edge.region].ink,
                        } as CSSProperties
                      }
                      markerEnd={
                        edge.kind === 'requires' || edge.kind === 'suggests'
                          ? 'url(#edge-arrow)'
                          : undefined
                      }
                    />
                  ))}
                </svg>

                {positionedNodes.map((positioned) => {
                  const state =
                    states[positioned.node.id] ?? ({ status: 'unassessed' } as NodeState);
                  const gaps =
                    positioned.node.kind === 'group'
                      ? getGaps(positioned.node.id, states)
                      : [];
                  const descendantCount =
                    positioned.node.kind === 'group'
                      ? getDescendantIds(positioned.node.id).size
                      : 0;
                  return (
                    <CanvasNode
                      key={positioned.node.id}
                      positioned={positioned}
                      state={state}
                      gaps={gaps}
                      selected={selectedId === positioned.node.id}
                      collapsed={collapsed.has(positioned.node.id)}
                      descendantCount={descendantCount}
                      onActivate={onActivate}
                      onToggleCollapse={onToggleCollapse}
                      onReconfirm={onReconfirm}
                      onHover={setHoveredId}
                    />
                  );
                })}
              </div>
            )}

            {assessedOnly && filteredNodes.length === 0 && layout ? (
              <div className="canvas-empty" role="status">
                <span className="canvas-empty-kicker">Assessed path</span>
                <p className="canvas-empty-title">Nothing assessed here yet.</p>
                <p className="canvas-empty-copy">
                  This context has no confirmed capabilities to show. Turn the filter off to
                  see the whole map.
                </p>
                <button
                  type="button"
                  className="primary-button"
                  onClick={onToggleAssessedOnly}
                >
                  Show the full map
                </button>
              </div>
            ) : null}
          </div>

          <CanvasLegend onFocusRegion={focusRegion} />
        </section>

        <Inspector
          selectedId={selectedId}
          binding={bindingMeta}
          states={states}
          onSelect={onSelect}
          onReconfirm={onReconfirm}
          onClear={onClear}
        />
      </div>

      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {liveMessage}
      </div>
    </main>
  );
}
