// -----------------------------------------------------------------------------
// Device type: ROBOMOW ROBOTIC MOWER
//
// One Gladys device per mower of the Robomow account, keyed by its serial
// number (the id the Robomow cloud gives it): renaming the mower in the app
// never changes its external id.
//
// Features:
//   - battery          read-only, percent
//   - state            read-only text: activity key (`mowing`, `docked`...)
//   - mowing           switch: 1 starts mowing, 0 stops the mower
//   - return-to-base   push button: send the mower home
//   - stop-reason      read-only text: why the last operation stopped
// -----------------------------------------------------------------------------

import {
  DEVICE_FEATURE_CATEGORIES,
  DEVICE_FEATURE_TYPES,
  DEVICE_FEATURE_UNITS,
  DEVICE_POLL_FREQUENCIES,
} from '@gladysassistant/integration-sdk';

export const MOWER_DEVICE_TYPE = 'mower';

// Feature keys: part of the feature external ids, never rename them.
export const MOWER_FEATURES = {
  BATTERY: 'battery',
  STATE: 'state',
  MOWING: 'mowing',
  RETURN_TO_BASE: 'return-to-base',
  STOP_REASON: 'stop-reason',
};

export function mowerIds(gladys, serial) {
  return gladys.externalIds(MOWER_DEVICE_TYPE, serial);
}

/**
 * Split a device or feature external id of a mower into its serial number and
 * feature key. Resolves `null` for an id that is not a mower's.
 */
export function parseMowerExternalId(gladys, externalId) {
  const prefix = mowerIds(gladys, '').device;
  if (typeof externalId !== 'string' || !externalId.startsWith(prefix)) {
    return null;
  }
  const [serial, feature = null, ...rest] = externalId.slice(prefix.length).split(':');
  if (!serial || rest.length > 0) {
    return null;
  }
  return { serial, feature };
}

/** Discovery payload of one mower (`{ serial, name, model }`). */
export function buildMowerDevice(gladys, mower) {
  const ids = mowerIds(gladys, mower.serial);
  return {
    name: mower.name,
    external_id: ids.device,
    // Gladys polls at most once a minute: the refresh interval of the config
    // is applied by skipping polls (see createPoller).
    should_poll: true,
    poll_frequency: DEVICE_POLL_FREQUENCIES.EVERY_MINUTES,
    params: [
      { name: 'serial_number', value: mower.serial },
      { name: 'model', value: mower.model || 'Robomow' },
    ],
    features: [
      {
        name: 'Battery',
        external_id: ids.feature(MOWER_FEATURES.BATTERY),
        category: DEVICE_FEATURE_CATEGORIES.BATTERY,
        type: DEVICE_FEATURE_TYPES.BATTERY.INTEGER,
        unit: DEVICE_FEATURE_UNITS.PERCENT,
        min: 0,
        max: 100,
        read_only: true,
        has_feedback: false,
        keep_history: true,
      },
      {
        name: 'Mowing',
        external_id: ids.feature(MOWER_FEATURES.MOWING),
        category: DEVICE_FEATURE_CATEGORIES.SWITCH,
        type: DEVICE_FEATURE_TYPES.SWITCH.BINARY,
        min: 0,
        max: 1,
        read_only: false,
        // The mower confirms through the next dashboard read.
        has_feedback: true,
        keep_history: true,
      },
      {
        name: 'Return to base',
        external_id: ids.feature(MOWER_FEATURES.RETURN_TO_BASE),
        category: DEVICE_FEATURE_CATEGORIES.BUTTON,
        type: DEVICE_FEATURE_TYPES.BUTTON.PUSH,
        min: 0,
        max: 1,
        read_only: false,
        has_feedback: false,
        keep_history: false,
      },
      {
        name: 'Activity',
        external_id: ids.feature(MOWER_FEATURES.STATE),
        category: DEVICE_FEATURE_CATEGORIES.TEXT,
        type: DEVICE_FEATURE_TYPES.TEXT.TEXT,
        min: 0,
        max: 0,
        read_only: true,
        has_feedback: false,
        keep_history: true,
      },
      {
        name: 'Last stop reason',
        external_id: ids.feature(MOWER_FEATURES.STOP_REASON),
        category: DEVICE_FEATURE_CATEGORIES.TEXT,
        type: DEVICE_FEATURE_TYPES.TEXT.TEXT,
        min: 0,
        max: 0,
        read_only: true,
        has_feedback: false,
        keep_history: true,
      },
    ],
  };
}

/** The states of a mower status, in the `publishStates` format. */
export function mowerStates(gladys, serial, status) {
  const ids = mowerIds(gladys, serial);
  const states = [
    { device_feature_external_id: ids.feature(MOWER_FEATURES.STATE), text: status.state },
    {
      device_feature_external_id: ids.feature(MOWER_FEATURES.MOWING),
      state: status.mowing ? 1 : 0,
    },
    {
      device_feature_external_id: ids.feature(MOWER_FEATURES.STOP_REASON),
      text: status.stopReason,
    },
  ];
  // A dashboard without battery data publishes nothing rather than a fake 0 %.
  if (status.battery !== null) {
    states.unshift({
      device_feature_external_id: ids.feature(MOWER_FEATURES.BATTERY),
      state: status.battery,
    });
  }
  return states;
}
