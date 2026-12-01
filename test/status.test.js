import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MOWER_STATES,
  PROBLEM_REASONS,
  STATE_LABELS,
  STOP_REASONS,
  STOP_REASON_LABELS,
  parseDashboard,
} from '../src/robomow/status.js';
import { dashboard } from './helpers.js';

test('a docked mower with a full battery', () => {
  assert.deepEqual(parseDashboard(dashboard({ state: 2, battery: 100 })), {
    stateCode: 2,
    state: MOWER_STATES.DOCKED,
    mowing: false,
    battery: 100,
    charging: false,
    stopReason: STOP_REASONS.NONE,
    stopReasonCode: -1,
    problem: null,
    nextMowing: null,
  });
});

test('the state codes map to the activities', () => {
  const expected = {
    0: MOWER_STATES.IDLE,
    1: MOWER_STATES.CHARGING,
    2: MOWER_STATES.DOCKED,
    3: MOWER_STATES.RETURNING,
    4: MOWER_STATES.MOWING,
    5: MOWER_STATES.EDGE_MOWING,
    6: MOWER_STATES.ERROR,
    7: MOWER_STATES.PAUSED,
    42: MOWER_STATES.UNKNOWN,
  };
  for (const [code, state] of Object.entries(expected)) {
    assert.equal(parseDashboard({ state: Number(code) }).state, state, `code ${code}`);
  }
  assert.equal(parseDashboard({}).state, MOWER_STATES.UNKNOWN);
});

test('mowing covers the edge mowing too', () => {
  assert.equal(parseDashboard({ state: 4 }).mowing, true);
  assert.equal(parseDashboard({ state: 5 }).mowing, true);
  assert.equal(parseDashboard({ state: 3 }).mowing, false);
});

test('a missing battery stays missing, an odd one is bounded', () => {
  assert.equal(parseDashboard({ state: 2 }).battery, null);
  assert.equal(parseDashboard({ batteryInfo: { percent: null } }).battery, null);
  assert.equal(parseDashboard({ batteryInfo: { percent: 104.6 } }).battery, 100);
  assert.equal(parseDashboard({ batteryInfo: { percent: '57' } }).battery, 57);
});

test('the battery state 4 means charging', () => {
  assert.equal(parseDashboard({ state: 2, batteryInfo: { percent: 40, state: 4 } }).charging, true);
});

test('the stop reason comes from the current operation, else the previous one', () => {
  const fromPrevious = parseDashboard({
    operations: { previousOperation: { info: { stopReason: { id: 53 } } } },
  });
  assert.equal(fromPrevious.stopReason, STOP_REASONS.LOW_BATTERY);
  assert.equal(parseDashboard(dashboard({ stopReason: 71 })).stopReason, STOP_REASONS.MANUAL_STOP);
  assert.equal(parseDashboard(dashboard({ stopReason: 99 })).stopReason, STOP_REASONS.OTHER);
});

test('a stuck mower, a lost wire, a system failure and an error state are problems', () => {
  assert.deepEqual(parseDashboard(dashboard({ stopReason: 32 })).problem, {
    reason: PROBLEM_REASONS.STUCK,
    code: 32,
  });
  assert.deepEqual(parseDashboard(dashboard({ stopReason: 75 })).problem, {
    reason: PROBLEM_REASONS.NO_WIRE_SIGNAL,
    code: 75,
  });
  assert.deepEqual(parseDashboard(dashboard({ systemFailure: 12 })).problem, {
    reason: PROBLEM_REASONS.SYSTEM_FAILURE,
    code: 12,
  });
  assert.deepEqual(parseDashboard(dashboard({ state: 6 })).problem, {
    reason: PROBLEM_REASONS.ERROR,
    code: -1,
  });
  assert.equal(
    parseDashboard(dashboard({ stopReason: 53 })).problem,
    null,
    'low battery is normal',
  );
});

test('the next scheduled mowing is kept as sent', () => {
  assert.equal(
    parseDashboard(dashboard({ next: '2026-06-01T09:00:00' })).nextMowing,
    '2026-06-01T09:00:00',
  );
});

test('every activity and stop reason has a label in the four languages', () => {
  for (const labels of [
    ...Object.values(MOWER_STATES).map((key) => STATE_LABELS[key]),
    ...Object.values(STOP_REASONS).map((key) => STOP_REASON_LABELS[key]),
  ]) {
    for (const lang of ['en', 'fr', 'de', 'es']) {
      assert.ok(labels?.[lang], `missing ${lang} label`);
    }
  }
});
