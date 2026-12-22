// -----------------------------------------------------------------------------
// Handler wiring, split from index.js so the tests run it against the SDK's
// fake Gladys: `createApp(gladys)` registers every handler (before connect())
// and returns the service.
// -----------------------------------------------------------------------------

import { logger } from '@gladysassistant/integration-sdk';
import { ACTIONS } from './actions.js';
import { SCENE_ACTIONS } from './scenes.js';
import { RobomowService } from './service.js';
import { WIDGETS, refreshWidgets } from './widgets.js';

/**
 * @param {import('@gladysassistant/integration-sdk').GladysIntegration} gladys
 * @param {{ createClient?: (options: object) => object }} [options] the tests
 *   inject a Robomow client that never touches the network
 */
export function createApp(gladys, { createClient } = {}) {
  const service = new RobomowService(gladys, {
    createClient,
    // A read changed what the widget shows: re-pull it instead of waiting for
    // its TTL (rate-limited core-side, dropped while disconnected).
    onStatusChange: () => refreshWidgets(gladys),
  });

  // Discovery and (re)publication of the mowers. A failure is already
  // reported in the Configuration screen by the service.
  const publishMowers = async () => {
    try {
      await service.discover();
    } catch (err) {
      logger.warn(`Cannot list the Robomow mowers: ${err.message}`);
    }
  };

  // --- Discovery: Gladys asks for the list of devices ------------------------
  gladys.onScanRequest(async () => {
    logger.info('onScanRequest -> listing the mowers of the account');
    await service.discover();
  });

  // --- Command: the mowing switch or the return-to-base button --------------
  gladys.onSetValue(async (device, feature, value) => {
    logger.info(`onSetValue <- ${feature.external_id} = ${value}`);
    await service.setValue(feature, value);
  });

  // --- Polling: Gladys polls each mower once a minute ------------------------
  // The service reads the cloud at the interval of the config.
  gladys.onPoll(async (device) => {
    if (!(await service.poll(device))) {
      logger.debug(`onPoll skipped (not due) for ${device.external_id}`);
    }
  });

  // --- Manifest actions: buttons of the Configuration screen -----------------
  for (const [key, handler] of Object.entries(ACTIONS)) {
    gladys.onAction(key, (fields) => handler(service, { fields }));
  }

  // --- Scene actions ---------------------------------------------------------
  for (const [key, handler] of Object.entries(SCENE_ACTIONS)) {
    gladys.onSceneAction(key, (fields) => handler(service, { fields }));
  }

  // --- Dashboard widgets -----------------------------------------------------
  for (const [key, widget] of Object.entries(WIDGETS)) {
    gladys.onWidgetGet(key, (request) => widget.get(service, gladys, request));
    gladys.onWidgetAction(key, (actionKey, params, { settings }) =>
      widget.action(service, { actionKey, params, settings }),
    );
  }

  // --- Configuration updated by the user -------------------------------------
  gladys.onConfigUpdated(async (config) => {
    logger.info('onConfigUpdated -> new configuration received');
    service.configure(config);
    await publishMowers();
    refreshWidgets(gladys);
  });

  // --- Connection lifecycle --------------------------------------------------
  // Nobody awaits this listener: an error escaping it would stop the container.
  // When Gladys refuses the read, the SDK still holds the configuration it read
  // just before emitting 'connected'.
  const onConnected = async () => {
    service.configure(await gladys.getConfig().catch(() => gladys.config));
    await publishMowers();
    // The nudges sent while the socket was down were dropped: re-sync the
    // open dashboards.
    refreshWidgets(gladys);
  };
  gladys.on('connected', () =>
    onConnected().catch((err) => logger.error(`Start failed: ${err.message}`)),
  );

  return service;
}
