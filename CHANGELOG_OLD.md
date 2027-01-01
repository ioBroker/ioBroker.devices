# Older changes
## 4.4.6 (2026-12-12)
* (@GermanBluefox) Widgets: the themes "ioBroker Dark" and "ioBroker Light" are at the top of the theme list
* (@GermanBluefox) Widgets: blinds in the ioBroker themes: the symbol has the size of the other symbols on a round plate again (it was bigger and oval and pushed the position onto the name), and the 1×1 and 1×½ tiles are worked as in the other themes: drag up/down (curtain: sideways) to set the position, tap to open, stop or close
* (@GermanBluefox) Widgets: the buttons for the background image (upload, camera, browse) keep the width of their text in a narrow settings dialog and wrap to a second line, instead of the text running over the frame

## 4.4.5 (2026-12-12)
* (@GermanBluefox) Widgets: the texts of the sphere widget no longer grow beyond the tile; a long alarm text such as "Alarm: Wohnzimmer" ends with "…" instead of being cut off
* (@GermanBluefox) Widgets: rooms get the modern line icons of gui-components that fit their name (sofa for the living room, pot for the kitchen, bed, bath, car, trees and more, also in English, Russian and other languages); in the ioBroker themes each kind of room has its own colour. The dated room icons of the admin give way to them, pictures and emojis picked by the user stay
* (@GermanBluefox) Fixed the warnings of the repository checker: stray compiled files removed from `packages/dm-widgets/src`, the GUI notification uses an adapter timer, dependabot also watches `src-www` and `packages/dm-widgets`, the license is the last section of the README
* (@GermanBluefox) Updated dependencies with security fixes (lodash, ws, follow-redirects, node-forge)

## 4.4.4 (2026-12-12)
* (@GermanBluefox) Widgets: new themes "ioBroker Dark" and "ioBroker Light" in the brand colours: calm surfaces instead of frames; a tile that is on is tinted in the colour of its kind (amber light, teal blinds, orange heating, red open window), its symbol sits on a round plate and its status takes the same colour
* (@GermanBluefox) Widgets: new size 1×½, one column wide with the symbol on the left and name and status on the right, for switches, lights, sensors, alarms and the other device widgets; on dimmers and color lights a swipe sideways dims
* (@GermanBluefox) Widgets: the settings dialog of dimmers, color lights, blinds, alarms and images shows the name of the widget instead of "Image settings"
* (@GermanBluefox) Widgets: windows, doors and contacts can say "open is the good state" (e.g. shore power): the status line shows them green with the active text while open and red with the inactive text while closed, not as an open door
* (@GermanBluefox) Updated @iobroker/gui-components to 10.4.15: line icons in the icon selector

## 4.4.3 (2026-12-11)
* (@GermanBluefox) Widgets: new widget "Sphere" - a cube in four dimensions, a pearl, a swarm of points or a crystal; the rooms sit on it, every event and every small update runs through it, with color presets or own colors
* (@GermanBluefox) README: the MIT notice of Aura domu, whose look the Aura themes borrow
* (@GermanBluefox) Widgets: the dialog "Add widget" was transparent with the Aura themes
* (@GermanBluefox) Widgets: new sizes that span the whole row, ½, one or two rows high; the Sphere offers them

