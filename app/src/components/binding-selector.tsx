import type { CSSProperties } from 'react';
import { bindingNative, type BindingSummary } from '@/lib/skill-graph';
import { CloseIcon, PlusIcon } from './icons';

const BINDING_COLORS: Record<string, string> = {
  global: '#2b2620',
  ja: '#c2543a',
  ru: '#2f6f6a',
  guitar: '#a8792c',
};

export function BindingSelector({
  value,
  bindings,
  onChoose,
  onRemove,
}: {
  value: string;
  bindings: BindingSummary[];
  onChoose: (binding: BindingSummary) => void;
  onRemove: (binding: BindingSummary) => void;
}) {
  return (
    <div className="binding-selector" role="group" aria-label="Context">
      {bindings.map((binding) => {
        const active = binding.id === value;
        const color = BINDING_COLORS[binding.id] ?? '#837869';
        return (
          <span key={binding.id} className={`binding-slot ${active ? 'is-active' : ''}`}>
            <button
              type="button"
              className={[
                'binding-option',
                active ? 'is-active' : '',
                binding.active ? '' : 'is-inactive',
              ]
                .filter(Boolean)
                .join(' ')}
              style={{ '--binding-color': color } as CSSProperties}
              aria-pressed={active}
              aria-label={
                binding.active
                  ? `Switch to the ${binding.label} context`
                  : `Add the ${binding.label} context`
              }
              title={
                binding.active
                  ? `${binding.label} context`
                  : `Add the ${binding.label} context`
              }
              onClick={() => onChoose(binding)}
            >
              <span className="binding-dot" aria-hidden="true" />
              <span className="binding-native">{bindingNative(binding)}</span>
              {binding.active ? null : <PlusIcon className="binding-add-icon" />}
            </button>
            {active && binding.id !== 'global' ? (
              <button
                type="button"
                className="binding-remove"
                aria-label={`Remove the ${binding.label} context`}
                title={`Remove the ${binding.label} context`}
                onClick={() => onRemove(binding)}
              >
                <CloseIcon className="binding-remove-icon" />
              </button>
            ) : null}
          </span>
        );
      })}
    </div>
  );
}
