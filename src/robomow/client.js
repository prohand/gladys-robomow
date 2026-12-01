// -----------------------------------------------------------------------------
// Client of the Robomow cloud (the API behind the "Robomow" mobile app).
//
// Robomow publishes no API documentation: the endpoints below are the ones the
// Home Assistant community integrations use, read from the mobile app:
//   - authentication: myrobomow.robomow.com, e-mail + password -> access token;
//   - everything else: an AWS API Gateway, `api/V6/robomow/...`, carrying the
//     token in the Authorization header.
//
// Every mower talks to the cloud (Wi-Fi or cellular module): there is no local
// API, hence the `cloud` transport of the manifest.
//
// `fetch` is injected so the tests never touch the network.
// -----------------------------------------------------------------------------

export const AUTH_URL = 'https://myrobomow.robomow.com/api/v2/mobile/authenticate';
export const API_BASE_URL =
  'https://lvxp2hg7h7.execute-api.eu-central-1.amazonaws.com/Prod/api/V6/robomow';

const REQUEST_TIMEOUT_MS = 15_000;

// `errorCode` values the cloud returns in a JSON body (HTTP 200).
export const ROBOMOW_ERROR_CODES = {
  // The token expired or was revoked: log in again.
  TOKEN_INVALID: 17,
  // Another client (the mobile app, usually) holds the mower session.
  ACTIVE_SESSION: 30,
};

/** The Robomow cloud refused the e-mail / password or the session. */
export class RobomowAuthError extends Error {
  constructor(message) {
    super(message);
    this.name = 'RobomowAuthError';
  }
}

/** The Robomow cloud could not be reached, or answered with an error. */
export class RobomowApiError extends Error {
  constructor(message, { status, code, cause } = {}) {
    super(message, cause ? { cause } : undefined);
    this.name = 'RobomowApiError';
    this.status = status;
    this.code = code;
  }
}

/**
 * One mower of the account, as listed by `customer/get-devices`.
 * @typedef {{ serial: string, name: string, model: string }} RobomowMower
 */

function isErrorCode(value) {
  return value !== undefined && value !== null && value !== 0;
}

export class RobomowClient {
  #email;
  #password;
  #fetch;
  #timeoutMs;
  #token = null;
  #loginPromise = null;
  // The mobile app sends the bare token; some accounts were seen answering
  // only to the `Bearer` form. Start with the bare one, switch once on refusal
  // and remember what worked.
  #bearer = false;

  /**
   * @param {{ email: string, password: string, fetch?: typeof fetch, timeoutMs?: number }} options
   */
  constructor({ email, password, fetch = globalThis.fetch, timeoutMs = REQUEST_TIMEOUT_MS }) {
    this.#email = email;
    this.#password = password;
    this.#fetch = fetch;
    this.#timeoutMs = timeoutMs;
  }

  /** Log in (or reuse a login in flight) and keep the access token. */
  login() {
    this.#loginPromise ??= this.#login().finally(() => {
      this.#loginPromise = null;
    });
    return this.#loginPromise;
  }

  async #login() {
    const response = await this.#send(AUTH_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ email: this.#email, password: this.#password }),
    });
    const body = response.data ?? {};
    if (response.status === 401 || response.status === 403) {
      throw new RobomowAuthError(body.Message ?? body.errorMessage ?? 'Login refused');
    }
    if (!response.ok) {
      throw new RobomowApiError(`Login failed (HTTP ${response.status})`, {
        status: response.status,
      });
    }
    if (!body.AccessToken || isErrorCode(body.ErrorCode) || body.Success === false) {
      throw new RobomowAuthError(body.Message ?? body.errorMessage ?? 'Login refused');
    }
    this.#token = body.AccessToken;
  }

  /** @returns {Promise<RobomowMower[]>} the mowers of the account */
  async listMowers() {
    const data = await this.#request('GET', '/customer/get-devices');
    const products = Array.isArray(data) ? data : (data.products ?? []);
    return products
      .map((product) => {
        const serial = String(product.serialNumber ?? product.deviceId ?? '').trim();
        const model = String(product.modelDescription ?? product.modelName ?? '').trim();
        const name = String(product.customName ?? '').trim() || `Robomow ${model || serial}`;
        return { serial, name, model };
      })
      .filter((mower) => mower.serial !== '');
  }

  /** Live state of a mower: state, battery, operations... */
  getDashboard(serial) {
    return this.#request('GET', `/device/${encodeURIComponent(serial)}/get-dashboard`);
  }

  startMowing(serial) {
    return this.#request('POST', `/device/${encodeURIComponent(serial)}/start-mowing`, {
      zone: 0,
      edge: false,
      duration: '0',
      returnToBase: false,
    });
  }

  stopMowing(serial) {
    return this.#request('POST', `/device/${encodeURIComponent(serial)}/stop-mowing`, {});
  }

  // The app sends the mower home through start-mowing with `returnToBase`:
  // there is no dedicated endpoint.
  returnToBase(serial) {
    return this.#request('POST', `/device/${encodeURIComponent(serial)}/start-mowing`, {
      zone: 0,
      edge: false,
      duration: '0',
      returnToBase: true,
    });
  }

  async #request(method, path, payload) {
    if (!this.#token) {
      await this.login();
    }
    let loggedInAgain = false;
    let switchedScheme = false;
    for (;;) {
      const response = await this.#send(`${API_BASE_URL}${path}`, {
        method,
        headers: {
          Authorization: this.#bearer ? `Bearer ${this.#token}` : this.#token,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: payload === undefined ? undefined : JSON.stringify(payload),
      });
      const data = response.data ?? {};
      const refused =
        response.status === 401 ||
        response.status === 403 ||
        data.errorCode === ROBOMOW_ERROR_CODES.TOKEN_INVALID;
      if (refused) {
        if (!loggedInAgain) {
          loggedInAgain = true;
          await this.login();
          continue;
        }
        if (!switchedScheme) {
          switchedScheme = true;
          this.#bearer = !this.#bearer;
          continue;
        }
        throw new RobomowAuthError('The Robomow cloud refused the session');
      }
      if (!response.ok) {
        throw new RobomowApiError(`Robomow cloud answered HTTP ${response.status}`, {
          status: response.status,
        });
      }
      if (isErrorCode(data.errorCode)) {
        throw new RobomowApiError(data.errorMessage ?? `Robomow error ${data.errorCode}`, {
          status: response.status,
          code: data.errorCode,
        });
      }
      return data;
    }
  }

  // One HTTP exchange: resolves { ok, status, data } whatever the status, so
  // the callers decide; throws a RobomowApiError when the cloud is unreachable.
  async #send(url, init) {
    let response;
    try {
      response = await this.#fetch(url, { ...init, signal: AbortSignal.timeout(this.#timeoutMs) });
    } catch (err) {
      throw new RobomowApiError(`Cannot reach the Robomow cloud: ${err.message}`, { cause: err });
    }
    const text = await response.text();
    let data = null;
    if (text.trim() !== '') {
      try {
        data = JSON.parse(text);
      } catch {
        if (response.ok) {
          throw new RobomowApiError('The Robomow cloud answered with invalid JSON', {
            status: response.status,
          });
        }
      }
    }
    return { ok: response.ok, status: response.status, data };
  }
}
