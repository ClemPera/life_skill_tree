import type { NodeStatus } from '@/lib/skill-graph';
import { STATUS_LABELS } from '@/lib/skill-graph';

export { STATUS_LABELS };

export const STATUS_HINTS: Record<NodeStatus, string> = {
  solid: 'You can do this reliably, without support.',
  partial: 'Some of this is in place, but it is not reliable yet.',
  stale: 'This was confirmed a while ago. Confirm it again to keep the map honest.',
  blocked: 'A critical capability is missing, so this cannot be solid yet.',
  unassessed: 'Nothing has been confirmed here yet.',
  not_applicable: 'This does not apply to you.',
};

export function StatusDot({ status }: { status: NodeStatus }) {
  return <span className={`status-dot status-${status}`} aria-hidden="true" />;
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
      <StatusDot status={status} />
      <span>{STATUS_LABELS[status]}</span>
    </span>
  );
}

export function StatusRow({ status, count }: { status: NodeStatus; count: number }) {
  return (
    <li className="status-row">
      <span className={`mine-status status-${status}`}>
        <StatusDot status={status} />
        {STATUS_LABELS[status]}
      </span>
      <span className="status-row-count">{count}</span>
    </li>
  );
}
