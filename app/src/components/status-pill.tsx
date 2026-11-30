import type { NodeStatus } from '@/lib/skill-graph';

export const STATUS_LABELS: Record<NodeStatus, string> = {
  solid: 'Solid',
  partial: 'In progress',
  blocked: 'Blocked',
  unassessed: 'Not assessed',
  stale: 'Needs refresh',
  not_applicable: 'Not applicable',
};

export const STATUS_DESCRIPTIONS: Record<NodeStatus, string> = {
  solid: 'Reliably in place.',
  partial: 'Some of this is in place; other parts are still open.',
  blocked: 'A critical capability is missing, so this is not solid yet.',
  unassessed: 'Nothing here has been assessed in this context.',
  stale: 'Confirmed a while ago. Re-confirm to keep the map honest.',
  not_applicable: 'This capability does not apply in this context.',
};

export function statusLabel(status: NodeStatus): string {
  return STATUS_LABELS[status];
}

export function MiniStatus({ status }: { status: NodeStatus }) {
  return (
    <span className={`mini-status status-${status}`}>
      <span className="status-dot" aria-hidden="true" />
      {STATUS_LABELS[status]}
    </span>
  );
}

export function StatusPill({
  status,
  className = '',
}: {
  status: NodeStatus;
  className?: string;
}) {
  return (
    <span className={`status-pill status-${status} ${className}`.trim()}>
      <span className="status-dot" aria-hidden="true" />
      {STATUS_LABELS[status]}
    </span>
  );
}
