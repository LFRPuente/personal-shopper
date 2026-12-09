import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareClients, compareShoppings, idsParam, mergeRecordsById } from './scopedRefresh.js';

const clients = [
  { id: 1, name: 'Ana', created_at: '2026-01-01T00:00:00Z', balance: 10 },
  { id: 2, name: 'Bea', created_at: '2026-02-01T00:00:00Z', balance: 0 },
  { id: 3, name: 'Caro', created_at: '2026-03-01T00:00:00Z', balance: 5 },
];

test('only the changed client is replaced; the rest stay exactly as they were', () => {
  const merged = mergeRecordsById(clients, [{ ...clients[1], balance: 99 }], [2], compareClients);
  assert.deepEqual(merged.map((c) => [c.id, c.balance]), [[1, 10], [2, 99], [3, 5]]);
  assert.equal(merged[0], clients[0]);
  assert.equal(merged[2], clients[2]);
});

test('a requested client the server no longer returns was deleted and leaves the list', () => {
  const merged = mergeRecordsById(clients, [], [3], compareClients);
  assert.deepEqual(merged.map((c) => c.id), [1, 2]);
});

test('a new client is added in the same place the full list would show it', () => {
  const merged = mergeRecordsById(clients, [{ id: 4, created_at: '2026-01-15T00:00:00Z' }], [4], compareClients);
  assert.deepEqual(merged.map((c) => c.id), [1, 4, 2, 3]);
});

test('shoppings keep the newest-first order', () => {
  const shoppings = [
    { id: 10, start_time: '2026-12-05T18:00:00Z' },
    { id: 11, start_time: '2026-11-05T18:00:00Z' },
  ];
  const merged = mergeRecordsById(shoppings, [{ id: 12, start_time: '2026-12-08T18:00:00Z' }], [12], compareShoppings);
  assert.deepEqual(merged.map((s) => s.id), [12, 10, 11]);
});

test('ids sent to the server are unique, positive whole numbers', () => {
  assert.equal(idsParam([3, '3', 0, -1, 'x', 7, null]), '3,7');
});
