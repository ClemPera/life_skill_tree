'use client';

import { useEffect, useRef } from 'react';
import { STATUS_ORDER, type SkillTree } from '@/lib/skill-graph';
import { CloseIcon } from './icons';
import { STATUS_HINTS, STATUS_LABELS } from './status';

const STATUS_SWATCH: Record<string, string> = {
  solid: 'is-filled',
  partial: 'is-filled',
  stale: 'is-ring',
  blocked: 'is-filled',
  unassessed: 'is-hollow',
  not_applicable: 'is-hollow',
};

export function Legend({ tree, onClose }: { tree: SkillTree; onClose: () => void }) {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Element | null;
      if (rootRef.current?.contains(target)) return;
      if (target?.closest('[data-legend-toggle]')) return;
      onClose();
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [onClose]);

  return (
    <div ref={rootRef} className="legend-popover" role="dialog" aria-label="Map legend" id="skill-legend">
      <div className="legend-head">
        <span className="eyebrow">Reading the map</span>
        <button type="button" className="icon-button" aria-label="Close legend" onClick={onClose}>
          <CloseIcon />
        </button>
      </div>

      <section className="legend-section" aria-labelledby="legend-status-heading">
        <h3 id="legend-status-heading" className="legend-heading">
          Status
        </h3>
        <ul className="legend-status-list">
          {STATUS_ORDER.map((status) => (
            <li key={status} className="legend-status-row">
              <span
                className={`legend-swatch status-${status} ${STATUS_SWATCH[status] ?? 'is-hollow'}`}
                aria-hidden="true"
              />
              <span className="legend-status-text">
                <span className="legend-status-label">{STATUS_LABELS[status]}</span>
                <span className="legend-status-hint">{STATUS_HINTS[status]}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="legend-section" aria-labelledby="legend-shape-heading">
        <h3 id="legend-shape-heading" className="legend-heading">
          Nodes
        </h3>
        <ul className="legend-shape-list">
          <li>
            <span className="legend-node-mark legend-mark-domain" aria-hidden="true" />
            Domain spoke
          </li>
          <li>
            <span className="legend-node-mark legend-mark-branch" aria-hidden="true" />
            Branch. Select it, or use the badge to expand.
          </li>
          <li>
            <span className="legend-node-mark legend-mark-group" aria-hidden="true" />
            Group of capabilities
          </li>
          <li>
            <span className="legend-node-mark legend-mark-atom" aria-hidden="true" />
            Capability you assess
          </li>
        </ul>
      </section>

      <section className="legend-section" aria-labelledby="legend-domain-heading">
        <h3 id="legend-domain-heading" className="legend-heading">
          Domains
        </h3>
        <div className="legend-domains">
          {Object.values(tree.domainsById).map((domain) => (
            <span key={domain.id} className="legend-domain">
              <span className="legend-domain-dot" style={{ background: domain.ink }} aria-hidden="true" />
              {domain.name}
            </span>
          ))}
        </div>
      </section>

      <p className="legend-hint">
        Drag to pan. Scroll or pinch to zoom. Tab into the map, arrow keys move between nodes, and
        <kbd>E</kbd> expands a branch.
      </p>
    </div>
  );
}
