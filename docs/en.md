# Robomow

Control your Robomow robotic mowers from Gladys: battery level, activity (mowing, returning to base, charging…), reason of the last stop, start and stop mowing, return to base.

The integration goes through the **Robomow cloud**, the one of the Robomow mobile app: the mower must be connected to it (Wi-Fi or cellular module) and paired with your account. There is no local access.

> Unofficial integration: Robomow publishes no documentation of its API. It relies on what the mobile app does, like the community Home Assistant integrations, and may stop working if Robomow changes its service.

## Installation

1. In Gladys, open **Integrations**, then the external integrations store.
2. Search for **Robomow** and click **Install**.
3. Wait for the container to start: the integration shows up in the list.

## Configuration

In the **Configuration** tab of the integration:

- **E-mail** and **Password**: those of your Robomow app account;
- **Refresh interval**: how often each mower is read, in seconds (300 by default, 60 minimum).

Save, then click **Test the connection**: the integration logs in to the Robomow cloud and lists the mowers of the account. The connection status shows at the top of the screen.

The password stays in your Gladys and is only sent to the Robomow authentication service.

## Adding the mowers

Open the **Discovery** tab: every mower of the account shows up with the name given in the app. Click **Add**. Each mower offers:

| Feature          | Description                                                                                                              |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Battery          | Battery level, in %                                                                                                      |
| Mowing           | Switch: on starts mowing, off stops the mower                                                                            |
| Return to base   | Button: sends the mower back to its charging base                                                                        |
| Activity         | `idle`, `charging`, `docked` (in its base), `returning` (to base), `mowing`, `edge_mowing`, `error`, `paused`, `unknown` |
| Last stop reason | `none`, `stuck` (stuck / fault), `low_battery`, `manual_stop`, `no_wire_signal`, `other`                                 |

A command shows at once; the next read, brought forward to the following minute, confirms what the mower actually does.

When the Robomow mobile app is open, it may hold the mower session: commands are then refused. Close the app and retry.

## Scenes and dashboards

### Triggers

- **Mower activity changed**: the mower changed activity (started mowing, went back to its base, stopped…). Filter by mower, new activity and previous activity. Variables: `state`, `previous_state`, `battery`.
- **Mower problem**: the mower is stuck, lost the wire signal, reports a system failure or an error. Filter by mower and kind of problem. Variables: `reason`, `code`, `state`, `battery`.
- **Robomow cloud unreachable**: the mowers can no longer be read (account refused or cloud unreachable). Variable: `reason` (`authentication` or `network`).

The triggers are fired by the regular reads, so at most one refresh interval late.

### Actions

- **Start mowing**, **Stop the mower**, **Return to base**: send the command to the chosen mower (empty field = the single mower of the account). Output: `sent`.
- **Read the mower status**: reads the mower now. Outputs: `state`, `mowing`, `battery`, `stop_reason`, usable by the following actions (for instance: start mowing only when the battery is above 80 %).

Example: "every day at 10 am, if it does not rain, start mowing"; "if the mower is stuck, send me a message".

### Widget

The **Robomow mower** widget shows the battery, the activity, the reason of the last stop and the next scheduled mowing, with the **Start mowing**, **Stop** and **Back to base** buttons. Choose the mower in its settings when the account has several.

## Help

A question or a problem? Ask on the [Gladys community forum](https://community.gladysassistant.com) or open an issue on the [GitHub repository](https://github.com/prohand/gladys-robomow/issues).
