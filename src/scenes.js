// -----------------------------------------------------------------------------
// Scene actions (manifest `scene_actions`, SDK v0.14+, Gladys 5.1+).
//
// Each handler is keyed by the action `key` of the manifest; index.js
// registers it with `gladys.onSceneAction(key, ...)`. It receives the RESOLVED
// fields and resolves the declared `outputs` (scalars only). Throwing fails
// this action only: the scene logs it and continues.
//
// The scene TRIGGERS are fired by the service when a poll observes a
// transition (see src/service.js, SCENE_TRIGGERS). An action never fires one:
// a scene bound to that event would loop through the integration.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { MOWER_COMMANDS } from './service.js';

const logger = createLogger({ name: 'scenes' });

function serialOf(service, fields) {
  const serial = service.resolveSerial(fields.device);
  if (!serial) {
    throw new Error('Choose the Robomow mower this action targets');
  }
  return serial;
}

function commandAction(command) {
  return async (service, { fields }) => {
    const serial = serialOf(service, fields);
    logger.info(`Scene action ${command} <- mower ${serial}`);
    await service.command(serial, command);
    return { sent: true };
  };
}

export const SCENE_ACTIONS = {
  start_mowing: commandAction(MOWER_COMMANDS.START),
  stop_mowing: commandAction(MOWER_COMMANDS.STOP),
  return_to_base: commandAction(MOWER_COMMANDS.RETURN_TO_BASE),

  // Read the mower now, so the following actions of the scene can gate on
  // fresh values (a scene action is never a condition: it returns outputs).
  async get_status(service, { fields }) {
    const serial = serialOf(service, fields);
    logger.info(`Scene action get_status <- mower ${serial}`);
    const status = (await service.refresh(serial)) ?? service.status(serial);
    if (!status) {
      throw new Error('The mower is busy with another Robomow session, retry later');
    }
    return {
      state: status.state,
      mowing: status.mowing,
      battery: status.battery,
      stop_reason: status.stopReason,
    };
  },
};
