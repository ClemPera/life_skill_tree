import type { NodeStatus, SkillTree } from '@/lib/skill-graph';
import { DomainSummary } from './domain-summary';
import { BranchMark, LegendIcon, PlusIcon } from './icons';
import { Legend } from './legend';
import { SearchBox } from './search-box';

export function Chrome({
  tree,
  parents,
  domainCounts,
  legendOpen,
  onToggleLegend,
  onCloseLegend,
  onAdd,
  onJump,
  onFocusDomain,
}: {
  tree: SkillTree;
  parents: Map<string, string | null>;
  domainCounts: Record<string, Partial<Record<NodeStatus, number>>>;
  legendOpen: boolean;
  onToggleLegend: () => void;
  onCloseLegend: () => void;
  onAdd: () => void;
  onJump: (key: string) => void;
  onFocusDomain: (domainId: string) => void;
}) {
  return (
    <header className="chrome">
      <div className="chrome-brand">
        <span className="brand-mark" aria-hidden="true">
          <BranchMark />
        </span>
        <span className="brand-words">
          <span className="brand-title">
            Skill <em>Tree</em>
          </span>
          <span className="brand-sub">A personal atlas of what you can do</span>
        </span>
      </div>

      <div className="chrome-search">
        <SearchBox tree={tree} parents={parents} onJump={onJump} />
      </div>

      <div className="chrome-actions">
        <button type="button" className="add-button" onClick={onAdd} aria-label="Add a branch">
          <PlusIcon />
          <span>Add branch</span>
        </button>
        <button
          type="button"
          className={`legend-button ${legendOpen ? 'is-open' : ''}`}
          data-legend-toggle
          aria-label="Toggle the map legend"
          aria-expanded={legendOpen}
          aria-controls="skill-legend"
          onClick={onToggleLegend}
        >
          <LegendIcon />
          <span>Legend</span>
        </button>
      </div>

      <div className="chrome-domains">
        <DomainSummary tree={tree} domains={domainCounts} onFocus={onFocusDomain} />
      </div>

      {legendOpen ? <Legend tree={tree} onClose={onCloseLegend} /> : null}
    </header>
  );
}
