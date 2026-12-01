// -----------------------------------------------------------------------------
// Device registry.
//
// The Robomow integration has a single device type, the mower
// (src/devices/mower.js): one device per mower of the account. This module
// builds the discovery payload and paces the polls.
// -----------------------------------------------------------------------------

import { DEVICE_POLL_FREQUENCIES } from '@gladysassistant/integration-sdk';
import { buildMowerDevice } from './mower.js';

/** Discovery payload: one device per mower (`{ serial, name, model }`). */
export function buildDiscoveredDevices(gladys, mowers) {
  return mowers.map((mower) => buildMowerDevice(gladys, mower));
}

// Gladys' poll ticks drift by a few milliseconds: a read due within the next
// half-minute runs now, so a 300 s interval does not slip to 360 s.
const POLL_TOLERANCE_MS = DEVICE_POLL_FREQUENCIES.EVERY_MINUTES / 2;

/**
 * Create the poll pacer: Gladys polls a mower once a minute (the slowest pace
 * it schedules), the cloud is read at the interval the user chose
 * (`poll_frequency` config, in seconds) by skipping the polls in between.
 *
 * `poller.run(externalId, config, read)` resolves `true` when `read` ran,
 * `false` when the poll was skipped. A read that throws is retried at the next
 * poll. `poller.invalidate(externalId)` makes the next poll read (after a
 * command, to show its effect without waiting for the whole interval).
 */
export function createPoller() {
  const lastReads = new Map();
  return {
    async run(externalId, config, read) {
      const now = Date.now();
      const lastRead = lastReads.get(externalId);
      if (
        lastRead !== undefined &&
        now - lastRead < config.poll_frequency * 1000 - POLL_TOLERANCE_MS
      ) {
        return false;
      }
      await read();
      lastReads.set(externalId, now);
      return true;
    },
    invalidate(externalId) {
      lastReads.delete(externalId);
    },
  };
}
