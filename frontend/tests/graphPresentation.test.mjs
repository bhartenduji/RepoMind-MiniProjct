import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import typescript from 'typescript';

const source = await readFile(new URL('../src/console/components/graphPresentation.ts', import.meta.url), 'utf8');
const javascript = typescript.transpileModule(source, {
  compilerOptions: { module: typescript.ModuleKind.ESNext, target: typescript.ScriptTarget.ES2022 },
}).outputText;
const { cyclicSubsystems, filterByRelationship, primaryFlows } = await import(
  `data:text/javascript,${encodeURIComponent(javascript)}`
);

const edge = (fromId, toId, count, relationships = { IMPORTS: count }) => ({
  id: `${fromId}->${toId}`, fromId, toId, count, primaryRel: 'IMPORTS',
  relationships, label: `imports (${count})`, isCrossTier: false,
});

test('primary flows keep the strongest links instead of every connection', () => {
  const edges = [
    edge('a', 'x', 10), edge('a', 'y', 9), edge('a', 'z', 1),
    edge('b', 'x', 8), edge('b', 'y', 7), edge('b', 'z', 1),
    edge('c', 'x', 6), edge('c', 'y', 5), edge('c', 'z', 1),
  ];
  const selected = primaryFlows(edges);
  assert.ok(selected.length < edges.length);
  assert.ok(selected.some((item) => item.id === 'a->x'));
  assert.ok(selected.some((item) => item.toId === 'z'));
});

test('cycles require directed dependency evidence, not a module name', () => {
  const edges = [edge('core', 'api', 2), edge('api', 'data', 1), edge('data', 'core', 1),
    edge('unrelated-core', 'leaf', 1), edge('docs', 'home', 1, { CONTAINS: 1 }),
    edge('home', 'docs', 1, { CONTAINS: 1 })];
  assert.deepEqual([...cyclicSubsystems(edges)].sort(), ['api', 'core', 'data']);
});

test('relationship filtering uses counts for the selected type', () => {
  const edges = [edge('a', 'b', 5, { IMPORTS: 3, CALLS: 2 }), edge('b', 'c', 1)];
  const calls = filterByRelationship(edges, 'CALLS');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].count, 2);
  assert.equal(calls[0].primaryRel, 'CALLS');
  assert.equal(edges[0].count, 5);
});
