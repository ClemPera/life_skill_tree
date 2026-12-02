'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import {
  ApiClientError,
  addBranch as addBranchRequest,
  deleteAssessment as deleteAssessmentRequest,
  getBranches,
  getGraph,
  getState,
  putAssessment as putAssessmentRequest,
  removeBranch as removeBranchRequest,
} from './client';
import type {
  AddBranchInput,
  AddBranchResult,
  AssessmentPayload,
  BranchSummary,
  DeleteAssessmentInput,
  DeleteAssessmentResult,
  GraphPayload,
  PutAssessmentInput,
  RemoveBranchResult,
  StatePayload,
} from './types';

export interface UseSkillDataResult {
  graph: GraphPayload | null;
  state: StatePayload | null;
  branches: BranchSummary[];
  loading: boolean;
  error: string | null;
  refreshing: boolean;
  refresh: () => Promise<void>;
  assess: (input: PutAssessmentInput) => Promise<AssessmentPayload>;
  removeAssessment: (input: DeleteAssessmentInput) => Promise<DeleteAssessmentResult>;
  addBranch: (input: AddBranchInput) => Promise<AddBranchResult>;
  removeBranch: (branchId: string) => Promise<RemoveBranchResult>;
}

function errorMessage(error: unknown): string {
  if (error instanceof ApiClientError) return error.message;
  if (error instanceof Error) return error.message;
  return 'Request failed';
}

export function useSkillData(): UseSkillDataResult {
  const [graph, setGraph] = useState<GraphPayload | null>(null);
  const [state, setState] = useState<StatePayload | null>(null);
  const [branches, setBranches] = useState<BranchSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const stateSeq = useRef(0);
  const graphLoaded = useRef(false);
  const branchesLoaded = useRef(false);
  const stateLoaded = useRef(false);
  const firstStateSettled = useRef(false);

  const maybeFinishLoading = useCallback(() => {
    if (graphLoaded.current && branchesLoaded.current && stateLoaded.current) {
      setLoading(false);
    }
  }, []);

  const loadState = useCallback(async () => {
    const seq = ++stateSeq.current;
    if (firstStateSettled.current) setRefreshing(true);
    try {
      const next = await getState();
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
  }, [maybeFinishLoading]);

  const reloadGraph = useCallback(async () => {
    try {
      setGraph(await getGraph());
    } catch (loadError) {
      setError(errorMessage(loadError));
    }
  }, []);

  const reloadBranches = useCallback(async () => {
    try {
      setBranches(await getBranches());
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

    const loadBranchesData = async () => {
      try {
        const next = await getBranches();
        if (!cancelled) setBranches(next);
      } catch (loadError) {
        if (!cancelled) setError(errorMessage(loadError));
      } finally {
        if (!cancelled) {
          branchesLoaded.current = true;
          maybeFinishLoading();
        }
      }
    };

    void loadGraphData();
    void loadBranchesData();
    void loadState();

    return () => {
      cancelled = true;
    };
  }, [maybeFinishLoading, loadState]);

  const refresh = useCallback(async () => {
    await loadState();
  }, [loadState]);

  const assess = useCallback(
    async (input: PutAssessmentInput) => {
      try {
        const result = await putAssessmentRequest(input);
        await loadState();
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
        await loadState();
        return result;
      } catch (mutationError) {
        setError(errorMessage(mutationError));
        throw mutationError;
      }
    },
    [loadState],
  );

  const addBranch = useCallback(
    async (input: AddBranchInput) => {
      try {
        const result = await addBranchRequest(input);
        await Promise.all([reloadGraph(), reloadBranches(), loadState()]);
        return result;
      } catch (mutationError) {
        setError(errorMessage(mutationError));
        throw mutationError;
      }
    },
    [loadState, reloadBranches, reloadGraph],
  );

  const removeBranch = useCallback(
    async (branchId: string) => {
      try {
        const result = await removeBranchRequest(branchId);
        await Promise.all([reloadGraph(), reloadBranches(), loadState()]);
        return result;
      } catch (mutationError) {
        setError(errorMessage(mutationError));
        throw mutationError;
      }
    },
    [loadState, reloadBranches, reloadGraph],
  );

  return {
    graph,
    state,
    branches,
    loading,
    error,
    refreshing,
    refresh,
    assess,
    removeAssessment,
    addBranch,
    removeBranch,
  };
}
