import type { CSSProperties } from 'react';
import { BINDINGS, type BindingId } from '@/lib/skill-graph';

export function BindingSelector({
  value,
  onChange,
}: {
  value: BindingId;
  onChange: (binding: BindingId) => void;
}) {
  return (
    <div className="binding-selector" role="group" aria-label="Context">
      {BINDINGS.map((binding) => {
        const active = binding.id === value;
        return (
          <button
            key={binding.id}
            type="button"
            className={`binding-option ${active ? 'is-active' : ''}`}
            style={{ '--binding-color': binding.color } as CSSProperties}
            aria-pressed={active}
            aria-label={`${binding.label} context`}
            title={binding.description}
            onClick={() => onChange(binding.id)}
          >
            <span className="binding-dot" aria-hidden="true" />
            <span className="binding-native">{binding.native}</span>
          </button>
        );
      })}
    </div>
  );
}
