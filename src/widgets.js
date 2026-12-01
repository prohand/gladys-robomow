// -----------------------------------------------------------------------------
// Dashboard widgets (manifest `widgets`, SDK v0.14+, Gladys 5.1+).
//
// `mower_status` shows one mower: its battery (live tile), its activity, why
// it last stopped and its next scheduled mowing, with start / stop / return
// to base buttons. The core renders the declarative content with its own
// theme; multi-language texts are picked by the core from the viewer's
// language.
//
// Each entry of WIDGETS is keyed by the widget `key` and exposes:
//   - get(service, { settings, language, units }): the content, registered by
//     index.js with `gladys.onWidgetGet(key, ...)`;
//   - action(service, { actionKey, params, settings }): a tapped button,
//     registered with `gladys.onWidgetAction`.
// -----------------------------------------------------------------------------

import {
  createLogger,
  WIDGET_BUTTON_STYLES,
  WIDGET_COLORS,
} from '@gladysassistant/integration-sdk';
import { MOWER_FEATURES, mowerIds } from './devices/mower.js';
import { MOWER_STATES, STATE_LABELS, STOP_REASONS, STOP_REASON_LABELS } from './robomow/status.js';
import { MESSAGES, MOWER_COMMANDS } from './service.js';

const logger = createLogger({ name: 'widgets' });

// Widget key, as declared in the manifest `widgets` field.
export const MOWER_STATUS_WIDGET = 'mower_status';

const STATE_COLORS = {
  [MOWER_STATES.MOWING]: WIDGET_COLORS.SUCCESS,
  [MOWER_STATES.EDGE_MOWING]: WIDGET_COLORS.SUCCESS,
  [MOWER_STATES.RETURNING]: WIDGET_COLORS.PRIMARY,
  [MOWER_STATES.CHARGING]: WIDGET_COLORS.INFO,
  [MOWER_STATES.DOCKED]: WIDGET_COLORS.INFO,
  [MOWER_STATES.ERROR]: WIDGET_COLORS.DANGER,
};

const STOP_REASON_COLORS = {
  [STOP_REASONS.STUCK]: WIDGET_COLORS.DANGER,
  [STOP_REASONS.NO_WIRE_SIGNAL]: WIDGET_COLORS.DANGER,
  [STOP_REASONS.LOW_BATTERY]: WIDGET_COLORS.WARNING,
};

const TEXTS = {
  BATTERY: { en: 'Battery', fr: 'Batterie', de: 'Akku', es: 'Batería' },
  ACTIVITY: { en: 'Activity', fr: 'Activité', de: 'Aktivität', es: 'Actividad' },
  STOP_REASON: {
    en: 'Last stop reason',
    fr: 'Dernière cause d’arrêt',
    de: 'Letzter Stoppgrund',
    es: 'Último motivo de parada',
  },
  NEXT_MOWING: {
    en: 'Next mowing',
    fr: 'Prochaine tonte',
    de: 'Nächstes Mähen',
    es: 'Próximo corte',
  },
  START: { en: 'Start mowing', fr: 'Tondre', de: 'Mähen', es: 'Cortar' },
  STOP: { en: 'Stop', fr: 'Arrêter', de: 'Stoppen', es: 'Parar' },
  RETURN_TO_BASE: {
    en: 'Back to base',
    fr: 'Retour base',
    de: 'Zur Station',
    es: 'Volver a base',
  },
  CHOOSE_MOWER: {
    en: 'Choose a mower in the settings of this widget.',
    fr: 'Choisissez une tondeuse dans les réglages de ce widget.',
    de: 'Wählen Sie einen Mäher in den Einstellungen dieses Widgets.',
    es: 'Elija un cortacésped en los ajustes de este widget.',
  },
  BUSY: {
    en: 'The mower is busy with another Robomow session (the mobile app?).',
    fr: 'La tondeuse est occupée par une autre session Robomow (l’application mobile ?).',
    de: 'Der Mäher ist durch eine andere Robomow-Sitzung belegt (die mobile App?).',
    es: 'El cortacésped está ocupado por otra sesión de Robomow (¿la aplicación móvil?).',
  },
};

const TOASTS = {
  [MOWER_COMMANDS.START]: {
    en: 'Mowing started',
    fr: 'Tonte lancée',
    de: 'Mähen gestartet',
    es: 'Corte iniciado',
  },
  [MOWER_COMMANDS.STOP]: {
    en: 'Mower stopped',
    fr: 'Tondeuse arrêtée',
    de: 'Mäher gestoppt',
    es: 'Cortacésped detenido',
  },
  [MOWER_COMMANDS.RETURN_TO_BASE]: {
    en: 'Mower sent back to its base',
    fr: 'Tondeuse renvoyée à sa base',
    de: 'Mäher zur Station geschickt',
    es: 'Cortacésped enviado a su base',
  },
};

