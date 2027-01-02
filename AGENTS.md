# AGENTS.md — ioBroker.devices

## Architecture

Tab-only ioBroker adapter with **two separate codebases**:

- **Backend** (`src/`): TypeScript adapter (`src/main.ts`) running as an ioBroker adapter process. It detects the devices under `alias.0.*` and `linkeddevices.0.*` via `@iobroker/type-detector` in `src/lib/WidgetsManagement.ts`, and presents that one detection result twice: as widgets for the WidgetsManager GUI over its own `dm:loadItems` protocol (state `info.widgetManager`), and as cards for the ioBroker Device Manager in `src/lib/DeviceManagement.ts`, which extends `@iobroker/dm-utils` (state `info.deviceManager`). Both classes listen on the adapter's `message` event and filter on the `dm:` prefix; neither has a `default` branch, so each ignores the other's commands.
- **Frontend** (`src-admin/src/`): React 18 + TypeScript + MUI 6 + Vite SPA. Entry: `App.tsx` → `Tabs/ListDevices.tsx` (about 2800 lines, main UI). Creates/edits virtual alias devices in the `alias.0` namespace. Uses `@dnd-kit` for drag-and-drop, `@iobroker/gui-components` for admin integration.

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
- **User guide**: the section "Widgets" of `README.md` describes the widget GUI for users. A new function or a changed gesture of the widgets belongs there too.
- **Inline styles**: React components use `const styles: Record<string, React.CSSProperties>` objects, not CSS modules. Only `App.css` exists for global styles.

## File Guide

