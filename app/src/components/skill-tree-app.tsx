'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSkillData } from '@/lib/api';
import type {
  AddBranchInput,
  AddBranchResult,
  BranchSummary,
  NodeStatus,
  RemoveBranchResult,
} from '@/lib/api/types';
import { buildSkillTree, type NodeState, type SkillTree } from '@/lib/skill-graph';
import { AddBranchDialog } from './add-branch-dialog';
import { Chrome } from './chrome';
import { BranchMark } from './icons';
import { Inspector } from './inspector';
import type { FocusRequest } from './skill-canvas';
import { SkillCanvas } from './skill-canvas';
import {
  branchAncestorIds,
  branchContextFor,
  buildParentMap,
  capabilityKeyIndex,
  capabilityTitleIndex,
  searchTree,
} from './tree-utils';
import { useMediaQuery } from './use-media-query';

const EMPTY_NODES: Record<string, NodeState> = {};
const EMPTY_HITS = new Set<string>();

export function SkillTreeApp() {
  const data = useSkillData();
  const {
    graph,
    state,
    branches,
    loading,
    error,
    refresh,
    assess,
    removeAssessment,
    addBranch,
    removeBranch,
  } = data;

  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [focusRequest, setFocusRequest] = useState<FocusRequest | null>(null);
  const [legendOpen, setLegendOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [announcement, setAnnouncement] = useState('');
  const nonce = useRef(0);
  const mobile = useMediaQuery('(max-width: 1079px)');

  const isExpanded = useCallback(
    (branchId: string, depth: number) => {
      if (expanded.has(branchId)) return true;
      if (collapsed.has(branchId)) return false;
      return depth <= 2;
    },
    [expanded, collapsed],
  );

  const tree = useMemo(
    () => (graph ? buildSkillTree(graph, { isExpanded }) : null),
    [graph, isExpanded],
  );
  const fullTree = useMemo(
    () => (graph ? buildSkillTree(graph, { isExpanded: () => true }) : null),
    [graph],
  );
  const fullParents = useMemo(
    () => (fullTree ? buildParentMap(fullTree) : new Map<string, string | null>()),
    [fullTree],
  );
  const parents = useMemo(
    () => (tree ? buildParentMap(tree) : new Map<string, string | null>()),
    [tree],
  );
  const capabilityKeys = useMemo(
    () => (fullTree ? capabilityKeyIndex(fullTree) : {}),
    [fullTree],
  );
  const capabilityTitles = useMemo(
    () => (fullTree ? capabilityTitleIndex(fullTree) : {}),
    [fullTree],
  );
  const states = state?.nodes ?? EMPTY_NODES;
  const domainCounts: Record<string, Partial<Record<NodeStatus, number>>> = state?.domains ?? {};

  const searchHits = useMemo(() => {
    if (!fullTree || searchQuery.trim() === '') return EMPTY_HITS;
    return new Set(searchTree(fullTree, fullParents, searchQuery, 60).map((node) => node.key));
  }, [fullTree, fullParents, searchQuery]);

  const selectedNode = selectedKey && fullTree ? fullTree.byKey[selectedKey] ?? null : null;
  const contextBranch =
    selectedKey && fullTree
      ? branchContextFor(fullTree, fullParents, selectedKey).branch
      : null;

  const announce = useCallback((message: string) => {
    setAnnouncement('');
    window.requestAnimationFrame(() => setAnnouncement(message));
  }, []);

  const selectNode = useCallback(
    (key: string) => {
      setSelectedKey(key);
      setInspectorOpen(true);
      const node = fullTree?.byKey[key];
      if (node) announce(`${node.label} selected.`);
    },
    [fullTree, announce],
  );

  const jumpTo = useCallback(
    (key: string) => {
      if (fullTree) {
        const branchIds = branchAncestorIds(fullTree, fullParents, key);
        if (branchIds.length > 0) {
          setExpanded((previous) => {
            const next = new Set(previous);
            for (const id of branchIds) next.add(id);
            return next;
          });
          setCollapsed((previous) => {
            if (previous.size === 0) return previous;
            const next = new Set(previous);
            for (const id of branchIds) next.delete(id);
            return next;
          });
        }
      }
      setSelectedKey(key);
      setInspectorOpen(true);
      setFocusRequest({ key, nonce: ++nonce.current });
      const node = fullTree?.byKey[key];
      if (node) announce(`Moved to ${node.label}.`);
    },
    [fullTree, fullParents, announce],
  );

  const toggleBranch = useCallback(
    (branchId: string, expand: boolean) => {
      setExpanded((previous) => {
        const next = new Set(previous);
        if (expand) next.add(branchId);
        else next.delete(branchId);
        return next;
      });
      setCollapsed((previous) => {
        const next = new Set(previous);
        if (expand) next.delete(branchId);
        else next.add(branchId);
        return next;
      });

      if (!expand && selectedKey && fullTree) {
        const selectedBranches = branchAncestorIds(fullTree, fullParents, selectedKey);
        if (selectedBranches.includes(branchId)) {
          setSelectedKey(`branch:${branchId}`);
        }
      }

      const label = fullTree?.byKey[`branch:${branchId}`]?.label ?? 'branch';
      announce(`${expand ? 'Expanded' : 'Collapsed'} ${label}.`);
    },
    [selectedKey, fullTree, fullParents, announce],
  );

  const closeInspector = useCallback(() => {
    if (mobile) {
      setInspectorOpen(false);
    } else {
      setSelectedKey(null);
    }
  }, [mobile]);

  const addBranchToTree = useCallback(
    async (input: AddBranchInput): Promise<AddBranchResult> => {
      const result = await addBranch(input);
      const byId = new Map<string, BranchSummary>(branches.map((branch) => [branch.id, branch]));
      const chain = [result.branch.id];
      let parentId = result.branch.parentId;
      while (parentId) {
        chain.push(parentId);
        parentId = byId.get(parentId)?.parentId ?? null;
      }

      setExpanded((previous) => {
        const next = new Set(previous);
        for (const id of chain) next.add(id);
        return next;
      });
      setCollapsed((previous) => {
        const next = new Set(previous);
        for (const id of chain) next.delete(id);
        return next;
      });

      const key = `branch:${result.branch.id}`;
      setSelectedKey(key);
      setInspectorOpen(true);
      setFocusRequest({ key, nonce: ++nonce.current });
      announce(`Added ${result.branch.label}.`);
      return result;
    },
    [addBranch, branches, announce],
  );

  const removeBranchFromTree = useCallback(
    async (branchId: string): Promise<RemoveBranchResult> => {
      const label = fullTree?.byKey[`branch:${branchId}`]?.label ?? 'Branch';
      const result = await removeBranch(branchId);
      if (selectedKey && fullTree) {
        const ancestors = branchAncestorIds(fullTree, fullParents, selectedKey);
        if (ancestors.includes(branchId)) {
          setSelectedKey(null);
          setInspectorOpen(false);
        }
      }
      announce(`Removed ${label}.`);
      return result;
    },
    [removeBranch, selectedKey, fullTree, fullParents, announce],
  );

  useEffect(() => {
    if (selectedKey && fullTree && !fullTree.byKey[selectedKey]) {
      setSelectedKey(null);
      setInspectorOpen(false);
    }
  }, [selectedKey, fullTree]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, dialog')) return;
      if (addOpen) return;
      if (legendOpen) {
        setLegendOpen(false);
        return;
      }
      if (selectedKey) closeInspector();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [addOpen, legendOpen, selectedKey, closeInspector]);

  if (loading) {
    return (
      <main className="app app-splash">
        <div className="splash-card" role="status">
          <span className="splash-mark">
            <BranchMark />
          </span>
          <span className="eyebrow">Skill Tree</span>
          <p className="splash-title">Reading your map</p>
          <span className="splash-loader" aria-hidden="true" />
        </div>
      </main>
    );
  }

  if (!graph || !tree || !fullTree) {
    return (
      <main className="app app-splash">
        <div className="splash-card" role="alert">
          <span className="splash-mark">
            <BranchMark />
          </span>
          <span className="eyebrow">Could not load</span>
          <p className="splash-title">The map did not arrive</p>
          <p className="splash-copy">{error ?? 'The graph or state request failed.'}</p>
          <button type="button" className="primary-button" onClick={() => window.location.reload()}>
            Reload
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="app">
      <Chrome
        tree={fullTree}
        parents={fullParents}
        domainCounts={domainCounts}
        legendOpen={legendOpen}
        onToggleLegend={() => setLegendOpen((open) => !open)}
        onCloseLegend={() => setLegendOpen(false)}
        onAdd={() => {
          setLegendOpen(false);
          setAddOpen(true);
        }}
        onJump={jumpTo}
        onFocusDomain={(domainId) => jumpTo(`domain:${domainId}`)}
      />

      {error ? (
        <div className="app-banner" role="alert">
          <span>{error}</span>
          <button type="button" className="text-button text-button-small" onClick={() => void refresh()}>
            Retry
          </button>
        </div>
      ) : null}

      <div className="workspace">
        <section className="canvas-shell" aria-label="Skill map">
          <SkillCanvas
            tree={tree}
            states={states}
            selectedKey={selectedKey}
            searchHits={searchHits}
            focusRequest={focusRequest}
            onSelect={selectNode}
            onToggleBranch={toggleBranch}
          />
        </section>

        {mobile && inspectorOpen && selectedKey ? (
          <button
            type="button"
            className="inspector-backdrop"
            aria-label="Close details"
            tabIndex={-1}
            onClick={() => setInspectorOpen(false)}
          />
        ) : null}

        <Inspector
          tree={fullTree}
          states={states}
          parents={fullParents}
          capabilityKeys={capabilityKeys}
          capabilityTitles={capabilityTitles}
          selectedKey={selectedKey}
          onSelect={jumpTo}
          onClose={closeInspector}
          onAssess={assess}
          onRemoveAssessment={removeAssessment}
          onRemoveBranch={removeBranchFromTree}
          mobile={mobile}
          mobileOpen={inspectorOpen}
        />
      </div>

      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>

      {addOpen ? (
        <AddBranchDialog
          tree={fullTree}
          branches={branches}
          contextBranch={contextBranch}
          preferredDomainId={selectedNode?.domainId ?? null}
          onAdd={addBranchToTree}
          onClose={() => setAddOpen(false)}
        />
      ) : null}
    </main>
  );
}
