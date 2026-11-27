import type { GraphIndex } from './model';

export function computeApplicability(index: GraphIndex, binding: string): Map<string, boolean> {
  const memo = new Map<string, boolean>();
  const visiting = new Set<string>();

  const applicable = (id: string): boolean => {
    const cached = memo.get(id);
    if (cached !== undefined) return cached;
    const capability = index.capabilities.get(id);
    if (!capability) return false;
    if (visiting.has(id)) throw new Error(`Composition cycle at capability "${id}"`);

    visiting.add(id);
    let result: boolean;

    if (capability.kind === 'atom') {
      const edges = index.compositionBySrc.get(id) ?? [];
      const scoped = edges.filter((edge) => edge.bindingId !== null);
      result = scoped.length === 0 || scoped.some((edge) => edge.bindingId === binding);
    } else {
      const children = index.compositionByDst.get(id) ?? [];
      result = children.some(
        (edge) =>
          (edge.bindingId === null || edge.bindingId === binding) && applicable(edge.src),
      );
    }

    visiting.delete(id);
    memo.set(id, result);
    return result;
  };

  for (const id of index.capabilities.keys()) applicable(id);
  return memo;
}
