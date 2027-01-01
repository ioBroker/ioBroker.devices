# AGENTS.md — ioBroker.devices

## Architecture

Tab-only ioBroker adapter with **two separate codebases**:

- **Backend** (`src/`): TypeScript adapter (`src/main.ts`) running as an ioBroker adapter process. It detects the devices under `alias.0.*` and `linkeddevices.0.*` via `@iobroker/type-detector` in `src/lib/WidgetsManagement.ts`, and presents that one detection result twice: as widgets for the WidgetsManager GUI over its own `dm:loadItems` protocol (state `info.widgetManager`), and as cards for the ioBroker Device Manager in `src/lib/DeviceManagement.ts`, which extends `@iobroker/dm-utils` (state `info.deviceManager`). Both classes listen on the adapter's `message` event and filter on the `dm:` prefix; neither has a `default` branch, so each ignores the other's commands.
- **Frontend** (`src-admin/src/`): React 18 + TypeScript + MUI 6 + Vite SPA. Entry: `App.tsx` → `Tabs/ListDevices.tsx` (3644 lines, main UI). Creates/edits virtual alias devices in the `alias.0` namespace. Uses `@dnd-kit` for drag-and-drop, `@iobroker/gui-components` for admin integration.

**Data flow**: Physical adapter states → `@iobroker/type-detector` detects device patterns → user maps states to alias devices via the React UI → alias objects written to ioBroker object DB → consumed by Material UI, IoT, Matter adapters.

## Setup & Build

```bash
# Install (ALWAYS use these flags)
PUPPETEER_SKIP_DOWNLOAD=true npm install
cd src-admin && npm install --legacy-peer-deps

# Build (backend + frontend, ~21s — never cancel)
npm run build

# Individual frontend steps
node tasks --0-clean    # wipe admin/ and src-admin/build/
node tasks --2-build    # vite build (~19s)
node tasks --3-copy     # copy to admin/, patch HTML

# Dev server (proxies to ioBroker admin on localhost:8081)
cd src-admin && npm start
```

## Validation (run all before committing)

```bash
npx mocha test/package.test.js          # package structure (<1s)
npx eslint . --max-warnings 0           # root lint (ignores src-admin/)
cd src-admin && npm run lint             # frontend lint (separate eslint config)
cd src-admin && npm run check-ts         # TypeScript strict check
cd src-admin && npx prettier --write .   # fix formatting
```

Full `npm test` requires network access to ioBroker servers — use `test/package.test.js` only in isolated environments.

## Key Conventions

- **Two ESLint configs**: root `eslint.config.mjs` (backend, ignores `src-admin/`) and `src-admin/eslint.config.mjs` (React rules via `@iobroker/eslint-config`). Both use `@iobroker/eslint-config` as base.
- **Prettier**: shared config from `@iobroker/eslint-config/prettier.config.mjs`.
- **i18n**: 11 languages in `src-admin/src/i18n/*.json`. All UI strings go through `I18n.t()` from `@iobroker/gui-components`. Backend labels use inline `{ en: '...', de: '...' }` objects.
- **Type detection**: `@iobroker/type-detector` `Types` enum defines device types (dimmer, thermostat, blind, etc.). `PatternControl` describes detected state patterns. Extended as `PatternControlEx` in `src-admin/src/types.d.ts` with rooms/functions metadata.
- **Alias namespace**: Virtual devices are created under `alias.0.*` in ioBroker's object tree.
- **Thin `main.ts`**: `src/main.ts` wires things up and reads the language config. The detection and the widget list live in `src/lib/WidgetsManagement.ts`; the Device Manager cards built on top of that result live in `src/lib/DeviceManagement.ts`.
- **Build output**: `tasks.js` copies `src-admin/build/` → `admin/`, renames `index.html` → `tab.html` + `index_m.html` via `patchHtmlFile()`. Never edit files in `admin/` directly.
- **Inline styles**: React components use `const styles: Record<string, React.CSSProperties>` objects, not CSS modules. Only `App.css` exists for global styles.

## File Guide

| Path                                         | Purpose                                                                                |
|----------------------------------------------|----------------------------------------------------------------------------------------|
| `src/lib/WidgetsManagement.ts`                | Backend: device detection, control building (switches/sliders/buttons per device type) |
| `src/lib/fallbackSensors.ts` | Sensors with fallback sources (`devices.0.fallback.<name>`, messages `fallback:save`/`fallback:delete`): objects, rights, subscriptions, states; the choice of the source is pure logic in `fallbackSelector.ts`, the findings for the system health in `fallbackHealth.ts`; dialog: `src-admin/src/Dialogs/DialogFallbackSensors.tsx` |
| `src/lib/passports.ts` | Device passports (`devices.0.passports.<uuid>`, messages `passport:*`, only for administrators): storage, scan of the objects. The content and the invoices are files in `devices.0.passportFiles/<uuid>/`, the object is empty: lists of objects (`getObjectView`) ignore the rights of an object; which device a passport belongs to is pure logic in `passportIdentity.ts` (add the identifiers of an adapter there); dialogs: `src-admin/src/Dialogs/DialogPassports.tsx`, `PassportDetails.tsx` |
| `src-admin/src/Tabs/ListDevices.tsx`         | Main UI: device list, drag-drop, toolbar, all CRUD operations                          |
| `src-admin/src/Components/helpers/visuApp.ts` | QR code that sets up the app ioBroker Visu with the connection and `app:devices` (format and account as in the card of admin); dialog: `src-admin/src/Dialogs/DialogVisuApp.tsx` |
| `src-admin/src/Dialogs/DialogNewDevice.tsx`  | New device wizard with type selection and state mapping                                |
| `src-admin/src/Dialogs/DialogEditDevice.tsx` | Edit existing device properties and state mappings                                     |
| `src-admin/src/Components/TypeOptions.tsx`   | Device type → platform compatibility matrix (Alexa, Google, Material, Alisa)           |
| `src-admin/src/Devices/SmartDetector.ts`     | Thin wrapper around `@iobroker/type-detector` with key caching                         |
| `src-admin/src/Components/helpers/utils.ts`  | Shared utilities: device copying, renaming, ID manipulation                            |
| `src-admin/src/WidgetsManager/PluginServices.tsx` | Background services of plugins (`common.deviceWidgets.services`), rendered next to the category; which widgets they get: `serviceWidgets.ts` |
| `src-admin/src/WidgetsManager/webComponents.ts` | Web components of other adapters (`common.webComponents`, contract of `@iobroker/web-components`) as tiles: reading the manifests, tile size, settings (`selectSendTo`/`autocompleteSendTo` without `instance` get `<adapter>.0` of the component, `withSendToInstance`); the tile is `Widgets/WidgetWebComponent.tsx` (imports the module when it is shown), its dialogs `Widgets/WebComponentDialogs.tsx` |
| `src-admin/src/WidgetsManager/tileRequest.ts` | `www/tile.html` (a copy of `www/index.html`): one custom widget alone, for the native devices GUI of the mobile apps; the request (JSON in the hash) and the messages to the app are described in the file; the page around the widget is `tilePage.tsx` |
| `tasks.js`                                   | Build orchestration using `@iobroker/build-tools`                                      |
| `io-package.json`                            | ioBroker adapter manifest (version, news, dependencies, config)                        |

