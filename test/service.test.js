// End-to-end tests of the handlers wired by src/app.js, against the SDK's
// fake Gladys and a fake Robomow client: no network.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { createApp } from '../src/app.js';
import { MOWER_FEATURES, mowerIds } from '../src/devices/mower.js';
import { RobomowApiError, RobomowAuthError } from '../src/robomow/client.js';
import { SCENE_TRIGGERS } from '../src/service.js';
import { CREDENTIALS, MOWERS, SERIAL, createFakeClient, dashboard } from './helpers.js';

const manifest = JSON.parse(
  await readFile(new URL('../gladys-assistant-integration.json', import.meta.url), 'utf8'),
);

/** A connected app: fake Gladys + fake Robomow client. */
async function setup({ config = CREDENTIALS, created = true, client = createFakeClient() } = {}) {
  const probe = createFakeGladys();
  const ids = mowerIds(probe, SERIAL);
  const devices = created ? [{ name: 'My mower', external_id: ids.device, features: [] }] : [];
  const gladys = createFakeGladys({ config, devices });
  const service = createApp(gladys, { createClient: () => client });
  await gladys.connect();
  return { gladys, service, client, ids, device: { external_id: ids.device } };
}

test('on connection, the mowers of the account are published and the cloud reported connected', async () => {
  const { gladys, ids } = await setup();
  assert.deepEqual(
    gladys.fake.discoveredDevices.map((device) => device.external_id),
    [ids.device],
  );
  assert.equal(gladys.fake.connectionStatus.connected, true);
});

test('without credentials, the Configuration screen asks for them', async () => {
  const { gladys } = await setup({ config: {} });
  assert.equal(gladys.fake.connectionStatus.connected, false);
  assert.match(gladys.fake.connectionStatus.message.en, /e-mail and password/);
  assert.equal(gladys.fake.discoveredDevices.length, 0);
});

test('refused credentials are reported, without crashing the startup', async () => {
  const client = createFakeClient();
  client.listMowersError = new RobomowAuthError('Wrong password');
  const { gladys } = await setup({ client });
  assert.equal(gladys.fake.connectionStatus.connected, false);
  assert.match(gladys.fake.connectionStatus.message.fr, /refusé/);
});

test('a poll publishes the mower states', async () => {
  const { gladys, client, ids, device } = await setup();
  client.dashboards[SERIAL] = dashboard({ state: 4, battery: 76, stopReason: 71 });
  assert.deepEqual(await gladys.fake.poll(device), { success: true });
  assert.equal(gladys.fake.lastState(ids.feature(MOWER_FEATURES.BATTERY)), 76);
  assert.equal(gladys.fake.lastState(ids.feature(MOWER_FEATURES.MOWING)), 1);
  const texts = gladys.fake.states.filter((s) => s.text !== undefined);
  assert.deepEqual(
    texts.map((s) => [s.device_feature_external_id.split(':').at(-1), s.text]),
    [
      [MOWER_FEATURES.STATE, 'mowing'],
      [MOWER_FEATURES.STOP_REASON, 'manual_stop'],
    ],
  );
});

test('polls follow the refresh interval of the config', async (t) => {
  t.mock.timers.enable({ apis: ['Date'] });
  const { gladys, device } = await setup();
  await gladys.fake.poll(device);
  const statesAfterFirst = gladys.fake.requests.length;
  t.mock.timers.tick(60_000);
  await gladys.fake.poll(device);
  assert.equal(gladys.fake.requests.length, statesAfterFirst, 'nothing read one minute later');
});

test('an activity change fires mower_state_changed, the first read fires nothing', async (t) => {
  t.mock.timers.enable({ apis: ['Date'] });
  const { gladys, client, ids, device } = await setup();
  await gladys.fake.poll(device);
  assert.equal(gladys.fake.sceneEvents.length, 0, 'a restart is not an event');

  client.dashboards[SERIAL] = dashboard({ state: 4, battery: 90 });
  t.mock.timers.tick(300_000);
  await gladys.fake.poll(device);
  assert.deepEqual(gladys.fake.sceneEvents, [
    {
      key: SCENE_TRIGGERS.STATE_CHANGED,
      data: { device: ids.device, state: 'mowing', previous_state: 'docked', battery: 90 },
    },
  ]);

  t.mock.timers.tick(300_000);
  await gladys.fake.poll(device);
  assert.equal(gladys.fake.sceneEvents.length, 1, 'no change, no event');
});

test('a stuck mower fires mower_problem once', async (t) => {
  t.mock.timers.enable({ apis: ['Date'] });
  const { gladys, client, ids, device } = await setup();
  await gladys.fake.poll(device);

  client.dashboards[SERIAL] = dashboard({ state: 4, battery: 55, stopReason: 32 });
  t.mock.timers.tick(300_000);
  await gladys.fake.poll(device);
  const problems = gladys.fake.sceneEvents.filter((e) => e.key === SCENE_TRIGGERS.PROBLEM);
  assert.deepEqual(problems, [
    {
      key: SCENE_TRIGGERS.PROBLEM,
      data: { device: ids.device, reason: 'stuck', code: 32, state: 'mowing', battery: 55 },
    },
  ]);

  t.mock.timers.tick(300_000);
  await gladys.fake.poll(device);
  assert.equal(
    gladys.fake.sceneEvents.filter((e) => e.key === SCENE_TRIGGERS.PROBLEM).length,
    1,
    'the same problem is not fired again',
  );
});

