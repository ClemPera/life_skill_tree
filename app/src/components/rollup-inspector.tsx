'use client';

import { useState } from 'react';
import type { RemoveBranchResult } from '@/lib/api/types';
import {
  EDGE_LABELS,
  ROLE_LABELS,
  STATUS_LABELS,
  STATUS_ORDER,
  type TreeNode,
} from '@/lib/skill-graph';
import { StatusRow } from './status';
import { TrashIcon } from './icons';
import { countLabel, type Rollup } from './tree-utils';

function kindNoun(node: TreeNode): string {
  if (node.kind === 'branch') return 'branch';
  if (node.kind === 'domain') return 'domain';
  if (node.kind === 'group') return 'group';
  return 'map';
}

export function RollupInspector({
  node,
  rollup,
  onSelect,
  onRemoveBranch,
}: {
  node: TreeNode;
  rollup: Rollup;
  onSelect: (key: string) => void;
  onRemoveBranch?: (branchId: string) => Promise<RemoveBranchResult>;
}) {
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const visibleGaps = rollup.gaps.slice(0, 14);
  const remaining = rollup.gaps.length - visibleGaps.length;

  const remove = async () => {
    if (!node.branch || !onRemoveBranch || pending) return;
    setPending(true);
    setError(null);
    try {
      await onRemoveBranch(node.branch.id);
    } catch (removeError) {
      setError(
        removeError instanceof Error && removeError.message
          ? removeError.message
          : 'That branch could not be removed. Try again.',
      );
      setPending(false);
    }
  };

  return (
    <>
      <section className="inspector-section" aria-labelledby="rollup-heading">
        <h3 id="rollup-heading" className="section-heading">
          Rollup
        </h3>
        <p className="inspector-copy">
          {rollup.total === 0
            ? `No capabilities are on this ${kindNoun(node)} yet.`
            : `${countLabel(rollup.total, 'capability', 'capabilities')} on this ${kindNoun(node)}. ${rollup.assessed} confirmed.`}
        </p>
        <div className={`distribution-bar ${rollup.total === 0 ? 'is-empty' : ''}`} aria-hidden="true">
          {STATUS_ORDER.filter((status) => rollup.counts[status] > 0).map((status) => (
            <span
              key={status}
              className={`distribution-segment status-${status}`}
              style={{ flexGrow: rollup.counts[status] }}
            />
          ))}
        </div>
        <ul className="status-list">
          {STATUS_ORDER.map((status) => (
            <StatusRow key={status} status={status} count={rollup.counts[status]} />
          ))}
        </ul>
      </section>

      <section className="inspector-section" aria-labelledby="gaps-heading">
        <h3 id="gaps-heading" className="section-heading">
          Gaps <span className="section-count">{rollup.gaps.length}</span>
        </h3>
        {rollup.gaps.length === 0 ? (
          <p className="inspector-copy">
            No open gaps. Every required capability in this {kindNoun(node)} is accounted for.
          </p>
        ) : (
          <>
            <p className="inspector-copy">
              Missing capabilities, most blocking first. Roles come from the model, not from a
              score.
            </p>
            <div className="gap-list">
              {visibleGaps.map((gap) => {
                const body = (
                  <>
                    <span className="gap-main">
                      <span className="gap-title">{gap.title}</span>
                      <span className="gap-meta">
                        <span className={`chip role-${gap.role}`}>{ROLE_LABELS[gap.role]}</span>
                        <span className={`gap-status status-${gap.status}`}>
                          {STATUS_LABELS[gap.status]}
                        </span>
                        {gap.stale ? <span className="gap-stale">Needs refresh</span> : null}
                      </span>
                    </span>
                    <span className="gap-edge" title={EDGE_LABELS[gap.kind]}>
                      {EDGE_LABELS[gap.kind]}
                    </span>
                  </>
                );
                return gap.targetKey ? (
                  <button
                    key={gap.capabilityId}
                    type="button"
                    className="gap-row is-linked"
                    onClick={() => onSelect(gap.targetKey!)}
                    aria-label={`${gap.title}, ${ROLE_LABELS[gap.role]} gap, ${STATUS_LABELS[gap.status]}. Open.`}
                  >
                    {body}
                  </button>
                ) : (
                  <div key={gap.capabilityId} className="gap-row">
                    {body}
                  </div>
                );
              })}
            </div>
            {remaining > 0 ? (
              <p className="gap-more">
                And {countLabel(remaining, 'more gap')} in this {kindNoun(node)}.
              </p>
            ) : null}
          </>
        )}
      </section>

      {node.kind === 'branch' && node.branch && onRemoveBranch ? (
        <section className="danger-section" aria-labelledby="remove-heading">
          <h3 id="remove-heading" className="section-heading">
            Remove branch
          </h3>
          {confirming ? (
            <div className="confirm-box">
              <p className="confirm-copy">
                Remove <strong>{node.label}</strong> and archive its ratings? You can add it again
                from the catalog later.
              </p>
              <div className="form-actions">
                <button
                  type="button"
                  className="danger-button"
                  disabled={pending}
                  onClick={() => void remove()}
                >
                  {pending ? 'Removing…' : 'Remove branch'}
                </button>
                <button
                  type="button"
                  className="text-button"
                  disabled={pending}
                  onClick={() => {
                    setConfirming(false);
                    setError(null);
                  }}
                >
                  Cancel
                </button>
              </div>
              {error ? (
                <p className="inline-error" role="alert">
                  {error}
                </p>
              ) : null}
            </div>
          ) : (
            <button type="button" className="text-button danger-link" onClick={() => setConfirming(true)}>
              <TrashIcon />
              Remove this branch
            </button>
          )}
        </section>
      ) : null}
    </>
  );
}
