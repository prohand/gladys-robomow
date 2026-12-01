# Robomow

Pilotez vos tondeuses robots Robomow depuis Gladys : niveau de batterie, activité (tonte, retour à la base, en charge…), cause du dernier arrêt, lancement et arrêt de la tonte, retour à la base.

L'intégration passe par le **cloud Robomow**, celui de l'application mobile Robomow : la tondeuse doit y être connectée (module Wi-Fi ou cellulaire) et associée à votre compte. Il n'existe pas d'accès local.

> Intégration non officielle : Robomow ne publie pas de documentation de son API. Elle s'appuie sur ce que fait l'application mobile, comme les intégrations Home Assistant de la communauté, et peut cesser de fonctionner si Robomow change son service.

## Installation

1. Dans Gladys, ouvrez **Intégrations**, puis le store des intégrations externes.
2. Cherchez **Robomow** et cliquez sur **Installer**.
3. Attendez que le conteneur démarre : l'intégration apparaît dans la liste.

## Configuration

Dans l'onglet **Configuration** de l'intégration :

- **E-mail** et **Mot de passe** : ceux de votre compte de l'application Robomow ;
- **Intervalle de rafraîchissement** : fréquence de lecture de chaque tondeuse, en secondes (300 par défaut, 60 au minimum).

Enregistrez, puis cliquez sur **Tester la connexion** : l'intégration se connecte au cloud Robomow et liste les tondeuses du compte. L'état de la connexion s'affiche en haut de l'écran.

Le mot de passe reste dans votre Gladys et n'est envoyé qu'au service d'authentification de Robomow.

## Ajouter les tondeuses

Ouvrez l'onglet **Découverte** : chaque tondeuse du compte apparaît avec le nom donné dans l'application. Cliquez sur **Ajouter**. Chaque tondeuse offre :

| Fonctionnalité         | Description                                                                                                                                                       |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Batterie               | Niveau de batterie, en %                                                                                                                                          |
| Tonte                  | Interrupteur : allumé lance la tonte, éteint arrête la tondeuse                                                                                                   |
| Retour à la base       | Bouton : renvoie la tondeuse à sa base de charge                                                                                                                  |
| Activité               | `idle` (inactive), `charging` (en charge), `docked` (sur sa base), `returning` (retour à la base), `mowing` (tonte), `edge_mowing` (bordures), `error`, `paused`… |
| Dernière cause d'arrêt | `none`, `stuck` (bloquée / panne), `low_battery` (batterie faible), `manual_stop` (arrêt manuel), `no_wire_signal` (pas de signal du fil), `other`                |

Une commande s'affiche tout de suite ; la lecture suivante, avancée à la minute qui suit, confirme ce que fait vraiment la tondeuse.

Si l'application mobile Robomow est ouverte, elle peut occuper la session de la tondeuse : les commandes sont alors refusées. Fermez l'application et réessayez.

## Scènes et tableaux de bord

### Déclencheurs

- **Activité de la tondeuse modifiée** : la tondeuse a changé d'activité (début de tonte, retour à la base, arrêt…). Filtrez par tondeuse, nouvelle activité et activité précédente. Variables : `state`, `previous_state`, `battery`.
- **Problème de la tondeuse** : la tondeuse est bloquée, a perdu le signal du fil, signale une défaillance système ou une erreur. Filtrez par tondeuse et type de problème. Variables : `reason`, `code`, `state`, `battery`.
- **Cloud Robomow injoignable** : les tondeuses ne peuvent plus être lues (compte refusé ou cloud injoignable). Variable : `reason` (`authentication` ou `network`).

Les déclencheurs sont émis lors des lectures régulières, donc avec au plus le délai de l'intervalle de rafraîchissement.

### Actions

- **Lancer la tonte**, **Arrêter la tondeuse**, **Retour à la base** : envoient la commande à la tondeuse choisie (champ vide = la seule tondeuse du compte). Sortie : `sent`.
- **Lire l'état de la tondeuse** : lit la tondeuse tout de suite. Sorties : `state`, `mowing`, `battery`, `stop_reason`, utilisables dans les actions suivantes (par exemple : ne lancer la tonte que si la batterie dépasse 80 %).

Exemple : « tous les jours à 10 h, s'il ne pleut pas, lancer la tonte » ; « si la tondeuse est bloquée, m'envoyer un message ».

### Widget

Le widget **Tondeuse Robomow** affiche la batterie, l'activité, la cause du dernier arrêt et la prochaine tonte programmée, avec les boutons **Tondre**, **Arrêter** et **Retour base**. Choisissez la tondeuse dans ses réglages si le compte en compte plusieurs.

## Aide

Une question ou un problème ? Posez-la sur le [forum de la communauté Gladys](https://community.gladysassistant.com) ou ouvrez une issue sur le [dépôt GitHub](https://github.com/prohand/gladys-robomow/issues).
