// -----------------------------------------------------------------------------
// Integration configuration.
//
// The configuration is filled in by the user in Gladys, from the `config_schema`
// declared in `gladys-assistant-integration.json`. The SDK fetches it for you
// (`gladys.getConfig()`) and notifies you of every change through
// `gladys.onConfigUpdated()`.
//
// This module only provides defaults and normalizes the received object, so the
// rest of the code never has to deal with `undefined`.
// -----------------------------------------------------------------------------

// Shortest refresh interval accepted: the Robomow cloud is not ours to hammer,
// and Gladys polls at most once a minute anyway.
export const MIN_POLL_FREQUENCY = 60;
export const MAX_POLL_FREQUENCY = 3600;

// Defaults: they MUST stay consistent with the `default` values declared in the
// `config_schema` of the manifest.
export const DEFAULT_CONFIG = {
  // Credentials of the Robomow app account (no default value in the manifest).
  email: '',
  password: '',
  // Seconds between two reads of a mower. Gladys polls at most once a minute:
  // slower intervals are applied by skipping polls (see createPoller in
  // src/devices/index.js).
  poll_frequency: 300,
};

function clampPollFrequency(raw) {
  const value = Number(raw);
  if (!Number.isFinite(value)) {
    return DEFAULT_CONFIG.poll_frequency;
  }
  return Math.min(MAX_POLL_FREQUENCY, Math.max(MIN_POLL_FREQUENCY, value));
}

/**
 * Merge the user config with the defaults.
 * @param {Record<string, unknown>} raw config returned by the SDK
 */
export function normalizeConfig(raw = {}) {
  return {
    ...DEFAULT_CONFIG,
    ...raw,
    // The account e-mail is matched case-insensitively by the Robomow cloud, but
    // a stray space pasted with it is not.
    email: typeof raw.email === 'string' ? raw.email.trim() : DEFAULT_CONFIG.email,
    password: typeof raw.password === 'string' ? raw.password : DEFAULT_CONFIG.password,
    poll_frequency: clampPollFrequency(raw.poll_frequency ?? DEFAULT_CONFIG.poll_frequency),
  };
}

/** True when the user filled in what the cloud login needs. */
export function hasCredentials(config) {
  return Boolean(config.email) && Boolean(config.password);
}
