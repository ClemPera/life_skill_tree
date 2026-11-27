import type { CSSProperties } from 'react';
import {
  CAPABILITY_BY_ID,
  EDGES,
  REGIONS,
  formatConfirmed,
  getChildren,
  getGaps,
  getParents,
  getStaleChildren,
  getStatusCounts,
  type Binding,
  type BindingId,
  type CapabilityNode,
  type Gap,
  type NodeStatus,
  type StateMap,
} from '@/lib/skill-graph';
import { StatusPill, STATUS_DESCRIPTIONS, STATUS_LABELS } from './status-pill';
import { ArrowUpRightIcon, CloseIcon, RefreshIcon } from './icons';

const CONTEXT_NOTES: Record<BindingId, string> = {
  global: 'Tool skills are shared everywhere. Language skills need a language context.',
  ja: 'Reading and conversation in Japanese. Tool skills stay shared.',
  ru: 'Reading and conversation in Russian. Tool skills stay shared.',
  guitar: 'Language skills are out of context here. Tool skills stay shared.',
};

const STATUS_ORDER: NodeStatus[] = [
  'solid',
  'partial',
  'stale',
  'blocked',
  'unassessed',
  'not_applicable',
];

const ROLE_LABELS: Record<string, string> = {
  critical: 'Critical',
  required: 'Required',
  optional: 'Optional',
  alternative: 'Alternative',
};

const EDGE_LABELS: Record<string, string> = {
  part_of: 'Part of',
  member_of: 'Member of',
  requires: 'Needs',
  suggests: 'Suggested next',
};

function gapNote(gaps: Gap[], status: NodeStatus): string | null {
  if (gaps.length === 0) return null;
  if (status === 'unassessed' || status === 'not_applicable') return null;
  if (gaps.some((gap) => gap.edge.role === 'critical')) {
    return 'Critical gaps block this group until they are assessed.';
  }
  if (gaps.some((gap) => gap.edge.role === 'required')) {
    return 'Required gaps keep this group in progress.';
  }
  return 'Optional gaps are listed here, but they never block this group.';
}

function MiniStatus({ status }: { status: NodeStatus }) {
  return (
    <span className={`mini-status status-${status}`}>
      <span className="status-dot" aria-hidden="true" />
      {STATUS_LABELS[status]}
    </span>
  );
}

