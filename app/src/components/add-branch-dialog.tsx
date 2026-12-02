'use client';

import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import type { AddBranchInput, AddBranchResult, BranchSummary } from '@/lib/api/types';
import type { Branch, SkillTree } from '@/lib/skill-graph';
import { CloseIcon, PlusIcon } from './icons';

function errorText(error: unknown): string {
  return error instanceof Error && error.message
    ? error.message
    : 'That branch could not be added. Try again.';
}

export function AddBranchDialog({
  tree,
  branches,
  contextBranch,
  preferredDomainId,
  onAdd,
  onClose,
}: {
  tree: SkillTree;
  branches: BranchSummary[];
  contextBranch: Branch | null;
  preferredDomainId: string | null;
  onAdd: (input: AddBranchInput) => Promise<AddBranchResult>;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [mode, setMode] = useState<'branch' | 'domain'>(contextBranch ? 'branch' : 'domain');
  const [domainId, setDomainId] = useState(
    preferredDomainId ?? contextBranch?.domainId ?? tree.domains[0]?.domainId ?? '',
  );
  const [label, setLabel] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    const frame = window.requestAnimationFrame(() => {
      dialog.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    });
    return () => {
      window.cancelAnimationFrame(frame);
      if (dialog.open) dialog.close();
    };
  }, []);

  const run = async (input: AddBranchInput) => {
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      await onAdd(input);
      onClose();
    } catch (addError) {
      setError(errorText(addError));
      setPending(false);
    }
  };

  const entries = branches
    .filter((branch) =>
      mode === 'branch' && contextBranch
        ? branch.parentId === contextBranch.id
        : branch.parentId === null && branch.domainId === domainId,
    )
    .sort((a, b) => a.label.localeCompare(b.label));

  const available = entries.filter((entry) => !entry.active);
  const currentDomain = tree.domainsById[domainId] ?? null;

  const submitName = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = label.trim();
    if (trimmed === '') return;
    void run(
      mode === 'branch' && contextBranch
        ? { parentId: contextBranch.id, label: trimmed }
        : { domainId, label: trimmed },
    );
  };

  return (
    <dialog
      ref={dialogRef}
      className="add-dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current) onClose();
      }}
    >
      <div className="add-dialog-inner">
        <div className="add-dialog-head">
          <div>
            <span className="eyebrow">Grow the tree</span>
            <h2 id={titleId} className="add-dialog-title">
              {mode === 'branch' && contextBranch
                ? `Add inside ${contextBranch.label}`
                : 'Add a branch'}
            </h2>
          </div>
          <button type="button" className="icon-button" aria-label="Close add branch dialog" onClick={onClose}>
            <CloseIcon />
          </button>
        </div>

        {mode === 'branch' && contextBranch ? (
          <div className="add-context">
            <span className="add-context-label">
              Parent branch
              <span className="add-context-name">{contextBranch.label}</span>
            </span>
            <button
              type="button"
              className="text-button"
              onClick={() => {
                setMode('domain');
                setDomainId(contextBranch.domainId);
              }}
            >
              Add at the domain root instead
            </button>
          </div>
        ) : (
          <div className="domain-picker" role="group" aria-label="Choose a domain">
            {tree.domains.map((node) => {
              const domain = node.domainId ? tree.domainsById[node.domainId] : null;
              if (!domain) return null;
              return (
                <button
                  key={domain.id}
                  type="button"
                  className={`domain-pick ${domainId === domain.id ? 'is-active' : ''}`}
                  aria-pressed={domainId === domain.id}
                  onClick={() => setDomainId(domain.id)}
                >
                  <span className="domain-pick-dot" style={{ background: domain.ink }} aria-hidden="true" />
                  {domain.name}
                </button>
              );
            })}
          </div>
        )}

        <section className="add-section" aria-labelledby="add-catalog-heading">
          <h3 id="add-catalog-heading" className="add-section-heading">
            {mode === 'branch' && contextBranch
              ? `Catalog under ${contextBranch.label}`
              : `Catalog in ${currentDomain?.name ?? 'this domain'}`}
          </h3>
          {entries.length === 0 ? (
            <p className="add-empty">Nothing is catalogued here yet. Name a branch below to start.</p>
          ) : (
            <div className="catalog-list">
              {entries.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  className={`catalog-row ${entry.active ? 'is-active' : ''}`}
                  disabled={entry.active || pending}
                  onClick={() => void run({ branchId: entry.id })}
                >
                  <span className="catalog-main">
                    <span className="catalog-label">{entry.label}</span>
                    <span className="catalog-meta">
                      {entry.isSuggested ? 'Suggested' : 'Catalog'}
                      {entry.active ? ' · Already on your tree' : ''}
                    </span>
                  </span>
                  <span className="catalog-action">
                    {entry.active ? (
                      <span className="catalog-added">Added</span>
                    ) : (
                      <>
                        <PlusIcon />
                        Add
                      </>
                    )}
                  </span>
                </button>
              ))}
            </div>
          )}
          {available.length === 0 && entries.length > 0 ? (
            <p className="add-note">Every catalog entry here is already on your tree.</p>
          ) : null}
        </section>

        <form className="add-form" onSubmit={submitName}>
          <label className="add-field">
            <span className="add-field-label">
              Or name a new branch <span className="add-field-optional">(optional)</span>
            </span>
            <input
              data-autofocus
              type="text"
              className="add-input"
              value={label}
              maxLength={48}
              placeholder={
                mode === 'branch' && contextBranch
                  ? `A branch inside ${contextBranch.label}`
                  : 'e.g. Japanese'
              }
              onChange={(event) => setLabel(event.target.value)}
            />
          </label>
          <div className="add-actions">
            <button type="button" className="text-button" onClick={onClose} disabled={pending}>
              Cancel
            </button>
            <button
              type="submit"
              className="primary-button"
              disabled={pending || label.trim() === ''}
            >
              {pending ? 'Adding…' : 'Add branch'}
            </button>
          </div>
          {error ? (
            <p className="add-error" role="alert">
              {error}
            </p>
          ) : null}
        </form>
      </div>
    </dialog>
  );
}
