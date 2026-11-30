import { ChevronIcon, FitIcon, MinusIcon, PlusIcon } from './icons';

export function CanvasToolbar({
  zoom,
  assessedOnly,
  assessedCount,
  totalCount,
  isLayingOut,
  refreshing,
  onZoomIn,
  onZoomOut,
  onFit,
  onToggleAssessedOnly,
  onExpandAll,
  onCollapseAll,
  allCollapsed,
}: {
  zoom: number;
  assessedOnly: boolean;
  assessedCount: number;
  totalCount: number;
  isLayingOut: boolean;
  refreshing: boolean;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFit: () => void;
  onToggleAssessedOnly: () => void;
  onExpandAll: () => void;
  onCollapseAll: () => void;
  allCollapsed: boolean;
}) {
  return (
    <div className="canvas-toolbar">
      <div className="toolbar-cluster" role="group" aria-label="Zoom">
        <button
          type="button"
          className="icon-button"
          aria-label="Zoom out"
          title="Zoom out"
          onClick={onZoomOut}
        >
          <MinusIcon />
        </button>
        <span className="zoom-readout" aria-hidden="true">
          {Math.round(zoom * 100)}%
        </span>
        <button
          type="button"
          className="icon-button"
          aria-label="Zoom in"
          title="Zoom in"
          onClick={onZoomIn}
        >
          <PlusIcon />
        </button>
        <button
          type="button"
          className="icon-button"
          aria-label="Fit the map to the window"
          title="Fit the map"
          onClick={onFit}
        >
          <FitIcon />
        </button>
      </div>

      <div className="toolbar-cluster">
        <button
          type="button"
          className={`path-toggle ${assessedOnly ? 'is-on' : ''}`}
          aria-pressed={assessedOnly}
          onClick={onToggleAssessedOnly}
          title="Hide everything that is not assessed in this context"
        >
          <span className="toggle-track" aria-hidden="true">
            <span className="toggle-thumb" />
          </span>
          <span>Assessed path</span>
          <span className="path-toggle-count">
            {assessedCount}/{totalCount}
          </span>
        </button>
      </div>

      <div className="toolbar-cluster toolbar-cluster-end">
        {isLayingOut ? (
          <span className="toolbar-status" role="status">
            <span className="spinner" aria-hidden="true" />
            Laying out
          </span>
        ) : refreshing ? (
          <span className="toolbar-status" role="status">
            <span className="spinner" aria-hidden="true" />
            Updating
          </span>
        ) : null}
        <button
          type="button"
          className="text-button text-button-small"
          onClick={onExpandAll}
          disabled={!allCollapsed}
        >
          <ChevronIcon open />
          Expand all
        </button>
        <button
          type="button"
          className="text-button text-button-small"
          onClick={onCollapseAll}
          disabled={allCollapsed}
        >
          <ChevronIcon open={false} />
          Collapse groups
        </button>
      </div>
    </div>
  );
}
