import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import type { LayoutNode } from '@/lib/canvas-layout';
import type { Domain, NodeState, TreeNode } from '@/lib/skill-graph';
import { STATUS_LABELS } from './status';

type CanvasKind = TreeNode['kind'];

const KIND_WORD: Record<CanvasKind, string> = {
  you: 'Center',
  domain: 'Domain',
  branch: 'Branch',
  group: 'Group',
  atom: 'Capability',
};

function radialText(angle: number, distance: number) {
  const left = angle > Math.PI / 2 && angle < (Math.PI * 3) / 2;
  return {
    x: left ? -distance : distance,
    rotation: (angle * 180) / Math.PI + (left ? 180 : 0),
    anchor: (left ? 'end' : 'start') as 'end' | 'start',
  };
}

function shortLabel(label: string, max: number): string {
  return label.length > max ? `${label.slice(0, max - 1)}…` : label;
}

function ariaLabel(
  entry: LayoutNode,
  domain: Domain | null,
  state: NodeState | undefined,
  expanded: boolean,
  hiddenCount: number | undefined,
): string {
  const { node } = entry;
  const domainName = domain?.name ?? 'your tree';
  if (node.kind === 'you') return 'You. The center of your skill tree.';
  if (node.kind === 'domain') {
    return `${node.label} domain. Select to see its summary.`;
  }
  if (node.kind === 'branch') {
    const hidden = hiddenCount ? ` ${hiddenCount} capabilities hidden.` : '';
    return `${node.label} branch in ${domainName}. ${expanded ? 'Expanded' : 'Collapsed'}.${hidden} Press E to ${expanded ? 'collapse' : 'expand'}.`;
  }
  const status = STATUS_LABELS[state?.status ?? 'unassessed'];
  return `${node.label}. ${KIND_WORD[node.kind]} in ${domainName}. ${status}.`;
}

