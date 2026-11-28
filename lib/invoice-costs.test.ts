import assert from 'node:assert/strict';
import test from 'node:test';

import { summarizeInvoiceCosts } from './invoice-costs.ts';

test('splits line costs into materials, vendor and other', () => {
  const result = summarizeInvoiceCosts([
    { source_type: 'item', quantity: 2, cost_snapshot: 12000 },
    { source_type: 'vendor', quantity: 1, cost_snapshot: 350000 },
    { source_type: 'custom', quantity: 1, cost_snapshot: 50000 },
    { source_type: 'transport', quantity: 1, cost_snapshot: 25000 },
  ]);

  assert.deepEqual(result, {
    materials: 24000,
    vendor: 350000,
    other: 75000,
    total: 449000,
  });
});

test('unknown costs (NULL) contribute zero, not a guess', () => {
  const result = summarizeInvoiceCosts([
    { source_type: 'item', quantity: 3, cost_snapshot: null },
    { source_type: 'vendor', quantity: 1, cost_snapshot: null },
  ]);

  assert.deepEqual(result, { materials: 0, vendor: 0, other: 0, total: 0 });
});

test('accepts numeric strings from Postgres and ignores zero-cost lines', () => {
  const result = summarizeInvoiceCosts([
    { source_type: 'item', quantity: '2', cost_snapshot: '1500.50' },
    { source_type: 'custom', quantity: 1, cost_snapshot: '0' },
  ]);

  assert.equal(result.materials, 3001);
  assert.equal(result.total, 3001);
});