## 4.4.2 (2026-12-10)
* (@GermanBluefox) Widgets: new themes "Aura Dark" and "Aura Light" with soft raised tiles, a copper accent and animated tiles
* (@GermanBluefox) Device Manager: a device whose state is in a room or function on its own is no longer listed twice, which ended in the error "Device ID … is not unique" (#755)

## 4.4.1 (2026-12-06)
* (@GermanBluefox) Devices directly in `alias.0` (without a folder) are now shown in the GUI
* (@GermanBluefox) Moving, renaming or copying an "Info" device no longer changes the IDs of its states
* (@GermanBluefox) Device editor: picking another alias takes its datapoint, and a failed save shows an error instead of loading forever (#748)
* (@GermanBluefox) Requires admin 7.6.20 or newer
* (@GermanBluefox) Updated packages

## 4.4.0 (2026-11-13)
* (@GermanBluefox) Web components: the settings types `selectSendTo` and `autocompleteSendTo` (`@iobroker/web-components` 0.8.0) ask the adapter that brings the component (`<adapter>.0`) when the setting names no `instance`, and not devices itself; also in the forms a component opens as a dialog
* (@GermanBluefox) Fixed: a setting of type `selectSendTo` no longer spins forever when the instance does not answer - it shows a text field, so the value stays editable (`@iobroker/json-config` 10.1.22)

## 4.3.2 (2026-11-10)
* (@GermanBluefox) Nested folders under alias.0 keep their place, name and color in the GUI; only folders on the top level are merged with a room of the same name (issue #739)
* (@GermanBluefox) New widget "Note (Markdown)" for free text like comments or instructions
* (@GermanBluefox) Updated packages
* (@GermanBluefox) Animated icons of `@iobroker/gui-components`: the folder buttons "expand/collapse all" show on hover what they will do, the button "clear filter" has the funnel with the cross, the rows of an opened folder slide out, the widget groups open and close animated, and the notices "not active", "no permission" and "could not be loaded" have their own symbol
* (@GermanBluefox) The switch to hide the config button in the runtime is back in the settings of the root category; users without the edit right still do not see the button
* (@GermanBluefox) If the devices cannot be loaded, for example because the user may not call `sendTo`, the page says so instead of loading forever
* (@GermanBluefox) The list of devices only holds what the logged-in user may read according to the ACLs of the objects (js-controller 7.2.5 or newer). A changed ACL counts at once

## 4.3.1 (2026-11-07)
* (@GermanBluefox) Color light 2×2: the saved colors are shown on the tile and applied with a tap
* (@GermanBluefox) Saving a device no longer resets the names of its states; only the states that were changed are written (issue #725)

## 4.3.0 (2026-11-05)
* (@GermanBluefox) Web components of other adapters (`common.webComponents`, see `@iobroker/web-components`) can be added as tiles: the palette lists them, the settings dialog shows their settings next to the size of the tile, and their dialogs open as dialogs of devices. The list and the settings come from the manifests of the components; the module of a component is loaded when its first tile is shown
* (@GermanBluefox) Plugins may bring background services (`common.deviceWidgets.services`): the app renders them once next to the category, with the widgets of the adapter in all categories the user may control, whichever category is shown - e.g. so that a phone stays registered and rings in every category
* (@GermanBluefox) The dimmer widget is easier to operate in every size: the 1×1 tile fills up like a glass, a tap switches and dragging up or down dims; the wide tiles and the new 2×2 size have a large slider with quick selection, or a bar to tap or drag with ± buttons instead of the small round knob. Only the power button switches these tiles, and a drag sends only the value it is released at
* (@GermanBluefox) Color lights with a dimmer are operated like the dimmer: the 1×1 tile fills with the light color, a tap switches, dragging up or down dims and a long press opens the color dialog; the larger tiles (now also 2×2) have the slider or the bar and a button for the color dialog. Their quick selection can show the saved states instead of brightness values, with "+" to save the current state
* (@GermanBluefox) Dimmer 2×0.5: the slider knob and the status icons no longer touch the power button
* (@GermanBluefox) A plugin or web component tile that cannot be loaded can be deleted directly in the edit mode
* (@GermanBluefox) Delete, reload, folder and play/pause buttons use the animated icons of `@iobroker/gui-components`
* (@GermanBluefox) The "Add widget" dialog is much larger and shows the widgets in sets - the built-in ones by theme, everything an adapter brings (plugin widgets and web components) together - with a search and a filter by set
* (@GermanBluefox) If an adapter brings a plugin and a web component of the same name, like the "Flow diagram" of flow, "Add widget" offers only the plugin; tiles of the web component keep working
* (@GermanBluefox) Web components get the colors, the font and the corners of the theme of devices (`@iobroker/web-components` 0.5.0), not only light or dark

## 4.2.7 (2026-10-25)
* (@GermanBluefox) Added widget for the device type `tv` with a remote control dialog

## 4.2.6 (2026-10-22)
* (@GermanBluefox) Better devices detection

## 4.2.5 (2026-10-14)
* (@GermanBluefox) A changed role of a datapoint is applied to its widget immediately, not only after an adapter restart
* (@GermanBluefox) Picking a hue for a white RGB lamp sets the full color, instead of staying white until the saturation is moved
* (@GermanBluefox) The color circle of an RGB lamp tile is larger and no longer covered by the dimmer slider at 0

## 4.2.4 (2026-10-13)
* (@GermanBluefox) Dragging a plugin widget no longer crashes the widget GUI (React error #185)

## 4.2.3 (2026-10-11)
* (@GermanBluefox) A read-only temperature in a thermostat setpoint is shown as a readout, not as a dial
* (@GermanBluefox) One datapoint no longer fills two slots of the same device
* (@GermanBluefox) All devices are shown in the config manager (#693)
* (@GermanBluefox) RGB widget: fixed swapped colors with Tasmota and jumping sliders
* (@GermanBluefox) RGB widget: added quick selection of saved colors
* (@GermanBluefox) Copied or renamed devices no longer keep the old names in their states (#684)
* (@GermanBluefox) States of a new device are named consistently (#696)
* (@GermanBluefox) Blind widget: added setting to invert the position (#713)

## 4.2.2 (2026-09-17)
* (@GermanBluefox) Sliders, dials and swipeable tiles in the widget GUI no longer change their value when a finger only scrolls the page across them. A touch becomes a drag when it starts sideways or after the finger has rested for a moment; a touch the browser takes over for scrolling changes nothing
* (@GermanBluefox) Tooltips no longer catch the mouse: they close as soon as the pointer leaves the control and do not block clicks on what lies underneath
* (@krobipd) Cancel in the editor that opens right after creating a device now removes the new device again, together with its states and its room and function assignments. Save is enabled right away, so a new device can be kept without changing anything
* (@krobipd) Fixed the devices tab staying on its loading spinner when a device without mandatory states (e.g. a chart of the echarts adapter) is assigned to a room or function
* (@krobipd) Fixed the import grouped by room or function stopping halfway when a room or function object is not found
* (@krobipd) Fixed the value list editor: "+" no longer adds a "NaN" row to a list of text values, dragging a row moves it instead of swapping two rows, and OK is only enabled after a change
* (@krobipd) The search now finds a device by its name regardless of upper and lower case
* (@krobipd) Fixed device icons that are stored as a bare file name not being shown in the device list
* (@krobipd) The folders are expanded when the device list is opened for the first time, instead of all being collapsed
* (@krobipd) The warning about the web instance configuration is no longer logged when no web instance is installed
* (@krobipd) The widget notification timer is cleared when the adapter stops, so it does not stay behind in compact mode
* (@GermanBluefox) The build takes the version of the GUI packages from the adapter's `package.json`, and `common.welcomeScreen` is written as the array the current io-package schema expects

## 4.2.1 (2026-09-09)
* (@GermanBluefox) Fixed layout

## 4.2.2 (2026-09-17)
* (@GermanBluefox) Sliders, dials and swipeable tiles in the widget GUI no longer change their value when a finger only scrolls the page across them. A touch becomes a drag when it starts sideways or after the finger has rested for a moment; a touch the browser takes over for scrolling changes nothing
* (@GermanBluefox) Tooltips no longer catch the mouse: they close as soon as the pointer leaves the control and do not block clicks on what lies underneath
* (@krobipd) Cancel in the editor that opens right after creating a device now removes the new device again, together with its states and its room and function assignments. Save is enabled right away, so a new device can be kept without changing anything
* (@krobipd) Fixed the devices tab staying on its loading spinner when a device without mandatory states (e.g. a chart of the echarts adapter) is assigned to a room or function
* (@krobipd) Fixed the import grouped by room or function stopping halfway when a room or function object is not found
* (@krobipd) Fixed the value list editor: "+" no longer adds a "NaN" row to a list of text values, dragging a row moves it instead of swapping two rows, and OK is only enabled after a change
* (@krobipd) The search now finds a device by its name regardless of upper and lower case
* (@krobipd) Fixed device icons that are stored as a bare file name not being shown in the device list
* (@krobipd) The folders are expanded when the device list is opened for the first time, instead of all being collapsed
* (@krobipd) The warning about the web instance configuration is no longer logged when no web instance is installed
* (@krobipd) The widget notification timer is cleared when the adapter stops, so it does not stay behind in compact mode
* (@GermanBluefox) The build takes the version of the GUI packages from the adapter's `package.json`, and `common.welcomeScreen` is written as the array the current io-package schema expects

## 4.2.1 (2026-09-09)
* (@GermanBluefox) Fixed layout

## 4.2.0 (2026-08-28)
* (@GermanBluefox) The devices of this adapter are now reachable in the ioBroker Device Manager: each one appears as a card with its name, icon, battery and reachability. Readings are shown on the card itself, and only states that can actually be operated become controls (switch, slider, select), so a read-only device has no control button at all. A control writes to the command state but reads from its feedback partner where the device has one, so a switch shows what the device reports rather than what it was last told. The instance already advertised Device Manager support, but answered none of its requests
* (@GermanBluefox) Added the "Clean Light" theme: white cards on a light grey page with coloured icons, where a tile stays white when its device is on and only the label and the toggle turn blue
* (@GermanBluefox) Added the "Tech Blue" theme: near-black tiles set apart by a lit blue outline, with monochrome blue icons and toggles
* (@krobipd) Fixed "Create new folder" only showing a white screen since 4.0.0 (#679)
* (@krobipd) Fixed the room column filter emptying the device list: it showed the function filter's value and wrote the picked room into the function filter (#680)
* (@krobipd) Fixed an added state being deleted when it was edited without renaming it (#360)
* (@krobipd) Moving, renaming or copying a device no longer deletes the original when the copy failed halfway through (#151, #513)
* (@GermanBluefox) A failed copy is only cleaned up when its target path was free beforehand, so renaming a device onto an existing name cannot delete that device's objects
* (@krobipd) Manually added states are now deleted together with their device, instead of staying behind as ghost objects after a move, rename or delete (#684)
* (@krobipd) Cancel in the device editor now really cancels: deleting a state and picking a device icon are applied on Save instead of the moment they are clicked
* (@krobipd) The read/write function preview shows boolean results and reports an invalid formula, instead of staying empty in both cases (#683)
* (@krobipd) A string-typed alias no longer inherits `min`/`max`/`step` from its source, which made js-controller warn about an invalid object on every check (#682)
* (@GermanBluefox) An alias or linked state now takes its type from the source wherever the device type allows more than one, so a thermostat or air conditioner that spells its modes out instead of numbering them is no longer written back as a number (#614). Needs the matching `@iobroker/type-detector` release
* (@krobipd) A linkeddevices state now inherits the real range of its source instead of a hard 0...100, so a linked thermostat no longer shows 0...100 instead of e.g. 5...35
* (@krobipd) `TreeView.getDerivedStateFromProps` returns its derived state instead of mutating the state it was handed, which React 19 does not guarantee to keep

## 4.1.1 (2026-08-17)
* (@GermanBluefox) Fixed states being written without `common.read` and `common.write`, which every state object must carry: the "add state" dialog left both out for the deprecated `file` type, and dropped them from any state it edited that did not have them yet (#535, #533, #463)
* (@GermanBluefox) States written by earlier versions have the two attributes added once when the device list is loaded. What is missing is taken from the device type and from the aliased source, so a state the device really can write does not turn read-only

## 4.1.0 (2026-08-16)
* (@Apollon77) Added support for new device types
* (@GermanBluefox) Datapoints added to an alias device by hand now reach the widget GUI, so a tank can show the litres it has left next to its fill level
* (@GermanBluefox) The tank tile shows that second reading where it used to print its fill level a second time
* (@GermanBluefox) Fixed the settings button of a 2x0.5 tank tile sitting in the middle of the tile instead of in its top-right corner

## 4.0.2 (2026-08-10)
* (@SimonFischer04) Added WindowTilt support in the widgets GUI (#609)
* (@GermanBluefox) Added min/max values (last 24 hours or today) for widgets with history (#610)
* (@GermanBluefox) Reworked the "Blue dark" theme into a deep navy look and gave the category icons a coloured round badge
* (@GermanBluefox) Added role icons for UV index, knots, rpm, operating hours and W/kW/Wh
* (@GermanBluefox) The device list now shows the icon configured for a widget, and falls back to the role icon instead of the generic type icon
* (@GermanBluefox) Info devices are no longer hidden by default; the "i" button in the toolbar now shows whether the filter is active
* (@GermanBluefox) Fixed widgets vanishing from the GUI when they were assigned to a category that no longer exists
* (@GermanBluefox) Fixed categories being dropped as empty although widgets had been moved into them
* (@GermanBluefox) Fixed the "record history" switch: it now follows the alias to the recorded source and is highlighted while recording
* (@GermanBluefox) Fixed clipped values in the wind widget
* (@GermanBluefox) Fixed emoji icons sitting off-centre in the category badges and header
* (@GermanBluefox) Fixed an alias assignment being dropped silently when saving a device whose state was not cached yet
* (@GermanBluefox) Implemented user-specific views
* (@Apollon77) Added widgets for button, buttonSensor, camera and vacuumCleaner, which were shown as "Widget type not supported" before
* (@Apollon77) Added mute and the separate volume feedback state (`VOLUME_ACTUAL`) to the media player widget
* (@Apollon77) Added the missing tilt controls to the blind widgets: tilt now works for button blinds too, has a stop button, and uses the min/max of the state instead of assuming percent
* (@Apollon77) Added an active icon for windowTilt
* (@Apollon77) The light widget now shows the real state from `ON_ACTUAL` instead of echoing the commanded value
* (@Apollon77) Fixed image widgets: the configured defaults were ignored until the settings dialog was opened once, and the refresh button was answered from the cache
* (@Apollon77) Fixed newer device types (windowTilt, camera, percentage, fillLevel, …) landing in the "other" group when auto-grouping is switched on
* (@Apollon77) Fixed the type of created alias states: `defaultType` is now honoured, so the ERROR state is no longer created as boolean
* (@Apollon77) Fixed the air conditioner editor showing the swing state twice and writing it twice on save
* (@Apollon77) Fixed the enum assignment of created devices: it ran once per state and not at all for devices with only optional states
* (@Apollon77) Fixed the build and the CI (unresolvable react-input-color dependency, out-of-sync lock files, node versions)

## 4.0.0 (2026-08-03)
* (@GermanBluefox) Added min/max values (last 24 hours or today) for widgets with history
* (@GermanBluefox) Fixed the history options (chart, trend, min/max) not being offered in the widget settings
* (@GermanBluefox) Recreate all missing instance monitoring objects, not only alive/connected
* (@GermanBluefox) Migrated to react 19 and MUI 9

## 3.0.2 (2026-06-30)
* (@GermanBluefox) Added support for widget icons

## 3.0.1 (2026-06-29)
- (ioBroker-Bot) Adapter requires js-controller >= 6.0.11 now.
- (krobipd) Reduced Safari rendering lag of the device list
- (patricknitsch) Added consumption values to the categories
- (patricknitsch) Fixed the data loss by the folder renaming

## 3.0.0 (2026-06-26)
* (@GermanBluefox) Corrected universal widget
* (@GermanBluefox) Added open-meteo-weather adapter support
* (@GermanBluefox) Read all states anew after the reconnection

## 2.1.5 (2026-05-28)
* (@GermanBluefox) Added a theme type to context

## 2.1.4 (2026-05-27)
* (@GermanBluefox) Added digits after comma for Display widget
* (@GermanBluefox) Added an installation script

## 2.1.2 (2026-05-20)
* (@GermanBluefox) Extended universal widget

## 2.1.0 (2026-05-17)
* (@GermanBluefox) Corrected dragging of widgets

## 2.0.19 (2026-05-16)
* (@GermanBluefox) Corrected icons for rooms
* (@GermanBluefox) Added 2x2 for iFrame

## 2.0.10 (2026-04-25)
* (@GermanBluefox) Working on the new GUI

## 2.0.9 (2026-04-17)
* (@GermanBluefox) Fixing runtime mode

## 2.0.8 (2026-04-13)
* (@GermanBluefox) Added presence widget

## 2.0.7 (2026-04-09)
* (@GermanBluefox) Added new widgets

## 2.0.6 (2026-03-31)
* (@GermanBluefox) Corrected the layout for visualisation

## 2.0.5 (2026-03-26)
* (@GermanBluefox) Added many new widgets.

## 2.0.3 (2026-03-24)
* (@GermanBluefox) Added widgets' visualisation. Now it is possible to create a GUI within the adapter

## 1.2.14 (2026-02-06)
* (@GermanBluefox) Correcting the scrolling on the touch devices
* (@GermanBluefox) Fixing a problem with `ACTUAL` state
* (@GermanBluefox) Correcting the hover effect under safari

## 1.2.12 (2026-02-04)
* (@GermanBluefox) Show in color if fx is not empty
* (@GermanBluefox) Added for all text fields the clear button

## 1.2.9 (2025-09-08)
* (@GermanBluefox) Created for newly created states of devices the full name and not just last part, like `ACTUAL`

## 1.2.8 (2025-07-21)
* (@GermanBluefox) Corrected error in GUI

## 1.2.7 (2025-06-14)
* (@GermanBluefox) Replaced icon for the state import
* (@GermanBluefox) Corrected the edit dialog

## 1.2.6 (2025-04-29)
* (@GermanBluefox) Type-detector updated
* (@GermanBluefox) Execute the conversion formula on the current value
* (@GermanBluefox) Better categories selector
* (@GermanBluefox) Corrected device importer

## 1.2.4 (2025-04-27)
* (@GermanBluefox) Corrected many GUI issues

## 1.2.1 (2025-04-22)
* (@GermanBluefox) Updated logo
* (@GermanBluefox) Updated type-detector

## 1.2.0 (2025-04-20)
* (@GermanBluefox) Updated packages
* (@GermanBluefox) Used vite
* (@GermanBluefox) Used eslint-config of ioBroker
* (@GermanBluefox) Rewritten to TypeScript and corrected all known bugs (Except extension requests)

## 1.1.5 (2023-06-06)
* (Garfonso) fixed: problem with editing imported states
* (Garfonso) fixed: warning
* (Garfonso) fixed: enabling iot again (without setting a custom smartName)
* (Garfonso) fixed: possible crash / typo in 1.1.3.

## 1.1.4 (2023-06-06)
* (bluefox) Updated packages

## 1.1.3 (2023-05-16)
* (bluefox) Better behavior of category selection

## 1.1.2 (2022-11-09)
* (Garfonso) corrected the double states in light devices
* (Garfonso) added CIE color type as equivalent to `rgbSingle` type

## 1.1.1 (2022-11-03)
* (bluefox) Corrected delete dialog
* (bluefox) Added ukrainian translation

## 1.1.0 (2022-09-27)
* (bluefox) Migrated GUI to v5

## 1.0.12 (2022-06-09)
* (bluefox) Allowed to work with devices behind reverse proxy
* (bluefox) Replaced the function icon

## 1.0.11 (2022-06-08)
* (bluefox) Updated some libraries

## 1.0.10 (2022-02-13)
* (bluefox) Corrected edit of folders
* (bluefox) Updated some libraries

## 1.0.9 (2021-07-11)
* (bluefox) Implement the narrow rows

## 1.0.8 (2021-07-04)
* (bluefox) Corrected creation of the devices

## 1.0.7 (2021-06-30)
* (bluefox) Corrected creation the folders

## 1.0.6 (2021-06-27)
* (bluefox) Implemented the filters

## 1.0.5 (2021-06-26)
* (bluefox) Implemented the edit of `states` parameter

## 1.0.4 (2021-06-08)
* (bluefox) Fixed some GUI errors

## 1.0.1 (2021-06-07)
* (bluefox) Added sentry

## 1.0.0 (2021-06-07)
* (bluefox) Added new devices

## 0.3.16 (2021-03-11)
* (bluefox) Fixed the error for IDs with the strange characters

## 0.3.15 (2020-12-13)
* (bluefox) Updated the select ID dialog

## 0.3.13 (2020-08-17)
* (bluefox) Fixed errors by optional states

## 0.3.12 (2020-08-16)
* (bluefox) added the vacuum cleaner

## 0.3.10 (2020-08-12)
* (bluefox) added the air conditioner

## 0.3.6 (2020-04-17)
* (Apollon77) Added Sentry error reporting for Frontend/React

## 0.3.5 (2020-04-17)
* (Apollon77) Fixed typo

## 0.3.4 (2020-03-24)
* (bluefox) Fixed error by device creation

## 0.3.2 (2020-02-09)
* (Apollon77) usage with all kinds of admin ports and reverse proxies optimized

## 0.3.1 (2020-02-09)
* (Apollon77) compatibility with Admin >4.0.0 added

## 0.2.0 (2019-12-20)
* (bluefox) Backend was removed

## 0.1.8 (2019-11-13)
* (bluefox) Allowed the clone of devices

## 0.1.7 (2019-09-15)
* (bluefox) work in progress

## 0.1.2 (2019-09-04)
* (bluefox) work in progress

## 0.1.0 (2019-08-31)
* (bluefox) initial release