export function CanvasNode({
  entry,
  domain,
  state,
  selected,
  hovered,
  searchHit,
  showLabel,
  zoom,
  expanded,
  focused,
  registerRef,
  onSelect,
  onHover,
  onFocusKey,
  onKeyDown,
}: {
  entry: LayoutNode;
  domain: Domain | null;
  state: NodeState | undefined;
  selected: boolean;
  hovered: boolean;
  searchHit: boolean;
  showLabel: boolean;
  zoom: number;
  expanded: boolean;
  focused: boolean;
  registerRef: (key: string, element: SVGGElement | null) => void;
  onSelect: () => void;
  onHover: (key: string | null) => void;
  onFocusKey: (key: string) => void;
  onKeyDown: (event: ReactKeyboardEvent<SVGGElement>, key: string) => void;
}) {
  const { node } = entry;
  const status = state?.status ?? 'unassessed';
  const unit = 1 / Math.max(zoom, 0.05);
  const isCapability = node.kind === 'atom' || node.kind === 'group';
  const isBranch = node.kind === 'branch';
  const isDomain = node.kind === 'domain';
  const isYou = node.kind === 'you';

  const baseRadius = isYou ? 33 : isDomain ? 8 : isBranch ? 6.6 : node.kind === 'group' ? 6.4 : 4.2;
  const radius = baseRadius * unit;
  const haloRadius = radius + 5 * unit;
  const focusRadius = radius + 10 * unit;

  const labelGap = (isBranch ? 12 : isYou ? 0 : 10) * unit;
  const labelSize = (isBranch ? 12 : isCapability ? 10.5 : 11) * unit;
  const label = isBranch ? shortLabel(node.label, 22) : node.label;
  const radial = radialText(entry.angle, radius + labelGap);

  return (
    <g
      ref={(element) => registerRef(node.key, element)}
      className={[
        'canvas-node',
        `canvas-node-${node.kind}`,
        selected ? 'is-selected' : '',
        hovered ? 'is-hovered' : '',
        searchHit ? 'is-search-hit' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      transform={`translate(${entry.x} ${entry.y})`}
      role="button"
      tabIndex={focused ? 0 : -1}
      aria-label={ariaLabel(entry, domain, state, expanded, node.hiddenCount)}
      aria-expanded={isBranch ? expanded : undefined}
      data-canvas-node
      data-canvas-interactive
      data-key={node.key}
      onClick={(event) => {
        event.stopPropagation();
        onSelect();
      }}
      onPointerDown={(event) => event.stopPropagation()}
      onKeyDown={(event) => onKeyDown(event, node.key)}
      onMouseEnter={() => onHover(node.key)}
      onMouseLeave={() => onHover(null)}
      onFocus={() => {
        onFocusKey(node.key);
        onHover(node.key);
      }}
      onBlur={() => onHover(null)}
    >
      {(selected || hovered || searchHit) && (
        <circle
          className={searchHit && !selected ? 'node-search-ring' : 'node-halo'}
          r={haloRadius}
          fill="none"
          stroke="currentColor"
          vectorEffect="non-scaling-stroke"
        />
      )}
      <circle
        className="node-focus-ring"
        r={focusRadius}
        fill="none"
        stroke="currentColor"
        vectorEffect="non-scaling-stroke"
      />

      {isYou ? (
        <>
          <circle r={radius + 9 * unit} className="you-orbit" fill="none" stroke="currentColor" vectorEffect="non-scaling-stroke" />
          <circle r={radius} className="you-disc" />
          <text className="you-label" textAnchor="middle" dominantBaseline="central" fontSize={11 * unit}>
            YOU
          </text>
        </>
      ) : isDomain ? (
        <circle r={radius} className="domain-dot" style={{ fill: domain?.ink ?? 'var(--accent)' }} />
      ) : isBranch ? (
        <circle
          r={radius}
          className="branch-dot"
          style={{ fill: domain?.ink ?? 'var(--accent)', stroke: 'var(--canvas-bg)', strokeWidth: 1.6 }}
          vectorEffect="non-scaling-stroke"
        />
      ) : node.kind === 'group' ? (
        <>
          <circle r={radius} className={`cap-dot group-dot status-${status}`} vectorEffect="non-scaling-stroke" />
          <circle r={radius * 0.46} className="group-dot-core" />
        </>
      ) : (
        <circle r={radius} className={`cap-dot atom-dot status-${status}`} vectorEffect="non-scaling-stroke" />
      )}

      <circle r={Math.max(radius + 10 * unit, 14 * unit)} fill="transparent" />

      {showLabel && !isYou && (
        <g transform={isBranch ? undefined : `rotate(${radial.rotation})`}>
          {isBranch ? (
            <text
              className="node-label node-label-branch"
              x={Math.cos(entry.angle) >= 0 ? labelGap : -labelGap}
              y={0}
              fontSize={labelSize}
              textAnchor={Math.cos(entry.angle) >= 0 ? 'start' : 'end'}
              dominantBaseline="central"
            >
              {label}
            </text>
          ) : isDomain ? (
            <text
              className="node-label node-label-domain"
              x={radial.x}
              y={0}
              fontSize={labelSize}
              textAnchor={radial.anchor}
              dominantBaseline="central"
              style={{ fill: domain?.ink ?? 'var(--accent)' }}
            >
              {node.label}
            </text>
          ) : (
            <text
              className={`node-label ${node.kind === 'group' ? 'node-label-group' : 'node-label-cap'}`}
              x={radial.x}
              y={0}
              fontSize={labelSize}
              textAnchor={radial.anchor}
              dominantBaseline="central"
            >
              {shortLabel(label, 20)}
            </text>
          )}
        </g>
      )}
    </g>
  );
}

export function BranchToggle({
  entry,
  zoom,
  expanded,
  hiddenCount,
  onToggle,
}: {
  entry: LayoutNode;
  zoom: number;
  expanded: boolean;
  hiddenCount: number | undefined;
  onToggle: () => void;
}) {
  const unit = 1 / Math.max(zoom, 0.05);
  const inwardAngle = entry.angle + Math.PI;
  const offset = 17 * unit;
  const x = entry.x + Math.cos(inwardAngle) * offset;
  const y = entry.y + Math.sin(inwardAngle) * offset;
  const label = expanded ? 'Collapse' : 'Expand';
  const text = expanded ? '−' : String(hiddenCount ?? '');
  const width = Math.max(19, text.length * 7 + 10) * unit;
  const height = 18 * unit;

  return (
    <g
      className={`branch-toggle ${expanded ? 'is-open' : ''}`}
      transform={`translate(${x} ${y})`}
      role="button"
      tabIndex={-1}
      data-canvas-interactive
      aria-label={`${label} ${entry.node.label}${hiddenCount ? `, ${hiddenCount} hidden` : ''}`}
      onClick={(event) => {
        event.stopPropagation();
        onToggle();
      }}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <rect x={-width / 2} y={-height / 2} width={width} height={height} rx={height / 2} />
      <text textAnchor="middle" dominantBaseline="central" fontSize={10 * unit}>
        {text}
      </text>
    </g>
  );
}
