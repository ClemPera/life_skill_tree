'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { SkillTree, TreeNode } from '@/lib/skill-graph';
import { SearchIcon, CloseIcon } from './icons';
import { pathKeys, searchTree } from './tree-utils';

const KIND_LABEL: Record<TreeNode['kind'], string> = {
  you: 'Center',
  domain: 'Domain',
  branch: 'Branch',
  group: 'Group',
  atom: 'Capability',
};

export function SearchBox({
  tree,
  parents,
  onJump,
  onQueryChange,
}: {
  tree: SkillTree;
  parents: Map<string, string | null>;
  onJump: (key: string) => void;
  onQueryChange?: (query: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const listId = 'skill-search-results';

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!boxRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  const results = useMemo(() => searchTree(tree, parents, query), [tree, parents, query]);
  const active = results.length === 0 ? -1 : Math.min(activeIndex, results.length - 1);
  const hasQuery = query.trim() !== '';

  const choose = (node: TreeNode) => {
    onJump(node.key);
    setQuery('');
    onQueryChange?.('');
    setOpen(false);
    inputRef.current?.blur();
  };

  return (
    <div
      ref={boxRef}
      className="searchbox"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <span className="searchbox-icon" aria-hidden="true">
        <SearchIcon />
      </span>
      <input
        ref={inputRef}
        type="text"
        className="searchbox-input"
        placeholder="Find a branch or capability"
        value={query}
        role="combobox"
        aria-label="Search the skill tree"
        aria-autocomplete="list"
        aria-expanded={open && hasQuery}
        aria-controls={listId}
        aria-activedescendant={active >= 0 ? `search-result-${active}` : undefined}
        onChange={(event) => {
          setQuery(event.target.value);
          onQueryChange?.(event.target.value);
          setActiveIndex(0);
          setOpen(true);
        }}
        onFocus={() => {
          if (hasQuery) setOpen(true);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            setOpen(false);
            return;
          }
          if (!hasQuery || results.length === 0) return;
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            setOpen(true);
            setActiveIndex((index) => (index + 1) % results.length);
          } else if (event.key === 'ArrowUp') {
            event.preventDefault();
            setOpen(true);
            setActiveIndex((index) => (index - 1 + results.length) % results.length);
          } else if (event.key === 'Enter' && active >= 0) {
            event.preventDefault();
            choose(results[active]);
          }
        }}
      />
      {query !== '' && (
        <button
          type="button"
          className="searchbox-clear"
          aria-label="Clear search"
          onClick={() => {
            setQuery('');
            onQueryChange?.('');
            setOpen(false);
            inputRef.current?.focus();
          }}
        >
          <CloseIcon />
        </button>
      )}

      {open && hasQuery && (
        <div className="search-results" id={listId} role="listbox" aria-label="Search results">
          {results.length === 0 ? (
            <p className="search-empty">No node matches “{query.trim()}”.</p>
          ) : (
            results.map((node, index) => {
              const domain = node.domainId ? tree.domainsById[node.domainId] : null;
              const path = pathKeys(parents, node.key)
                .map((key) => tree.byKey[key]?.label ?? '')
                .filter((label, position, all) => label !== '' && position > 0 && all[position - 1] !== label)
                .join(' / ');
              return (
                <button
                  key={node.key}
                  id={`search-result-${index}`}
                  type="button"
                  role="option"
                  aria-selected={index === active}
                  className={`search-result ${index === active ? 'is-active' : ''}`}
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => choose(node)}
                >
                  <span
                    className="search-result-dot"
                    style={{ background: domain?.ink ?? 'var(--accent)' }}
                    aria-hidden="true"
                  />
                  <span className="search-result-main">
                    <span className="search-result-label">{node.label}</span>
                    <span className="search-result-path">{path}</span>
                  </span>
                  <span className="search-result-kind">{KIND_LABEL[node.kind]}</span>
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
