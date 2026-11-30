import type { CSSProperties } from 'react';
import {
  EDGE_LABELS,
  ROLE_LABELS,
  STATUS_ORDER,
  bindingNative,
  formatConfirmed,
  getStatusCounts,
  type AssessmentPayload,
  type BindingSummary,
  type CanvasGraph,
  type CapabilityNode,
  type DeleteAssessmentInput,
  type DeleteAssessmentResult,
  type EdgeRole,
  type GapView,
  type NodeState,
  type NodeStatus,
  type PutAssessmentInput,
} from '@/lib/skill-graph';
import { StatusPill, STATUS_DESCRIPTIONS, MiniStatus } from './status-pill';
import { ArrowUpRightIcon, CloseIcon } from './icons';
import { GapList, RatingPanel, WaitingOn } from './assessment-panel';

function gapNote(gaps: GapView[], status: NodeStatus): string | null {
  if (gaps.length === 0) return null;
  if (status === 'unassessed' || status === 'not_applicable') return null;
  if (gaps.some((gap) => gap.role === 'critical')) {
    return 'Critical gaps block this group until they are assessed.';
  }
  if (gaps.some((gap) => gap.role === 'required')) {
    return 'Required gaps keep this group in progress.';
  }
  return 'Optional gaps are listed here, but they never block this group.';
}

function MemberRow({
  node,
  status,
  role,
  isGap,
  onSelect,
}: {
  node: CapabilityNode;
  status: NodeStatus;
  role: EdgeRole;
  isGap: boolean;
  onSelect: (id: string) => void;
}) {
  return (
    <button type="button" className="member-row" onClick={() => onSelect(node.id)}>
      <span className="member-row-main">
        <span className="member-title">{node.title}</span>
        <span className="member-meta">
          <MiniStatus status={status} />
          <span className={`role-chip role-${role}`}>{ROLE_LABELS[role]}</span>
          {isGap ? <span className="gap-chip">Gap</span> : null}
        </span>
      </span>
      <ArrowUpRightIcon className="member-arrow" />
    </button>
  );
}

function ConnectionRow({
  node,
  status,
  label,
  onSelect,
}: {
  node: CapabilityNode;
  status: NodeStatus;
  label: string;
  onSelect: (id: string) => void;
}) {
  return (
    <button type="button" className="connection-row" onClick={() => onSelect(node.id)}>
      <span className={`status-dot status-${status}`} aria-hidden="true" />
      <span className="connection-main">
        <span className="connection-label">{label}</span>
        <span className="connection-title">{node.title}</span>
      </span>
      <ArrowUpRightIcon className="member-arrow" />
    </button>
  );
}

function Connections({
  graph,
  node,
  states,
  onSelect,
}: {
  graph: CanvasGraph;
  node: CapabilityNode;
  states: Record<string, NodeState>;
  onSelect: (id: string) => void;
}) {
  const seen = new Set<string>();
  const rows: Array<{ key: string; node: CapabilityNode; label: string }> = [];

  for (const edge of graph.parents[node.id] ?? []) {
    const target = graph.byId[edge.dst];
    if (!target || seen.has(target.id)) continue;
    seen.add(target.id);
    rows.push({ key: `p-${edge.id}`, node: target, label: EDGE_LABELS[edge.kind] ?? 'Connected to' });
  }
  for (const edge of graph.edges) {
    if (edge.src !== node.id) continue;
    if (edge.kind !== 'requires' && edge.kind !== 'suggests') continue;
    const target = graph.byId[edge.dst];
    if (!target || seen.has(target.id)) continue;
    seen.add(target.id);
    rows.push({ key: `o-${edge.id}`, node: target, label: EDGE_LABELS[edge.kind] ?? 'Connected to' });
  }

  if (rows.length === 0) {
    return <p className="inspector-copy">Stands on its own in this map.</p>;
  }

  return (
    <div className="connection-list">
      {rows.map((row) => (
        <ConnectionRow
          key={row.key}
          node={row.node}
          status={states[row.node.id]?.status ?? 'unassessed'}
          label={row.label}
          onSelect={onSelect}
        />
      ))}
    </div>
  );
}

