import { STATUS_ORDER, domainTotals, type SkillTree } from '@/lib/skill-graph';
import type { NodeStatus } from '@/lib/skill-graph';

export function DomainSummary({
  tree,
  domains,
  onFocus,
}: {
  tree: SkillTree;
  domains: Record<string, Partial<Record<NodeStatus, number>>>;
  onFocus: (domainId: string) => void;
}) {
  const totals = domainTotals(tree, domains);

  return (
    <div className="domain-summary" role="group" aria-label="Status by domain">
      {tree.domains.map((node) => {
        const domain = node.domainId ? tree.domainsById[node.domainId] : null;
        if (!domain) return null;
        const counts = domains[domain.id] ?? {};
        const total = totals[domain.id]?.total ?? 0;
        const assessed = totals[domain.id]?.assessed ?? 0;
        return (
          <button
            key={domain.id}
            type="button"
            className="domain-summary-item"
            onClick={() => onFocus(domain.id)}
            title={`${domain.name}: ${assessed} of ${total} capabilities assessed`}
            aria-label={`${domain.name} domain. ${assessed} of ${total} capabilities assessed. Focus this domain.`}
          >
            <span className="domain-summary-dot" style={{ background: domain.ink }} aria-hidden="true" />
            <span className="domain-summary-name">{domain.name}</span>
            <span className={`domain-bar ${total === 0 ? 'is-empty' : ''}`} aria-hidden="true">
              {STATUS_ORDER.filter((status) => (counts[status] ?? 0) > 0).map((status) => (
                <span
                  key={status}
                  className={`domain-bar-segment status-${status}`}
                  style={{ flexGrow: counts[status] }}
                />
              ))}
            </span>
            <span className="domain-summary-count">
              {assessed}
              <span className="domain-summary-total">/{total}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
