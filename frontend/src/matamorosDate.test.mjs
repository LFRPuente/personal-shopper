import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getMatamorosDate } from './pendingShipmentAge.js';

test('a product captured at 8:24 pm in Matamoros is saved with that same day', () => {
  // 5 Nov 2026 20:24 in Matamoros (UTC-6) is 6 Nov 02:24 UTC.
  assert.equal(getMatamorosDate(new Date('2026-11-06T02:24:00Z')), '2026-11-05');
});
