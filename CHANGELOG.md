# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

## [1.1.1] - 2026-12-22

### Fixed

- An error of Gladys right after the connection (restart, too many requests) no
  longer stops the integration.

## [1.1.0] - 2026-12-01

### Added

- First version of the Robomow integration, created from the Gladys JavaScript template.
- Connection to the Robomow cloud with the e-mail and password of the Robomow app account, and a "Test the connection" button.
- One device per mower of the account: battery, activity, last stop reason, a mowing switch (start / stop) and a return-to-base button, read at the chosen refresh interval.
- Scene triggers: mower activity changed, mower problem (stuck, no wire signal, failure), Robomow cloud unreachable.
- Scene actions: start mowing, stop the mower, return to base, read the mower status.
- "Robomow mower" dashboard widget: battery, activity, last stop reason, next mowing, with start, stop and return buttons.
- Documentation in English, French, German and Spanish, and a cover image.

### Changed

- `@gladysassistant/integration-sdk` checked at its latest version (0.16.1).

### Removed

- The template examples (demo devices, Open-Meteo weather driver) and their manifest entries, tests and documentation.

[Unreleased]: https://github.com/prohand/gladys-robomow/compare/v1.1.1...HEAD
[1.1.1]: https://github.com/prohand/gladys-robomow/compare/v1.1.0...v1.1.1
[1.1.0]: https://github.com/prohand/gladys-robomow/releases/tag/v1.1.0
