// -----------------------------------------------------------------------------
// Reading of the Robomow dashboard (`get-dashboard`), and its vocabulary.
//
// The dashboard carries numeric codes; the integration turns them into stable
// lowercase keys (`mowing`, `docked`...): they are the values of the text
// features, of the scene trigger filters and of the scene action outputs, so
// they are forever, like every key users store. Labels are only for display.
// -----------------------------------------------------------------------------

/** Activity of a mower. */
export const MOWER_STATES = {
  IDLE: 'idle',
  CHARGING: 'charging',
  DOCKED: 'docked',
  RETURNING: 'returning',
  MOWING: 'mowing',
  EDGE_MOWING: 'edge_mowing',
  ERROR: 'error',
  PAUSED: 'paused',
  UNKNOWN: 'unknown',
};

// Dashboard `state` code -> activity, as observed on RK / RS mowers by the
// Home Assistant community integrations.
const STATE_BY_CODE = {
  0: MOWER_STATES.IDLE,
  1: MOWER_STATES.CHARGING,
  2: MOWER_STATES.DOCKED,
  3: MOWER_STATES.RETURNING,
  4: MOWER_STATES.MOWING,
  5: MOWER_STATES.EDGE_MOWING,
  6: MOWER_STATES.ERROR,
  7: MOWER_STATES.PAUSED,
};

/** Why the last operation stopped (`operations.*.info.stopReason.id`). */
export const STOP_REASONS = {
  NONE: 'none',
  STUCK: 'stuck',
  LOW_BATTERY: 'low_battery',
  MANUAL_STOP: 'manual_stop',
  NO_WIRE_SIGNAL: 'no_wire_signal',
  OTHER: 'other',
};

const STOP_REASON_BY_CODE = {
  [-1]: STOP_REASONS.NONE,
  0: STOP_REASONS.NONE,
  32: STOP_REASONS.STUCK,
  53: STOP_REASONS.LOW_BATTERY,
  71: STOP_REASONS.MANUAL_STOP,
  75: STOP_REASONS.NO_WIRE_SIGNAL,
};

/** What went wrong, for the `mower_problem` scene trigger. */
export const PROBLEM_REASONS = {
  STUCK: 'stuck',
  NO_WIRE_SIGNAL: 'no_wire_signal',
  SYSTEM_FAILURE: 'system_failure',
  ERROR: 'error',
};

// Battery `state` code meaning "on charge".
const BATTERY_CHARGING = 4;

const MOWING_STATES = new Set([MOWER_STATES.MOWING, MOWER_STATES.EDGE_MOWING]);

export const STATE_LABELS = {
  [MOWER_STATES.IDLE]: { en: 'Idle', fr: 'Inactive', de: 'Inaktiv', es: 'Inactivo' },
  [MOWER_STATES.CHARGING]: { en: 'Charging', fr: 'En charge', de: 'Lädt', es: 'Cargando' },
  [MOWER_STATES.DOCKED]: {
    en: 'In its base',
    fr: 'Sur sa base',
    de: 'In der Station',
    es: 'En su base',
  },
  [MOWER_STATES.RETURNING]: {
    en: 'Returning to base',
    fr: 'Retour à la base',
    de: 'Rückkehr zur Station',
    es: 'Volviendo a la base',
  },
  [MOWER_STATES.MOWING]: { en: 'Mowing', fr: 'Tonte', de: 'Mäht', es: 'Cortando' },
  [MOWER_STATES.EDGE_MOWING]: {
    en: 'Mowing the edge',
    fr: 'Tonte des bordures',
    de: 'Mäht die Kante',
    es: 'Cortando el borde',
  },
  [MOWER_STATES.ERROR]: { en: 'Error', fr: 'Erreur', de: 'Fehler', es: 'Error' },
  [MOWER_STATES.PAUSED]: { en: 'Paused', fr: 'En pause', de: 'Pausiert', es: 'En pausa' },
  [MOWER_STATES.UNKNOWN]: { en: 'Unknown', fr: 'Inconnu', de: 'Unbekannt', es: 'Desconocido' },
};

