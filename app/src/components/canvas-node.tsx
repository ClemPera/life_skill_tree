import type { CSSProperties } from 'react';
import type { PositionedNode } from '@/lib/canvas-layout';
import {
  REGIONS,
  formatConfirmed,
  type CapabilityNode,
  type Gap,
  type NodeState,
} from '@/lib/skill-graph';
import { StatusPill, STATUS_LABELS } from './status-pill';
import { ChevronIcon, RefreshIcon } from './icons';

function gapSummary(gaps: Gap[]): { text: string; critical: boolean } | null {
  if (gaps.length === 0) return null;
  const count = (role: string) => gaps.filter((gap) => gap.edge.role === role).length;
  const critical = count('critical');
  if (critical > 0) {
    return { text: `${critical} critical ${critical === 1 ? 'gap' : 'gaps'}`, critical: true };
  }
  const required = count('required');
  if (required > 0) {
    return { text: `${required} required ${required === 1 ? 'gap' : 'gaps'}`, critical: false };
  }
  const optional = count('optional') + count('alternative');
  return { text: `${optional} optional ${optional === 1 ? 'gap' : 'gaps'}`, critical: false };
}

function ariaLabel(
  node: CapabilityNode,
  state: NodeState,
  gaps: Gap[],
  collapsed: boolean,
  descendantCount: number,
): string {
  const kind = node.kind === 'group' ? 'Group' : 'Capability';
  const parts = [
    `${node.title}.`,
    `${kind} in ${REGIONS[node.region].name}.`,
    `Status: ${STATUS_LABELS[state.status]}.`,
  ];
  const confirmed = formatConfirmed(state.confirmedAt);
  if (state.status === 'stale' && confirmed) {
    parts.push(`Last confirmed ${confirmed}.`);
  }
  if (state.status === 'not_applicable' && state.note) {
    parts.push(state.note);
  }
  if (node.kind === 'group') {
    if (collapsed) parts.push(`${descendantCount} descendants hidden.`);
    if (gaps.length > 0) {
      parts.push(`${gaps.length} open ${gaps.length === 1 ? 'gap' : 'gaps'}.`);
    }
  }
  return parts.join(' ');
}

export function CanvasNode({
  positioned,
  state,
  gaps,
  selected,
  collapsed,
  descendantCount,
  onActivate,
  onToggleCollapse,
  onReconfirm,
  onHover,
}: {
  positioned: PositionedNode;
  state: NodeState;
  gaps: Gap[];
  selected: boolean;
  collapsed: boolean;
  descendantCount: number;
  onActivate: (id: string) => void;
  onToggleCollapse: (id: string) => void;
  onReconfirm: (id: string) => void;
  onHover: (id: string | null) => void;
}) {
  const node = positioned.node;
  const region = REGIONS[node.region];
  const isGroup = node.kind === 'group';
  const hasChildren = isGroup && descendantCount > 0;
  const confirmed = formatConfirmed(state.confirmedAt);
  const gapInfo = gapSummary(gaps);
  const criticalGaps = gapInfo?.critical ? 1 : 0;

  return (
    <div
      id={`node-${node.id}`}
      className={[
        'node',
        isGroup ? 'node-group' : 'node-atom',
        `node-status-${state.status}`,
        selected ? 'is-selected' : '',
        criticalGaps > 0 ? 'has-critical-gap' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      style={
        {
          left: positioned.x,
          top: positioned.y,
          width: positioned.width,
          height: positioned.height,
          '--region-color': region.color,
          '--region-ink': region.ink,
          '--region-wash': region.wash,
        } as CSSProperties
      }
      data-canvas-interactive
      onMouseEnter={() => onHover(node.id)}
      onMouseLeave={() => onHover(null)}
    >
      <button
        type="button"
        className="node-main"
        onClick={() => onActivate(node.id)}
        onFocus={() => onHover(node.id)}
        onBlur={() => onHover(null)}
        aria-label={ariaLabel(node, state, gaps, collapsed, descendantCount)}
      >
        <span className="node-kicker">
          {state.status === 'stale' && confirmed ? (
            <span className="node-confirmed">Last confirmed {confirmed}</span>
          ) : (
            <>
              <span>{region.name}</span>
              <span className="node-kicker-sep" aria-hidden="true">
                ·
              </span>
              <span>{node.ladder}</span>
            </>
          )}
        </span>
        <span className="node-title">{node.title}</span>
        <span className="node-footer">
          <StatusPill status={state.status} />
          {gapInfo && state.status !== 'unassessed' && state.status !== 'not_applicable' ? (
            <span
              className={`node-gap-summary ${criticalGaps > 0 ? 'is-critical' : ''}`.trim()}
            >
              {gapInfo.text}
            </span>
          ) : null}
        </span>
      </button>

      {hasChildren ? (
        <button
          type="button"
          className="node-toggle"
          aria-expanded={!collapsed}
          aria-label={`${collapsed ? 'Expand' : 'Collapse'} ${node.title}`}
          onClick={() => onToggleCollapse(node.id)}
          onFocus={() => onHover(node.id)}
          onBlur={() => onHover(null)}
        >
          <ChevronIcon open={!collapsed} />
          {collapsed ? (
            <span className="node-toggle-count" aria-hidden="true">
              {descendantCount}
            </span>
          ) : null}
        </button>
      ) : null}

      {state.status === 'stale' && !isGroup ? (
        <button
          type="button"
          className="node-reconfirm"
          aria-label={`Re-confirm ${node.title}`}
          title="Re-confirm today"
          onClick={() => onReconfirm(node.id)}
          onFocus={() => onHover(node.id)}
          onBlur={() => onHover(null)}
        >
          <RefreshIcon />
        </button>
      ) : null}
    </div>
  );
}
