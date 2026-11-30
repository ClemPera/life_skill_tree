'use client';

import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import {
  ROLE_LABELS,
  descriptorsFor,
  formatConfirmed,
  hasPrimaryAssessment,
  primaryAssessment,
  scopedBindingIds,
  secondaryLadders,
  type AssessmentPayload,
  type BindingSummary,
  type CanvasGraph,
  type CapabilityNode,
  type DeleteAssessmentInput,
  type DeleteAssessmentResult,
  type EdgeRole,
  type GapView,
  type NodeState,
  type NodeStatus,
  type PutAssessmentInput,
} from '@/lib/skill-graph';
import { MiniStatus, STATUS_LABELS } from './status-pill';
import { RefreshIcon } from './icons';

function errorText(error: unknown): string {
  return error instanceof Error && error.message
    ? error.message
    : 'Could not save this assessment. Try again.';
}

function ladderName(graph: CanvasGraph, ladderId: string): string {
  return graph.ladders[ladderId]?.name ?? ladderId.toUpperCase();
}

function ConfirmedBlock({
  node,
  state,
  current,
  pending,
  onReconfirm,
  onClear,
}: {
  node: CapabilityNode;
  state: NodeState;
  current: { descriptor: string; note: string | null; confirmedAt: string; bindingId: string };
  pending: boolean;
  onReconfirm: () => void;
  onClear: () => void;
}) {
  const confirmed = formatConfirmed(current.confirmedAt);
  return (
    <div className="assessment-current">
      <blockquote className="descriptor">{current.descriptor}</blockquote>
      {current.note ? <p className="assessment-note">{current.note}</p> : null}
      <div className="confirmed-row">
        <span>
          {state.stale ? 'Needs refresh. ' : ''}
          Last confirmed {confirmed ?? 'a while ago'}
          {current.bindingId === 'global' ? ' in Global' : ''}
        </span>
        <span className="confirmed-actions">
          {state.stale ? (
            <button
              type="button"
              className="text-button text-button-small"
              onClick={onReconfirm}
              disabled={pending}
            >
              <RefreshIcon />
              Re-confirm today
            </button>
          ) : null}
          <button
            type="button"
            className="text-button text-button-small"
            onClick={onClear}
            disabled={pending}
            aria-label={`Clear the assessment for ${node.title}`}
          >
            Clear
          </button>
        </span>
      </div>
    </div>
  );
}