export const STOP_REASON_LABELS = {
  [STOP_REASONS.NONE]: { en: 'None', fr: 'Aucune', de: 'Keiner', es: 'Ninguno' },
  [STOP_REASONS.STUCK]: {
    en: 'Stuck / fault',
    fr: 'Bloquée / panne',
    de: 'Festgefahren / Störung',
    es: 'Atascado / avería',
  },
  [STOP_REASONS.LOW_BATTERY]: {
    en: 'Low battery',
    fr: 'Batterie faible',
    de: 'Akku schwach',
    es: 'Batería baja',
  },
  [STOP_REASONS.MANUAL_STOP]: {
    en: 'Manual stop',
    fr: 'Arrêt manuel',
    de: 'Manueller Stopp',
    es: 'Parada manual',
  },
  [STOP_REASONS.NO_WIRE_SIGNAL]: {
    en: 'No wire signal',
    fr: 'Pas de signal du fil',
    de: 'Kein Drahtsignal',
    es: 'Sin señal del cable',
  },
  [STOP_REASONS.OTHER]: { en: 'Other', fr: 'Autre', de: 'Andere', es: 'Otro' },
};

function finiteOrNull(value) {
  // Number(null) is 0: a missing value must stay missing.
  if (value === null || value === undefined || value === '') {
    return null;
  }
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

// The stop reason lives in the current operation, or else in the previous one.
function readStopReason(operations) {
  for (const key of ['currentOperation', 'previousOperation']) {
    const code = finiteOrNull(operations?.[key]?.info?.stopReason?.id);
    if (code !== null) {
      return { code, reason: STOP_REASON_BY_CODE[code] ?? STOP_REASONS.OTHER };
    }
  }
  return { code: null, reason: STOP_REASONS.NONE };
}

function readProblem(state, stopReason, systemFailure) {
  if (systemFailure !== null && systemFailure > 0) {
    return { reason: PROBLEM_REASONS.SYSTEM_FAILURE, code: systemFailure };
  }
  if (stopReason.reason === STOP_REASONS.STUCK) {
    return { reason: PROBLEM_REASONS.STUCK, code: stopReason.code };
  }
  if (stopReason.reason === STOP_REASONS.NO_WIRE_SIGNAL) {
    return { reason: PROBLEM_REASONS.NO_WIRE_SIGNAL, code: stopReason.code };
  }
  if (state === MOWER_STATES.ERROR) {
    return { reason: PROBLEM_REASONS.ERROR, code: stopReason.code };
  }
  return null;
}

/**
 * Normalized status of a mower.
 * @typedef {object} MowerStatus
 * @property {number|null} stateCode raw dashboard code
 * @property {string} state one of MOWER_STATES
 * @property {boolean} mowing
 * @property {number|null} battery percent
 * @property {boolean} charging
 * @property {string} stopReason one of STOP_REASONS
 * @property {number|null} stopReasonCode
 * @property {{ reason: string, code: number|null }|null} problem
 * @property {string|null} nextMowing start of the next scheduled operation, as sent
 */

/** @returns {MowerStatus} */
export function parseDashboard(dashboard = {}) {
  const stateCode = finiteOrNull(dashboard.state);
  const state = STATE_BY_CODE[stateCode] ?? MOWER_STATES.UNKNOWN;
  const battery = finiteOrNull(dashboard.batteryInfo?.percent);
  const stopReason = readStopReason(dashboard.operations);
  const systemFailure = finiteOrNull(dashboard.systemFailure?.id);
  const nextMowing = dashboard.operations?.nextOperation?.startOperationDate;
  return {
    stateCode,
    state,
    mowing: MOWING_STATES.has(state),
    battery: battery === null ? null : Math.min(100, Math.max(0, Math.round(battery))),
    charging:
      state === MOWER_STATES.CHARGING ||
      finiteOrNull(dashboard.batteryInfo?.state) === BATTERY_CHARGING,
    stopReason: stopReason.reason,
    stopReasonCode: stopReason.code,
    problem: readProblem(state, stopReason, systemFailure),
    nextMowing: typeof nextMowing === 'string' && nextMowing !== '' ? nextMowing : null,
  };
}
