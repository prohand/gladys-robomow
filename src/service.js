// -----------------------------------------------------------------------------
// Robomow service: the link between the Robomow cloud and Gladys.
//
// It owns the cloud client (rebuilt when the credentials change), the list of
// mowers of the account and the last status read for each, and it:
//   - publishes the mowers to the Discovery screen;
//   - reads a mower when Gladys polls it, publishes the changed states and
//     fires the scene triggers on the transitions it observes;
//   - runs the commands (start, stop, return to base) from the device
//     features, the scene actions and the dashboard widget;
//   - reports the cloud connection in the Configuration screen.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { hasCredentials, normalizeConfig } from './config.js';
import { buildDiscoveredDevices, createPoller } from './devices/index.js';
import { MOWER_FEATURES, mowerIds, mowerStates, parseMowerExternalId } from './devices/mower.js';
import {
  RobomowApiError,
  RobomowAuthError,
  RobomowClient,
  ROBOMOW_ERROR_CODES,
} from './robomow/client.js';
import { parseDashboard } from './robomow/status.js';

const logger = createLogger({ name: 'robomow' });

/** Scene trigger keys, as declared in the manifest `scene_triggers`. */
export const SCENE_TRIGGERS = {
  STATE_CHANGED: 'mower_state_changed',
  PROBLEM: 'mower_problem',
  CLOUD_CONNECTION_LOST: 'cloud_connection_lost',
};

/** Why the cloud connection was lost (`cloud_connection_lost` trigger). */
export const CONNECTION_LOSS_REASONS = {
  AUTHENTICATION: 'authentication',
  NETWORK: 'network',
};

/** Commands a mower accepts. */
export const MOWER_COMMANDS = {
  START: 'start',
  STOP: 'stop',
  RETURN_TO_BASE: 'return_to_base',
};

// A stable value still gets re-sent every 30 minutes, so it stays recently
// dated in Gladys.
const STATE_HEARTBEAT_MS = 30 * 60 * 1000;

export const MESSAGES = {
  MISSING_CREDENTIALS: {
    en: 'Enter the e-mail and password of your Robomow app account.',
    fr: 'Saisissez l’e-mail et le mot de passe de votre compte de l’application Robomow.',
    de: 'Geben Sie die E-Mail und das Passwort Ihres Robomow-App-Kontos ein.',
    es: 'Introduzca el correo y la contraseña de su cuenta de la aplicación Robomow.',
  },
  AUTHENTICATION: {
    en: 'Robomow refused the e-mail or the password.',
    fr: 'Robomow a refusé l’e-mail ou le mot de passe.',
    de: 'Robomow hat die E-Mail oder das Passwort abgelehnt.',
    es: 'Robomow rechazó el correo o la contraseña.',
  },
  NETWORK: {
    en: 'Cannot reach the Robomow cloud, retrying at the next refresh.',
    fr: 'Le cloud Robomow est injoignable, nouvel essai au prochain rafraîchissement.',
    de: 'Die Robomow-Cloud ist nicht erreichbar, neuer Versuch bei der nächsten Aktualisierung.',
    es: 'No se puede acceder a la nube de Robomow, nuevo intento en la próxima actualización.',
  },
};

function lossReasonOf(err) {
  return err instanceof RobomowAuthError
    ? CONNECTION_LOSS_REASONS.AUTHENTICATION
    : CONNECTION_LOSS_REASONS.NETWORK;
}

function isActiveSession(err) {
  return err instanceof RobomowApiError && err.code === ROBOMOW_ERROR_CODES.ACTIVE_SESSION;
}

export class RobomowService {
  #gladys;
  #createClient;
  #onStatusChange;
  #config = normalizeConfig();
  #client = null;
  #mowers = new Map();
  #statuses = new Map();
  // Last status seen by a POLL: the scene triggers compare against it, so a
  // read made for a scene action or a widget never fires an event itself.
  #eventBaseline = new Map();
  // null until the first cloud exchange, then whether the last one succeeded.
  #cloudOk = null;
  // The same, for the polls and discoveries only: they alone fire the
  // cloud_connection_lost trigger.
  #watchedCloudOk = null;
  #poller = createPoller();

  /**
   * @param {import('@gladysassistant/integration-sdk').GladysIntegration} gladys
   * @param {{ createClient?: (options: object) => RobomowClient, onStatusChange?: (serial: string) => void }} [options]
   */
  constructor(
    gladys,
    { createClient = (options) => new RobomowClient(options), onStatusChange } = {},
  ) {
    this.#gladys = gladys;
    this.#createClient = createClient;
    this.#onStatusChange = onStatusChange;
  }

  get config() {
    return this.#config;
  }