export function RatingPanel({
  graph,
  node,
  state,
  binding,
  bindings,
  onAssess,
  onRemove,
  onReconfirm,
  onChooseBinding,
}: {
  graph: CanvasGraph;
  node: CapabilityNode;
  state: NodeState | undefined;
  binding: BindingSummary;
  bindings: BindingSummary[];
  onAssess: (input: PutAssessmentInput) => Promise<AssessmentPayload>;
  onRemove: (input: DeleteAssessmentInput) => Promise<DeleteAssessmentResult>;
  onReconfirm: (id: string) => void;
  onChooseBinding: (binding: BindingSummary) => void;
}) {
  const ladderId = node.primaryLadderId;
  const descriptors = ladderId ? descriptorsFor(node, ladderId) : [];
  const current = primaryAssessment(node, state, binding.id);
  const [choice, setChoice] = useState(current?.descriptor ?? '');
  const [note, setNote] = useState(current?.note ?? '');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const radioName = `descriptor-${useId().replace(/[^a-zA-Z0-9-]/g, '')}`;

  useEffect(() => {
    setChoice(current?.descriptor ?? '');
    setNote(current?.note ?? '');
    setError(null);
  }, [node.id, binding.id, current?.descriptor, current?.note]);

  if (state?.status === 'not_applicable') {
    const scoped = scopedBindingIds(graph, node.id);
    const options = bindings.filter((item) =>
      scoped.length > 0 ? scoped.includes(item.id) : item.kind === 'language' && item.id !== 'global',
    );
    const regionName = (graph.regions[node.region]?.name ?? 'another').toLowerCase();
    return (
      <section className="inspector-section" aria-labelledby="rating-heading">
        <h3 id="rating-heading" className="section-heading">
          Why this is not applicable
        </h3>
        <p className="inspector-copy">
          {options.length > 0
            ? `${node.title} is a ${regionName} capability, so it is assessed inside a ${regionName} context, not in ${binding.label}.`
            : `${node.title} sits outside the ${binding.label} context.`}
        </p>
        {options.length > 0 ? (
          <div className="context-actions">
            {options.map((option) => (
              <button
                key={option.id}
                type="button"
                className="primary-button primary-button-small"
                onClick={() => onChooseBinding(option)}
              >
                {option.active ? `Switch to ${option.label}` : `Add ${option.label}`}
              </button>
            ))}
          </div>
        ) : null}
      </section>
    );
  }

  if (!ladderId || descriptors.length === 0) {
    return (
      <section className="inspector-section" aria-labelledby="rating-heading">
        <h3 id="rating-heading" className="section-heading">
          Assessment
        </h3>
        <p className="inspector-copy">
          No descriptors are authored for this capability yet, so it cannot be rated.
        </p>
      </section>
    );
  }

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!choice || pending) return;
    setPending(true);
    setError(null);
    try {
      await onAssess({
        capabilityId: node.id,
        bindingId: binding.id,
        ladderId,
        descriptor: choice,
        note: note.trim() === '' ? null : note.trim(),
      });
    } catch (submitError) {
      setError(errorText(submitError));
    } finally {
      setPending(false);
    }
  };

  const clear = async () => {
    if (!current || pending) return;
    setPending(true);
    setError(null);
    try {
      await onRemove({
        capabilityId: node.id,
        bindingId: current.bindingId,
        ladderId: current.ladderId,
      });
    } catch (clearError) {
      setError(errorText(clearError));
    } finally {
      setPending(false);
    }
  };

  return (
    <section className="inspector-section" aria-labelledby="rating-heading">
      <h3 id="rating-heading" className="section-heading">
        {current ? 'What you can do' : 'Rate this capability'}
      </h3>

      {current ? (
        <ConfirmedBlock
          node={node}
          state={state ?? { status: 'unassessed', stale: false, assessments: [], gaps: [] }}
          current={current}
          pending={pending}
          onReconfirm={() => onReconfirm(node.id)}
          onClear={clear}
        />
      ) : (
        <p className="inspector-copy">
          Pick the descriptor that matches what you can do today. The closest one is enough.
        </p>
      )}

      <form className="rating-form" onSubmit={submit} aria-busy={pending}>
        <fieldset className="descriptor-options">
          <legend className="field-label">
            {ladderName(graph, ladderId)} descriptors
          </legend>
          {descriptors.map((descriptor) => (
            <label
              key={descriptor}
              className={`descriptor-option ${choice === descriptor ? 'is-checked' : ''}`}
            >
              <input
                type="radio"
                name={radioName}
                value={descriptor}
                checked={choice === descriptor}
                onChange={() => setChoice(descriptor)}
              />
              <span className="descriptor-option-text">{descriptor}</span>
            </label>
          ))}
        </fieldset>

        <label className="note-field">
          <span className="field-label">Note (optional)</span>
          <input
            type="text"
            className="note-input"
            value={note}
            maxLength={160}
            placeholder="One line you would want to remember"
            onChange={(event) => setNote(event.target.value)}
          />
        </label>

        <div className="rating-actions">
          <button
            type="submit"
            className="primary-button primary-button-small"
            disabled={!choice || pending}
          >
            {pending ? 'Saving…' : current ? 'Update rating' : 'Confirm this'}
          </button>
          {choice ? (
            <span className="rating-hint">
              {choice === current?.descriptor
                ? 'This is the descriptor on record.'
                : 'Confirms against this context only.'}
            </span>
          ) : null}
        </div>
        {error ? (
          <p className="rating-error" role="alert">
            {error}
          </p>
        ) : null}
      </form>
    </section>
  );
}

