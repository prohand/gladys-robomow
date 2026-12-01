// Shared test doubles: a Robomow client that never touches the network, and
// dashboards shaped like the ones the Robomow cloud returns.

export const SERIAL = 'RK1000A12345';
export const OTHER_SERIAL = 'RS630B67890';

export const MOWERS = [{ serial: SERIAL, name: 'Front lawn', model: 'RK1000' }];

/** A get-dashboard body. */
export function dashboard({
  state = 2,
  battery = 100,
  stopReason = -1,
  systemFailure = 0,
  next,
} = {}) {
  return {
    state,
    batteryInfo: { percent: battery, state: 3 },
    systemFailure: { id: systemFailure },
    operations: {
      currentOperation: { info: { stopReason: { id: stopReason } } },
      ...(next ? { nextOperation: { startOperationDate: next } } : {}),
    },
  };
}

/**
 * A fake Robomow client: `dashboards[serial]` is what get-dashboard returns
 * (or throws, when it is an Error), `calls` records the commands.
 */
export function createFakeClient({ mowers = MOWERS, dashboards = {} } = {}) {
  const client = {
    mowers,
    dashboards: { [SERIAL]: dashboard(), ...dashboards },
    calls: [],
    listMowersError: null,
    async listMowers() {
      if (client.listMowersError) {
        throw client.listMowersError;
      }
      return client.mowers;
    },
    async getDashboard(serial) {
      const body = client.dashboards[serial];
      if (body instanceof Error) {
        throw body;
      }
      return body;
    },
    async startMowing(serial) {
      client.calls.push(['start', serial]);
    },
    async stopMowing(serial) {
      client.calls.push(['stop', serial]);
    },
    async returnToBase(serial) {
      client.calls.push(['return_to_base', serial]);
    },
  };
  return client;
}

export const CREDENTIALS = { email: 'me@example.com', password: 'secret' };
