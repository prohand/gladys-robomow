import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEVICE_POLL_FREQUENCIES } from '@gladysassistant/integration-sdk';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { buildDiscoveredDevices, createPoller } from '../src/devices/index.js';
import {
  MOWER_FEATURES,
  mowerIds,
  mowerStates,
  parseMowerExternalId,
} from '../src/devices/mower.js';
import { normalizeConfig } from '../src/config.js';
import { parseDashboard } from '../src/robomow/status.js';
import { MOWERS, OTHER_SERIAL, SERIAL, dashboard } from './helpers.js';

const gladys = createFakeGladys();
const twoMowers = [...MOWERS, { serial: OTHER_SERIAL, name: 'Back lawn', model: 'RS630' }];

test('Gladys accepts the discovery payload', async () => {
  // The SDK fake checks the payload like the host API does: external_id
  // prefix, known category/type/unit, poll_frequency, and the columns every
  // feature needs. A refusal is a 400 for the WHOLE list.
  const fresh = createFakeGladys();
  await fresh.publishDiscoveredDevices(buildDiscoveredDevices(fresh, twoMowers));
  assert.equal(fresh.fake.discoveredDevices.length, 2);
});

test('every feature carries the columns Gladys needs to create it', () => {
  // Gladys stores these columns NOT NULL, without a default: a missing one
  // fails only when the user clicks "Add" (HTTP 422).
  for (const device of buildDiscoveredDevices(gladys, twoMowers)) {
    for (const feature of device.features) {
      const where = `${device.name} / ${feature.name ?? feature.external_id}`;
      assert.ok(typeof feature.name === 'string' && feature.name.length > 0, `${where}: name`);
      assert.ok(Number.isFinite(feature.min), `${where}: min must be a finite number`);
      assert.ok(Number.isFinite(feature.max), `${where}: max must be a finite number`);
      assert.ok(feature.min <= feature.max, `${where}: min must not exceed max`);
      assert.equal(typeof feature.read_only, 'boolean', `${where}: read_only`);
      assert.equal(typeof feature.has_feedback, 'boolean', `${where}: has_feedback`);
    }
  }
});

test('a mower is keyed by its serial number, never by its name', () => {
  const [device] = buildDiscoveredDevices(gladys, MOWERS);
  assert.equal(device.external_id, `ext:test-integration:mower:${SERIAL}`);
  assert.equal(device.name, 'Front lawn');
  const renamed = buildDiscoveredDevices(gladys, [{ ...MOWERS[0], name: 'Renamed' }])[0];
  assert.equal(renamed.external_id, device.external_id);
  assert.deepEqual(
    device.features.map((feature) => feature.external_id.split(':').at(-1)).sort(),
    Object.values(MOWER_FEATURES).sort(),
  );
});

test('Gladys polls every mower once a minute', () => {
  for (const device of buildDiscoveredDevices(gladys, twoMowers)) {
    assert.equal(device.should_poll, true);
    assert.equal(device.poll_frequency, DEVICE_POLL_FREQUENCIES.EVERY_MINUTES);
  }
});

test('parseMowerExternalId splits device and feature ids', () => {
  const ids = mowerIds(gladys, SERIAL);
  assert.deepEqual(parseMowerExternalId(gladys, ids.device), { serial: SERIAL, feature: null });
  assert.deepEqual(parseMowerExternalId(gladys, ids.feature(MOWER_FEATURES.MOWING)), {
    serial: SERIAL,
    feature: MOWER_FEATURES.MOWING,
  });
  assert.equal(parseMowerExternalId(gladys, 'ext:other-integration:mower:X'), null);
  assert.equal(parseMowerExternalId(gladys, 'ext:test-integration:mower:'), null);
  assert.equal(parseMowerExternalId(gladys, undefined), null);
});

test('mowerStates publishes text states and skips a missing battery', async () => {
  const fresh = createFakeGladys();
  const ids = mowerIds(fresh, SERIAL);
  await fresh.publishStates(mowerStates(fresh, SERIAL, parseDashboard(dashboard({ state: 4 }))));
  assert.equal(fresh.fake.lastState(ids.feature(MOWER_FEATURES.BATTERY)), 100);
  assert.equal(fresh.fake.lastState(ids.feature(MOWER_FEATURES.MOWING)), 1);
  const states = mowerStates(fresh, SERIAL, parseDashboard({ state: 2 }));
  assert.ok(!states.some((s) => s.device_feature_external_id.endsWith(':battery')));
  assert.deepEqual(
    states.find((s) => s.device_feature_external_id === ids.feature(MOWER_FEATURES.STATE)),
    { device_feature_external_id: ids.feature(MOWER_FEATURES.STATE), text: 'docked' },
  );
});

test('the poller reads at the refresh interval of the config', async (t) => {
  t.mock.timers.enable({ apis: ['Date'] });
  const poller = createPoller();
  const config = normalizeConfig({ poll_frequency: 300 });
  let reads = 0;
  const read = async () => {
    reads += 1;
  };
  assert.equal(await poller.run('mower', config, read), true, 'the first poll reads');
  for (let minute = 1; minute < 5; minute += 1) {
    t.mock.timers.tick(DEVICE_POLL_FREQUENCIES.EVERY_MINUTES);
    assert.equal(await poller.run('mower', config, read), false, `skipped at ${minute} min`);
  }
  // Gladys' tick may land a little early: the read is still due.
  t.mock.timers.tick(DEVICE_POLL_FREQUENCIES.EVERY_MINUTES - 50);
  assert.equal(await poller.run('mower', config, read), true, 'read again at 5 min');
  assert.equal(reads, 2);

  poller.invalidate('mower');
  assert.equal(await poller.run('mower', config, read), true, 'an invalidated device reads');
});

test('the poller retries a failed read at the next poll', async () => {
  const poller = createPoller();
  const config = normalizeConfig();
  await assert.rejects(
    poller.run('mower', config, async () => {
      throw new Error('cloud down');
    }),
    /cloud down/,
  );
  assert.equal(await poller.run('mower', config, async () => {}), true);
});
