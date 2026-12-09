import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_APP_TIME_ZONE,
  getAppDate,
  getAppTimeZone,
  getTimeZoneOffsetLabel,
  setAppTimeZone,
  subscribeAppTimeZone,
} from './appTimeZone.js';

test('by default the system calendar is America/Matamoros', () => {
  assert.equal(DEFAULT_APP_TIME_ZONE, 'America/Matamoros');
  assert.equal(getAppTimeZone(), 'America/Matamoros');
});

test('a product captured at 8:24 pm in Matamoros is saved with that same day', () => {
  // 5 Nov 2026 20:24 in Matamoros (UTC-6) is 6 Nov 02:24 UTC.
  assert.equal(getAppDate(new Date('2026-11-06T02:24:00Z')), '2026-11-05');
});

test('changing the setting moves the calendar and tells the app', () => {
  const seen = [];
  const stop = subscribeAppTimeZone((zone) => seen.push(zone));
  try {
    setAppTimeZone('America/Cancun');
    // 5 Dec 05:30 UTC: 4 Dec in Matamoros, already 5 Dec in Cancun.
    assert.equal(getAppDate(new Date('2026-12-05T05:30:00Z')), '2026-12-05');
    assert.deepEqual(seen, ['America/Cancun']);
    setAppTimeZone('Mars/Base');
    assert.equal(getAppTimeZone(), 'America/Matamoros');
  } finally {
    stop();
    setAppTimeZone(DEFAULT_APP_TIME_ZONE);
  }
});

test('Matamoros follows US daylight saving: UTC-5 in summer, UTC-6 in winter', () => {
  assert.equal(getTimeZoneOffsetLabel('America/Matamoros', new Date('2026-07-01T12:00:00Z')), 'UTC-5');
  assert.equal(getTimeZoneOffsetLabel('America/Matamoros', new Date('2026-12-01T12:00:00Z')), 'UTC-6');
  assert.equal(getTimeZoneOffsetLabel('America/Mexico_City', new Date('2026-07-01T12:00:00Z')), 'UTC-6');
});