function SecondaryPrompt({
  graph,
  node,
  ladders,
  binding,
  onAssess,
  onDone,
}: {
  graph: CanvasGraph;
  node: CapabilityNode;
  ladders: string[];
  binding: BindingSummary;
  onAssess: (input: PutAssessmentInput) => Promise<AssessmentPayload>;
  onDone: () => void;
}) {
  const options = node.rungs.filter((rung) => ladders.includes(rung.ladderId));
  const [choice, setChoice] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const radioName = `secondary-${useId().replace(/[^a-zA-Z0-9-]/g, '')}`;

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const option = options.find((item) => item.descriptor === choice);
    if (!option || pending) return;
    setPending(true);
    setError(null);
    try {
      await onAssess({
        capabilityId: node.id,
        bindingId: binding.id,
        ladderId: option.ladderId,
        descriptor: option.descriptor,
      });
      setChoice('');
      onDone();
    } catch (submitError) {
      setError(errorText(submitError));
    } finally {
      setPending(false);
    }
  };

  return (
    <form className="secondary-form" onSubmit={submit} aria-busy={pending}>
      <p className="gap-hint">
        A second way to read the same capability. It sits alongside the{' '}
        {ladderName(graph, node.primaryLadderId ?? '')} descriptor.
      </p>
      <fieldset className="descriptor-options">
        <legend className="sr-only">Secondary descriptors for {node.title}</legend>
        {options.map((option) => (
          <label
            key={option.descriptor}
            className={`descriptor-option ${choice === option.descriptor ? 'is-checked' : ''}`}
          >
            <input
              type="radio"
              name={radioName}
              value={option.descriptor}
              checked={choice === option.descriptor}
              onChange={() => setChoice(option.descriptor)}
            />
            <span className="descriptor-option-text">
              <span className="ladder-chip">{ladderName(graph, option.ladderId)}</span>
              {option.descriptor}
            </span>
          </label>
        ))}
      </fieldset>
      <div className="rating-actions">
        <button
          type="submit"
          className="primary-button primary-button-small"
          disabled={!choice || pending}
        >
          {pending ? 'Saving…' : 'Confirm'}
        </button>
      </div>
      {error ? (
        <p className="rating-error" role="alert">
          {error}
        </p>
      ) : null}
    </form>
  );
}

function GapRow({
  graph,
  child,
  childState,
  status,
  role,
  stale,
  binding,
  open,
  onToggle,
  onSelect,
  onAssess,
}: {
  graph: CanvasGraph;
  child: CapabilityNode;
  childState: NodeState | undefined;
  status: NodeStatus;
  role: EdgeRole | null;
  stale: boolean;
  binding: BindingSummary;
  open: boolean;
  onToggle: () => void;
  onSelect: (id: string) => void;
  onAssess: (input: PutAssessmentInput) => Promise<AssessmentPayload>;
}) {
  const ladders = secondaryLadders(child);
  const primaryDone = hasPrimaryAssessment(child, childState);
  const secondaryRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open) secondaryRef.current?.scrollIntoView({ block: 'nearest' });
  }, [open]);

  return (
    <div className={`gap-row ${stale ? 'is-stale' : ''}`}>
      <button type="button" className="gap-main" onClick={() => onSelect(child.id)}>
        <span className="gap-title">{child.title}</span>
        <span className="gap-meta">
          <MiniStatus status={status} />
          {role ? <span className={`role-chip role-${role}`}>{ROLE_LABELS[role]}</span> : null}
          {stale ? <span className="gap-chip">Needs refresh</span> : null}
        </span>
      </button>

      {ladders.length > 0 ? (
        primaryDone ? (
          <div className="gap-secondary" ref={secondaryRef}>
            <button
              type="button"
              className="text-button text-button-small"
              aria-expanded={open}
              onClick={onToggle}
            >
              {open ? 'Hide the other ladder' : 'Use another ladder'}
            </button>
            {open ? (
              <SecondaryPrompt
                graph={graph}
                node={child}
                ladders={ladders}
                binding={binding}
                onAssess={onAssess}
                onDone={onToggle}
              />
            ) : null}
          </div>
        ) : (
          <p className="gap-hint">
            {ladderName(graph, child.primaryLadderId ?? '')} comes first.{' '}
            <button type="button" className="inline-link" onClick={() => onSelect(child.id)}>
              Rate {child.title}
            </button>
            .
          </p>
        )
      ) : null}
    </div>
  );
}

