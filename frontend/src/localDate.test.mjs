import { test } from 'node:test';
import assert from 'node:assert/strict';
import { localDateValue } from './localDate.js';

test('an evening capture keeps the local day, not the UTC day', () => {
  // 5 Nov 2026 at 20:24 local time: in UTC it is already 6 Nov.
  const evening = new Date(2026, 10, 5, 20, 24);
  assert.equal(localDateValue(evening), '2026-11-05');
});

test('single-digit months and days are zero padded', () => {
  assert.equal(localDateValue(new Date(2026, 0, 3, 9, 0)), '2026-01-03');
});