export function Inspector({
  graph,
  states,
  binding,
  bindings,
  selectedId,
  onSelect,
  onAssess,
  onRemove,
  onReconfirm,
  onChooseBinding,
  onClear,
}: {
  graph: CanvasGraph;
  states: Record<string, NodeState>;
  binding: BindingSummary;
  bindings: BindingSummary[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onAssess: (input: PutAssessmentInput) => Promise<AssessmentPayload>;
  onRemove: (input: DeleteAssessmentInput) => Promise<DeleteAssessmentResult>;
  onReconfirm: (id: string) => void;
  onChooseBinding: (binding: BindingSummary) => void;
  onClear: () => void;
}) {
  const counts = getStatusCounts(
    states,
    graph.nodes.map((node) => node.id),
  );
  const total = graph.nodes.length;
  const node = selectedId ? graph.byId[selectedId] : null;
  const region = node ? graph.regions[node.region] : null;
  const state = node ? states[node.id] : undefined;

  return (
    <aside className="inspector" aria-label="Capability details">
      <div className="inspector-scroll">
        {!node || !region ? (
          <div className="inspector-summary">
            <header className="inspector-header">
              <span className="eyebrow">This context</span>
              <h2 className="inspector-title">{bindingNative(binding)}</h2>
              <p className="inspector-lede">
                {binding.kind === 'global'
                  ? 'Tool skills live here. Language skills are assessed inside a language context.'
                  : `Capabilities assessed in ${binding.label}, plus tool skills shared from Global.`}
              </p>
            </header>

            <section className="inspector-section" aria-labelledby="distribution-heading">
              <h3 id="distribution-heading" className="section-heading">
                Across this context
              </h3>
              <div className="distribution-bar" aria-hidden="true">
                {STATUS_ORDER.filter((status) => counts[status] > 0).map((status) => (
                  <span
                    key={status}
                    className={`distribution-segment status-${status}`}
                    style={{ flexGrow: counts[status] }}
                  />
                ))}
              </div>
              <ul className="status-key">
                {STATUS_ORDER.map((status) => (
                  <li key={status} className="status-key-item">
                    <MiniStatus status={status} />
                    <span className="status-key-count">{counts[status]}</span>
                  </li>
                ))}
              </ul>
              <p className="inspector-fineprint">
                {total} capabilities on one map. No scores, no ranking.
              </p>
            </section>

            <section className="inspector-section" aria-labelledby="reading-heading">
              <h3 id="reading-heading" className="section-heading">
                How to read it
              </h3>
              <p className="inspector-copy">
                Pick a capability to rate it against plain descriptors. Groups open into their
                members. Optional gaps never block a group; critical gaps do.
              </p>
              <p className="inspector-copy">
                Faded nodes are past their check date. Re-confirm them in one click to bring them
                back into focus.
              </p>
            </section>
          </div>
        ) : (
          <div className="inspector-detail">
            <div className="inspector-topline">
              <span className="eyebrow">
                {node.kind === 'group' ? 'Group' : 'Capability'} · {region.name}
              </span>
              <button
                type="button"
                className="icon-button icon-button-small"
                aria-label="Close details"
                onClick={onClear}
              >
                <CloseIcon />
              </button>
            </div>

            <header className="inspector-header">
              <h2 className="inspector-title inspector-title-node">{node.title}</h2>
              <div className="inspector-meta">
                <StatusPill status={state?.status ?? 'unassessed'} />
                <span
                  className="region-chip"
                  style={{ '--region-ink': region.ink } as CSSProperties}
                >
                  {region.name}
                </span>
                <span className="context-chip">{bindingNative(binding)}</span>
              </div>
            </header>

            {node.summary ? <p className="inspector-lede">{node.summary}</p> : null}

            <section className="inspector-section" aria-labelledby="status-heading">
              <h3 id="status-heading" className="section-heading">
                Status
              </h3>
              <p className="inspector-copy">
                {STATUS_DESCRIPTIONS[state?.status ?? 'unassessed']}
              </p>
              {state?.stale && node.kind === 'group' ? (
                <WaitingOn graph={graph} state={state} onSelect={onSelect} />
              ) : null}
              {state?.status === 'stale' && node.kind === 'atom' && state.confirmedAt ? (
                <p className="inspector-copy">
                  Last confirmed {formatConfirmed(state.confirmedAt) ?? 'a while ago'}.
                </p>
              ) : null}
            </section>

            {node.kind === 'atom' ? (
              <RatingPanel
                graph={graph}
                node={node}
                state={state}
                binding={binding}
                bindings={bindings}
                onAssess={onAssess}
                onRemove={onRemove}
                onReconfirm={onReconfirm}
                onChooseBinding={onChooseBinding}
              />
            ) : (
              <section className="inspector-section" aria-labelledby="members-heading">
                <h3 id="members-heading" className="section-heading">
                  Capabilities in this group
                </h3>
                <div className="member-list">
                  {(graph.children[node.id] ?? []).map((edge) => {
                    const child = graph.byId[edge.src];
                    if (!child) return null;
                    return (
                      <MemberRow
                        key={edge.id}
                        node={child}
                        status={states[child.id]?.status ?? 'unassessed'}
                        role={edge.role}
                        isGap={(state?.gaps ?? []).some((gap) => gap.capabilityId === child.id)}
                        onSelect={onSelect}
                      />
                    );
                  })}
                </div>
                {(() => {
                  const note = gapNote(state?.gaps ?? [], state?.status ?? 'unassessed');
                  return note ? <p className="inspector-note">{note}</p> : null;
                })()}
              </section>
            )}

            {node.kind === 'group' ? (
              <section className="inspector-section" aria-labelledby="gaps-heading">
                <h3 id="gaps-heading" className="section-heading">
                  Open gaps
                </h3>
                <GapList
                  graph={graph}
                  states={states}
                  group={node}
                  binding={binding}
                  onSelect={onSelect}
                  onAssess={onAssess}
                />
              </section>
            ) : null}

            <section className="inspector-section" aria-labelledby="connections-heading">
              <h3 id="connections-heading" className="section-heading">
                Connections
              </h3>
              <Connections graph={graph} node={node} states={states} onSelect={onSelect} />
            </section>
          </div>
        )}
      </div>
    </aside>
  );
}
