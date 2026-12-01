import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { createApp } from '../src/app.js';
import { MOWER_FEATURES, mowerIds } from '../src/devices/mower.js';
import { RobomowApiError } from '../src/robomow/client.js';
import { MOWER_STATUS_WIDGET } from '../src/widgets.js';
import {
  CREDENTIALS,
  MOWERS,
  OTHER_SERIAL,
  SERIAL,
  createFakeClient,
  dashboard,
} from './helpers.js';

async function setup({ config = CREDENTIALS, client = createFakeClient(), created = false } = {}) {
  const ids = mowerIds(createFakeGladys(), SERIAL);
  const devices = created ? [{ name: 'My mower', external_id: ids.device, features: [] }] : [];
  const gladys = createFakeGladys({ config, devices });
  createApp(gladys, { createClient: () => client });
  await gladys.connect();
  return { gladys, client, ids };
}

const getContent = async (gladys, settings = {}) => {
  const ack = await gladys.fake.widgetGet(MOWER_STATUS_WIDGET, {
    settings,
    language: 'fr',
    units: 'metric',
  });
  assert.equal(ack.success, true, ack.error);
  return ack.data.content;
};

const textOf = (content) => content.components.find((c) => c.type === 'text')?.text;

test('the mower_status content is rendered exactly as sent', async () => {
  const client = createFakeClient({
    dashboards: { [SERIAL]: dashboard({ state: 4, battery: 81, next: '2026-06-01T09:00:00' }) },
  });
  const { gladys } = await setup({ client });
  const content = await getContent(gladys);
  // [] = nothing the core would drop, truncate or trim to the content budget.
  assert.deepEqual(validateWidgetContent(content), []);

  const status = content.components.find((c) => c.type === 'status');
  assert.deepEqual(
    status.items.map((item) => item.value.fr ?? item.value),
    ['Tonte', 'Aucune', '2026-06-01 09:00'],
  );
  const buttons = content.components.filter((c) => c.type === 'button');
  assert.deepEqual(
    buttons.map((button) => button.action.key),
    ['start', 'stop', 'return_to_base'],
  );
  const tile = content.components.find((c) => c.type === 'value');
  assert.equal(tile.value, 81, 'the mower is not added yet: the last value read');
});

test('once the mower is added, the battery tile is live', async () => {
  const { gladys, ids } = await setup({ created: true });
  const content = await getContent(gladys, { device: ids.device });
  assert.deepEqual(validateWidgetContent(content), []);
  const tile = content.components.find((c) => c.type === 'value');
  assert.equal(tile.device_feature, ids.feature(MOWER_FEATURES.BATTERY));
  assert.equal(content.components.find((c) => c.variant === 'heading').text, 'My mower');
});

test('the buttons run the commands and answer with a toast', async () => {
  const { gladys, client } = await setup();
  const content = await getContent(gladys);
  for (const button of content.components.filter((c) => c.type === 'button')) {
    const ack = await gladys.fake.widgetAction(
      MOWER_STATUS_WIDGET,
      button.action.key,
      button.action.params,
      { settings: {} },
    );
    assert.equal(ack.success, true, ack.error);
    assert.ok(ack.data.message?.fr ?? ack.data.fr, 'a French toast');
  }
  assert.deepEqual(client.calls, [
    ['start', SERIAL],
    ['stop', SERIAL],
    ['return_to_base', SERIAL],
  ]);
});

test('an unknown widget action is refused', async () => {
  const { gladys, client } = await setup();
  const ack = await gladys.fake.widgetAction(
    MOWER_STATUS_WIDGET,
    'self_destruct',
    { mower: SERIAL },
    { settings: {} },
  );
  assert.equal(ack.success, false);
  assert.deepEqual(client.calls, []);
});

test('without credentials, the widget says what to do', async () => {
  const { gladys } = await setup({ config: {} });
  const content = await getContent(gladys);
  assert.deepEqual(validateWidgetContent(content), []);
  assert.match(textOf(content).en, /e-mail and password/);
});

test('with several mowers and none chosen, the widget asks to choose', async () => {
  const client = createFakeClient({
    mowers: [...MOWERS, { serial: OTHER_SERIAL, name: 'Back lawn', model: 'RS630' }],
  });
  const { gladys } = await setup({ client });
  const content = await getContent(gladys);
  assert.match(textOf(content).en, /Choose a mower/);
});

test('an unreachable cloud shows a message, not a broken widget', async () => {
  const client = createFakeClient({
    dashboards: { [SERIAL]: new RobomowApiError('Cannot reach the Robomow cloud') },
  });
  const { gladys } = await setup({ client });
  const content = await getContent(gladys);
  assert.deepEqual(validateWidgetContent(content), []);
  assert.match(textOf(content).en, /Cannot reach the Robomow cloud/);
});

test('a status change read by a poll nudges the widget', async (t) => {
  t.mock.timers.enable({ apis: ['Date'] });
  const { gladys, client, ids } = await setup({ created: true });
  const before = gladys.fake.widgetRefreshes.length;
  await gladys.fake.poll({ external_id: ids.device });
  assert.ok(gladys.fake.widgetRefreshes.length > before, 'first read');
  const afterFirst = gladys.fake.widgetRefreshes.length;
  t.mock.timers.tick(300_000);
  await gladys.fake.poll({ external_id: ids.device });
  assert.equal(gladys.fake.widgetRefreshes.length, afterFirst, 'unchanged, no nudge');
  client.dashboards[SERIAL] = dashboard({ state: 3 });
  t.mock.timers.tick(300_000);
  await gladys.fake.poll({ external_id: ids.device });
  assert.ok(gladys.fake.widgetRefreshes.length > afterFirst, 'changed, nudged');
});
