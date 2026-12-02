import { FitIcon, MinusIcon, PlusIcon, ResetIcon } from './icons';

export function CanvasControls({
  zoom,
  onZoomIn,
  onZoomOut,
  onFit,
  onReset,
}: {
  zoom: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFit: () => void;
  onReset: () => void;
}) {
  return (
    <div className="canvas-controls" data-canvas-control role="group" aria-label="Map view">
      <button type="button" className="map-button" onClick={onZoomOut} aria-label="Zoom out" title="Zoom out">
        <MinusIcon />
      </button>
      <span className="map-zoom" aria-hidden="true">
        {Math.round(zoom * 100)}%
      </span>
      <button type="button" className="map-button" onClick={onZoomIn} aria-label="Zoom in" title="Zoom in">
        <PlusIcon />
      </button>
      <span className="map-rule" aria-hidden="true" />
      <button type="button" className="map-button" onClick={onFit} aria-label="Fit the whole map" title="Fit the whole map">
        <FitIcon />
      </button>
      <button
        type="button"
        className="map-button"
        onClick={onReset}
        aria-label="Reset the view to the center"
        title="Reset the view"
      >
        <ResetIcon />
      </button>
    </div>
  );
}