const message = (text) => ({ ttl_seconds: 60, components: [{ type: 'text', text }] });

// The cloud sends a local date-time ("2026-06-01T09:00:00"): show it as is,
// without a time zone conversion the container could get wrong.
function formatDate(raw) {
  const match = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/.exec(raw);
  return match ? `${match[1]} ${match[2]}` : raw.slice(0, 40);
}

// The live tile needs the feature to exist in Gladys; before the user adds
// the mower, show the last value read instead.
function batteryTile(gladys, serial, status) {
  const ids = mowerIds(gladys, serial);
  const created = (gladys.devices ?? []).some((device) => device.external_id === ids.device);
  if (created) {
    return {
      type: 'value',
      label: TEXTS.BATTERY,
      icon: 'battery',
      device_feature: ids.feature(MOWER_FEATURES.BATTERY),
    };
  }
  if (status.battery === null) {
    return { type: 'value', label: TEXTS.BATTERY, icon: 'battery', value: '—' };
  }
  return { type: 'value', label: TEXTS.BATTERY, icon: 'battery', value: status.battery, unit: '%' };
}

function commandButton(serial, command, label, icon, style) {
  return {
    type: 'button',
    label,
    icon,
    style,
    action: { key: command, params: { mower: serial } },
  };
}

export const WIDGETS = {
  [MOWER_STATUS_WIDGET]: {
    async get(service, gladys, { settings = {} }) {
      logger.debug(`onWidgetGet <- ${MOWER_STATUS_WIDGET}`);
      if (!service.configured) {
        return message(MESSAGES.MISSING_CREDENTIALS);
      }
      const serial = service.resolveSerial(settings.device);
      if (!serial) {
        return message(TEXTS.CHOOSE_MOWER);
      }
      let status = service.status(serial);
      if (!status) {
        try {
          status = await service.refresh(serial);
        } catch (err) {
          logger.warn(`Widget: cannot read mower ${serial}: ${err.message}`);
          return message(MESSAGES.NETWORK);
        }
      }
      if (!status) {
        return message(TEXTS.BUSY);
      }
      const statusItems = [
        {
          label: TEXTS.ACTIVITY,
          icon: 'activity',
          value: STATE_LABELS[status.state],
          color: STATE_COLORS[status.state] ?? WIDGET_COLORS.NEUTRAL,
        },
        {
          label: TEXTS.STOP_REASON,
          icon: 'alert-circle',
          value: STOP_REASON_LABELS[status.stopReason],
          color: STOP_REASON_COLORS[status.stopReason] ?? WIDGET_COLORS.NEUTRAL,
        },
      ];
      if (status.nextMowing) {
        statusItems.push({
          label: TEXTS.NEXT_MOWING,
          icon: 'calendar',
          value: formatDate(status.nextMowing),
          color: WIDGET_COLORS.NEUTRAL,
        });
      }
      return {
        // The service nudges the widget whenever a read changes the status:
        // the TTL is only a safety net.
        ttl_seconds: 300,
        components: [
          { type: 'text', variant: 'heading', text: service.mowerName(serial).slice(0, 40) },
          batteryTile(gladys, serial, status),
          { type: 'status', items: statusItems },
          commandButton(
            serial,
            MOWER_COMMANDS.START,
            TEXTS.START,
            'play',
            WIDGET_BUTTON_STYLES.PRIMARY,
          ),
          commandButton(
            serial,
            MOWER_COMMANDS.STOP,
            TEXTS.STOP,
            'square',
            WIDGET_BUTTON_STYLES.SECONDARY,
          ),
          commandButton(
            serial,
            MOWER_COMMANDS.RETURN_TO_BASE,
            TEXTS.RETURN_TO_BASE,
            'home',
            WIDGET_BUTTON_STYLES.SECONDARY,
          ),
        ],
      };
    },

    // `params` are the ones declared in the content above, never user input.
    async action(service, { actionKey, params }) {
      logger.info(`onWidgetAction <- ${MOWER_STATUS_WIDGET}.${actionKey}`);
      if (!Object.values(MOWER_COMMANDS).includes(actionKey)) {
        throw new Error(`Unknown widget action: ${actionKey}`);
      }
      await service.command(params.mower, actionKey);
      return TOASTS[actionKey];
    },
  },
};

/** Ask the core to re-pull every widget now (rate-limited core-side). */
export function refreshWidgets(gladys) {
  for (const key of Object.keys(WIDGETS)) {
    gladys.requestWidgetRefresh(key);
  }
}
