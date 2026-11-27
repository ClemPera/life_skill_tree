import type { CSSProperties } from 'react';
import { REGIONS, getRegionNodes, type RegionId } from '@/lib/skill-graph';

const REGION_ORDER: RegionId[] = ['language', 'tool'];

export function CanvasLegend({
  onFocusRegion,
}: {
  onFocusRegion: (region: RegionId) => void;
}) {
  return (
    <div className="canvas-legend">
      <div className="legend-regions" role="group" aria-label="Regions">
        {REGION_ORDER.map((regionId) => {
          const region = REGIONS[regionId];
          const count = getRegionNodes(regionId).length;
          return (
            <button
              key={regionId}
              type="button"
              className="legend-region"
              style={{ '--region-ink': region.ink } as CSSProperties}
              onClick={() => onFocusRegion(regionId)}
              title={`Focus the ${region.name} region`}
            >
              <span className="legend-swatch" aria-hidden="true" />
              <span>{region.name}</span>
              <span className="legend-count">{count}</span>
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