test('a lost cloud fires cloud_connection_lost once, and the poll fails', async (t) => {
  t.mock.timers.enable({ apis: ['Date'] });
  const { gladys, client, device } = await setup();
  await gladys.fake.poll(device);

  client.dashboards[SERIAL] = new RobomowApiError('Cannot reach the Robomow cloud: timeout');
  t.mock.timers.tick(300_000);
  const ack = await gladys.fake.poll(device);
  assert.equal(ack.success, false);
  assert.deepEqual(gladys.fake.sceneEvents, [
    { key: SCENE_TRIGGERS.CLOUD_CONNECTION_LOST, data: { reason: 'network' } },
  ]);
  assert.equal(gladys.fake.connectionStatus.connected, false);

  await gladys.fake.poll(device);
  assert.equal(gladys.fake.sceneEvents.length, 1, 'still lost, no new event');

  client.dashboards[SERIAL] = dashboard();
  await gladys.fake.poll(device);
  assert.equal(gladys.fake.connectionStatus.connected, true, 'back online');
});

test('a mower busy with the mobile app keeps its last state', async (t) => {
  t.mock.timers.enable({ apis: ['Date'] });
  const { gladys, client, service, device } = await setup();
  await gladys.fake.poll(device);
  client.dashboards[SERIAL] = new RobomowApiError('DeviceActiveSession', { code: 30 });
  t.mock.timers.tick(300_000);
  assert.deepEqual(await gladys.fake.poll(device), { success: true });
  assert.equal(service.status(SERIAL).state, 'docked');
  assert.equal(gladys.fake.connectionStatus.connected, true);
});

test('every fired event only carries keys its trigger declares', async (t) => {
  t.mock.timers.enable({ apis: ['Date'] });
  const { gladys, client, device } = await setup();
  await gladys.fake.poll(device);
  client.dashboards[SERIAL] = dashboard({ state: 6, stopReason: 75 });
  t.mock.timers.tick(300_000);
  await gladys.fake.poll(device);
  client.dashboards[SERIAL] = new RobomowAuthError('refused');
  t.mock.timers.tick(300_000);
  await gladys.fake.poll(device);

  assert.equal(gladys.fake.sceneEvents.length, 3);
  for (const { key, data } of gladys.fake.sceneEvents) {
    const trigger = manifest.scene_triggers.find((entry) => entry.key === key);
    assert.ok(trigger, `${key} is declared`);
    const declared = [...trigger.fields, ...trigger.variables].map((entry) => entry.key);
    for (const [dataKey, value] of Object.entries(data)) {
      assert.ok(declared.includes(dataKey), `${key}: data.${dataKey} is not declared`);
      assert.ok(value === null || typeof value !== 'object', `${key}: data.${dataKey} is flat`);
    }
  }
});

test('the mowing switch starts and stops the mower', async () => {
  const { gladys, client, ids } = await setup();
  const mowing = { external_id: ids.feature(MOWER_FEATURES.MOWING) };
  assert.deepEqual(await gladys.fake.setValue({ external_id: ids.device }, mowing, 1), {
    success: true,
  });
  assert.equal(gladys.fake.lastState(mowing.external_id), 1, 'reflected at once');
  await gladys.fake.setValue({ external_id: ids.device }, mowing, 0);
  assert.deepEqual(client.calls, [
    ['start', SERIAL],
    ['stop', SERIAL],
  ]);
  assert.equal(gladys.fake.lastState(mowing.external_id), 0);
});

test('the return-to-base button sends the mower home', async () => {
  const { gladys, client, ids } = await setup();
  const button = { external_id: ids.feature(MOWER_FEATURES.RETURN_TO_BASE) };
  await gladys.fake.setValue({ external_id: ids.device }, button, 1);
  assert.deepEqual(client.calls, [['return_to_base', SERIAL]]);
});

test('a read-only feature cannot be controlled', async () => {
  const { gladys, ids } = await setup();
  const ack = await gladys.fake.setValue(
    { external_id: ids.device },
    { external_id: ids.feature(MOWER_FEATURES.BATTERY) },
    50,
  );
  assert.equal(ack.success, false);
});

test('a command brings the next poll forward', async (t) => {
  t.mock.timers.enable({ apis: ['Date'] });
  const { gladys, client, ids, device } = await setup();
  await gladys.fake.poll(device);
  await gladys.fake.setValue(device, { external_id: ids.feature(MOWER_FEATURES.MOWING) }, 1);
  client.dashboards[SERIAL] = dashboard({ state: 4 });
  t.mock.timers.tick(60_000);
  await gladys.fake.poll(device);
  assert.equal(
    gladys.fake.lastState(ids.feature(MOWER_FEATURES.STATE)),
    'mowing',
    'read one minute after the command',
  );
});

test('the test_connection action lists the mowers', async () => {
  const { gladys } = await setup();
  const ack = await gladys.fake.action('test_connection', {});
  assert.equal(ack.success, true);
  assert.match(JSON.stringify(ack.data), /1 mower\(s\) found \(Front lawn\)/);
});

test('the test_connection action explains a refused account', async () => {
  const client = createFakeClient();
  const { gladys } = await setup({ client });
  client.listMowersError = new RobomowAuthError('refused');
  const ack = await gladys.fake.action('test_connection', {});
  assert.match(JSON.stringify(ack.data), /refused the e-mail/);
  assert.deepEqual(gladys.fake.sceneEvents, [], 'an action never fires a scene event');
});

test('new credentials rebuild the Robomow client', async () => {
  let built = 0;
  const gladys = createFakeGladys({ config: CREDENTIALS });
  createApp(gladys, {
    createClient: () => {
      built += 1;
      return createFakeClient({ mowers: MOWERS });
    },
  });
  await gladys.connect();
  await gladys.fake.configUpdated({ ...CREDENTIALS, poll_frequency: 600 });
  assert.equal(built, 1, 'same credentials, same session');
  await gladys.fake.configUpdated({ ...CREDENTIALS, password: 'new' });
  assert.equal(built, 2);
});
