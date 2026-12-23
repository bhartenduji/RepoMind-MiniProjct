export interface AggregatedEdge {
  id: string;
  fromId: string;
  toId: string;
  count: number;
  primaryRel: string;
  relationships: Record<string, number>;
  label: string;
  isCrossTier: boolean;
}

const DEPENDENCY_RELATIONSHIPS = new Set(['IMPORTS', 'CALLS', 'DEPENDS_ON']);

export function filterByRelationship(edges: AggregatedEdge[], relationship: string): AggregatedEdge[] {
  if (relationship === 'all') return edges;
  return edges.flatMap((edge) => {
    const count = edge.relationships[relationship] || 0;
    return count ? [{ ...edge, count, primaryRel: relationship,
      label: `${relationship.toLowerCase()} (${count})` }] : [];
  });
}

export function primaryFlows(edges: AggregatedEdge[]): AggregatedEdge[] {
  const incoming = new Map<string, number>();
  const outgoing = new Map<string, number>();
  return [...edges].sort((a, b) => b.count - a.count || a.id.localeCompare(b.id)).filter((edge) => {
    const sourceCount = outgoing.get(edge.fromId) || 0;
    const targetCount = incoming.get(edge.toId) || 0;
    if (sourceCount >= 2 && targetCount >= 2) return false;
    outgoing.set(edge.fromId, sourceCount + 1);
    incoming.set(edge.toId, targetCount + 1);
    return true;
  });
}

export function cyclicSubsystems(edges: AggregatedEdge[]): Set<string> {
  const adjacency = new Map<string, Set<string>>();
  edges.forEach((edge) => {
    if (!Object.keys(edge.relationships).some((relationship) => DEPENDENCY_RELATIONSHIPS.has(relationship))) return;
    if (!adjacency.has(edge.fromId)) adjacency.set(edge.fromId, new Set());
    adjacency.get(edge.fromId)!.add(edge.toId);
    if (!adjacency.has(edge.toId)) adjacency.set(edge.toId, new Set());
  });
  const index = new Map<string, number>();
  const low = new Map<string, number>();
  const stack: string[] = [];
  const onStack = new Set<string>();
  const cyclic = new Set<string>();
  let next = 0;
  const visit = (id: string) => {
    index.set(id, next);
    low.set(id, next++);
    stack.push(id);
    onStack.add(id);
    adjacency.get(id)?.forEach((target) => {
      if (!index.has(target)) {
        visit(target);
        low.set(id, Math.min(low.get(id)!, low.get(target)!));
      } else if (onStack.has(target)) {
        low.set(id, Math.min(low.get(id)!, index.get(target)!));
      }
    });
    if (low.get(id) !== index.get(id)) return;
    const component: string[] = [];
    let member: string;
    do {
      member = stack.pop()!;
      onStack.delete(member);
      component.push(member);
    } while (member !== id);
    if (component.length > 1) component.forEach((node) => cyclic.add(node));
  };
  adjacency.forEach((_, id) => { if (!index.has(id)) visit(id); });
  return cyclic;
}
