'use client';

import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import {
  descriptorsFor,
  formatConfirmed,
  laddersFor,
  type AssessmentPayload,
  type DeleteAssessmentInput,
  type DeleteAssessmentResult,
  type NodeState,
  type PutAssessmentInput,
  type SkillTree,
  type TreeNode,
} from '@/lib/skill-graph';

function errorText(error: unknown): string {
  return error instanceof Error && error.message
    ? error.message
    : 'That change did not save. Try again.';
}

function ladderName(tree: SkillTree, ladderId: string): string {
  return tree.ladders[ladderId]?.name ?? 'Ladder';
}

export function AtomInspector({
  tree,
  node,
  state,
  onAssess,
  onRemoveAssessment,
}: {
  tree: SkillTree;
  node: TreeNode;
  state: NodeState | undefined;
  onAssess: (input: PutAssessmentInput) => Promise<AssessmentPayload>;
  onRemoveAssessment: (input: DeleteAssessmentInput) => Promise<DeleteAssessmentResult>;
}) {
  const capability = node.capability;
  const ladders = capability ? laddersFor(capability) : [];
  const primaryLadderId = capability?.primaryLadderId ?? ladders[0] ?? null;
  const primaryDescriptors =
    capability && primaryLadderId ? descriptorsFor(capability, primaryLadderId) : [];
  const primaryCurrent = primaryLadderId
    ? state?.assessments.find((assessment) => assessment.ladderId === primaryLadderId)
    : undefined;
  const descriptor = primaryCurrent?.descriptor ?? state?.descriptor ?? '';
  const note = primaryCurrent?.note ?? state?.note ?? null;
  const confirmed = formatConfirmed(primaryCurrent?.confirmedAt ?? state?.confirmedAt);

  const [choice, setChoice] = useState(descriptor);
  const [noteDraft, setNoteDraft] = useState(note ?? '');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setChoice(descriptor);
    setNoteDraft(note ?? '');
    setError(null);
    setSaved(false);
  }, [node.key, descriptor, note]);

  if (!capability) {
    return <p className="inspector-copy">This node has no capability details.</p>;
  }

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!primaryLadderId || !choice || pending) return;
    setPending(true);
    setError(null);
    setSaved(false);
    try {
      await onAssess({
        capabilityId: capability.id,
        specificId: capability.specificId,
        ladderId: primaryLadderId,
        descriptor: choice,
        note: noteDraft.trim() === '' ? null : noteDraft.trim(),
      });
      setSaved(true);
    } catch (saveError) {
      setError(errorText(saveError));
    } finally {
      setPending(false);
    }
  };

  const clear = async () => {
    if (!primaryLadderId || !primaryCurrent || pending) return;
    setPending(true);
    setError(null);
    setSaved(false);
    try {
      await onRemoveAssessment({
        capabilityId: capability.id,
        specificId: capability.specificId,
        ladderId: primaryCurrent.ladderId,
      });
      setChoice('');
      setNoteDraft('');
    } catch (clearError) {
      setError(errorText(clearError));
    } finally {
      setPending(false);
    }
  };

  const secondaryLadders = ladders.filter((ladderId) => ladderId !== primaryLadderId);
  const primaryConfirmed = Boolean(primaryCurrent);

  return (
    <>
      <section className="inspector-section" aria-labelledby="current-assessment">
        <h3 id="current-assessment" className="section-heading">
          On record
        </h3>
        {descriptor ? (
          <div className="current-assessment">
            <blockquote className="descriptor">{descriptor}</blockquote>
            {note ? <p className="assessment-note">{note}</p> : null}
            <p className="confirmed-line">
              {state?.stale || state?.status === 'stale' ? 'Needs refresh · ' : ''}
              Confirmed {confirmed ?? 'a while ago'}
            </p>
          </div>
        ) : (
          <p className="inspector-copy">
            Nothing confirmed here yet. Pick the descriptor that matches what you can do today.
          </p>
        )}
      </section>

      <section className="inspector-section" aria-labelledby="assessment-heading">
        <h3 id="assessment-heading" className="section-heading">
          {primaryLadderId ? ladderName(tree, primaryLadderId) : 'Assessment'}
        </h3>
        {!primaryLadderId || primaryDescriptors.length === 0 ? (
          <p className="inspector-copy">
            No descriptors are authored for this capability yet, so it cannot be assessed.
          </p>
        ) : (
          <form className="assessment-form" onSubmit={save} aria-busy={pending}>
            <fieldset className="descriptor-set">
              <legend className="sr-only">Choose a descriptor</legend>
              {primaryDescriptors.map((option) => (
                <button
                  key={option}
                  type="button"
                  className={`descriptor-choice ${choice === option ? 'is-chosen' : ''}`}
                  aria-pressed={choice === option}
                  onClick={() => {
                    setChoice(option);
                    setSaved(false);
                  }}
                >
                  <span className="descriptor-choice-mark" aria-hidden="true" />
                  <span>{option}</span>
                </button>
              ))}
            </fieldset>

            <label className="field">
              <span className="field-label">Note (optional)</span>
              <input
                type="text"
                className="text-input"
                value={noteDraft}
                maxLength={160}
                placeholder="One line worth remembering"
                onChange={(event) => {
                  setNoteDraft(event.target.value);
                  setSaved(false);
                }}
              />
            </label>

            <div className="form-actions">
              <button type="submit" className="primary-button" disabled={!choice || pending}>
                {pending ? 'Saving…' : primaryCurrent ? 'Update assessment' : 'Save assessment'}
              </button>
              {primaryCurrent ? (
                <button type="button" className="text-button" disabled={pending} onClick={() => void clear()}>
                  Clear
                </button>
              ) : null}
              {saved ? (
                <span className="saved-note" role="status">
                  Saved
                </span>
              ) : null}
            </div>
            {error ? (
              <p className="inline-error" role="alert">
                {error}
              </p>
            ) : null}
          </form>
        )}
      </section>

      {secondaryLadders.length > 0 && primaryLadderId ? (
        <details className="ladder-more">
          <summary>
            Other ladders <span className="summary-count">{secondaryLadders.length}</span>
          </summary>
          {!primaryConfirmed ? (
            <p className="ladder-lock">
              Confirm the {ladderName(tree, primaryLadderId)} ladder first. Secondary ladders sit
              alongside it.
            </p>
          ) : null}
          <div className="secondary-ladders">
            {secondaryLadders.map((ladderId) => (
              <SecondaryLadder
                key={ladderId}
                tree={tree}
                node={node}
                state={state}
                ladderId={ladderId}
                locked={!primaryConfirmed}
                onAssess={onAssess}
                onRemoveAssessment={onRemoveAssessment}
              />
            ))}
          </div>
        </details>
      ) : null}
    </>
  );
}

