# Robomow

Control your Robomow robotic mowers from [Gladys Assistant](https://gladysassistant.com): battery, activity, last stop reason, start / stop mowing and return to base, through the Robomow cloud (the account of the Robomow mobile app).

_Pilotez vos tondeuses robots Robomow depuis Gladys Assistant._

Unofficial: Robomow publishes no API documentation; the integration uses the cloud endpoints of the Robomow mobile app, like the community Home Assistant integrations.

An external integration for [Gladys Assistant](https://gladysassistant.com), built with the official SDK [`@gladysassistant/integration-sdk`](https://github.com/GladysAssistant/integration-sdk-js) (`^0.16.1`), from the [official JavaScript template](https://github.com/GladysAssistant/integration-template-js).

> Status: in development. Follow the progress in the [issues](https://github.com/prohand/gladys-robomow/issues).

## Install

From Gladys: **Integrations** → external integrations store → **Robomow** → **Install**.

User documentation: [English](docs/en.md) · [Français](docs/fr.md) · [Deutsch](docs/de.md) · [Español](docs/es.md).

## Develop

```bash
npm install
npm test
npm run lint
npm run format:check
```

Edit in the browser: https://github.dev/prohand/gladys-robomow · Open in a codespace: https://codespaces.new/prohand/gladys-robomow

The Docker image is published by the **Release** workflow as `ghcr.io/prohand/gladys-robomow:1.0.0`. SDK reference: [SDK README](https://github.com/GladysAssistant/integration-sdk-js#readme). Manifest and release process: [template README](https://github.com/GladysAssistant/integration-template-js#readme).

## License

[Apache-2.0](https://www.apache.org/licenses/LICENSE-2.0)
