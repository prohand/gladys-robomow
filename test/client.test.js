import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  API_BASE_URL,
  AUTH_URL,
  RobomowApiError,
  RobomowAuthError,
  RobomowClient,
} from '../src/robomow/client.js';
import { SERIAL } from './helpers.js';

const jsonResponse = (status, body) => ({
  ok: status >= 200 && status < 300,
  status,
  text: async () => (body === undefined ? '' : JSON.stringify(body)),
});

/**
 * A fake Robomow cloud: `routes['METHOD url']` answers a request (a function
 * of the request, or a fixed response); every request lands in `requests`.
 */
function fakeCloud(routes) {
  const requests = [];
  const fetch = async (url, init) => {
    const request = {
      url,
      method: init.method,
      headers: init.headers,
      body: init.body ? JSON.parse(init.body) : undefined,
    };
    requests.push(request);
    const route = routes[`${init.method} ${url}`];
    if (!route) {
      return jsonResponse(404, { message: 'Not Found' });
    }
    return typeof route === 'function' ? route(request) : route;
  };
  return { fetch, requests };
}

const LOGIN_OK = jsonResponse(200, { ErrorCode: 0, Success: true, AccessToken: 'token-1' });
const client = (fetch) => new RobomowClient({ email: 'me@example.com', password: 'secret', fetch });

test('logs in, then lists the mowers of the account', async () => {
  const cloud = fakeCloud({
    [`POST ${AUTH_URL}`]: LOGIN_OK,
    [`GET ${API_BASE_URL}/customer/get-devices`]: jsonResponse(200, {
      products: [
        { serialNumber: SERIAL, customName: 'Front lawn', modelDescription: 'RK1000' },
        { serialNumber: 'RS630B67890', modelDescription: 'RS630' },
        { customName: 'No serial, ignored' },
      ],
    }),
  });
  const mowers = await client(cloud.fetch).listMowers();
  assert.deepEqual(mowers, [
    { serial: SERIAL, name: 'Front lawn', model: 'RK1000' },
    { serial: 'RS630B67890', name: 'Robomow RS630', model: 'RS630' },
  ]);
  assert.deepEqual(cloud.requests[0].body, { email: 'me@example.com', password: 'secret' });
  assert.equal(cloud.requests[1].headers.Authorization, 'token-1');
});

test('a refused login is an authentication error', async () => {
  const cloud = fakeCloud({
    [`POST ${AUTH_URL}`]: jsonResponse(200, { ErrorCode: 3, Message: 'Wrong password' }),
  });
  await assert.rejects(client(cloud.fetch).listMowers(), RobomowAuthError);

  const http401 = fakeCloud({ [`POST ${AUTH_URL}`]: jsonResponse(401, { Message: 'no' }) });
  await assert.rejects(client(http401.fetch).listMowers(), RobomowAuthError);
});

test('an unreachable cloud is an API error', async () => {
  const fetch = async () => {
    throw new Error('getaddrinfo ENOTFOUND');
  };
  await assert.rejects(client(fetch).listMowers(), (err) => {
    assert.ok(err instanceof RobomowApiError);
    assert.match(err.message, /Cannot reach the Robomow cloud/);
    return true;
  });
});

test('an expired token is renewed once, transparently', async () => {
  let logins = 0;
  const dashboardUrl = `${API_BASE_URL}/device/${SERIAL}/get-dashboard`;
  const cloud = fakeCloud({
    [`POST ${AUTH_URL}`]: () => {
      logins += 1;
      return jsonResponse(200, { ErrorCode: 0, AccessToken: `token-${logins}` });
    },
    // errorCode 17: the token expired.
    [`GET ${dashboardUrl}`]: (request) =>
      request.headers.Authorization === 'token-2'
        ? jsonResponse(200, { state: 4 })
        : jsonResponse(200, { errorCode: 17, errorMessage: 'Token expired' }),
  });
  assert.deepEqual(await client(cloud.fetch).getDashboard(SERIAL), { state: 4 });
  assert.equal(logins, 2);
});

test('switches to the Bearer form when the bare token is refused', async () => {
  const cloud = fakeCloud({
    [`POST ${AUTH_URL}`]: LOGIN_OK,
    [`GET ${API_BASE_URL}/customer/get-devices`]: (request) =>
      request.headers.Authorization === 'Bearer token-1'
        ? jsonResponse(200, { products: [] })
        : jsonResponse(401, { message: 'Unauthorized' }),
  });
  const robomow = client(cloud.fetch);
  assert.deepEqual(await robomow.listMowers(), []);
  // The working form is remembered.
  await robomow.listMowers();
  assert.equal(cloud.requests.at(-1).headers.Authorization, 'Bearer token-1');
});

test('a session refused whatever the form is an authentication error', async () => {
  const cloud = fakeCloud({
    [`POST ${AUTH_URL}`]: LOGIN_OK,
    [`GET ${API_BASE_URL}/customer/get-devices`]: jsonResponse(403, { message: 'Forbidden' }),
  });
  await assert.rejects(client(cloud.fetch).listMowers(), RobomowAuthError);
});

test('an errorCode in the body is an API error carrying the code', async () => {
  const cloud = fakeCloud({
    [`POST ${AUTH_URL}`]: LOGIN_OK,
    [`GET ${API_BASE_URL}/device/${SERIAL}/get-dashboard`]: jsonResponse(200, {
      errorCode: 30,
      errorMessage: 'DeviceActiveSession',
    }),
  });
  await assert.rejects(client(cloud.fetch).getDashboard(SERIAL), (err) => {
    assert.ok(err instanceof RobomowApiError);
    assert.equal(err.code, 30);
    return true;
  });
});

test('the commands send the bodies the Robomow app sends', async () => {
  const ok = jsonResponse(200, {});
  const start = `${API_BASE_URL}/device/${SERIAL}/start-mowing`;
  const cloud = fakeCloud({
    [`POST ${AUTH_URL}`]: LOGIN_OK,
    [`POST ${start}`]: ok,
    [`POST ${API_BASE_URL}/device/${SERIAL}/stop-mowing`]: ok,
  });
  const robomow = client(cloud.fetch);
  await robomow.startMowing(SERIAL);
  await robomow.stopMowing(SERIAL);
  await robomow.returnToBase(SERIAL);
  const commands = cloud.requests.filter((request) => request.url !== AUTH_URL);
  assert.deepEqual(
    commands.map(({ method, url, body }) => [method, url, body]),
    [
      ['POST', start, { zone: 0, edge: false, duration: '0', returnToBase: false }],
      ['POST', `${API_BASE_URL}/device/${SERIAL}/stop-mowing`, {}],
      ['POST', start, { zone: 0, edge: false, duration: '0', returnToBase: true }],
    ],
  );
});

test('concurrent requests share a single login', async () => {
  let logins = 0;
  const cloud = fakeCloud({
    [`POST ${AUTH_URL}`]: () => {
      logins += 1;
      return LOGIN_OK;
    },
    [`GET ${API_BASE_URL}/device/${SERIAL}/get-dashboard`]: jsonResponse(200, { state: 2 }),
  });
  const robomow = client(cloud.fetch);
  await Promise.all([robomow.getDashboard(SERIAL), robomow.getDashboard(SERIAL)]);
  assert.equal(logins, 1);
});

test('the password never appears in an error message', async () => {
  const cloud = fakeCloud({ [`POST ${AUTH_URL}`]: jsonResponse(500, { error: 'boom' }) });
  await assert.rejects(client(cloud.fetch).listMowers(), (err) => {
    assert.ok(!err.message.includes('secret'));
    return true;
  });
});
