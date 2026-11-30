import type { CSSProperties } from 'react';
import type { Region } from '@/lib/skill-graph';

export function CanvasLegend({
  regions,
  counts,
  onFocusRegion,
}: {
  regions: Region[];
  counts: Record<string, { assessed: number; total: number }>;
  onFocusRegion: (regionId: string) => void;
}) {
  return (
    <div className="canvas-legend">
      <div className="legend-regions" role="group" aria-label="Regions">
        {regions.map((region) => {
          const count = counts[region.id] ?? { assessed: 0, total: 0 };
          return (
            <button
              key={region.id}
              type="button"
              className="legend-region"
              style={{ '--region-ink': region.ink } as CSSProperties}
              onClick={() => onFocusRegion(region.id)}
              title={`Focus the ${region.name} region. ${count.assessed} of ${count.total} assessed in this context.`}
            >
              <span className="legend-swatch" aria-hidden="true" />
              <span>{region.name}</span>
              <span className="legend-count">
                {count.assessed}
                <span className="legend-count-total">/{count.total}</span>
              </span>
            </button>
          );
        })}
      </div>

      <div className="legend-lines" aria-label="Line types">
        <span className="legend-line">
          <span className="legend-line-sample legend-line-structural" aria-hidden="true" />
          belongs to
        </span>
        <span className="legend-line">
          <span className="legend-line-sample legend-line-requires" aria-hidden="true" />
          needs
        </span>
        <span className="legend-line">
          <span className="legend-line-sample legend-line-suggests" aria-hidden="true" />
          suggests
        </span>
      </div>

      <p className="legend-hint">
        Drag to pan <span aria-hidden="true">·</span> pinch or <kbd>⌘</kbd> scroll to zoom
      </p>
    </div>
  );
}