export function GapList({
  graph,
  states,
  group,
  binding,
  onSelect,
  onAssess,
}: {
  graph: CanvasGraph;
  states: Record<string, NodeState>;
  group: CapabilityNode;
  binding: BindingSummary;
  onSelect: (id: string) => void;
  onAssess: (input: PutAssessmentInput) => Promise<AssessmentPayload>;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const gaps: GapView[] = states[group.id]?.gaps ?? [];
  const gapIds = new Set(gaps.map((gap) => gap.capabilityId));
  const secondLadders = (graph.children[group.id] ?? [])
    .map((edge) => graph.byId[edge.src])
    .filter((child): child is CapabilityNode => Boolean(child))
    .filter((child) => !gapIds.has(child.id) && secondaryLadders(child).length > 0);
  const toggle = (id: string) => setOpenId((prev) => (prev === id ? null : id));

  if (gaps.length === 0 && secondLadders.length === 0) {
    return <p className="inspector-copy">No open gaps. Every required member is in place.</p>;
  }

  return (
    <div className="gap-list">
      {gaps.map((gap) => {
        const child = graph.byId[gap.capabilityId];
        if (!child) return null;
        return (
          <GapRow
            key={gap.capabilityId}
            graph={graph}
            child={child}
            childState={states[child.id]}
            status={gap.status}
            role={gap.role}
            stale={gap.stale}
            binding={binding}
            open={openId === child.id}
            onToggle={() => toggle(child.id)}
            onSelect={onSelect}
            onAssess={onAssess}
          />
        );
      })}
      {secondLadders.length > 0 ? (
        <>
          <p className="gap-subhead">Second ladders</p>
          {secondLadders.map((child) => (
            <GapRow
              key={child.id}
              graph={graph}
              child={child}
              childState={states[child.id]}
              status={states[child.id]?.status ?? 'unassessed'}
              role={null}
              stale={false}
              binding={binding}
              open={openId === child.id}
              onToggle={() => toggle(child.id)}
              onSelect={onSelect}
              onAssess={onAssess}
            />
          ))}
        </>
      ) : null}
    </div>
  );
}

export function WaitingOn({
  graph,
  state,
  onSelect,
}: {
  graph: CanvasGraph;
  state: NodeState;
  onSelect: (id: string) => void;
}) {
  const ids = new Set<string>(state.staleChildren ?? []);
  for (const gap of state.gaps) if (gap.stale) ids.add(gap.capabilityId);
  const nodes = [...ids]
    .map((id) => graph.byId[id])
    .filter((node): node is CapabilityNode => Boolean(node));

  if (nodes.length === 0) {
    return (
      <p className="inspector-copy">
        {STATUS_LABELS[state.status]} confirmed a while ago. Re-confirm the members to bring it
        back.
      </p>
    );
  }

  return (
    <p className="inspector-copy">
      Waiting on{' '}
      {nodes.map((node, index) => (
        <span key={node.id}>
          {index > 0 ? ', ' : ''}
          <button type="button" className="inline-link" onClick={() => onSelect(node.id)}>
            {node.title}
          </button>
        </span>
      ))}
      .
    </p>
  );
}
