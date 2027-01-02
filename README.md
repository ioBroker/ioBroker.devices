![Logo](admin/devices.svg)
# ioBroker.devices

![Number of Installations](http://iobroker.live/badges/devices-installed.svg)
![Number of Installations](http://iobroker.live/badges/devices-stable.svg)
[![NPM version](http://img.shields.io/npm/v/iobroker.devices.svg)](https://www.npmjs.com/package/iobroker.devices)

![Test and Release](https://github.com/ioBroker/iobroker.devices/workflows/Test%20and%20Release/badge.svg)
[![Translation status](https://weblate.iobroker.net/widgets/adapters/-/devices/svg-badge.svg)](https://weblate.iobroker.net/engage/adapters/?utm_source=widget)
[![Downloads](https://img.shields.io/npm/dm/iobroker.devices.svg)](https://www.npmjs.com/package/iobroker.devices)

## Device adapter for ioBroker

Manage and create devices for using it in other adapters like material, iot, matter...

**Important: enable tab in admin, like log and scripts**

![Screen](img/screen.png)

**This adapter uses Sentry libraries to automatically report exceptions and code errors to the developers.** For more details and for information on how to disable the error reporting, see [Sentry-Plugin Documentation](https://github.com/ioBroker/plugin-sentry#plugin-sentry)! Sentry reporting is used starting with js-controller 3.0.

## ioBroker.devices Adapter User Manual

### Overview

The `ioBroker.devices` adapter is a component of the ioBroker smart home platform designed to simplify device management by creating and managing virtual devices.

These virtual devices provide a standardized interface for physical devices, making it easier to integrate, script, visualize, and control devices across different manufacturers and protocols.

The adapter ensures consistency in data point naming and structure, reducing the need to modify scripts or visualizations when hardware changes.

It wraps any collection of states in ioBroker (physical **or** virtual) into well‑formed **devices** with rich information:
* `type`, `role`, `smartName`, `color`, `room`, `function`, `icon`, `unit` and more

The result is consumed by dashboards (Material UI, VIS‑2), voice assistants (Alexa/Google), matter adapter, the **iot/cloud** adapter and scripts, giving you a clean, future‑proof object tree.

**Note:** The adapter does **not** poll hardware.

### Purpose

The `ioBroker.devices` adapter serves the following purposes:
- Standardization: Creates virtual devices with consistent data point structures, regardless of the underlying hardware or protocol from different data points.
- Simplified Maintenance: Allows users to swap physical devices without updating scripts or visualizations by remapping data points in the adapter. 
- Enhanced Compatibility: Integrates seamlessly with visualization adapters (e.g., Material UI, VIS), IoT adapters (e.g., Alexa, Google Home).
- User-Friendly: Simplifies device management for beginners while offering flexibility for advanced users.

#### Standardization
Many adapters like mqtt, knx or similarly deliver data points with different names and structures. This adapter creates a virtual device with a consistent structure, making it easier to manage and visualize devices.
It adds automatic roles, units and names to the states.

#### Simplified Maintenance
The `ioBroker.devices` adapter allows users to create virtual devices that can be easily remapped to different physical devices.
This means that if you change a physical device, you don't need to update your scripts, visualizations or history settings; you just need to remap the data points in the adapter.

#### Enhanced Compatibility
The adapter knows what the devices should look like and how to use them. It creates a virtual device with the same structure as the physical device, making it easier to integrate with other adapters.

#### User-Friendly
The `ioBroker.devices` adapter is designed to be user-friendly, making it accessible for beginners while still offering advanced features for experienced users. The intuitive interface allows users to create and manage virtual devices without needing extensive technical knowledge.

## Configuration

Once installed, configure the adapter via the Devices tab in the ioBroker admin interface.

### Creating a Virtual Device

Open Devices Tab in admin.

#### Add Device

- Click the "+" button to create a new virtual device.
- Enter a Name for the device (e.g., "LivingRoomLight").
- Select a Device Type (e.g., Light, Switch, Thermostat) from the predefined list.
- Optionally, assign a Category (e.g., Lighting, Heating) for the organization.

Map Data Points:

For each function (e.g., on/off, brightness), map the virtual device’s data point to the corresponding state of the physical device (e.g., `hm-rpc.0.12345.1.STATE` for a Homematic switch).

Use the interface to browse and select states from other adapters.

Save: Click "Save" to create the virtual device. It will appear under alias.0.<DeviceName> in the Objects tab.

#### Types of Devices

The `ioBroker.devices` adapter supports three main approaches to device creation:

1. Automatically Detected Devices

Some adapters (e.g., ioBroker.zigbee, ioBroker.hm-rpc) already provide a valid structure for the devices, and they will be detected automatically **if some category (function or room) is assigned**.
Without the assigned category, the automatically detected device will not be processed.

2. Linked Devices

Linked devices are virtual devices manually created to mirror a specific physical device’s data points with `ioBroker.linkeddevices`.

It is suggested to use `ioBroker.devices` and `alias.0` branch instead of `linkeddevices`.

3. Aliases

Aliases are lightweight virtual devices that act as shortcuts or simplified references to existing states without creating a full device structure.

You can create a new virtual device in a `alias.0` branch. By selecting the device type, you should fill all required states (marked with *). Optionally, you can add not required states (e.g., humidity by temperature sensor).
For every required state and filled optional state, the adapter creates a structure of aliases.
If you created e.g. a temperature device named `Temperature` and provided both states (temperature and humidity) you will find the following states and channel in `alias.0` branch:
- `alias.0.Temperature` - channel
- `alias.0.Temperature.temperature` - state with unit '°C'. It should have a virtual link to some real state with temperature. If you remove the alias in `ioBroker.devices` adapter, this state will stay without a link.
- `alias.0.Temperature.humidity` - state with unit '%'. This will have a virtual link to real state (e.g., to `hm-rpc.0.JHAGHGJJJ.1.HUMIDITY`). If you remove alias in `ioBroker.devices` adapter, this state will be deleted.

Almost every device type could have additional states (indicators) for battery, connectivity, error and some more else. They are optional, but some adapters (e.g., `material` or `matter`) could interpret it.

For every state, you can provide all settings that aliases support:
- Different states for read and write
- Convert formula for read and write

#### Managing Devices
Edit Device: In the Devices tab, click the pencil icon next to a device to modify its name, type, category, color, name, icon or data point mappings.

Delete Device: Click the trash can icon to remove a virtual device. This does not affect the physical device or its adapter.

Organize Devices: Use categories to group devices (e.g., "Lighting", "Heating") for easier management in visualizations.

### Sensors with fallback sources
If a sensor fails, everything that reads it shows an old value or nothing, even if a second sensor hangs in the same room. The button "Sensors with fallback sources" in the toolbar creates a read-only value with several comparable sensors as sources: the first one in the list that works gives the value.

The value is the state `devices.0.fallback.<name>.value`. Use this ID in aliases, scripts, visualizations and for the history. It has the timestamp of the source, not the time when it was copied.

**This is only for measured values, not for actuators, alarms or safety functions.**

A source is used if

- its object exists, and its unit is the same as the unit of the other sources (a source without unit is accepted),
- its last report is a confirmed number of good quality and not older than the maximum age. What counts is the timestamp: an equal value that is reported again is fresh, and `0` is a value. Choose the maximum age longer than the interval in which the sensor reports. Without a maximum age only the other rules count,
- the value is in the valid range, if there is one,
- its instance runs and is connected (`info.connection`), if the instance runs all the time,
- the state for the reachability of the device does not say the contrary, if there is one, e.g. `UNREACH`.

If the active source fails, the next one that works takes over at once. A better source takes over again only after it has worked for the recovery time (2 minutes by default) without interruption and has reported once more after that. So a single packet does not switch back.

If no source works, the value is `null` with the quality `0x01`: neither `0` nor the old value.

The instance of this adapter does the work: while it is stopped, the value stays as it is, with its old timestamp.

Next to `value` there are these states:

| State        | Meaning                                                                                                                         |
|--------------|---------------------------------------------------------------------------------------------------------------------------------|
| `sourceId`   | ID of the active source, empty if there is none                                                                                 |
| `sourceTs`   | time of its last report                                                                                                         |
| `status`     | `ok` - the first source is used, `fallback` - another one, `unavailable` - none, `error` - the settings are invalid             |
| `reason`     | why the better sources are not used, e.g. `hm-rpc.0.ABC.1.TEMPERATURE: tooOld`                                                  |
| `lastSwitch` | the last change as JSON: `ts`, `from`, `to` and `reason`                                                                        |

The reasons are `missing`, `unit`, `notRunning`, `notConnected`, `noValue`, `type` (not a number), `ack` (not confirmed), `quality`, `range`, `tooOld` and `recovering` (works again, but not yet long enough).

A source must not depend on the value itself, also not over aliases or other sensors with fallback sources. Who creates such a sensor needs the right to read all sources. If not everybody may read a source, the same restriction applies to the value and to the names of the sources.

The system health of admin reports a sensor that has had no value for an hour or has used a fallback source for a day, and one that has changed its source 10 times in 24 hours.

### Device passports
When a battery has to be changed, nobody knows which type is in the device or when it was changed last. The device passport keeps this: name, place, manufacturer, model, serial number, date of purchase, end of the warranty, type and number of batteries, a link to the manual, notes, invoices and a maintenance log. Open it with the button in the line of a device, or all passports with the button "Device passports" in the toolbar.

What the adapter of the device tells (e.g. the model) is shown as detected. What you enter has priority and is never overwritten. The end of the warranty is not calculated from the date of purchase.

If the field for the battery type is empty and the model is known, the passport suggests the batteries, e.g. "2 x AAA". A click enters them, and you can change them before you save. The suggestions come from the open library of [Battery Notes](https://github.com/andrew-codechimp/HA-Battery-Notes), which is a part of this adapter: nothing is sent to the internet. They may be wrong, so compare them with the device. There is no suggestion if the model is a collective name for different devices, like `TS0601` of Tuya. If the adapter does not tell the model, enter it: the suggestion appears right away.

**Only administrators can see and change the passports and open the invoices.**

#### Which device a passport belongs to
A passport has an ID of its own and is stored in this adapter (`devices.0.passports` and the files in `devices.0.passportFiles`), not in the objects of the device. So it stays when an adapter deletes these objects. It finds its device again by a fixed identifier:

| Adapter                | Identifier                                                  |
|------------------------|-------------------------------------------------------------|
| `zigbee`               | IEEE address                                                |
| `hm-rpc`               | address of the device                                       |
| `shelly`               | MAC address                                                 |
| `tuya`                 | UUID and MAC address                                        |
| `matter`               | serial number, if the device tells it                       |
| `ble`                  | public address                                              |
| other adapters         | `native.mac` and `native.serialNumber` of the device object |

- If exactly one passport has the identifier, the device is assigned without asking, also with a new ID or in another adapter. The history of the assignment shows it, and you can remove the assignment.
- If the object has another identifier than before, the device was probably replaced. The passport and the system health of admin ask you. A new device gets a new passport with the same name, place and battery type, which refers to the old one. The old passport keeps its log and purchase data.
- Without an identifier the passport follows the ID of the object. Check the assignment after you have paired such a device again.
- A passport without a device stays in the list. You can assign any object by hand.

An alias shows the passports of the devices it points to. For something without own objects, e.g. a lamp behind an actuator, create a passport for the alias itself. It stays when the alias is renamed.

Passports are part of the backup of ioBroker. **If you delete the instance of this adapter, all passports are lost.** Their files, with the invoices, stay in `iobroker-data/files/devices.0.passportFiles` until you delete this folder by hand.

## Widgets
The adapter brings a user interface for the browser, the tablet and the phone. It shows your devices as tiles, sorted by rooms, and needs no editor: what a tile looks like and what it can do comes from the type of the device.

### First steps
1. Install the adapter `web` (version 8 or newer), if you do not have it yet.
2. Open `http://<address of ioBroker>:8082/devices/index.html`. The link is on the welcome page of `web` too.
3. The devices that have a room or a function are there already. Devices without a room are not: the page tells how many there are, and "Assign rooms" puts them into rooms, see below.
4. Hide what disturbs: switch off "GUI" in the line of the device in the tab "Devices" in admin, or delete the tile in the config mode. The device itself stays.

An instance that was installed before this function shows only the devices whose "GUI" is switched on, as before. "Show new devices automatically" in the settings of the start page changes this. With the button for selecting several devices in the tab "Devices" you can switch many of them at once.

In the tab "Devices", the button "Toggle split screen" shows the widgets next to the list, and a second click shows only the widgets.

To install the page like an app, use the menu of the browser ("Install" or "Add to home screen"). Some browsers offer this only over HTTPS.

### Where the rooms come from
| Device                     | It appears in                                                              |
|----------------------------|----------------------------------------------------------------------------|
| alias in a folder          | the folder, e.g. `alias.0.Kitchen.Light` in "Kitchen"; folders in folders work too |
| alias directly in `alias.0`| the start page                                                             |
| device of another adapter  | its room, or its function if it has no room                                |

A folder and a room with the same name become one page.

**Assign rooms:** the button with the door in the tab "Devices" lists the devices that are in no room, also those that are not in the list of devices yet because of that. A room is suggested if the name of the device tells it: "Wohnzimmer Deckenlicht" belongs into "Wohnzimmer". If there is no such room yet, it can be created with its icon. Check the list, choose another room where the suggestion is wrong, and click "Apply": nothing is changed before, and in the tab "Devices" you can undo it. Devices of weather services, scripts and the like are not listed.

### Using the tiles
| Tile                          | Tap                     | More                                                                  |
|-------------------------------|-------------------------|-----------------------------------------------------------------------|
| Switch, socket, light         | switches                |                                                                       |
| Dimmer                        | switches                | drag up or down on the 1×1 tile to dim                                |
| Color light                   | switches                | hold the tile for the color and the color temperature                 |
| Volume                        | mutes                   |                                                                       |
| Lock                          | locks or unlocks        | can ask for a PIN or a confirmation, see its settings                 |
| Thermostat, air conditioner, media player, TV, vacuum cleaner | opens the controls |                                            |
| Sensor                        | opens the chart         | only if the values are recorded, see below                            |

- A tile reacts at once and pulses while it waits for the answer. If the command could not be sent, the tile shakes and a message tells why.
- Small symbols on the tile warn of a low battery, an unreachable device, an error or due maintenance. The "i" shows further values of the device.
- The tile of a room shows what is going on in it: temperature, humidity, power, lights that are on, open windows and doors, motion.

**Search:** the magnifying glass, `/` or `Ctrl+K` searches all rooms. You can search for names, rooms and types, e.g. "light kitchen", and use the found tiles right there.

### Config mode
The wrench at the top right switches the config mode on, the green arrow switches it off. Whoever opens the page for the first time is in the play mode, where nothing can be changed by accident.

In the config mode you can:

- **Move tiles:** drag a tile by its handle at the top left. Dropped on a room, it moves there. This changes only the page: the alias keeps its ID and its place in the objects.
- **Mark favorites:** the star puts a tile on the page "Favorites" as well.
- **Group tiles:** "Group by type" sorts the tiles of a page under headings such as lights, climate and blinds.
- **Change a tile:** the gear on the tile opens its settings with the name, size, colors and icon, and what the type of the device needs, e.g. a PIN. The name and the icon are those of the device. "Delete" takes the tile out of the GUI, the device itself stays.
- **Change a page:** the gear in the header opens the settings of the room with the color, the picture and which sensors give the values of the room.

Sizes are columns × rows: 1×1, 2×1 and 2×½, for some tiles also 1×½, 2×2 or the whole width.

#### Settings of the start page
The gear of the start page has the settings for all pages:

- **Theme**, style of the tiles and of the pictures, and the icon of the app
- **Widget size:** 80 to 200 %, only for this browser
- **Show new devices automatically:** every detected device appears until you hide it, e.g. a new lamp as soon as it has a room. Otherwise only those appear that you switch on
- **Default category:** the page that opens first, e.g. the favorites. After that the browser returns to the page that was open last
- **Hide config button in play mode:** nobody can change anything in the browser any more. You can take this back only in admin
- **Multi-user settings:** see "Permissions"

Add `?theme=dark` or `?theme=light` to the address if a device does not recognize its dark mode, as the Android WebView does.

### More widgets
In the config mode, "Add widget" (the plus in the header) adds tiles that need no device:

| Widget                         | Shows                                                                            |
|--------------------------------|----------------------------------------------------------------------------------|
| Category                       | a new room: creates a folder in `alias.0`                                        |
| Clock, Weather, Wind           | time and date, weather from the internet or a weather adapter, wind and gusts    |
| Presence                       | who is at home                                                                   |
| Universal                      | any state, with colors by value, and on request a command with confirmation or PIN |
| Gauge                          | any number on an arc with colored levels                                         |
| Energy flow                    | producers, consumers and battery                                                 |
| Web page, Note (Markdown)      | a page in a frame, your own text                                                 |
| Sphere                         | the rooms of the house as an animated figure                                     |
| New line                       | nothing: the next tile starts a new row                                          |

Adapters can bring widgets too. They are listed under "From adapters".

### Charts
A chart needs recorded values. Install an adapter for the history (`history`, `influxdb` or `sql`), choose it as default history in the system settings of admin, and switch on "Record history" in the settings of the tile. Then you can choose there the period of the chart, an arrow for the trend, and the minimum and maximum.

The widget "Universal" can draw a "Quick chart" without recording. It starts empty every time you open the page.

### Scenes
In the config mode, the clapperboard in the header of a room saves its current state as a scene: set the lights and blinds as you like them, click, choose the devices and give it a name. The tile to start the scene is added to the room. On the start page you can choose from the devices of all rooms. Sockets, locks and gates are not selected at first, because switching them by mistake can do harm.

This needs the adapter `scenes` from version 5.0.0. Triggers and schedules are set there.

### Permissions
With "Multi-user settings" in the settings of the start page, every room and every tile gets a tab "Permissions". There you choose for groups and users: hide, read only or control.

- The rule of the tile counts more than that of its room, and that more than the one of the start page. Within one place a user counts more than a group, and of several groups the one that allows more counts.
- What is in a hidden room is hidden too. "Also show in" puts a single tile into another room as well.
- "May configure" defines who gets the config mode. Administrators always see and may change everything.
- "View as" in the header shows the page in the config mode as another user sees it. "Overview" next to "May configure" shows all rules in one table.

Example for children: hide the start page for the group, set their own room to "Control", and the outdoor temperature to "Read only" with "Also show in" their room.

**This controls only what is shown, it is not a protection against access.** For that, set the rights of the objects in admin. The rules need a login: without authentication in the `web` instance every visitor is the administrator.

Widgets of other adapters are hidden at "Read only", because nothing could keep them from switching. If one of them only shows something, give it "Control" in its own settings: then it is visible in a read-only room too. Web components stay visible, they are told that they must not write.

### Side panel of the browser
In the config mode of the start page, "Install as Side Panel" makes an extension for Chrome or Firefox that shows the widgets next to any other page. The dialog explains the steps.

### Wall tablet
In the config mode, the tablet symbol on the start page makes this device a tablet on the wall:
- The display stays on. Over HTTP browsers do not offer this, so an invisible video is played instead. If your tablet turns the display off anyway, change it in its own settings or use a kiosk browser.
- After some minutes without a touch the start page comes back: the default category from the settings of the start page, or the start page itself. Open dialogs are closed.
- A screensaver shows the clock or a black page. The first touch only takes it away and switches nothing. A new alarm of a fire, water or CO detector takes it away too.

The settings are stored in the browser of the device and pause in the config mode. If the wrench is hidden on the tablet, open the page once with `?wallTablet=1`, e.g. `http://iobroker:8082/devices/index.html?wallTablet=1`; `?wallTablet=0` switches the mode off.

### Web components of other adapters
Adapters can bring web components (`common.webComponents`, see [`@iobroker/web-components`](https://github.com/ioBroker/web-components)). In the config mode, "Add widget" lists them with the widgets of their adapter, and a component becomes a tile like any other widget.

The settings dialog of such a tile shows the size and the color of the tile and then the settings of the component, rendered by JSON-Config. A setting of type `selectSendTo` or `autocompleteSendTo` gets its options from the adapter via `sendTo`, as in JSON-Config. Without `instance` in the setting, devices asks the first instance of the adapter that brings the component (`<adapter>.0`), not `devices.0`. The same applies to the forms a component opens as a dialog.

### If something is missing
| What you see                                   | Look here                                                                                   |
|------------------------------------------------|---------------------------------------------------------------------------------------------|
| A device is not there                          | Is "GUI" switched on in the list? Does the tile belong to a room that is hidden for you?     |
| A device of another adapter is not in the list | It needs a room or a function: the button "Assign rooms" finds it                            |
| A device appears twice                         | It is there and as your alias: switch off "GUI" of the one you do not want                   |
| The tile has the wrong type                    | Check the type of the device in the list and the roles of its states                        |
| No wrench                                      | You may not configure, or the button is hidden: change it in admin                          |
| "Connection lost"                              | The page reconnects by itself. Until then it sends nothing                                  |
| No chart                                       | Is the state recorded, and is a default history chosen?                                     |

## Type of devices
This adapter is built with the help of `type-detector`. All possible devices could be found [here](https://github.com/ioBroker/ioBroker.type-detector/blob/master/DEVICES.md) 

## Video
[![Video](https://img.youtube.com/vi/0Aecm5YAk7M/0.jpg)](https://www.youtube.com/watch?v=0Aecm5YAk7M)

## Changelog
<!--
	Placeholder for the next version (at the beginning of the line):
	### **WORK IN PROGRESS**
-->
### **WORK IN PROGRESS**
* (@GermanBluefox) Device passports: type and number of the batteries are suggested by the model of the device (data of Battery Notes)
* (@GermanBluefox) Device passports: the model of the Bluetooth devices of Shelly and of Hue devices is detected
* (@GermanBluefox) Packages updated, Node.js 22.22.2 or newer is required
* (@GermanBluefox) New instances show all detected devices by themselves, existing ones stay as they are
* (@GermanBluefox) Added "Assign rooms": suggests rooms for devices without one by their names
* (@GermanBluefox) The empty start page tells how many devices were found and shows them

### 4.5.1 (2027-01-01)
* (@GermanBluefox) Added a QR code that sets up the app ioBroker Visu with the connection and the devices: button in the toolbar
* (@GermanBluefox) Updated axios to 1.23.0 (security fixes)
* (patricknitsch) Fixed: the temperature and humidity of thermostats and air conditioners were missing in the state of a room and in its settings
* (@GermanBluefox) Device list: the text filter finds devices in nested folders and opens the folders with hits
* (@GermanBluefox) Device list: the text filter is available on narrow screens too
* (@GermanBluefox) Device list: folders open and close with an animation
* (@GermanBluefox) Device list: the icons of folders are clearly visible and fold down with the opened folder
* (@GermanBluefox) Device list: the buttons to open and close all folders are no longer animated
* (@GermanBluefox) Device list: fixed devices with only a letter instead of an icon
* (@GermanBluefox) The pages load faster: all MUI icons are loaded only if a widget plugin is used
* (@GermanBluefox) Fixed the name and the icon of the installed web app (PWA)
* (@GermanBluefox) Device list: filters of hidden columns are shown and can be removed
* (@GermanBluefox) Device list: deleting and moving can be undone for 10 seconds
* (@GermanBluefox) Device list: added views by room, function and type; dragging a device to another room keeps its ID (#678)
* (@GermanBluefox) Device list: rooms, functions and the visibility in the GUI can be changed for several devices at once
* (@GermanBluefox) Device list: only the rows in view are drawn, and only those that changed, so a click no longer blocks the page in long lists
* (@GermanBluefox) Device list: after loading, the list scrolls to the device that was selected last, also if loading takes longer
* (@GermanBluefox) Added an assistant to replace a device: the aliases get the datapoints of the new one and keep their IDs
* (@GermanBluefox) Added the device diagnosis: missing sources, empty batteries, unreachable and silent devices
* (@GermanBluefox) Widgets: the tile of a room grows into its page and back
* (@GermanBluefox) Widgets: added a search over all rooms; the found tiles can be used right there
* (@GermanBluefox) Widgets: the current state of a room can be saved as a scene (adapter `scenes`), its tile is added to the room
* (@GermanBluefox) Widgets: added a mode for wall tablets: the display stays on, the page returns to the start page, and a screensaver shows the clock
* (@GermanBluefox) Widgets: the permissions of rooms are stored and no longer lost after a reload
* (@GermanBluefox) Widgets: saving the settings of a room or device keeps its name in the other languages
* (@GermanBluefox) Widgets: switches react at once; a failed command is shown
* (@GermanBluefox) Widgets: a lost connection is shown, and placeholders while loading
* (@GermanBluefox) Widgets: a battery voltage is no longer taken for a low battery level
* (@GermanBluefox) Widgets: dimmers and color lights respect read-only permission when switching
* (@GermanBluefox) Widgets: widgets of other adapters are hidden at "Read only", because they could switch anyway
* (@GermanBluefox) Widgets: read-only permission also applies to favorites, devices shown in other rooms, universal widgets and web components
* (@GermanBluefox) Widgets: the color of a light can be changed again in the ioBroker themes (long press, or the color button on large tiles), and the 1×1 tile of a dimmer dims by dragging
* (@GermanBluefox) Widgets: the color dialog opened by a long press with the finger stays open
* (@GermanBluefox) Added a guide for the widgets to the README
* (@GermanBluefox) Device list: the code was split into smaller files with own tests
* (@GermanBluefox) Widgets: the code of the page, the categories and the tiles was split into smaller files with own tests

### 4.5.0 (2026-12-26)
* (@GermanBluefox) Added `tile.html`: shows a single widget for the mobile apps
* (@GermanBluefox) The button "Delete" in the settings of a tile asks first: before, a click on it deleted the tile at once
* (@GermanBluefox) Fixed: the channel `info` was missing, which the health check of admin reported
* (@GermanBluefox) Added sensors with fallback sources: a read-only value that takes the next sensor when the preferred one fails (#782)
* (@GermanBluefox) Added device passports: battery type, purchase data, invoices and a maintenance log that stay when a device is paired again (#781)
* (@GermanBluefox) Added the device type `presence` (presence sensors, e.g. mmWave radar, and the presence of persons) with its own widget, and the symbol for present persons in the state of a room
* (@GermanBluefox) Camera widget: privacy, night vision, image, speaker and microphone, status light, recording, pan/tilt/zoom with saved positions and a button to take a picture, for the states of Matter cameras
* (@GermanBluefox) Media player widget: buttons for power, rewind and fast forward, and the genre. TV widget: rewind and fast forward also with own states
* (@GermanBluefox) Updated type-detector to 6.4.0
* (@GermanBluefox) Fixed: renaming a detected device of another adapter deleted its original datapoints. Now only the name is changed, and the dialog does not offer to delete its datapoints anymore
* (@GermanBluefox) Fixed: saving the properties of a device that is a single state overwrote the role of this state, so the device was not detected anymore

### 4.4.9 (2026-12-21)
* (@GermanBluefox) Widgets: on a phone the widgets stand two to a row, so a 2×1 widget (weather, clock, map) fills the whole width; before, phones of 430 to 600 px got three columns and a 2×1 widget only two thirds of the width
* (@GermanBluefox) Sensor widgets: big value beside the symbol in the 1×1 size of the ioBroker themes
* (@GermanBluefox) Universal widget: decimal comma, decimal places and colour levels for states of type `mixed`
* (@GermanBluefox) Universal widget: history of the state in the background
* (@GermanBluefox) Info widget: values of devices with several values are shown at once
* (@GermanBluefox) Widgets: sorted or grouped widgets can be deleted again
* (@GermanBluefox) Added the device type `modeSelect`: the tile shows the mode and lets you choose another one
* (@GermanBluefox) Slider widget: the choice of a mode opens in the ioBroker themes too
* (@GermanBluefox) Updated packages

### 4.4.8 (2026-12-13)
* (@GermanBluefox) Widgets: the web components of adapters that list them in the short form of `@iobroker/web-components` (an object with the manifest path in `manifest`, e.g. trips, flow, echarts) are offered as tiles too; up to now the backend passed only plain paths to the page
* (@GermanBluefox) Widgets: the gauge shows the history of its state in the background of the tile, if the state is recorded; the period (or off) is chosen in the settings of the gauge

### 4.4.7 (2026-12-12)
* (@GermanBluefox) Widgets: in the ioBroker themes the logo of the start page ends at the bottom with the letters of the title and keeps a little more distance to it, instead of floating centred between the date and the title
* (@GermanBluefox) Widgets: blinds in the ioBroker themes show their position as a fill of the 1×1 and 1×½ tiles, as the dimmer shows its brightness, but upright and like the blind itself: the fill comes down from the top as far as the blind is closed, a closed blind fills the whole tile; a curtain fills from both sides to the middle

[Older changelogs can be found there](CHANGELOG_OLD.md)

## Third-party notices
The Aura themes of the widgets take their look - the palette, the shadows and the tile animations - from
[Aura domu](https://github.com/krystianokris/aura-domu), published under the MIT License:

MIT License

Copyright (c) 2026 krystianokris

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

The suggested batteries of the device passports come from the library of
[Battery Notes](https://github.com/andrew-codechimp/HA-Battery-Notes), published under the MIT License:

MIT License

Copyright (c) 2023-2026 Andrew Jackson

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

The suggestion of a room by the name of a device is based on the room detection of
[ioBroker.smartvis](https://github.com/Exc3pt10n/ioBroker.smartvis), published under the MIT License:

MIT License

Copyright (c) 2026 Exc3pt10n <kontakt@jansesoft.de>

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## License
MIT License

Copyright (c) 2019-2027 bluefox <dogafox@gmail.com>

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
