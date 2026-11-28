'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import {
  ApiClientError,
  addBinding as addBindingRequest,
  deleteAssessment as deleteAssessmentRequest,
  getBindings,
  getGraph,
  getState,
  putAssessment as putAssessmentRequest,
  removeBinding as removeBindingRequest,
} from './client';
import type {
  AddBindingResult,
  AssessmentPayload,
  BindingSummary,
  DeleteAssessmentInput,
  DeleteAssessmentResult,
  GraphPayload,
  PutAssessmentInput,
  RemoveBindingResult,
  StatePayload,
} from './types';

export interface UseSkillDataResult {
  graph: GraphPayload | null;
  state: StatePayload | null;
  bindings: BindingSummary[];
  loading: boolean;
  error: string | null;
  refreshing: boolean;
  refresh: () => Promise<void>;
  assess: (input: PutAssessmentInput) => Promise<AssessmentPayload>;
  removeAssessment: (input: DeleteAssessmentInput) => Promise<DeleteAssessmentResult>;
  addBinding: (bindingId: string) => Promise<AddBindingResult>;
  removeBinding: (bindingId: string) => Promise<RemoveBindingResult>;
}

function errorMessage(error: unknown): string {
  if (error instanceof ApiClientError) return error.message;
  if (error instanceof Error) return error.message;
  return 'Request failed';
}

export function useSkillData(binding: string): UseSkillDataResult {
  const [graph, setGraph] = useState<GraphPayload | null>(null);
  const [state, setState] = useState<StatePayload | null>(null);
  const [bindings, setBindings] = useState<BindingSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const bindingRef = useRef(binding);
  const stateSeq = useRef(0);
  const graphLoaded = useRef(false);
  const bindingsLoaded = useRef(false);
  const stateLoaded = useRef(false);
  const firstStateSettled = useRef(false);

  const maybeFinishLoading = useCallback(() => {
    if (graphLoaded.current && bindingsLoaded.current && stateLoaded.current) {
      setLoading(false);
    }
  }, []);

  const loadState = useCallback(
    async (targetBinding: string) => {
      const seq = ++stateSeq.current;
      if (firstStateSettled.current) setRefreshing(true);
      try {
        const next = await getState(targetBinding);
        if (seq !== stateSeq.current) return;
        setState(next);
        setError(null);
      } catch (loadError) {
        if (seq !== stateSeq.current) return;
        setError(errorMessage(loadError));
      } finally {
        if (seq === stateSeq.current) {
          firstStateSettled.current = true;
          stateLoaded.current = true;
          setRefreshing(false);
          maybeFinishLoading();
        }
      }
    },
    [maybeFinishLoading],
  );

  const reloadBindings = useCallback(async () => {
    try {
      setBindings(await getBindings());
    } catch (loadError) {
      setError(errorMessage(loadError));
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    const loadGraphData = async () => {
      try {
        const next = await getGraph();
        if (!cancelled) setGraph(next);
      } catch (loadError) {
        if (!cancelled) setError(errorMessage(loadError));
      } finally {
        if (!cancelled) {
          graphLoaded.current = true;
          maybeFinishLoading();
        }
      }
    };

    const loadBindingsData = async () => {
      try {
        const next = await getBindings();
        if (!cancelled) setBindings(next);
      } catch (loadError) {
        if (!cancelled) setError(errorMessage(loadError));
      } finally {
        if (!cancelled) {
          bindingsLoaded.current = true;
          maybeFinishLoading();
        }
      }
    };

    void loadGraphData();
    void loadBindingsData();

    return () => {
      cancelled = true;
    };
  }, [maybeFinishLoading]);

  useEffect(() => {
    bindingRef.current = binding;
    void loadState(binding);
  }, [binding, loadState]);

  const refresh = useCallback(async () => {
    await loadState(bindingRef.current);
  }, [loadState]);

  const assess = useCallback(
    async (input: PutAssessmentInput) => {
      try {
        const result = await putAssessmentRequest(input);
        await loadState(bindingRef.current);
        return result;
      } catch (mutationError) {
        setError(errorMessage(mutationError));
        throw mutationError;
      }
    },
    [loadState],
  );

  const removeAssessment = useCallback(
    async (input: DeleteAssessmentInput) => {
      try {
        const result = await deleteAssessmentRequest(input);
        await loadState(bindingRef.current);
        return result;
      } catch (mutationError) {
        setError(errorMessage(mutationError));
        throw mutationError;
      }
    },
    [loadState],
  );

  const addBinding = useCallback(
    async (bindingId: string) => {
      try {
        const result = await addBindingRequest(bindingId);
        await Promise.all([reloadBindings(), loadState(bindingRef.current)]);
        return result;
      } catch (mutationError) {
        setError(errorMessage(mutationError));
        throw mutationError;
      }
    },
    [loadState, reloadBindings],
  );

  const removeBinding = useCallback(
    async (bindingId: string) => {
      try {
        const result = await removeBindingRequest(bindingId);
        await Promise.all([reloadBindings(), loadState(bindingRef.current)]);
        return result;
      } catch (mutationError) {
        setError(errorMessage(mutationError));
        throw mutationError;
      }
    },
    [loadState, reloadBindings],
  );

  return {
    graph,
    state,
    bindings,
    loading,
    error,
    refreshing,
    refresh,
    assess,
    removeAssessment,
    addBinding,
    removeBinding,
  };
}