| Path                                         | Purpose                                                                                |
|----------------------------------------------|----------------------------------------------------------------------------------------|
| `src/lib/WidgetsManagement.ts`                | Backend: device detection, control building (switches/sliders/buttons per device type) |
| `src/lib/fallbackSensors.ts` | Sensors with fallback sources (`devices.0.fallback.<name>`, messages `fallback:save`/`fallback:delete`): objects, rights, subscriptions, states; the choice of the source is pure logic in `fallbackSelector.ts`, the findings for the system health in `fallbackHealth.ts`; dialog: `src-admin/src/Dialogs/DialogFallbackSensors.tsx` |
| `src/lib/deviceVisibility.ts` | Which devices the widget GUI shows (pure logic, used by the backend and by `ListDevices.isInGui`): the decision of the user in `common.custom[instance].enabled`, without one `native.root.newDevices` of `devices.0.config`. Never read `enabled` elsewhere. `main.ts` sets `newDevices` once: `show` for a new instance, `hide` for one that was there before |
| `src/lib/devicesWithoutRoom.ts` | Devices that are in no room, also of other adapters (pure logic; message `rooms:devicesWithout`, only for users who may write objects). A device is listed once, its channels only if they are outputs that may be in different rooms; what is no device at all (channels for settings, the copies of Alexa) is in the constants at the top. The suggested rooms are pure logic in `src-admin/src/Components/helpers/roomSuggestions.ts` (other words for a room belong there), dialog: `src-admin/src/Dialogs/DialogRooms.tsx`, used by the device list and by the empty start page `src-admin/src/WidgetsManager/StartHint.tsx` |
| `src/lib/passports.ts` | Device passports (`devices.0.passports.<uuid>`, messages `passport:*`, only for administrators): storage, scan of the objects. The content and the invoices are files in `devices.0.passportFiles/<uuid>/`, the object is empty: lists of objects (`getObjectView`) ignore the rights of an object; which device a passport belongs to is pure logic in `passportIdentity.ts` (add the identifiers of an adapter there); dialogs: `src-admin/src/Dialogs/DialogPassports.tsx`, `PassportDetails.tsx` |
| `src-admin/src/Components/helpers/batteryLibrary.ts` | Suggested batteries of a device passport by manufacturer and model (pure logic). The data `src-admin/src/assets/batteryLibrary.json` are generated, never edit them: `npm run update-batteries` (`tools/updateBatteryLibrary.js`) takes them from Battery Notes; names that only ioBroker uses and missing devices are in `ALIASES` and `ADDITIONS` there. A model is only found if `passportIdentity.ts` detects it |
| `src-admin/src/Tabs/ListDevices.tsx`         | Main UI: the state of the device list, drag-drop, dialogs, undo. What it draws and writes is in the files of the next two lines; styles, colors and the widths at which columns disappear: `listDevicesStyles.ts` |
| `src-admin/src/Components/ListToolbar.tsx`, `ListHeaderFilters.tsx`, `ListRowCells.tsx` | What the device list draws: toolbar, filters in the header, contents of the cells. They have no state of the list, only props. Whatever a cell shows must be in the `deps` of `ListDevices.renderRow` |
| `src-admin/src/Components/helpers/deviceObjects.ts` | What the device list writes: create, delete and describe a device, its rooms and functions (`setEnumsOfDevice`); the mapping of its states is saved in `deviceMapping.ts`, the one-time corrections of old aliases are in `aliasRepairs.ts`, the lines of the list come from `listItems.ts`. They get `ListDevices.access` (connection, objects, enums) and know nothing of the list; tests: `test/deviceObjects.test.js` |
| `src-admin/src/Components/helpers/listFilter.ts` | Filter of the device list (pure logic): what is shown and which folders a text search opens; the animation of opened and closed folders is in `rowAnimation.ts` |
| `src-admin/src/Components/helpers/listRows.ts` | Rows of the device list as they are in the table (pure logic); only those in view are in the DOM, gaps (`tr[data-space]`) take the place of the others. So never look for a row in the DOM: use `ListDevices.getTableRows()` and `scrollToItem()`. The component is `src-admin/src/Components/RowWindow.tsx`. `ListDevices.renderRow` draws a row again only if something in its `deps` changed: everything that `createRow` reads must be there |
| `src-admin/src/Components/helpers/listGroups.ts` | Views of the device list by room, function and type (pure logic): builds `state.groupItems` from `state.listItems`; a device can have several lines there, so use `getRowId(item)` for the DOM and `item.id` for the device. `moveToGroup` / `undoMove` change only the members of the enums. Button: `src-admin/src/Components/ViewMenu.tsx` |
| `src-admin/src/Components/helpers/listSelection.ts` | Changing several devices of the list at once (pure logic): which devices a folder or a range stands for, `getMemberChanges` for the rooms and functions (written by `changeGroups` of `listGroups.ts`, one write per enum), `setShownInGui`. The chosen devices are `state.checkedIDs` of `ListDevices.tsx`; toolbar: `src-admin/src/Components/SelectionBar.tsx`, dialog: `src-admin/src/Dialogs/DialogSelectionEnums.tsx` |
| `src-admin/src/Components/helpers/diagnosis.ts` | Device diagnosis (pure logic): missing alias sources, low batteries, unreachable and silent devices; a physical device is reported once for all its aliases. Run by `ListDevices.runDiagnosis()`, dialog: `src-admin/src/Dialogs/DialogDiagnosis.tsx` |
| `src-admin/src/Components/helpers/replaceDevice.ts` | Replacing a physical device (pure logic): which datapoints of the old device aliases use, which device fits, mapping by ID and role, `replaceSources` / `restoreSources` change only `common.alias.id`. Dialog: `src-admin/src/Dialogs/DialogReplaceDevice.tsx`, the passport is handed over by `passport:replace` with `nextId` |
| `src-admin/src/Components/helpers/undo.ts` | Undo of deleting and moving in the device list (pure logic): `collectRemoved` before the deletion, `restoreRemoved` / `removeCopy` to take it back |
| `src-admin/src/WidgetsManager/CategoryList.tsx` | The page of the widget GUI: which category is shown (hash, search, start page), its dialogs and what runs next to it. It extends `CategoryData.ts`: state, permissions and every change of settings, order, groups and own tiles. A change of the layout of a category goes through `changeLayouts()`, which updates the page and writes each object once |
| `src-admin/src/WidgetsManager/CategoryStorage.ts` | Everything the widget GUI writes into objects: rooms, devices and the configuration of the GUI. Pure logic next to it: `guiConfig.ts` (start page and favorites, `devices.0.config`), `categorySettings.ts` (settings of all categories, tiles that no longer exist), `widgetSettings.ts` (settings of a tile), `favorites.ts`, `categoryHash.ts`, `customTiles.ts`; tests: `test/categoryData.test.js`. Ids of the start page and the favorites: `categoryIds.ts` |
| `src-admin/src/WidgetsManager/themePresets.ts` | The themes of the widget GUI: colors, MUI components of each preset and `createWidgetTheme()` |
| `src-admin/src/WidgetsManager/Category.tsx` | One category: reads its states and decides what is shown. What it draws: `CategoryHeader.tsx`, `CategoryGrid.tsx` (order, drag and drop), `GroupedContent.tsx`, `CategoryTile.tsx` (tile of a room), `CustomWidgetTile.tsx`, `CategoryStatusView.tsx`. The state of a room (temperature, windows, lights that are on ...) is pure logic in `categoryStatus.ts`; which component shows a device type is in `widgetComponents.ts` (a new widget must be added there) |
| `src-admin/src/WidgetsManager/Widgets/Generic.tsx` | Base class of all widgets, `WidgetGeneric`: how a tile is drawn in every size. It extends `Widgets/WidgetCore.tsx`: name, icon, indicators, history, permission and writing. Parts: `tileStyles.ts` (surface in every theme), `indicatorValues.ts`, `TileIndicators.tsx`, `TileChart.tsx`, `widgetHistory.ts`, `WidgetInfoDialog.tsx`, `ConfirmDialogs.tsx`, `widgetTypes.ts`. Widgets and plugins import from `Generic.tsx`, so its exports must stay; the parts must not import it |
| `src-admin/src/WidgetsManager/writeFeedback.ts` | Every write of a widget goes through `WidgetGeneric.setValue()` and from there through `writeWithFeedback()`: the tile pulses while it waits, shakes on an error, and the page shows the message. Never call `socket.setState` in a widget: it also bypasses the read-only permission |
| `src-admin/src/WidgetsManager/search.ts` | Search over all rooms of the widget GUI (pure logic): what is found, in which order, and its part of the hash (`#Room?search=...&group=...`). The page is `SearchPage.tsx`; it is shown instead of the category and renders the hits as real tiles, one `<Category only={ids}>` per room |
| `src-admin/src/WidgetsManager/roomSettings.ts` | Settings of a room in `common.custom[instance]` of its object (pure logic): reading and writing next to each other. A new setting of a room must be added to both; the permissions (`acl`) are written on their own with `writeRoomAcl` |
| `src-admin/src/WidgetsManager/roomScene.ts` | Current state of a room as a scene of the adapter `scenes` (pure logic): which states of a device type belong into a scene (a new type must be added to `STATES`), and the object `scene.0.<room>.<name>`. Dialog: `SceneDialog.tsx`; the tile is the plugin widget `ScenesWidget` that `scenes` brings |
| `src-admin/src/WidgetsManager/wallTabletSettings.ts` | Wall tablet mode: the settings of this device (localStorage, `?wallTablet=1`) and what is due after a time without a touch (pure logic). Timers, screensaver and alarms: `WallTablet.tsx`; display: `keepAwake.ts` (Wake Lock, over HTTP an invisible video); dialog: `WallTabletDialog.tsx` |
| `src-admin/src/WidgetsManager/roomTransition.ts` | Animated change between a room and the page with its tile (View Transitions); called by `CategoryList.showCategory()` |
| `src-admin/src/WidgetsManager/allIcons.ts` | All MUI icons for the widget plugins, loaded by `pluginLoader.ts` with the first plugin. Never import `* as` from `@mui/icons-material` elsewhere: it brings about 4 MB back into the main bundle |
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