function MemberRow({
  node,
  status,
  role,
  onSelect,
  isGap,
}: {
  node: CapabilityNode;
  status: NodeStatus;
  role?: string;
  onSelect: (id: string) => void;
  isGap: boolean;
}) {
  return (
    <button type="button" className="member-row" onClick={() => onSelect(node.id)}>
      <span className="member-row-main">
        <span className="member-title">{node.title}</span>
        <span className="member-meta">
          <MiniStatus status={status} />
          {role ? (
            <span className={`role-chip role-${role}`}>{ROLE_LABELS[role] ?? role}</span>
          ) : null}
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

export function Inspector({
  selectedId,
  binding,
  states,
  onSelect,
  onReconfirm,
  onClear,
}: {
  selectedId: string | null;
  binding: Binding;
  states: StateMap;
  onSelect: (id: string) => void;
  onReconfirm: (id: string) => void;
  onClear: () => void;
}) {
  const counts = getStatusCounts(states);
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
  const node = selectedId ? CAPABILITY_BY_ID[selectedId] : null;

  return (
    <aside className="inspector" aria-label="Capability details">
      <div className="inspector-scroll">
        {!node ? (
          <div className="inspector-summary">
            <header className="inspector-header">
              <span className="eyebrow">This context</span>
              <h2 className="inspector-title">{binding.native}</h2>
              <p className="inspector-lede">{binding.description}</p>
            </header>

            <div className="context-note">
              <span className="context-note-mark" aria-hidden="true" />
              {CONTEXT_NOTES[binding.id]}
            </div>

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
                Pick a capability on the map. Groups open into their members. Optional gaps never
                block a group; critical gaps do.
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
                {node.kind === 'group' ? 'Group' : 'Capability'} ·{' '}
                {REGIONS[node.region].name}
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
                <StatusPill status={states[node.id]?.status ?? 'unassessed'} />
                <span
                  className="region-chip"
                  style={
                    {
                      '--region-ink': REGIONS[node.region].ink,
                    } as CSSProperties
                  }
                >
                  {REGIONS[node.region].name}
                </span>
                <span className="context-chip">{binding.native}</span>
              </div>
            </header>

            {node.summary ? <p className="inspector-lede">{node.summary}</p> : null}

            <section className="inspector-section" aria-labelledby="status-heading">
              <h3 id="status-heading" className="section-heading">
                Status
              </h3>
              <p className="inspector-copy">{STATUS_DESCRIPTIONS[states[node.id]?.status ?? 'unassessed']}</p>
              {states[node.id]?.status === 'stale'
                ? (() => {
                    const staleChildren =
                      node.kind === 'group' ? getStaleChildren(node.id, states) : [];
                    if (staleChildren.length === 0) {
                      return (
                        <p className="inspector-copy">
                          Last confirmed {formatConfirmed(states[node.id]?.confirmedAt) ?? 'a while ago'}.
                        </p>
                      );
                    }
                    return (
                      <p className="inspector-copy">
                        Waiting on{' '}
                        {staleChildren.map((child, index) => (
                          <span key={child.id}>
                            {index > 0 ? ', ' : ''}
                            <button
                              type="button"
                              className="inline-link"
                              onClick={() => onSelect(child.id)}
                            >
                              {child.title}
                            </button>
                          </span>
                        ))}
                        .
                      </p>
                    );
                  })()
                : null}
              {states[node.id]?.status === 'not_applicable' && states[node.id]?.note ? (
                <p className="inspector-note">{states[node.id]?.note}</p>
              ) : null}
            </section>

            {node.kind === 'atom' ? (
              <section className="inspector-section" aria-labelledby="descriptor-heading">
                <h3 id="descriptor-heading" className="section-heading">
                  {states[node.id]?.descriptor ? 'What you can do' : 'Assessment'}
                </h3>
                {states[node.id]?.descriptor ? (
                  <blockquote className="descriptor">
                    {states[node.id]?.descriptor}
                  </blockquote>
                ) : states[node.id]?.status === 'not_applicable' ? (
                  <p className="inspector-copy">
                    This capability is outside the {binding.native} context.
                  </p>
                ) : (
                  <p className="inspector-copy">
                    {binding.id === 'global' && node.region === 'language'
                      ? 'Choose Japanese or Russian to assess this capability.'
                      : 'Nothing has been confirmed here in this context yet.'}
                  </p>
                )}
                {states[node.id]?.confirmedAt &&
                states[node.id]?.status !== 'unassessed' &&
                states[node.id]?.status !== 'not_applicable' ? (
                  <div className="confirmed-row">
                    <span>
                      Last confirmed {formatConfirmed(states[node.id]?.confirmedAt)}
                    </span>
                    {states[node.id]?.status === 'stale' ? (
                      <button
                        type="button"
                        className="text-button"
                        onClick={() => onReconfirm(node.id)}
                      >
                        <RefreshIcon />
                        Re-confirm today
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </section>
            ) : (
              <section className="inspector-section" aria-labelledby="members-heading">
                <h3 id="members-heading" className="section-heading">
                  Capabilities in this group
                </h3>
                <div className="member-list">
                  {getChildren(node.id).map((edge) => {
                    const child = CAPABILITY_BY_ID[edge.src];
                    const childState = states[child.id]?.status ?? 'unassessed';
                    return (
                      <MemberRow
                        key={edge.id}
                        node={child}
                        status={childState}
                        role={edge.role}
                        onSelect={onSelect}
                        isGap={childState === 'unassessed'}
                      />
                    );
                  })}
                </div>
                {(() => {
                  const note = gapNote(
                    getGaps(node.id, states),
                    states[node.id]?.status ?? 'unassessed',
                  );
                  return note ? <p className="inspector-note">{note}</p> : null;
                })()}
              </section>
            )}

            <section className="inspector-section" aria-labelledby="connections-heading">
              <h3 id="connections-heading" className="section-heading">
                Connections
              </h3>
              <div className="connection-list">
                {(() => {
                  const seen = new Set<string>();
                  const rows: Array<{ key: string; node: CapabilityNode; label: string }> = [];
                  for (const parentEdge of getParents(node.id)) {
                    const target = CAPABILITY_BY_ID[parentEdge.dst];
                    if (!target || seen.has(target.id)) continue;
                    seen.add(target.id);
                    rows.push({
                      key: parentEdge.id,
                      node: target,
                      label: EDGE_LABELS[parentEdge.kind] ?? 'Connected to',
                    });
                  }
                  for (const item of EDGES) {
                    if (item.src !== node.id) continue;
                    if (item.kind !== 'requires' && item.kind !== 'suggests') continue;
                    const target = CAPABILITY_BY_ID[item.dst];
                    if (!target || seen.has(target.id)) continue;
                    seen.add(target.id);
                    rows.push({
                      key: item.id,
                      node: target,
                      label: EDGE_LABELS[item.kind] ?? 'Connected to',
                    });
                  }
                  if (rows.length === 0) {
                    return (
                      <p className="inspector-copy">Stands on its own in this map.</p>
                    );
                  }
                  return rows.map((row) => (
                    <ConnectionRow
                      key={row.key}
                      node={row.node}
                      status={states[row.node.id]?.status ?? 'unassessed'}
                      label={row.label}
                      onSelect={onSelect}
                    />
                  ));
                })()}
              </div>
            </section>
          </div>
        )}
      </div>
    </aside>
  );
}
