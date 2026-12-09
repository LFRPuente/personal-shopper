import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getApiActivity, subscribeApiActivity, trackApiActivity } from './apiActivity.js';

test('requests are counted while they run, even when they fail', async () => {
  const seen = [];
  const stop = subscribeApiActivity((active) => seen.push(active));
  try {
    let release;
    const slow = trackApiActivity(() => new Promise((resolve) => { release = resolve; }));
    const failing = trackApiActivity(async () => { throw new Error('boom'); });
    await assert.rejects(failing);
    assert.equal(getApiActivity(), 1);
    release('ok');
    assert.equal(await slow, 'ok');
    assert.equal(getApiActivity(), 0);
    assert.deepEqual(seen, [1, 2, 1, 0]);
  } finally {
    stop();
  }
});
