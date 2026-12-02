'use client';

import { Fragment, useMemo } from 'react';
import type { CSSProperties } from 'react';
import type { RemoveBranchResult } from '@/lib/api/types';
import {
  STATUS_LABELS,
  STATUS_ORDER,
  type DeleteAssessmentInput,
  type DeleteAssessmentResult,
  type AssessmentPayload,
  type NodeState,
  type PutAssessmentInput,
  type SkillTree,
  type TreeNode,
} from '@/lib/skill-graph';
import { AtomInspector } from './atom-inspector';
import { RollupInspector } from './rollup-inspector';
import { CloseIcon } from './icons';
import { StatusPill, STATUS_HINTS } from './status';
import {
  branchContextFor,
  countLabel,
  pathKeys,
  rollupFor,
  type Rollup,
} from './tree-utils';

const KIND_LABEL: Record<TreeNode['kind'], string> = {
  you: 'Center',
  domain: 'Domain',
  branch: 'Branch',
  group: 'Group',
  atom: 'Capability',
};

export function Inspector({
  tree,
  states,
  parents,
  capabilityKeys,
  capabilityTitles,
  selectedKey,
  onSelect,
  onClose,
  onAssess,
  onRemoveAssessment,
  onRemoveBranch,
  mobile,
  mobileOpen,
}: {
  tree: SkillTree;
  states: Record<string, NodeState>;
  parents: Map<string, string | null>;
  capabilityKeys: Record<string, string[]>;
  capabilityTitles: Record<string, string>;
  selectedKey: string | null;
  onSelect: (key: string) => void;
  onClose: () => void;
  onAssess: (input: PutAssessmentInput) => Promise<AssessmentPayload>;
  onRemoveAssessment: (input: DeleteAssessmentInput) => Promise<DeleteAssessmentResult>;
  onRemoveBranch: (branchId: string) => Promise<RemoveBranchResult>;
  mobile: boolean;
  mobileOpen: boolean;
}) {
  const node = selectedKey ? tree.byKey[selectedKey] ?? null : null;
  const state = node?.stateKey ? states[node.stateKey] : undefined;
  const domain = node?.domainId ? tree.domainsById[node.domainId] ?? null : null;
  const context = node ? branchContextFor(tree, parents, node.key) : null;

  const rollup = useMemo<Rollup | null>(
    () =>
      node
        ? rollupFor(node, states, capabilityKeys, capabilityTitles)
        : null,
    [node, states, capabilityKeys, capabilityTitles],
  );

  const overall = useMemo(
    () => rollupFor(tree.you, states, capabilityKeys, capabilityTitles),
    [tree, states, capabilityKeys, capabilityTitles],
  );

  const path = node
    ? pathKeys(parents, node.key)
        .map((key) => tree.byKey[key])
        .filter((entry): entry is TreeNode => Boolean(entry))
    : [];

  const hidden = mobile && !mobileOpen;

  return (
    <aside
      className={`inspector ${mobile ? 'is-drawer' : ''} ${mobileOpen ? 'is-open' : ''}`}
      aria-label="Node details"
      aria-hidden={hidden ? true : undefined}
      inert={hidden ? true : undefined}
    >
      <div className="inspector-scroll">
        {!node || !rollup ? (
          <div className="inspector-overview">
            <span className="eyebrow">Overview</span>
            <h2 className="inspector-title">Your map</h2>
            <p className="inspector-lede">
              Select a branch, group, or capability to look closely. The center is you; the six
              spokes are the domains.
            </p>
            <div className={`distribution-bar ${overall.total === 0 ? 'is-empty' : ''}`} aria-hidden="true">
              {STATUS_ORDER.filter((status) => overall.counts[status] > 0).map((status) => (
                <span
                  key={status}
                  className={`distribution-segment status-${status}`}
                  style={{ flexGrow: overall.counts[status] }}
                />
              ))}
            </div>
            <p className="inspector-fineprint">
              {countLabel(overall.total, 'capability', 'capabilities')} across every domain.
              Descriptors only, no scores.
            </p>
            <ul className="overview-hints">
              <li>
                <strong>Assess an atom.</strong> Pick the descriptor that matches what you can do
                today, then add a note if it helps.
              </li>
              <li>
                <strong>Read a rollup.</strong> Groups, branches, and domains gather their
                capabilities. Gaps name what is missing and why it matters.
              </li>
              <li>
                <strong>Grow it.</strong> Use the add button to bring a catalog branch onto the map,
                or name one that is yours.
              </li>
            </ul>
          </div>
        ) : (
          <div className="inspector-detail">
            <div className="inspector-topline">
              <span className="eyebrow">{KIND_LABEL[node.kind]}</span>
              <button
                type="button"
                className="icon-button"
                aria-label={mobile ? 'Hide details' : 'Close details'}
                onClick={onClose}
              >
                <CloseIcon />
              </button>
            </div>

            <nav className="crumbs" aria-label="Location in the tree">
              {path.slice(0, -1).map((ancestor, index) => (
                <Fragment key={ancestor.key}>
                  {index > 0 ? <span className="crumb-sep" aria-hidden="true">/</span> : null}
                  <button
                    type="button"
                    className="crumb"
                    onClick={() => onSelect(ancestor.key)}
                    title={`Go to ${ancestor.label}`}
                  >
                    {ancestor.label}
                  </button>
                </Fragment>
              ))}
              {path.length > 1 ? (
                <>
                  <span className="crumb-sep" aria-hidden="true">/</span>
                  <span className="crumb-current">{path[path.length - 1].label}</span>
                </>
              ) : null}
            </nav>

            <header className="inspector-header">
              <h2 className="inspector-title">{node.label}</h2>
              <div className="inspector-meta">
                {(node.kind === 'atom' || node.kind === 'group') && (
                  <StatusPill status={state?.status ?? 'unassessed'} />
                )}
                {domain ? (
                  <span
                    className="domain-chip"
                    style={{ '--domain-ink': domain.ink } as CSSProperties}
                  >
                    <span className="domain-chip-dot" aria-hidden="true" />
                    {domain.name}
                  </span>
                ) : null}
                {context?.branch && node.kind !== 'branch' ? (
                  <span className="context-chip">{context.branch.label}</span>
                ) : null}
              </div>
              {(node.kind === 'atom' || node.kind === 'group') && (
                <p className="status-hint">{STATUS_HINTS[state?.status ?? 'unassessed']}</p>
              )}
            </header>

            {node.kind === 'atom' ? (
              <AtomInspector
                tree={tree}
                node={node}
                state={state}
                onAssess={onAssess}
                onRemoveAssessment={onRemoveAssessment}
              />
            ) : (
              <RollupInspector
                node={node}
                rollup={rollup}
                onSelect={onSelect}
                onRemoveBranch={onRemoveBranch}
              />
            )}

            {node.kind === 'group' && (
              <p className="inspector-fineprint">
                {STATUS_LABELS[state?.status ?? 'unassessed']} is a rollup of the capabilities
                inside this group.
              </p>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
