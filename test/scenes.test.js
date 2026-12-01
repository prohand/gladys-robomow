import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { createApp } from '../src/app.js';
import { mowerIds } from '../src/devices/mower.js';
import { RobomowApiError } from '../src/robomow/client.js';
import {
  CREDENTIALS,
  MOWERS,
  OTHER_SERIAL,
  SERIAL,
  createFakeClient,
  dashboard,
} from './helpers.js';

const manifest = JSON.parse(
  await readFile(new URL('../gladys-assistant-integration.json', import.meta.url), 'utf8'),
);
const outputsOf = (key) =>
  manifest.scene_actions.find((action) => action.key === key).outputs.map((output) => output.key);

async function setup(client = createFakeClient()) {
  const gladys = createFakeGladys({ config: CREDENTIALS });
  createApp(gladys, { createClient: () => client });
  await gladys.connect();
  return { gladys, client, device: mowerIds(gladys, SERIAL).device };
}

test('start_mowing, stop_mowing and return_to_base send their command', async () => {
  const { gladys, client, device } = await setup();
  for (const key of ['start_mowing', 'stop_mowing', 'return_to_base']) {
    const ack = await gladys.fake.sceneAction(key, { device });
    assert.deepEqual(ack, { success: true, data: { outputs: { sent: true } } }, key);
    assert.deepEqual(Object.keys(ack.data.outputs), outputsOf(key), `${key}: declared outputs`);
  }
  assert.deepEqual(client.calls, [
    ['start', SERIAL],
    ['stop', SERIAL],
    ['return_to_base', SERIAL],
  ]);
});

test('with a single mower on the account, the device field may stay empty', async () => {
  const { gladys, client } = await setup();
  await gladys.fake.sceneAction('start_mowing', {});
  assert.deepEqual(client.calls, [['start', SERIAL]]);
});

test('with several mowers, an empty device field fails the action', async () => {
  const client = createFakeClient({
    mowers: [...MOWERS, { serial: OTHER_SERIAL, name: 'Back lawn', model: 'RS630' }],
  });
  const { gladys } = await setup(client);
  const ack = await gladys.fake.sceneAction('start_mowing', {});
  assert.equal(ack.success, false);
  assert.match(ack.error, /Choose the Robomow mower/);
  assert.deepEqual(client.calls, []);
});

test('get_status reads the mower and returns the declared outputs', async () => {
  const client = createFakeClient({
    dashboards: { [SERIAL]: dashboard({ state: 4, battery: 64, stopReason: 53 }) },
  });
  const { gladys, device } = await setup(client);
  const ack = await gladys.fake.sceneAction('get_status', { device });
  assert.deepEqual(ack, {
    success: true,
    data: {
      outputs: { state: 'mowing', mowing: true, battery: 64, stop_reason: 'low_battery' },
    },
  });
  assert.deepEqual(Object.keys(ack.data.outputs).sort(), outputsOf('get_status').sort());
});

test('a scene action never fires a scene trigger', async (t) => {
  t.mock.timers.enable({ apis: ['Date'] });
  const { gladys, client, device } = await setup();
  await gladys.fake.poll({ external_id: device });
  client.dashboards[SERIAL] = dashboard({ state: 4 });
  await gladys.fake.sceneAction('get_status', { device });
  client.dashboards[SERIAL] = new RobomowApiError('Cannot reach the Robomow cloud');
  await gladys.fake.sceneAction('get_status', { device });
  await gladys.fake.sceneAction('start_mowing', { device });
  // A scene bound to an event fired by an action would loop.
  assert.deepEqual(gladys.fake.sceneEvents, []);
});

test('a busy mower fails start_mowing with an explanation', async () => {
  const client = createFakeClient();
  client.startMowing = async () => {
    throw new RobomowApiError('DeviceActiveSession', { code: 30 });
  };
  const { gladys, device } = await setup(client);
  const ack = await gladys.fake.sceneAction('start_mowing', { device });
  assert.equal(ack.success, false);
  assert.match(ack.error, /busy with another Robomow session/);
});
