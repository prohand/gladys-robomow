// -----------------------------------------------------------------------------
// Manifest actions: the buttons of the Configuration screen (manifest
// `actions`), keyed by their `key`; index.js registers each one with
// `gladys.onAction(key, ...)`. The resolved message is shown under the button.
// -----------------------------------------------------------------------------

import { RobomowAuthError } from './robomow/client.js';
import { MESSAGES } from './service.js';

export const ACTIONS = {
  // Log in, list the mowers of the account and publish them to the Discovery
  // screen: the user sees at once whether the credentials work.
  async test_connection(service) {
    if (!service.configured) {
      return MESSAGES.MISSING_CREDENTIALS;
    }
    let mowers;
    try {
      mowers = await service.discover({ fireEvents: false });
    } catch (err) {
      return err instanceof RobomowAuthError ? MESSAGES.AUTHENTICATION : MESSAGES.NETWORK;
    }
    if (mowers.length === 0) {
      return {
        en: 'Connected, but the account has no mower: pair it in the Robomow app first.',
        fr: 'Connecté, mais le compte n’a aucune tondeuse : associez-la d’abord dans l’application Robomow.',
        de: 'Verbunden, aber das Konto hat keinen Mäher: Koppeln Sie ihn zuerst in der Robomow-App.',
        es: 'Conectado, pero la cuenta no tiene cortacésped: vincúlelo primero en la aplicación Robomow.',
      };
    }
    const names = mowers.map((mower) => mower.name).join(', ');
    return {
      en: `Connected: ${mowers.length} mower(s) found (${names}). Add them from the Discovery tab.`,
      fr: `Connecté : ${mowers.length} tondeuse(s) trouvée(s) (${names}). Ajoutez-les depuis l’onglet Découverte.`,
      de: `Verbunden: ${mowers.length} Mäher gefunden (${names}). Fügen Sie sie im Tab „Erkennung“ hinzu.`,
      es: `Conectado: ${mowers.length} cortacésped(es) encontrado(s) (${names}). Añádalos desde la pestaña Descubrimiento.`,
    };
  },
};
