# Robomow

Steuern Sie Ihre Robomow-Mähroboter aus Gladys: Akkustand, Aktivität (Mähen, Rückkehr zur Station, Laden…), Grund des letzten Stopps, Mähen starten und stoppen, Rückkehr zur Station.

Die Integration nutzt die **Robomow-Cloud**, die der mobilen Robomow-App: Der Mäher muss mit ihr verbunden sein (WLAN- oder Mobilfunkmodul) und mit Ihrem Konto gekoppelt sein. Einen lokalen Zugriff gibt es nicht.

> Inoffizielle Integration: Robomow veröffentlicht keine Dokumentation seiner API. Sie stützt sich auf das, was die mobile App tut, wie die Home-Assistant-Integrationen der Community, und kann aufhören zu funktionieren, wenn Robomow seinen Dienst ändert.

## Installation

1. Öffnen Sie in Gladys **Integrationen** und dann den Store für externe Integrationen.
2. Suchen Sie **Robomow** und klicken Sie auf **Installieren**.
3. Warten Sie, bis der Container gestartet ist: Die Integration erscheint in der Liste.

## Konfiguration

Im Reiter **Konfiguration** der Integration:

- **E-Mail** und **Passwort**: die Ihres Robomow-App-Kontos;
- **Aktualisierungsintervall**: wie oft jeder Mäher gelesen wird, in Sekunden (standardmäßig 300, mindestens 60).

Speichern Sie und klicken Sie dann auf **Verbindung testen**: Die Integration meldet sich bei der Robomow-Cloud an und listet die Mäher des Kontos auf. Der Verbindungsstatus erscheint oben auf dem Bildschirm.

Das Passwort bleibt in Ihrem Gladys und wird nur an den Anmeldedienst von Robomow gesendet.

## Mäher hinzufügen

Öffnen Sie den Reiter **Erkennung**: Jeder Mäher des Kontos erscheint mit dem in der App vergebenen Namen. Klicken Sie auf **Hinzufügen**. Jeder Mäher bietet:

| Funktion             | Beschreibung                                                                                                                                       |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Akku                 | Akkustand, in %                                                                                                                                    |
| Mähen                | Schalter: an startet das Mähen, aus stoppt den Mäher                                                                                               |
| Rückkehr zur Station | Taste: schickt den Mäher zurück zur Ladestation                                                                                                    |
| Aktivität            | `idle` (inaktiv), `charging` (lädt), `docked` (in der Station), `returning` (Rückkehr), `mowing` (mäht), `edge_mowing` (Kante), `error`, `paused`… |
| Letzter Stoppgrund   | `none`, `stuck` (festgefahren / Störung), `low_battery` (Akku schwach), `manual_stop`, `no_wire_signal` (kein Drahtsignal), `other`                |

Ein Befehl wird sofort angezeigt; das nächste Lesen, auf die folgende Minute vorgezogen, bestätigt, was der Mäher wirklich tut.

Ist die mobile Robomow-App geöffnet, kann sie die Sitzung des Mähers belegen: Befehle werden dann abgelehnt. Schließen Sie die App und versuchen Sie es erneut.

## Szenen und Dashboards

### Auslöser

- **Aktivität des Mähers geändert**: Der Mäher hat seine Aktivität geändert (Mähbeginn, Rückkehr zur Station, Stopp…). Filtern Sie nach Mäher, neuer und vorheriger Aktivität. Variablen: `state`, `previous_state`, `battery`.
- **Problem des Mähers**: Der Mäher steckt fest, hat das Drahtsignal verloren, meldet einen Systemfehler oder einen Fehler. Filtern Sie nach Mäher und Art des Problems. Variablen: `reason`, `code`, `state`, `battery`.
- **Robomow-Cloud nicht erreichbar**: Die Mäher können nicht mehr gelesen werden (Konto abgelehnt oder Cloud nicht erreichbar). Variable: `reason` (`authentication` oder `network`).

Die Auslöser werden beim regelmäßigen Lesen ausgelöst, also höchstens ein Aktualisierungsintervall verspätet.

### Aktionen

- **Mähen starten**, **Mäher stoppen**, **Zur Station zurückkehren**: senden den Befehl an den gewählten Mäher (leeres Feld = der einzige Mäher des Kontos). Ausgabe: `sent`.
- **Status des Mähers lesen**: liest den Mäher sofort. Ausgaben: `state`, `mowing`, `battery`, `stop_reason`, nutzbar in den folgenden Aktionen (zum Beispiel: nur mähen, wenn der Akku über 80 % liegt).

Beispiel: „Jeden Tag um 10 Uhr, wenn es nicht regnet, Mähen starten“; „Wenn der Mäher feststeckt, schick mir eine Nachricht“.

### Widget

Das Widget **Robomow-Mäher** zeigt Akku, Aktivität, Grund des letzten Stopps und das nächste geplante Mähen, mit den Tasten **Mähen**, **Stoppen** und **Zur Station**. Wählen Sie den Mäher in seinen Einstellungen, wenn das Konto mehrere hat.

## Hilfe

Eine Frage oder ein Problem? Fragen Sie im [Forum der Gladys-Community](https://community.gladysassistant.com) oder eröffnen Sie ein Issue im [GitHub-Repository](https://github.com/prohand/gladys-robomow/issues).