function SecondaryLadder({
  tree,
  node,
  state,
  ladderId,
  locked,
  onAssess,
  onRemoveAssessment,
}: {
  tree: SkillTree;
  node: TreeNode;
  state: NodeState | undefined;
  ladderId: string;
  locked: boolean;
  onAssess: (input: PutAssessmentInput) => Promise<AssessmentPayload>;
  onRemoveAssessment: (input: DeleteAssessmentInput) => Promise<DeleteAssessmentResult>;
}) {
  const capability = node.capability;
  const descriptors = capability ? descriptorsFor(capability, ladderId) : [];
  const current = state?.assessments.find((assessment) => assessment.ladderId === ladderId);
  const [choice, setChoice] = useState(current?.descriptor ?? '');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setChoice(current?.descriptor ?? '');
    setError(null);
  }, [node.key, ladderId, current?.descriptor]);

  if (!capability || descriptors.length === 0) return null;

  const save = async () => {
    if (locked || !choice || pending) return;
    setPending(true);
    setError(null);
    try {
      await onAssess({
        capabilityId: capability.id,
        specificId: capability.specificId,
        ladderId,
        descriptor: choice,
      });
    } catch (saveError) {
      setError(errorText(saveError));
    } finally {
      setPending(false);
    }
  };

  const clear = async () => {
    if (!current || pending) return;
    setPending(true);
    setError(null);
    try {
      await onRemoveAssessment({
        capabilityId: capability.id,
        specificId: capability.specificId,
        ladderId,
      });
      setChoice('');
    } catch (clearError) {
      setError(errorText(clearError));
    } finally {
      setPending(false);
    }
  };

  return (
    <div className={`secondary-ladder ${locked ? 'is-locked' : ''}`}>
      <div className="secondary-head">
        <span className="secondary-name">{ladderName(tree, ladderId)}</span>
        {current ? <span className="secondary-current">On record</span> : null}
      </div>
      <div className="mini-descriptor-list" role="group" aria-label={`${ladderName(tree, ladderId)} descriptors`}>
        {descriptors.map((descriptor) => (
          <button
            key={descriptor}
            type="button"
            className={`mini-descriptor ${choice === descriptor ? 'is-chosen' : ''}`}
            aria-pressed={choice === descriptor}
            disabled={locked || pending}
            onClick={() => setChoice(descriptor)}
          >
            {descriptor}
          </button>
        ))}
      </div>
      <div className="secondary-actions">
        <button
          type="button"
          className="primary-button primary-button-small"
          disabled={locked || !choice || pending}
          onClick={() => void save()}
        >
          {pending ? 'Saving…' : current ? 'Update' : 'Save'}
        </button>
        {current ? (
          <button type="button" className="text-button text-button-small" disabled={pending} onClick={() => void clear()}>
            Clear
          </button>
        ) : null}
      </div>
      {error ? (
        <p className="inline-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