  get configured() {
    return hasCredentials(this.#config);
  }

  /** Apply a new configuration; new credentials drop the current session. */
  configure(config) {
    const next = normalizeConfig(config);
    if (next.email !== this.#config.email || next.password !== this.#config.password) {
      this.#client = null;
      this.#cloudOk = null;
      this.#watchedCloudOk = null;
    }
    this.#config = next;
  }

  /** The mowers found by the last discovery. */
  get mowers() {
    return [...this.#mowers.values()];
  }

  /** Last status read for a mower, or undefined. */
  status(serial) {
    return this.#statuses.get(serial);
  }

  /** Name of a mower: the one the user gave in Gladys, else the app's. */
  mowerName(serial) {
    const externalId = mowerIds(this.#gladys, serial).device;
    const created = (this.#gladys.devices ?? []).find((d) => d.external_id === externalId);
    return created?.name ?? this.#mowers.get(serial)?.name ?? `Robomow ${serial}`;
  }

  /**
   * The serial number a scene or widget field designates: a device external
   * id (`"source": "devices"` select), or nothing when the account has a
   * single mower. Resolves null when it cannot tell.
   */
  resolveSerial(deviceExternalId) {
    if (deviceExternalId) {
      return parseMowerExternalId(this.#gladys, deviceExternalId)?.serial ?? null;
    }
    const serials = new Set(this.#mowers.keys());
    for (const device of this.#gladys.devices ?? []) {
      const parsed = parseMowerExternalId(this.#gladys, device.external_id);
      if (parsed && parsed.feature === null) {
        serials.add(parsed.serial);
      }
    }
    return serials.size === 1 ? [...serials][0] : null;
  }

  #requireClient() {
    if (!this.configured) {
      throw new Error(MESSAGES.MISSING_CREDENTIALS.en);
    }
    this.#client ??= this.#createClient({
      email: this.#config.email,
      password: this.#config.password,
    });
    return this.#client;
  }

  /**
   * List the mowers of the account and publish them to the Discovery screen.
   * Resolves the mowers; reports the outcome in the Configuration screen.
   * `fireEvents: false` when a user action asked for it: a lost connection
   * is then only reported, never fired as a scene event.
   */
  async discover({ fireEvents = true } = {}) {
    if (!this.configured) {
      await this.#gladys.setConnectionStatus(false, MESSAGES.MISSING_CREDENTIALS);
      this.#cloudOk = null;
      this.#watchedCloudOk = null;
      return [];
    }
    let mowers;
    try {
      mowers = await this.#requireClient().listMowers();
    } catch (err) {
      await this.#reportFailure(err, { fireEvents });
      throw err;
    }
    await this.#reportSuccess({ fireEvents });
    this.#mowers = new Map(mowers.map((mower) => [mower.serial, mower]));
    logger.info(`${mowers.length} mower(s) found on the Robomow account`);
    await this.#gladys.publishDiscoveredDevices(buildDiscoveredDevices(this.#gladys, mowers));
    return mowers;
  }

  /**
   * onPoll handler: read the mower if its refresh interval elapsed. Resolves
   * true when it was read.
   */
  async poll(device) {
    const parsed = parseMowerExternalId(this.#gladys, device.external_id);
    if (!parsed || parsed.feature !== null || !this.configured) {
      return false;
    }
    return this.#poller.run(device.external_id, this.#config, () =>
      this.refresh(parsed.serial, { fireEvents: true }),
    );
  }

  /**
   * Read a mower from the cloud and publish its changed states. With
   * `fireEvents` (polls only), fire the scene triggers of the transitions
   * since the previous poll and report a lost cloud connection.
   * @returns {Promise<import('./robomow/status.js').MowerStatus | undefined>}
   */
  async refresh(serial, { fireEvents = false } = {}) {
    let dashboard;
    try {
      dashboard = await this.#requireClient().getDashboard(serial);
    } catch (err) {
      if (isActiveSession(err)) {
        // The mobile app holds the mower session: the cloud is fine, keep the
        // last known status until the next poll.
        logger.warn(`Mower ${serial} is busy with another Robomow session, keeping its last state`);
        await this.#reportSuccess({ fireEvents });
        return this.#statuses.get(serial);
      }
      await this.#reportFailure(err, { fireEvents });
      throw err;
    }
    await this.#reportSuccess({ fireEvents });

    const status = parseDashboard(dashboard);
    const previous = this.#statuses.get(serial);
    this.#statuses.set(serial, status);
    await this.#gladys.publishChangedStates(mowerStates(this.#gladys, serial, status), {
      heartbeat: STATE_HEARTBEAT_MS,
    });
    if (fireEvents) {
      await this.#fireTransitions(serial, status);
    }
    if (!previous || JSON.stringify(previous) !== JSON.stringify(status)) {
      this.#onStatusChange?.(serial);
    }
    return status;
  }

  async #fireTransitions(serial, status) {
    const baseline = this.#eventBaseline.get(serial);
    this.#eventBaseline.set(serial, status);
    // The first read after a (re)start has nothing to compare with: it fires
    // nothing, a restart is not an event.
    if (!baseline) {
      return;
    }
    const device = mowerIds(this.#gladys, serial).device;
    if (baseline.state !== status.state) {
      await this.#publishSceneEvent(SCENE_TRIGGERS.STATE_CHANGED, {
        device,
        state: status.state,
        previous_state: baseline.state,
        battery: status.battery,
      });
    }
    const { problem } = status;
    const isNewProblem =
      problem !== null &&
      (baseline.problem === null ||
        baseline.problem.reason !== problem.reason ||
        baseline.problem.code !== problem.code);
    if (isNewProblem) {
      await this.#publishSceneEvent(SCENE_TRIGGERS.PROBLEM, {
        device,
        reason: problem.reason,
        code: problem.code,
        state: status.state,
        battery: status.battery,
      });
    }
  }

  // A refused event must not fail the poll: the states are already published.
  async #publishSceneEvent(key, data) {
    try {
      await this.#gladys.publishSceneEvent(key, data);
    } catch (err) {
      logger.error(`Scene event ${key} refused`, err);
    }
  }

  async #reportSuccess({ fireEvents = false } = {}) {
    if (fireEvents) {
      this.#watchedCloudOk = true;
    }
    if (this.#cloudOk !== true) {
      this.#cloudOk = true;
      await this.#gladys.setConnectionStatus(true);
    }
  }

  async #reportFailure(err, { fireEvents = false } = {}) {
    logger.error(`Robomow cloud: ${err.message}`);
    const reason = lossReasonOf(err);
    if (this.#cloudOk !== false) {
      this.#cloudOk = false;
      await this.#gladys.setConnectionStatus(
        false,
        reason === CONNECTION_LOSS_REASONS.AUTHENTICATION
          ? MESSAGES.AUTHENTICATION
          : MESSAGES.NETWORK,
      );
    }
    // Only a connection that worked can be lost, and only a poll or a
    // discovery says so: a failing command is its caller's error, never an
    // event (a scene bound to it could loop through the integration).
    if (fireEvents) {
      const wasOk = this.#watchedCloudOk;
      this.#watchedCloudOk = false;
      if (wasOk === true) {
        await this.#publishSceneEvent(SCENE_TRIGGERS.CLOUD_CONNECTION_LOST, { reason });
      }
    }
  }

  /** Send a command (MOWER_COMMANDS) to a mower. */
  async command(serial, command) {
    const client = this.#requireClient();
    const run = {
      [MOWER_COMMANDS.START]: () => client.startMowing(serial),
      [MOWER_COMMANDS.STOP]: () => client.stopMowing(serial),
      [MOWER_COMMANDS.RETURN_TO_BASE]: () => client.returnToBase(serial),
    }[command];
    if (!run) {
      throw new Error(`Unknown mower command: ${command}`);
    }
    logger.info(`Command ${command} -> mower ${serial}`);
    try {
      await run();
    } catch (err) {
      if (isActiveSession(err)) {
        throw new Error(
          'The mower is busy with another Robomow session (the mobile app?): close it and retry.',
          { cause: err },
        );
      }
      throw err;
    }
    // Reflect the command at once; the next poll (brought forward) confirms
    // what the mower actually does.
    const ids = mowerIds(this.#gladys, serial);
    await this.#gladys.publishChangedStates([
      {
        device_feature_external_id: ids.feature(MOWER_FEATURES.MOWING),
        state: command === MOWER_COMMANDS.START ? 1 : 0,
      },
    ]);
    this.#poller.invalidate(ids.device);
  }

  /** onSetValue handler: the mowing switch and the return-to-base button. */
  async setValue(feature, value) {
    const parsed = parseMowerExternalId(this.#gladys, feature.external_id);
    if (parsed?.feature === MOWER_FEATURES.MOWING) {
      return this.command(
        parsed.serial,
        Number(value) === 1 ? MOWER_COMMANDS.START : MOWER_COMMANDS.STOP,
      );
    }
    if (parsed?.feature === MOWER_FEATURES.RETURN_TO_BASE) {
      return this.command(parsed.serial, MOWER_COMMANDS.RETURN_TO_BASE);
    }
    throw new Error(`Feature ${feature.external_id} cannot be controlled`);
  }
}
