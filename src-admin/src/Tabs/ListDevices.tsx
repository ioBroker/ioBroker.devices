/**
 * Copyright 2019-2026 bluefox <dogafox@gmail.com>
 *
 * MIT License
 *
 */
import React, { Component, createRef, useState, type RefObject } from 'react';
import {
    DndContext,
    DragOverlay,
    PointerSensor,
    TouchSensor,
    useSensor,
    useSensors,
    type DragEndEvent,
} from '@dnd-kit/core';

import {
    Button,
    Chip,
    Snackbar,
    Table,
    TableCell,
    TableHead,
    TableRow,
    Paper,
    Tooltip,
    Box,
    Switch,
    Checkbox,
    alpha,
} from '@mui/material';

import { HiLink } from 'react-icons/hi';

import { Undo as UndoIcon } from '@mui/icons-material';

import type { Types, ExternalPatternControl } from '@iobroker/type-detector';
import {
    Utils,
    I18n,
    Message as MessageDialog,
    Router,
    type IobTheme,
    type AdminConnection,
    type ThemeType,
    type ThemeName,
    Loader,
} from '@iobroker/gui-components';

import { copyDevice, findMainStateId, getLastPart, getParentId } from '../Components/helpers/utils';
import type { PatternControlEx, ListItem } from '../types';
import { applyListFilter, type DeviceListFilter } from '../Components/helpers/listFilter';
import { getLongest, getRows, type ListRow } from '../Components/helpers/listRows';
import RowWindow, { type RowWindowHandle, type WindowRow } from '../Components/RowWindow';
import { diagnose, getStatesToRead, getUnknownSources, type Finding } from '../Components/helpers/diagnosis';
import { restoreSources, type ChangedSource } from '../Components/helpers/replaceDevice';
import {
    changeGroups,
    getNoGroupId,
    getParents,
    getRowId,
    getTypeGroupId,
    GROUP_BY,
    groupListItems,
    isGroupId,
    moveToGroup,
    setAllExpanded,
    undoMove,
    type Group,
    type GroupBy,
} from '../Components/helpers/listGroups';
import {
    getCheck,
    getDevicesBelow,
    getMemberChanges,
    getRange,
    getShownDevices,
    setShownInGui,
    toggleDevices,
    type Check,
} from '../Components/helpers/listSelection';
import { animateRows, canAnimateRows } from '../Components/helpers/rowAnimation';
import { collectRemoved, removeCopy, restoreRemoved } from '../Components/helpers/undo';
import SmartDetector, { removeDuplicateStateIds, removeForeignAliasStates } from '../Devices/SmartDetector';
import DialogEdit from '../Dialogs/DialogEditDevice';
import DialogNew from '../Dialogs/DialogNewDevice';
import DialogEditEnums from '../Dialogs/DialogEditEnums';
import DialogSelectionEnums from '../Dialogs/DialogSelectionEnums';
import DialogDeleteFolder from '../Dialogs/DialogDeleteFolder';
import DialogEditFolder from '../Dialogs/DialogEditFolder';
import DragWrapper, { type DragData } from '../Components/DragWrapper';
import TypeIcon from '../Components/TypeIcon';
import { GROUP_ICON_STYLE } from '../Components/FolderIcon';
import DropWrapper from '../Components/DropWrapper';
import ListToolbar, { type SplitScreen } from '../Components/ListToolbar';
import { EnumFilter, TypeFilter } from '../Components/ListHeaderFilters';
import { DeviceButtons, EnumButton, EnumNames, FolderButtons, RowName, TypeName } from '../Components/ListRowCells';
import DialogImporter from '../Dialogs/DialogImporter';
import DialogDiagnosis from '../Dialogs/DialogDiagnosis';
import DialogFallbackSensors from '../Dialogs/DialogFallbackSensors';
import DialogReplaceDevice from '../Dialogs/DialogReplaceDevice';
import DialogPassports from '../Dialogs/DialogPassports';
import DialogVisuApp from '../Dialogs/DialogVisuApp';
import DialogRooms from '../Dialogs/DialogRooms';
import { undoRooms } from '../Components/helpers/roomSuggestions';
import { getAliasSources, getNewDevices, isDeviceShown } from '../../../src/lib/deviceVisibility';
import { type DialogEditPropertiesState } from '../Dialogs/DialogEditProperties';
import WidgetsManager from '../Components/WidgetsManager';
import { describeDevice, getListItems } from '../Components/helpers/listItems';
import { repairAliases } from '../Components/helpers/aliasRepairs';
import { saveMapping, type DeviceMapping } from '../Components/helpers/deviceMapping';
import {
    createDeviceObjects,
    deleteDeviceObjects,
    discardCreatedDevice,
    isPathFree,
    removePartialCopy,
    saveProperties,
    setEnumsOfDevice,
    type CreatedDevice,
    type EnumAccess,
    type NewDevice,
} from '../Components/helpers/deviceObjects';
import {
    CHECKBOX_WIDTH,
    COL_FUNC,
    COL_ROOM,
    COL_STATES,
    COL_TYPE,
    colorLinkedDevices,
    colorNativeDevices,
    styles,
    WIDTHS,
} from './listDevicesStyles';

// Number of devices detected per chunk in updateListItems() before yielding to the browser,
// so detecting many devices does not block the main thread (UI freeze, esp. in Safari).
const DETECT_CHUNK = 10;

/** So many of the longest texts of a column are measured, see `renderColumnWidths` */
const WIDTH_SAMPLES = 6;
/** The same for the rooms and functions: more than there usually are */
const WIDTH_SAMPLES_ENUM = 100;
/** How long a deletion or a move can be taken back, in ms */
const UNDO_TIMEOUT = 10_000;

/** The diagnosis reads many states, so it runs in the background a while after a change and not after every one, in ms */
const DIAGNOSIS_DELAY = 3_000;
const DIAGNOSIS_INTERVAL = 60_000;
const DAY = 86_400_000;
const DEFAULT_SILENT_DAYS = 3;

const ALIAS = 'alias.';
const LINKEDDEVICES = 'linkeddevices.';

interface ListDevicesProps {
    adapterName: string;
    instance: number;
    socket: AdminConnection;
    themeName: ThemeName;
    theme: IobTheme;
    themeType: ThemeType;
    prefix?: string;
}

interface ListDevicesState {
    editId: string | null;
    copyId: string;
    // deleteIndex: null,
    deleteId: string;
    editEnum: { values: string[]; enums: string[]; index: number } | null;
    listItems: ListItem[];
    groupBy: GroupBy;
    /** The lines of the list by room, function or type; empty in the view by folder, which shows `listItems` */
    groupItems: ListItem[];
    expandedIDs: string[] | null;
    /** Folders the user opened or closed during a text search, see `isExpanded` */
    searchExpanded: Record<string, boolean>;
    /** Closed folders whose rows are still sliding out */
    closingIDs: string[];
    /** Rows that slide into the view or out of it, so they are drawn although they are not in it */
    slidingRows: string[];

    windowWidth: number;
    /** The filter field takes the place of the buttons in a narrow toolbar */
    narrowFilterOpen: boolean;
    showAddDialog: string;
    showConfirmation: string;
    changed: string[];
    devices: PatternControlEx[];
    message: string;
    loading: boolean;
    browse: boolean;
    expanded: string[];
    lastChanged: string;
    linkeddevices: `linkeddevices.${number}` | '';
    filter: DeviceListFilter;
    selected: string;
    /** The devices to be changed at once; `null` if none are being chosen. The filter does not take them away */
    checkedIDs: string[] | null;
    /** The dialog for the rooms or functions of the chosen devices */
    editChecked: 'rooms' | 'functions' | null;
    /** The chosen devices are being changed */
    changingChecked: boolean;
    iotInstance: string;
    iotNoCommon: boolean;
    showImporterDialog: ListItem | null;
    showFallbackSensors: boolean;
    /** The device passports: all of them or those of a device */
    showPassports: { device?: { id: string; name: string } } | null;
    showVisuApp: boolean;
    showRooms: boolean;
    showDiagnosis: boolean;
    /** Devices that need attention; `null` until they were looked for */
    findings: Finding[] | null;
    /** Keys of the findings the user has hidden */
    hiddenFindings: string[];
    /** Sensors without a value for more than so many days are a finding */
    silentDays: number;
    /** The device whose aliases get the datapoints of another one */
    replaceDevice: string | null;
    showEditFolder?: ioBroker.Object;
    /** What was just deleted, moved or replaced, as long as it can be taken back */
    undo: UndoAction | null;
    newFolder: boolean;
    onlyAliases: boolean;
    updating: string[];

    deleteFolderAndDevice: null | { id: string; device?: false } | { index: number; device: true };
    /** 'off' = device list only, 'split' = both panels, 'gui' = widget preview only */
    splitScreen: SplitScreen;
    splitLeftWidth: number | null;
    splitDragging: boolean;
}

interface UndoAction {
    /** Stays false while the message fades out */
    open: boolean;
    /** Tells one action from the next, so each of them gets its full time */
    time: number;
    /** What happened */
    text: string;
    /** Takes it back; returns the IDs for which that did not work */
    restore: () => Promise<string[]>;
}

type ExpansionState = Pick<ListDevicesState, 'expandedIDs' | 'searchExpanded'>;

/** A row of the table */
type TableListRow = WindowRow & ListRow;

/** What a row looks like depends on nothing else, see `renderRow` */
interface DrawnRow {
    deps: unknown[];
    element: React.JSX.Element;
}

const isTouchDevice = (): boolean => {
    return (
        'ontouchstart' in window ||
        navigator.maxTouchPoints > 0 ||
        // @ts-expect-error - legacy property
        navigator.msMaxTouchPoints > 0
    );
};

function DndWrapper(props: {
    children: React.ReactNode;
    onDragEnd: (event: DragEndEvent) => void;
    renderOverlay?: (data: Record<string, unknown>) => React.ReactNode;
}): React.JSX.Element {
    const [activeData, setActiveData] = useState<Record<string, unknown> | null>(null);
    const sensors = useSensors(
        useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
        useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } }),
    );

    return (
        <DndContext
            sensors={sensors}
            onDragStart={event => setActiveData((event.active.data.current as Record<string, unknown>) || null)}
            onDragEnd={event => {
                setActiveData(null);
                props.onDragEnd(event);
            }}
            onDragCancel={() => setActiveData(null)}
        >
            {props.children}
            <DragOverlay dropAnimation={null}>
                {activeData && props.renderOverlay ? props.renderOverlay(activeData) : null}
            </DragOverlay>
        </DndContext>
    );
}

export default class ListDevices extends Component<ListDevicesProps, ListDevicesState> {
    private readonly inputRef: RefObject<HTMLInputElement | null>;

    private readonly splitContainerRef: RefObject<HTMLDivElement | null>;
    private readonly tableBodyRef: RefObject<HTMLTableSectionElement | null>;
    private readonly rowWindowRef: RefObject<RowWindowHandle | null>;
    /** The rows as they were drawn last, with the items they were drawn for */
    private drawnRows: { items: ListItem[]; rows: Map<string, DrawnRow> } = { items: [], rows: new Map() };
    /** The same for the row that keeps the columns in their width, see `renderColumnWidths` */
    private columnWidths: DrawnRow | null = null;
    /** Index of the device of a row in `state.devices` */
    private deviceIndexes: { devices: PatternControlEx[]; indexes: Map<string, number> } = {
        devices: [],
        indexes: new Map(),
    };
    private cancelRowAnimation: (() => void) | null = null;
    private readonly customKey = `${this.props.adapterName}.${this.props.instance}`;

    private updateTimeout: ReturnType<typeof setTimeout> | null = null;
    private resizeTimer: ReturnType<typeof setTimeout> | null = null;
    private deleteTimeout: ReturnType<typeof setTimeout> | null = null;
    private filterTimer: ReturnType<typeof setTimeout> | null = null;

    private enumIDs: string[] = [];

    private objects: Record<string, ioBroker.Object>;

    private instances: ioBroker.AdapterObject[];

    private enumObj: Record<string, ioBroker.EnumObject>;

    /** The states behind the aliases in the list */
    private aliasSources: ReadonlySet<string> = new Set();

    private prefix: string = 'alias.0';

    private detectGeneration = 0;

    private filter: string;

    private editCreatedId: string | null = null;

    /** Set while a just-created device waits for its first save; see `CreatedDevice`. */
    private createdDevice: CreatedDevice | null = null;

    /**
     * The device the list is about to open by itself after `createDevice` — the only opening that
     * keeps `createdDevice` armed. Set right before the navigation and consumed by `onHashChange`.
     */
    private autoOpenId: string | null = null;

    private readonly patterns: {
        [type: string]: ExternalPatternControl;
    };

    private funcEnums: string[] | null = null;

    private roomsEnums: string[] | null = null;

    private readonly detector: SmartDetector;

    private isTouchDevice: boolean = isTouchDevice();

    /** The aliases of older versions were corrected in this session, see `repairAliases` */
    private aliasesRepaired = false;

    constructor(props: ListDevicesProps) {
        super(props);

        const location = Router.getLocation();

        const expandedStr = window.localStorage.getItem('Devices.expanded') || '[]';
        let expanded: string[];
        try {
            expanded = JSON.parse(expandedStr);
        } catch {
            expanded = [];
        }

        const expandedIDsStr = window.localStorage ? window.localStorage.getItem('IDs.expanded') : '';
        let expandedIDs: string[] | null;
        try {
            expandedIDs = expandedIDsStr ? JSON.parse(expandedIDsStr) || null : null;
        } catch {
            expandedIDs = null;
        }

        const selected = window.localStorage.getItem('Devices.selected') || '';
        if (expandedIDs && selected) {
            // be sure that the selected element is visible
            const parts = selected.split('.');
            let id = `${parts[0]}.${parts[1]}`;
            for (let i = 2; i < parts.length; i++) {
                id += `.${parts[i]}`;
                if (!expandedIDs.includes(id)) {
                    expandedIDs.push(id);
                }
            }
            expandedIDs.sort();
        }

        this.state = {
            editId: location.dialog === 'edit' ? location.id : null,
            copyId: '',
            // deleteIndex: null,
            deleteId: '',
            editEnum: null,
            checkedIDs: null,
            editChecked: null,
            changingChecked: false,
            listItems: [],
            groupBy: GROUP_BY.find(item => item === window.localStorage.getItem('Devices.groupBy')) || 'folder',
            groupItems: [],
            expandedIDs,
            searchExpanded: {},
            closingIDs: [],
            slidingRows: [],

            windowWidth: window.innerWidth,
            // A saved filter must be seen, otherwise devices seem to be missing
            narrowFilterOpen: !!window.localStorage.getItem('Devices.filter.text'),
            showAddDialog: '',
            showConfirmation: '',
            changed: [],
            devices: [],
            message: '',
            loading: true,
            browse: false,
            expanded,
            lastChanged: '',
            linkeddevices: '',
            filter: {
                func: window.localStorage.getItem('Devices.filter.func') || '',
                room: window.localStorage.getItem('Devices.filter.room') || '',
                type: (window.localStorage.getItem('Devices.filter.type') as Types | '_') || '',
                text: window.localStorage.getItem('Devices.filter.text') || '',
                // Info devices are shown by default — hiding them silently swallowed deliberately
                // created aliases whose channel role is "info".
                noInfo: window.localStorage.getItem('Devices.filter.noInfo') === 'true',
            },
            selected,
            iotInstance: '',
            iotNoCommon: false,
            showImporterDialog: null,
            showFallbackSensors: false,
            showPassports: null,
            showVisuApp: false,
            showRooms: false,
            showDiagnosis: false,
            replaceDevice: null,
            findings: null,
            hiddenFindings: ListDevices.readHiddenFindings(),
            silentDays: Number(window.localStorage.getItem('Devices.diagnosis.silentDays')) || DEFAULT_SILENT_DAYS,
            newFolder: false,
            onlyAliases: false,
            updating: [],
            deleteFolderAndDevice: null,
            undo: null,
            splitScreen:
                (window.localStorage.getItem('Devices.splitScreen') as 'off' | 'split' | 'gui') ||
                (window.localStorage.getItem('Devices.splitScreen') === 'true' ? 'split' : 'off'),
            splitLeftWidth: parseFloat(window.localStorage.getItem('Devices.splitLeftWidth') || '0') || null,
            splitDragging: false,
        };

        this.inputRef = createRef();
        this.splitContainerRef = createRef();
        this.tableBodyRef = createRef();
        this.rowWindowRef = createRef();

        this.objects = {};
        this.instances = [];
        this.enumObj = {};

        this.filter = this.state.filter.text;

        this.detector = new SmartDetector();
        this.patterns = SmartDetector.getPatterns();

        // read if linkeddevices installed
        void this.props.socket
            .getAdapterInstances('linkeddevices')
            .catch(() => [] as ioBroker.InstanceObject[])
            .then(linkedDevices => {
                // read if iot installed
                void this.props.socket
                    .getAdapterInstances('iot')
                    .catch(() => [] as ioBroker.InstanceObject[])
                    .then(iot => {
                        const newState: Partial<ListDevicesState> = {};
                        let changed = false;
                        let linkedDeviceInstance = linkedDevices.find(it => it?._id && it?.common?.enabled);
                        linkedDeviceInstance ||= linkedDevices.find(it => it?._id);
                        // always take the first one
                        if (linkedDeviceInstance?._id) {
                            newState.linkeddevices =
                                (linkedDeviceInstance._id.replace(
                                    'system.adapter.',
                                    '',
                                ) as `linkeddevices.${number}`) || '';
                            changed = true;
                        }

                        // take first enabled
                        let iotInstance = iot.find(it => it?._id && it?.common?.enabled);
                        iotInstance ||= iot.find(it => it?._id);

                        // Read iot instance
                        if (iotInstance?._id) {
                            newState.iotNoCommon = iotInstance.native?.noCommon;
                            newState.iotInstance = iotInstance._id.replace('system.adapter.', '') || '';
                            changed = true;
                        }
                        if (changed) {
                            this.setState(newState as ListDevicesState);
                        }
                    });

                void this.detectDevices();
            });
    }

    /** For everything that writes devices, see `deviceObjects.ts` */
    private get access(): EnumAccess {
        return { socket: this.props.socket, objects: this.objects, enumIDs: this.enumIDs };
    }

    setStateAsync(newState: Partial<ListDevicesState>): Promise<void> {
        return new Promise<void>(resolve => this.setState(newState as ListDevicesState, () => resolve()));
    }

    componentDidMount(): void {
        window.addEventListener('resize', this.onResize, false);
        void this.props.socket.subscribeObject('*', this.onObjectChanged);
        window.addEventListener('hashchange', this.onHashChange, false);
        window.addEventListener('keydown', this.onKeyDown, false);
        // Leftover from when folder deletion could be suppressed for 5 minutes — it is always
        // confirmed now, so the timestamp is never read again.
        window.localStorage.removeItem('DeleteFolderTime');
    }

    componentWillUnmount(): void {
        window.removeEventListener('resize', this.onResize, false);
        window.removeEventListener('hashchange', this.onHashChange, false);
        window.removeEventListener('keydown', this.onKeyDown, false);
        window.removeEventListener('mousemove', this.onSplitDividerMouseMove);
        window.removeEventListener('mouseup', this.onSplitDividerMouseUp);
        void this.props.socket.unsubscribeObject('*', this.onObjectChanged);
        if (this.updateTimeout) {
            clearTimeout(this.updateTimeout);
            this.updateTimeout = null;
        }
        if (this.resizeTimer) {
            clearTimeout(this.resizeTimer);
            this.resizeTimer = null;
        }
        if (this.deleteTimeout) {
            clearTimeout(this.deleteTimeout);
            this.deleteTimeout = null;
        }
        if (this.filterTimer) {
            clearTimeout(this.filterTimer);
            this.filterTimer = null;
        }
        if (this.diagnosisTimer) {
            clearTimeout(this.diagnosisTimer);
            this.diagnosisTimer = null;
        }
        this.cancelRowAnimation?.();
        this.cancelRowAnimation = null;
    }

    private static readHiddenFindings(): string[] {
        try {
            const keys: unknown = JSON.parse(window.localStorage.getItem('Devices.diagnosis.hidden') || '[]');
            return Array.isArray(keys) ? keys.map(String) : [];
        } catch {
            return [];
        }
    }

    private diagnosisTimer: ReturnType<typeof setTimeout> | null = null;
    private lastDiagnosis = 0;

    /** Keep the number at the button of the diagnosis up to date */
    private scheduleDiagnosis(): void {
        this.diagnosisTimer ||= setTimeout(
            () => {
                this.diagnosisTimer = null;
                this.runDiagnosis().catch(e => console.warn(`Cannot check the devices: ${e}`));
            },
            // Soon if the user looks at it, e.g. after repairing a device
            this.state.showDiagnosis
                ? DIAGNOSIS_DELAY
                : Math.max(DIAGNOSIS_DELAY, this.lastDiagnosis + DIAGNOSIS_INTERVAL - Date.now()),
        );
    }

    /** Look for devices that need attention. Nothing is changed */
    private runDiagnosis = async (): Promise<void> => {
        this.lastDiagnosis = Date.now();
        const { devices } = this.state;
        const { objects } = this;
        const { socket } = this.props;
        const unknown = getUnknownSources(objects);
        const stateIds = getStatesToRead(devices, objects);
        const [sources, states] = await Promise.all([
            unknown.length ? socket.getObjectsById(unknown) : {},
            stateIds.length ? socket.getStates(stateIds) : {},
        ]);
        const findings = diagnose({
            objects,
            devices,
            states: states || {},
            missingSources: unknown.filter(id => !(sources as Record<string, ioBroker.Object> | undefined)?.[id]),
            now: Date.now(),
            silentAfter: this.state.silentDays * DAY,
        });
        await new Promise<void>(resolve => this.setState({ findings }, resolve));
    };

    /** Show a device in the list, whatever is filtered or closed */
    private showDevice(id: string): void {
        // What is not detected as a device is only in the folders
        const inFolders = !this.shownItems.some(item => item.id === id);
        const items = inFolders ? this.state.listItems : this.shownItems;
        const find = (itemId: string | null): ListItem | undefined => items.find(item => item.id === itemId);
        // The states of an alias may lie in a folder that is not a device
        let item = find(id);
        for (let parentId = getParentId(id); !item && parentId; parentId = getParentId(parentId)) {
            item = find(parentId);
        }
        if (!item) {
            return;
        }
        if (inFolders) {
            this.setGroupBy('folder');
        }

        const { func, room, type, text, noInfo } = this.state.filter;
        if (func || room || type || text || (noInfo && !item.visible)) {
            if (this.filterTimer) {
                clearTimeout(this.filterTimer);
                this.filterTimer = null;
            }
            this.filter = '';
            if (this.inputRef.current) {
                this.inputRef.current.value = '';
            }
            this.changeFilter('_', '_', '_', '', item.visible ? noInfo : false);
        }
        if (this.state.splitScreen === 'gui') {
            window.localStorage.setItem('Devices.splitScreen', 'split');
            this.setState({ splitScreen: 'split' });
        }

        const itemId = item.id;
        const parentId = item.parent;
        // After the filter is really gone
        this.setState({ showDiagnosis: false }, () => {
            const expanded = new Set(this.state.expandedIDs || []);
            for (let parent = find(parentId); parent; parent = find(parent.parent)) {
                expanded.add(parent.id);
            }
            const expandedIDs = [...expanded].sort();
            this.changeExpansion({ expandedIDs });
            ListDevices.saveExpanded(expandedIDs);
            this.onSelect(itemId);
            // The folders have to be open first
            setTimeout(() => {
                this.scrollToItem(itemId, canAnimateRows());
            }, 400);
        });
    }

    /** The alias states of a device, also if it is broken and not detected as one */
    private getAliasStates(id: string): string[] {
        const device = this.state.devices.find(({ channelId }) => channelId === id);
        const ids = Object.keys(this.objects).filter(item => item.startsWith(`${id}.`));
        return [...new Set([...ids, ...(device?.states || []).map(state => state.id)])].filter(
            item => item?.startsWith(ALIAS) && this.objects[item]?.type === 'state',
        );
    }

    private onReplaced = (name: string, changed: ChangedSource[], error: string): void => {
        this.setState({ replaceDevice: null });
        if (error) {
            this.setState({ message: error });
        }
        if (changed.length) {
            this.offerUndo(I18n.t('replace_done', name), () => restoreSources(this.props.socket, changed));
        }
    };

    private renderReplaceDevice(): React.JSX.Element | null {
        const { replaceDevice } = this.state;
        return replaceDevice ? (
            <DialogReplaceDevice
                key={replaceDevice}
                socket={this.props.socket}
                theme={this.props.theme}
                instance={`${this.props.adapterName}.${this.props.instance}`}
                objects={this.objects}
                stateIds={this.getAliasStates(replaceDevice)}
                onDone={this.onReplaced}
                onClose={() => this.setState({ replaceDevice: null })}
            />
        ) : null;
    }

    private renderDiagnosis(): React.JSX.Element | null {
        if (!this.state.showDiagnosis) {
            return null;
        }
        const getDevice = (id: string): PatternControlEx | undefined =>
            this.state.devices.find(device => device.channelId === id);
        return (
            <DialogDiagnosis
                socket={this.props.socket}
                instance={`${this.props.adapterName}.${this.props.instance}`}
                findings={this.state.findings}
                hidden={this.state.hiddenFindings}
                onHiddenChange={hiddenFindings => {
                    window.localStorage.setItem('Devices.diagnosis.hidden', JSON.stringify(hiddenFindings));
                    this.setState({ hiddenFindings });
                }}
                silentDays={this.state.silentDays}
                onSilentDaysChange={silentDays => {
                    window.localStorage.setItem('Devices.diagnosis.silentDays', String(silentDays));
                    this.setState({ silentDays }, () => void this.runDiagnosis().catch(e => console.warn(String(e))));
                }}
                onCheck={this.runDiagnosis}
                getName={id =>
                    this.objects[id] ? Utils.getObjectName(this.objects, id, I18n.getLanguage()) : getLastPart(id)
                }
                getPlace={id =>
                    (getDevice(id)?.rooms || [])
                        .map(room => Utils.getObjectName(this.objects, room, I18n.getLanguage()))
                        .join(', ')
                }
                onShow={id => this.showDevice(id)}
                canEdit={id => !!getDevice(id)}
                onEdit={id => this.onEdit(id)}
                onReplace={replaceDevice => this.setState({ replaceDevice })}
                onPassport={id =>
                    this.setState({
                        showPassports: {
                            device: { id, name: Utils.getObjectName(this.objects, id, I18n.getLanguage()) },
                        },
                    })
                }
                passportOpen={!!this.state.showPassports}
                onClose={() => this.setState({ showDiagnosis: false })}
            />
        );
    }

    /** Effective width used for column visibility — accounts for split screen */
    private get tableWidth(): number {
        if (this.state.splitScreen === 'split') {
            return this.state.splitLeftWidth || Math.floor(this.state.windowWidth / 2);
        }
        return this.state.windowWidth;
    }

    onHashChange = (): void => {
        const location = Router.getLocation();
        if (location.dialog === 'edit' && location.id && location.id !== this.state.editId) {
            if (location.id !== this.autoOpenId) {
                // Any opening other than the automatic one after `createDevice` — another device,
                // or the fresh one reached later through the URL — ends the creation the same way
                // `onEdit` does: from here on Cancel discards edits, never the device.
                this.createdDevice = null;
            }
            this.autoOpenId = null;
            this.setState({ editId: location.id });
        }
    };

    onSelect(selected: string): void {
        this.setState({ selected });
        window.localStorage.setItem('Devices.selected', selected);
    }

    private onKeyDown = (event: KeyboardEvent): void => {
        // The dialogs and menus keep this key for themselves
        if (event.key === 'Escape' && this.state.checkedIDs) {
            this.endSelection();
        }
    };

    private endSelection = (): void => {
        this.lastCheckedRow = null;
        this.setState({ checkedIDs: null });
    };

    /** Start of the range that a click with the shift key chooses */
    private lastCheckedRow: string | null = null;

    /** A click on a line: selects it, or chooses the device if several ones are to be changed */
    private onRowClick(event: React.MouseEvent, item: ListItem, isDevice: boolean): void {
        const choose = !!this.state.checkedIDs || event.ctrlKey || event.metaKey || event.shiftKey;
        if (!choose || (!isDevice && !this.state.checkedIDs)) {
            this.onSelect(item.id);
        } else if (isDevice && !(event.target as Element).closest('button, input')) {
            this.checkDevice(item, event.shiftKey);
        }
    }

    /** Choose a device or leave it out again; with `range` all devices from the last one to this one */
    private checkDevice(item: ListItem, range: boolean): void {
        const { checkedIDs, groupBy } = this.state;
        const rowId = getRowId(item);
        if (range) {
            const rows = new Map(this.shownItems.map(it => [getRowId(it), it.id]));
            const indexes = this.getDeviceIndexes();
            // Only the lines of the opened folders, and in the order the user sees
            const shown = this.getTableRows().map(row => row.id);
            // The first click with shift starts at the line that is selected
            const from = this.lastCheckedRow ?? (groupBy === 'folder' ? this.state.selected : null);
            const ids = getRange(shown, from, rowId)
                .map(row => rows.get(row))
                .filter((id): id is string => !!id && indexes.has(id));
            this.setState({ checkedIDs: [...new Set([...(checkedIDs || []), ...ids])] });
        } else {
            this.setState({ checkedIDs: toggleDevices(checkedIDs || [], [item.id]) });
        }
        this.lastCheckedRow = rowId;
    }

    /** The chosen devices that still exist */
    private getCheckedDevices(): PatternControlEx[] {
        const ids = new Set(this.state.checkedIDs);
        return this.state.devices.filter(({ channelId }) => ids.delete(channelId));
    }

    /** Whether the GUI shows a device. The backend decides in the same way */
    private isInGui(id: string): boolean {
        const device = this.state.devices[this.getDeviceIndexes().get(id) ?? -1];
        return (
            !!device &&
            isDeviceShown(
                { id, type: device.type, mainStateId: findMainStateId(device) },
                this.objects[id]?.common?.custom?.[this.customKey],
                getNewDevices(this.objects[`${this.customKey}.config`]),
                this.aliasSources,
            )
        );
    }

    /** Change the chosen devices and offer to take it back */
    private async changeChecked(change: () => Promise<UndoAction['restore'] | null>): Promise<void> {
        this.setState({ changingChecked: true });
        try {
            const count = this.getCheckedDevices().length;
            const restore = await change();
            if (restore) {
                this.offerUndo(I18n.t('select_done', count), restore);
            }
        } catch (e: unknown) {
            this.setState({ message: I18n.t('Cannot save: %s', (e as Error)?.message || String(e)) });
        }
        this.setState({ changingChecked: false });
    }

    private showCheckedInGui(enabled: boolean): Promise<void> {
        const { socket } = this.props;
        const wanted = this.getCheckedDevices()
            .filter(({ channelId }) => this.isInGui(channelId) !== enabled)
            .map(({ channelId }) => ({ id: channelId, enabled }));
        return this.changeChecked(async () => {
            const { changes, failed } = await setShownInGui(socket, this.customKey, wanted);
            if (failed.length) {
                this.setState({ message: I18n.t('Cannot save: %s', failed.join(', ')) });
            }
            return changes.length ? async () => (await setShownInGui(socket, this.customKey, changes)).failed : null;
        });
    }

    private renderSelectionEnums(): React.JSX.Element | null {
        const { editChecked } = this.state;
        if (!editChecked) {
            return null;
        }
        const prefix = editChecked === 'rooms' ? 'enum.rooms.' : 'enum.functions.';
        const devices = this.getCheckedDevices().map(device => ({
            id: device.channelId,
            name: Utils.getObjectName(this.objects, device.channelId, I18n.getLanguage()),
            mainStateId: findMainStateId(device),
            groups: device[editChecked],
        }));
        const { socket } = this.props;
        return (
            <DialogSelectionEnums
                title={I18n.t(editChecked === 'rooms' ? 'Rooms' : 'Functions')}
                objects={this.objects}
                enumIDs={this.enumIDs.filter(id => id.startsWith(prefix) && this.objects[id])}
                devices={devices}
                needsGroup={id =>
                    !id.startsWith(ALIAS) &&
                    !id.startsWith(LINKEDDEVICES) &&
                    !this.state.devices.find(({ channelId }) => channelId === id)?.[
                        editChecked === 'rooms' ? 'functions' : 'rooms'
                    ].length
                }
                onClose={wanted => {
                    this.setState({ editChecked: null });
                    const changes = wanted ? getMemberChanges(devices, wanted) : [];
                    if (changes.length) {
                        void this.changeChecked(async () => {
                            const done = await changeGroups(socket, changes);
                            return () => undoMove(socket, done);
                        });
                    }
                }}
            />
        );
    }

    onToggleGuiEnabled = async (channelId: string): Promise<void> => {
        const obj = await this.props.socket.getObject(channelId);
        if (!obj) {
            return;
        }
        obj.common ||= {} as ioBroker.StateCommon;
        obj.common.custom ||= {};
        obj.common.custom[this.customKey] ||= {};
        obj.common.custom[this.customKey].enabled = !this.isInGui(channelId);
        await this.props.socket.setObject(channelId, obj);
        // Update local cache so the UI re-renders immediately
        this.objects[channelId] = obj;
        this.forceUpdate();
    };

    /** The selected device or folder. A room or function is neither: then it is as if nothing was selected */
    private getSelected(): string {
        return isGroupId(this.state.selected) ? '' : this.state.selected;
    }

    disabledButtons(): boolean {
        const selected = this.getSelected();
        return (
            selected.startsWith('alias.0.automatically_detected') ||
            selected.startsWith('alias.0.linked_devices') ||
            (!!selected && !selected.startsWith('alias.0'))
        );
    }

    /** The lines of the current view */
    private get shownItems(): ListItem[] {
        return this.state.groupBy === 'folder' ? this.state.listItems : this.state.groupItems;
    }

    /** The rows of the table, also those that are not drawn because they are not in view */
    private getTableRows(state: ExpansionState = this.state, closingIDs: string[] = []): TableListRow[] {
        const indexes = this.getDeviceIndexes();
        return getRows(this.shownItems, item => this.isExpanded(item, state), closingIDs).map(row => ({
            ...row,
            id: getRowId(row.item),
            kind: indexes.has(row.item.id) ? 'device' : 'folder',
            slideIn: !!row.item.parent,
        }));
    }

    private getDeviceIndexes(): Map<string, number> {
        const { devices } = this.state;
        if (this.deviceIndexes.devices !== devices) {
            const indexes = new Map<string, number>();
            devices.forEach(({ channelId }, i) => !indexes.has(channelId) && indexes.set(channelId, i));
            this.deviceIndexes = { devices, indexes };
        }
        return this.deviceIndexes.indexes;
    }

    /** Bring the first row of a device or folder to the middle of the view, or only if it is not in view yet */
    private scrollToItem(id: string, smooth: boolean, onlyIfHidden?: boolean): void {
        const row = this.getTableRows().find(({ item }) => item.id === id);
        if (row && !(onlyIfHidden && this.rowWindowRef.current?.getRowsInView().includes(row.id))) {
            this.rowWindowRef.current?.scrollToRow(row.id, smooth);
        }
    }

    private getGroupItems(listItems: ListItem[], devices: PatternControlEx[], groupBy: GroupBy): ListItem[] {
        if (groupBy === 'folder') {
            return [];
        }
        let groups: Group[];
        if (groupBy === 'type') {
            groups = [...new Set(devices.map(device => device.type))].map(type => ({
                id: getTypeGroupId(type),
                title: I18n.t(`type-${type}`),
                icon: (
                    <TypeIcon
                        type={type}
                        style={GROUP_ICON_STYLE}
                    />
                ),
            }));
        } else {
            const prefix = groupBy === 'room' ? 'enum.rooms.' : 'enum.functions.';
            groups = this.enumIDs
                .filter(id => id.startsWith(prefix) && this.objects[id])
                .map(id => ({
                    id,
                    title: Utils.getObjectName(this.objects, id, I18n.getLanguage()),
                    icon: Utils.getObjectIcon(id, this.objects[id]),
                    color: this.objects[id].common?.color,
                    members: this.objects[id].common?.members,
                }));
        }
        return groupListItems(
            listItems,
            devices,
            groupBy,
            groups,
            I18n.t(groupBy === 'room' ? 'view_noRoom' : 'view_noFunc'),
        );
    }

    private setGroupBy = (groupBy: GroupBy): void => {
        const { listItems, devices, filter } = this.state;
        window.localStorage.setItem('Devices.groupBy', groupBy);
        const groupItems = this.getGroupItems(listItems, devices, groupBy);
        applyListFilter(groupItems, devices, filter);
        // The rows of the other view must not go on moving
        this.cancelRowAnimation?.();
        this.cancelRowAnimation = null;
        this.setState({ groupBy, groupItems, closingIDs: [], slidingRows: [], searchExpanded: {} });
    };

    onObjectChanged = (id: string, obj: ioBroker.Object | null | undefined): void => {
        if (this.state.loading) {
            return;
        }

        if (!obj) {
            if (this.objects[id]) {
                delete this.objects[id];
            }
        } else {
            this.objects[id] = obj;
        }
        // A new member may bring a device into the list, and a new room has to be offered
        if (id.startsWith('enum.')) {
            if (obj?.type === 'enum') {
                this.enumObj[id] = obj;
            } else {
                delete this.enumObj[id];
            }
            this.enumIDs = Object.keys(this.enumObj).sort();
        }

        if (this.updateTimeout) {
            clearTimeout(this.updateTimeout);
        }
        this.updateTimeout = setTimeout(async () => {
            this.updateTimeout = null;
            await this.updateListItems();
        }, 400);
    };

    onResize = (): void => {
        if (this.resizeTimer) {
            clearTimeout(this.resizeTimer);
        }
        this.resizeTimer = setTimeout(() => {
            this.resizeTimer = null;
            this.setState({ windowWidth: window.innerWidth });
        }, 300);
    };

    private static readonly MIN_SPLIT_LEFT_WIDTH = 500;
    private static readonly MIN_SPLIT_RIGHT_WIDTH = 300;

    onSplitDividerMouseDown = (e: React.MouseEvent): void => {
        e.preventDefault();
        this.setState({ splitDragging: true });
        window.addEventListener('mousemove', this.onSplitDividerMouseMove);
        window.addEventListener('mouseup', this.onSplitDividerMouseUp);
    };

    onSplitDividerMouseMove = (e: MouseEvent): void => {
        const container = this.splitContainerRef.current;
        if (!container) {
            return;
        }
        const rect = container.getBoundingClientRect();
        const totalWidth = rect.width;
        let leftWidth = e.clientX - rect.left;

        // enforce min widths (subtract 6 for divider)
        if (leftWidth < ListDevices.MIN_SPLIT_LEFT_WIDTH) {
            leftWidth = ListDevices.MIN_SPLIT_LEFT_WIDTH;
        }
        if (totalWidth - leftWidth - 6 < ListDevices.MIN_SPLIT_RIGHT_WIDTH) {
            leftWidth = totalWidth - ListDevices.MIN_SPLIT_RIGHT_WIDTH - 6;
        }

        this.setState({ splitLeftWidth: leftWidth });
        window.localStorage.setItem('Devices.splitLeftWidth', leftWidth.toString());
    };

    onSplitDividerMouseUp = (): void => {
        this.setState({ splitDragging: false });
        window.removeEventListener('mousemove', this.onSplitDividerMouseMove);
        window.removeEventListener('mouseup', this.onSplitDividerMouseUp);
    };

    updateListItems = async (): Promise<void> => {
        const wanted = new Set<string>();

        this.enumIDs.forEach(en => {
            const e = this.enumObj[en];
            e?.common?.members?.forEach(id => wanted.add(id));
        });

        // List all devices in aliases
        const keys = Object.keys(this.objects).sort();

        const END = `${LINKEDDEVICES}\u9999`;
        for (let i = 0; i < keys.length; i++) {
            if (keys[i] < ALIAS) {
                // go to the next
            } else if (keys[i] > END) {
                break;
            } else if (
                (keys[i].startsWith(ALIAS) || keys[i].startsWith(LINKEDDEVICES)) &&
                this.objects[keys[i]] &&
                !wanted.has(keys[i])
            ) {
                if (this.objects[keys[i]].type === 'device') {
                    wanted.add(keys[i]);
                } else if (this.objects[keys[i]].type === 'channel') {
                    const parentId = getParentId(keys[i]);
                    // if parent was not yet included
                    if (!this.objects[parentId] || !wanted.has(parentId)) {
                        wanted.add(keys[i]);
                    }
                }
            }
        }

        const idsInEnums = [...wanted].sort();

        const _usedIdsOptional: string[] = [];
        const devices: PatternControlEx[] = [];
        // updateListItems runs on every object change (subscribeObject('*')). Detecting all
        // devices in one synchronous loop blocks the main thread (UI freeze, esp. visible in
        // Safari). Yield to the browser periodically so the UI stays responsive; a newer
        // rebuild bumps detectGeneration and aborts this (now stale) run.
        const detectGen = ++this.detectGeneration;
        for (let di = 0; di < idsInEnums.length; di++) {
            const result = this.detector.detect({
                id: idsInEnums[di],
                objects: this.objects,
                _usedIdsOptional,
                _keysOptional: keys,
                ignoreCache: true,
            });
            result?.forEach(device => {
                // #597/#536: drop indicator datapoints that leaked in from sibling
                // channels of an alias-device grouping before they reach the UI.
                removeForeignAliasStates(device, this.objects);
                // ...and the same datapoint arriving on a second slot of the pattern.
                removeDuplicateStateIds(device);
                devices.push(device as PatternControlEx);
            });
            if (di % DETECT_CHUNK === DETECT_CHUNK - 1) {
                await new Promise(resolve => setTimeout(resolve));
                if (detectGen !== this.detectGeneration) {
                    return;
                }
            }
        }

        this.funcEnums = this.enumIDs.filter(id => id.startsWith('enum.functions.'));
        this.roomsEnums = this.enumIDs.filter(id => id.startsWith('enum.rooms.'));

        // Find the channelID for every device, and drop the ones that have none: a single
        // undescribable device must not cost the whole list (see describeDevice).
        for (let d = devices.length - 1; d >= 0; d--) {
            if (!describeDevice(devices[d], this.objects, this.enumIDs, this.funcEnums, this.roomsEnums)) {
                devices.splice(d, 1);
            }
        }

        this.aliasSources = getAliasSources(
            this.objects,
            devices.flatMap(device => device.states.map(state => state.id).filter(Boolean)),
        );

        this.prefix = this.props.prefix || 'alias.0';
        const listItems = getListItems(this.objects, devices, {
            prefix: this.prefix,
            instances: this.instances,
            linkedIcon: this.state.linkeddevices ? <HiLink style={{ ...styles.iconCommon, color: 'black' }} /> : null,
        });

        let expandedIDs: string[] | null = this.state.expandedIDs;
        if (expandedIDs === null) {
            expandedIDs = [];
            listItems.forEach(
                item => item.parent && !expandedIDs!.includes(item.parent) && expandedIDs!.push(item.parent),
            );
        }

        const groupItems = this.getGroupItems(listItems, devices, this.state.groupBy);
        applyListFilter(listItems, devices, this.state.filter);
        applyListFilter(groupItems, devices, this.state.filter);

        const isFirst = this.state.loading;
        await this.setStateAsync({ devices, expandedIDs, listItems, groupItems, loading: false, browse: false });
        if (isFirst) {
            this.scrollToItem(this.state.selected, false, true);
        }
        this.scheduleDiagnosis();

        // Once per session: what older versions wrote wrong into the aliases
        if (!this.aliasesRepaired) {
            this.aliasesRepaired = true;
            void repairAliases(this.access, devices);
        }

        if (this.editCreatedId && this.objects[this.editCreatedId]) {
            const id = this.editCreatedId;
            this.editCreatedId = null;
            // The one opening that keeps the creation undoable — see `onHashChange`.
            this.autoOpenId = id;
            Router.doNavigate('list', 'edit', id);
        }
    };

    async detectDevices(): Promise<void> {
        // read objects
        await this.setStateAsync({ browse: true });

        this.instances = await this.props.socket.getAdapters();
        this.objects = await this.props.socket.getObjects(true);
        const enums = await this.props.socket.getEnums();
        this.enumIDs = Object.keys(enums).sort();
        this.enumObj = enums;

        await this.updateListItems();
    }

    renderMessage(): React.JSX.Element | null {
        if (this.state.message) {
            return (
                <MessageDialog
                    text={this.state.message}
                    onClose={() => this.setState({ message: '' })}
                />
            );
        }
        return null;
    }

    onEdit(editId: string, e?: React.MouseEvent<HTMLButtonElement>): void {
        e?.preventDefault();
        e?.stopPropagation();
        // Opening a device by hand ends the creation it may still be in: from here on Cancel means
        // "discard my edits", never "delete the device".
        this.createdDevice = null;
        Router.doNavigate('list', 'edit', editId);
        this.setState({ editId });
    }

    onCopy(copyId: string, e?: React.MouseEvent<HTMLButtonElement>): void {
        e?.preventDefault();
        e?.stopPropagation();
        this.setState({ copyId, showAddDialog: `${ALIAS}0` });
    }

    onEditEnum(values: string[], enums: string[], index: number): void {
        this.setState({ editEnum: { values, enums, index } });
    }

    static saveExpanded(expandedIDs: string[]): void {
        window.localStorage.setItem('IDs.expanded', JSON.stringify(expandedIDs));
    }

    /**
     * Whether a folder shows its children. During a text search the folders with hits open by themselves; what the
     * user opens and closes meanwhile lives only as long as the search text.
     */
    private isExpanded(item: ListItem, state: ExpansionState = this.state): boolean {
        return state.searchExpanded[item.id] ?? (!!item.opensForSearch || !!state.expandedIDs?.includes(item.id));
    }

    toggleExpanded(id: string, open?: boolean): void {
        const { filter, searchExpanded } = this.state;
        if (filter.text) {
            const item = this.shownItems.find(it => it.id === id);
            this.changeExpansion({
                searchExpanded: { ...searchExpanded, [id]: open || !item || !this.isExpanded(item) },
            });
            return;
        }

        const expandedIDs = (this.state.expandedIDs || []).slice();
        const pos = expandedIDs.indexOf(id);
        if (pos === -1) {
            expandedIDs.push(id);
            expandedIDs.sort();
        } else if (!open) {
            expandedIDs.splice(pos, 1);
        }
        this.changeExpansion({ expandedIDs });
        ListDevices.saveExpanded(expandedIDs);
    }

    /** Open and close folders with an animation of the rows */
    private changeExpansion(change: Partial<ExpansionState>): void {
        // A running animation is cut short: its closed rows are removed with the next state
        this.cancelRowAnimation?.();
        this.cancelRowAnimation = null;

        const animate = canAnimateRows();
        const next: ExpansionState = {
            expandedIDs: this.state.expandedIDs,
            searchExpanded: this.state.searchExpanded,
            ...change,
        };
        const closingIDs: string[] = [];
        const openingIDs: string[] = [];
        let slidingRows: string[] = [];
        if (animate) {
            for (const item of this.shownItems) {
                const isOpen = this.isExpanded(item, next);
                if (isOpen !== this.isExpanded(item)) {
                    (isOpen ? openingIDs : closingIDs).push(item.id);
                }
            }
            // What is in view before the opening slides out of it, and what will be in view after the closing slides in
            if (closingIDs.length || openingIDs.length) {
                const rows = closingIDs.length ? this.getTableRows(next) : undefined;
                slidingRows = this.rowWindowRef.current?.getRowsInView(rows) || [];
            }
        }

        // The rows of a closed folder stay in the table until they are gone from view
        this.setState({ ...next, closingIDs, slidingRows }, () => {
            const body = this.tableBodyRef.current;
            if (!body || (!closingIDs.length && !openingIDs.length)) {
                return;
            }
            const opening = !closingIDs.length;
            const rowIDs = this.getIDsBelow(opening ? openingIDs : closingIDs);
            this.cancelRowAnimation = animateRows(
                body,
                // The first cell carries the ID, see `createRow`
                row => rowIDs.has(row.cells[0]?.id.substring('td_'.length)),
                gap => this.rowWindowRef.current?.getHiddenHeight(gap, id => rowIDs.has(id)) || 0,
                opening,
                () => {
                    const cancel = this.cancelRowAnimation;
                    this.cancelRowAnimation = null;
                    // Remove the closed rows and let go of the others in the same frame, so nothing jumps
                    this.setState({ closingIDs: [], slidingRows: [] }, () => cancel?.());
                },
            );
        });
    }

    /** The IDs of all rows at any depth below the given items */
    private getIDsBelow(ids: string[]): Set<string> {
        const below = new Set<string>();
        let parents = new Set(ids);
        while (parents.size) {
            const children = new Set<string>();
            for (const item of this.shownItems) {
                const rowId = getRowId(item);
                if (item.parent && parents.has(item.parent) && !below.has(rowId)) {
                    below.add(rowId);
                    children.add(item.id);
                }
            }
            parents = children;
        }
        return below;
    }

    /** Delete a device or a folder and offer to take it back */
    private async deleteWithUndo(
        target: { id: string; device?: false } | { index: number; device: true },
    ): Promise<void> {
        const device = target.device ? this.state.devices[target.index] : null;
        const id = target.device ? device?.channelId : target.id;
        if (!id) {
            return;
        }
        const name = Utils.getObjectName(this.objects, id, I18n.getLanguage());
        const removed = collectRemoved(
            this.objects,
            this.enumIDs,
            id,
            device?.states.map(state => state.id).filter((stateId): stateId is string => !!stateId),
        );
        if (target.device) {
            await this.deleteDevice(target.index);
        } else {
            await this.props.socket.delObjects(id, true);
        }
        if (removed.objects.length) {
            this.offerUndo(I18n.t(target.device ? 'Device deleted: %s' : 'Folder deleted: %s', name), () =>
                restoreRemoved(this.props.socket, removed),
            );
        }
    }

    private offerUndo(text: string, restore: UndoAction['restore']): void {
        this.setState({ undo: { open: true, time: Date.now(), text, restore } });
    }

    private closeUndo(): void {
        this.setState(prev => ({ undo: prev.undo && { ...prev.undo, open: false } }));
    }

    /** Take the last deletion, move or replacement back */
    private onUndo = async (): Promise<void> => {
        const { undo } = this.state;
        if (!undo?.open) {
            return;
        }
        this.closeUndo();
        const failed = await undo.restore();
        if (failed.length) {
            this.setState({ message: `${I18n.t('Not everything could be restored')}: ${failed.join(', ')}` });
        }
    };

    private renderUndo(): React.JSX.Element {
        const { undo } = this.state;
        return (
            <Snackbar
                key={undo?.time}
                open={!!undo?.open}
                autoHideDuration={UNDO_TIMEOUT}
                onClose={(_e, reason) => reason !== 'clickaway' && this.closeUndo()}
                message={undo?.text}
                action={
                    <Button
                        size="small"
                        color="inherit"
                        startIcon={<UndoIcon />}
                        onClick={this.onUndo}
                    >
                        {I18n.t('Undo')}
                    </Button>
                }
            />
        );
    }

    renderDeleteDialog(): React.JSX.Element | null {
        if (this.state.deleteFolderAndDevice) {
            // Deleting a folder is recursive (removes all contained devices and states), so it
            // always requires an explicit confirmation. Only single devices may be removed without
            // re-confirmation within the 5-minute window.
            const time = this.state.deleteFolderAndDevice.device
                ? parseInt(window.localStorage.getItem('DeleteDeviceTime') || '0', 10)
                : 0;
            if (time && Date.now() - time < 5 * 60_000) {
                const deleteFolderAndDevice: { id: string; device?: false } | { index: number; device: true } =
                    JSON.parse(JSON.stringify(this.state.deleteFolderAndDevice));
                this.deleteTimeout ||= setTimeout(
                    (
                        _deleteFolderAndDevice: { id: string; device?: false } | { index: number; device: true },
                    ): void => {
                        this.deleteTimeout = null;
                        const newState: Partial<ListDevicesState> = { deleteFolderAndDevice: null };
                        if (
                            this.state.selected === (_deleteFolderAndDevice as { id: string; device?: false }).id ||
                            ((_deleteFolderAndDevice as { index: number; device: true }).index !== undefined &&
                                this.state.devices[(_deleteFolderAndDevice as { index: number; device: true }).index] &&
                                this.state.devices[(_deleteFolderAndDevice as { index: number; device: true }).index]
                                    .channelId === this.state.selected)
                        ) {
                            newState.selected = '';
                            window.localStorage.removeItem('Devices.selected');
                        }
                        this.setState(newState as ListDevicesState, () => {
                            void this.deleteWithUndo(_deleteFolderAndDevice);
                        });
                    },
                    50,
                    deleteFolderAndDevice,
                );

                return null;
            }

            return (
                <DialogDeleteFolder
                    onClose={(result, suppressQuestion) => {
                        const newState: Partial<ListDevicesState> = { deleteFolderAndDevice: null };
                        if (result) {
                            // Only devices offer the "do not ask again" checkbox — folder deletion is
                            // recursive and always asks, so there is no folder timestamp to store.
                            if (suppressQuestion && this.state.deleteFolderAndDevice!.device) {
                                window.localStorage.setItem('DeleteDeviceTime', Date.now().toString());
                            }

                            if (
                                this.state.selected ===
                                    (this.state.deleteFolderAndDevice as { id: string; device?: false }).id ||
                                ((this.state.deleteFolderAndDevice as { index: number; device: true }).index !==
                                    undefined &&
                                    this.state.devices[
                                        (this.state.deleteFolderAndDevice as { index: number; device: true }).index
                                    ] &&
                                    this.state.devices[
                                        (this.state.deleteFolderAndDevice as { index: number; device: true }).index
                                    ].channelId === this.state.selected)
                            ) {
                                newState.selected = '';
                                window.localStorage.removeItem('Devices.selected');
                            }

                            void this.deleteWithUndo(this.state.deleteFolderAndDevice!);
                        }
                        this.setState(newState as ListDevicesState);
                    }}
                    device={!!this.state.deleteFolderAndDevice.device}
                />
            );
        }
        return null;
    }

    /**
     * Draw a row, or take it as it was drawn before if nothing has changed: a click in a long list would take long
     * otherwise. Everything that `createRow` reads must be in `deps`, except for what is only read in its handlers.
     * The items and devices are new objects after every change of the ioBroker objects.
     */
    private renderRow = (row: TableListRow): React.JSX.Element => {
        const { item, children, expanded } = row;
        const { windowWidth, filter, groupBy, selected, deleteFolderAndDevice: toDelete } = this.state;
        const index = this.getDeviceIndexes().get(item.id) ?? -1;
        const common = index === -1 ? null : this.objects[item.id]?.common;
        const deps: unknown[] = [
            item,
            item.visible,
            item.hasVisibleChildren,
            children,
            expanded,
            this.state.devices[index],
            index,
            this.objects,
            common?.color,
            index !== -1 && this.isInGui(item.id),
            this.props.theme,
            windowWidth,
            this.tableWidth,
            filter.text,
            groupBy,
            !this.selection && selected === item.id,
            !!this.selection,
            this.getRowCheck(item, index !== -1),
            !!toDelete && (toDelete.device ? toDelete.index === index : toDelete.id === item.id),
        ];
        if (this.drawnRows.items !== this.shownItems) {
            this.drawnRows = { items: this.shownItems, rows: new Map() };
        }
        const { rows } = this.drawnRows;
        let drawn = rows.get(row.id);
        if (!drawn || deps.some((value, i) => !Object.is(value, drawn!.deps[i]))) {
            drawn = { deps, element: this.createRow(row) };
            rows.set(row.id, drawn);
        }
        return drawn.element;
    };

    /** The devices that the checkbox of a row is for */
    private getCheckIDs(item: ListItem, isDevice: boolean): Iterable<string> | undefined {
        return isDevice ? [item.id] : this.selection?.below.get(item.id);
    }

    /** The checkbox of a row; `null` if there is none */
    private getRowCheck(item: ListItem, isDevice: boolean): Check | null {
        const ids = this.selection && this.getCheckIDs(item, isDevice);
        return ids && this.selection ? getCheck(ids, this.selection.checked) : null;
    }

    private getDepthPx(item: ListItem): number {
        return item.depth * (this.state.windowWidth <= WIDTHS[6] ? 8 : 20) + 10;
    }

    /** Call it only from `renderRow` */
    private createRow({ id: rowId, item, children, expanded }: TableListRow): React.JSX.Element {
        const depthPx = this.getDepthPx(item);

        const style = {
            paddingLeft: depthPx,
            cursor: 'pointer',
            opacity: item.visible ? 1 : 0.5,
        };

        let folderColor = '#448dde';
        const countSpan = children ? (
            <span>{children !== item.hasVisibleChildren ? `${item.hasVisibleChildren} (${children})` : children}</span>
        ) : null;

        let backgroundRow = null;

        if (item.id === 'alias.0.automatically_detected') {
            folderColor = colorNativeDevices;
            backgroundRow = `${colorNativeDevices}33`;
        } else if (item.id === 'alias.0.linked_devices') {
            folderColor = colorLinkedDevices;
            backgroundRow = `${colorLinkedDevices}33`;
        }

        const index = this.getDeviceIndexes().get(item.id) ?? -1;
        const device: PatternControlEx | undefined = this.state.devices[index];
        const background = device ? this.objects[device.channelId]?.common?.color : item.color;

        if (background && item.type === 'folder') {
            folderColor = background;
        }

        const selecting = !!this.selection;
        const checkState = this.getRowCheck(item, !!device);

        const WrapperRow = item.type === 'folder' ? DropWrapper : DragWrapper;
        const { groupBy, deleteFolderAndDevice: toDelete } = this.state;
        const renderEnums = (ids: string[], prefix: string): React.JSX.Element => (
            <EnumButton
                ids={ids}
                objects={this.objects}
                onClick={() =>
                    this.onEditEnum(
                        ids,
                        this.enumIDs.filter(id => id.startsWith(prefix)),
                        index,
                    )
                }
            />
        );
        const group = groupBy === 'folder' ? undefined : item.groupId || item.id;
        return (
            <WrapperRow
                id={item.id}
                rowId={rowId}
                group={group}
                canDropIn={group === undefined ? undefined : dragged => this.canMoveToGroup(dragged, group)}
                noDrag={selecting ? true : group === undefined ? undefined : groupBy === 'type' || !!item.groupMember}
                objects={this.objects}
                deleteDevice={this.deleteDevice}
                onCopyDevice={this.onCopyDevice}
                openFolder={() => this.toggleExpanded(item.id, true)}
                backgroundRow={
                    device && checkState === 'all' ? alpha(this.props.theme.palette.primary.main, 0.2) : backgroundRow
                }
                sx={Utils.getStyle(
                    this.props.theme,
                    styles.hoverRow,
                    !selecting && this.state.selected === item.id && styles.selected,
                )}
                key={rowId}
                onClick={e => this.onRowClick(e, item, !!device)}
            >
                <TableCell
                    id={`td_${rowId}`}
                    colSpan={3}
                    size="small"
                    onDoubleClick={() => this.toggleExpanded(item.id)}
                    style={{
                        maxWidth: 300,
                        ...(this.state.windowWidth > WIDTHS[2] ? styles.cell : styles.cellMobile),
                        ...style,
                        ...(selecting ? { position: 'relative', paddingLeft: depthPx + CHECKBOX_WIDTH } : undefined),
                    }}
                >
                    {checkState ? (
                        <Checkbox
                            size="small"
                            style={styles.checkbox}
                            checked={checkState === 'all'}
                            indeterminate={checkState === 'some'}
                            slotProps={{ input: { 'aria-label': item.title } }}
                            onDoubleClick={e => e.stopPropagation()}
                            onClick={e => {
                                e.stopPropagation();
                                if (device) {
                                    this.checkDevice(item, e.shiftKey);
                                } else {
                                    this.setState(({ checkedIDs }) => ({
                                        checkedIDs: toggleDevices(
                                            checkedIDs || [],
                                            this.getCheckIDs(item, false) || [],
                                        ),
                                    }));
                                }
                            }}
                        />
                    ) : null}
                    <RowName
                        item={item}
                        device={device}
                        objects={this.objects}
                        search={this.state.filter.text}
                        groupBy={groupBy}
                        background={background}
                        folderColor={folderColor}
                        expanded={expanded}
                        count={children}
                        onToggle={() => this.toggleExpanded(item.id)}
                    />
                </TableCell>
                {device && this.tableWidth >= COL_FUNC ? (
                    <TableCell
                        size="small"
                        style={this.tableWidth > COL_TYPE ? styles.cell : styles.cellMobile}
                    >
                        {renderEnums(device.functions, 'enum.functions.')}
                    </TableCell>
                ) : null}

                {device && this.tableWidth >= COL_ROOM ? (
                    <TableCell
                        size="small"
                        style={this.tableWidth > COL_TYPE ? styles.cell : styles.cellMobile}
                    >
                        {renderEnums(device.rooms, 'enum.rooms.')}
                    </TableCell>
                ) : null}

                {device && this.tableWidth >= COL_TYPE ? (
                    <TableCell
                        size="small"
                        style={styles.cell}
                    >
                        <TypeName type={device.type} />
                    </TableCell>
                ) : null}
                {device && this.tableWidth >= COL_STATES ? (
                    <TableCell style={this.tableWidth > COL_TYPE ? styles.cell : styles.cellMobile}>
                        {device.states.filter(state => state.id).length}
                    </TableCell>
                ) : null}
                {device && (
                    <TableCell
                        size="small"
                        style={styles.toggleCell}
                    >
                        <Tooltip
                            title={I18n.t('Show device in GUI')}
                            slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                        >
                            <Switch
                                size="small"
                                checked={this.isInGui(device.channelId)}
                                onClick={e => e.stopPropagation()}
                                onChange={() => this.onToggleGuiEnabled(device.channelId)}
                            />
                        </Tooltip>
                    </TableCell>
                )}
                {device && (
                    <TableCell
                        align="right"
                        size="small"
                        style={{
                            ...(this.state.windowWidth > WIDTHS[2] ? styles.cell : styles.cellMobile),
                            ...styles.buttonsCell,
                        }}
                    >
                        <DeviceButtons
                            canDelete={device.channelId.startsWith(ALIAS) || device.channelId.startsWith(LINKEDDEVICES)}
                            deleting={!!toDelete?.device && toDelete.index === index}
                            onPassport={() =>
                                this.setState({
                                    showPassports: { device: { id: device.channelId, name: item.title } },
                                })
                            }
                            onCopy={e => this.onCopy(item.id, e)}
                            onEdit={e => this.onEdit(item.id, e)}
                            onDelete={() => this.setState({ deleteFolderAndDevice: { index, device: true } })}
                        />
                    </TableCell>
                )}
                {!device && this.tableWidth >= COL_FUNC ? (
                    <TableCell
                        style={this.tableWidth > COL_TYPE ? styles.cell : styles.cellMobile}
                        size="small"
                        colSpan={1}
                    />
                ) : null}
                {!device && this.tableWidth >= COL_ROOM ? (
                    <TableCell
                        style={this.tableWidth > COL_TYPE ? styles.cell : styles.cellMobile}
                        size="small"
                        colSpan={1}
                    />
                ) : null}
                {!device && this.tableWidth >= COL_TYPE ? (
                    <TableCell
                        style={styles.cell}
                        size="small"
                        colSpan={1}
                    />
                ) : null}
                {!device && this.tableWidth >= COL_STATES ? (
                    <TableCell
                        style={this.tableWidth > COL_TYPE ? styles.cell : styles.cellMobile}
                        size="small"
                        colSpan={1}
                    >
                        {countSpan}
                    </TableCell>
                ) : null}
                {!device ? <TableCell style={styles.toggleCell} /> : null}
                {!device ? (
                    <TableCell
                        size="small"
                        align="right"
                        style={{
                            ...styles.buttonsCell,
                            ...(this.state.windowWidth > WIDTHS[2] ? styles.cell : styles.cellMobile),
                        }}
                    >
                        <FolderButtons
                            item={item}
                            isEmpty={!children}
                            deleting={!!toDelete && !toDelete.device && toDelete.id === item.id}
                            onImport={() => this.setState({ showImporterDialog: item })}
                            onEdit={() => this.setState({ showEditFolder: item.obj })}
                            onDelete={() => this.setState({ deleteFolderAndDevice: { id: item.id } })}
                        />
                    </TableCell>
                ) : null}
            </WrapperRow>
        );
    }

    changeFilter(
        func: undefined | string,
        room?: string,
        type?: Types | '_' | '',
        text?: string,
        noInfo?: boolean,
    ): void {
        const filter: DeviceListFilter = { ...this.state.filter };
        let { searchExpanded } = this.state;
        if (func !== undefined) {
            filter.func = func === '_' ? '' : func;
            window.localStorage.setItem('Devices.filter.func', filter.func);
        }
        if (room !== undefined) {
            filter.room = room === '_' ? '' : room;
            window.localStorage.setItem('Devices.filter.room', filter.room);
        }
        if (type !== undefined) {
            filter.type = type === '_' ? '' : type;
            window.localStorage.setItem('Devices.filter.type', filter.type);
        }
        if (text !== undefined) {
            filter.text = text.toLowerCase();
            searchExpanded = {};
            window.localStorage.setItem('Devices.filter.text', filter.text);
        }
        if (noInfo !== undefined) {
            filter.noInfo = noInfo;
            window.localStorage.setItem('Devices.filter.noInfo', filter.noInfo ? 'true' : 'false');
        }

        const { listItems, groupItems, devices } = this.state; // both lists are changed in place
        applyListFilter(listItems, devices, filter);
        applyListFilter(groupItems, devices, filter);
        this.setState({ /*listItems,*/ filter, searchExpanded });
    }

    /**
     * The widths of the columns follow the texts, but only the rows in view are drawn. This row without height has
     * the widest contents of all rows, so the columns do not change while the user scrolls.
     */
    private renderColumnWidths(rows: TableListRow[]): React.JSX.Element {
        const indexes = this.getDeviceIndexes();
        const devices = rows
            .map(({ item }) => this.state.devices[indexes.get(item.id) ?? -1])
            .filter((device): device is PatternControlEx => !!device);
        const pad = (item: ListItem): string => ' '.repeat(item.depth * 2);
        const titles = getLongest(rows, ({ item }) => pad(item) + item.title, WIDTH_SAMPLES);
        const ids = getLongest(rows, ({ item }) => pad(item) + item.id, WIDTH_SAMPLES);
        // How wide they are depends on the icons too, so all combinations are measured: there are not many of them
        const functions = getLongest(devices, device => device.functions.join(), WIDTH_SAMPLES_ENUM);
        const rooms = getLongest(devices, device => device.rooms.join(), WIDTH_SAMPLES_ENUM);
        const types = getLongest(devices, device => I18n.t(`type-${device.type}`), WIDTH_SAMPLES);

        const deps: unknown[] = [
            this.shownItems,
            this.objects,
            this.tableWidth,
            this.state.windowWidth,
            !!this.selection,
            [...titles, ...ids].map(({ id }) => id).join(),
            [...functions, ...rooms, ...types].map(({ channelId }) => channelId).join(),
        ];
        if (this.columnWidths && !deps.some((value, i) => !Object.is(value, this.columnWidths!.deps[i]))) {
            return this.columnWidths.element;
        }

        const renderCell = (contents: React.ReactNode[]): React.JSX.Element => (
            <TableCell
                size="small"
                style={{ ...styles.cell, border: 0, lineHeight: 0 }}
            >
                {contents.map((content, i) => (
                    <div
                        key={i}
                        style={styles.widthOnly}
                    >
                        {content}
                    </div>
                ))}
            </TableCell>
        );
        const renderEnums = (values: string[]): React.JSX.Element => (
            // A button as in the cells: it has a font of its own
            <button
                type="button"
                disabled
                style={{ display: 'inline-flex', minWidth: 100, padding: 3, border: 0, whiteSpace: 'nowrap' }}
            >
                <div style={styles.wrapperButtonEnum}>
                    <EnumNames
                        ids={values}
                        objects={this.objects}
                    />
                </div>
            </button>
        );
        const renderName = (item: ListItem, isId: boolean): React.JSX.Element => (
            <div
                key={`${isId ? 'id' : 'title'}_${getRowId(item)}`}
                style={{
                    ...styles.widthOnly,
                    paddingLeft: this.getDepthPx(item) + (this.selection ? CHECKBOX_WIDTH : 0),
                }}
            >
                <div style={{ ...styles.textStyle, marginLeft: 24 }}>
                    <Box sx={isId ? styles.fontStyleId : styles.fontStyle}>{isId ? item.id : item.title}</Box>
                </div>
            </div>
        );
        const element = (
            <tr
                key="widths"
                aria-hidden="true"
            >
                <TableCell
                    colSpan={3}
                    size="small"
                    style={{ ...styles.cell, maxWidth: 300, paddingLeft: 0, border: 0, lineHeight: 0 }}
                >
                    {titles.map(({ item }) => renderName(item, false))}
                    {ids.map(({ item }) => renderName(item, true))}
                </TableCell>
                {this.tableWidth >= COL_FUNC
                    ? renderCell(functions.map(device => renderEnums(device.functions)))
                    : null}
                {this.tableWidth >= COL_ROOM ? renderCell(rooms.map(device => renderEnums(device.rooms))) : null}
                {this.tableWidth >= COL_TYPE
                    ? renderCell(
                          types.map(({ type }) => (
                              <TypeName
                                  key="type"
                                  type={type}
                              />
                          )),
                      )
                    : null}
            </tr>
        );
        this.columnWidths = { deps, element };
        return element;
    }

    /** On a narrow list the columns with their filters are hidden, but the filters still work: show those that are set */
    private renderHiddenFilters(): React.JSX.Element[] {
        const { func, room, type } = this.state.filter;
        const name = (id: string): string => Utils.getObjectName(this.objects, id, I18n.getLanguage());
        const chips: { key: string; label: string; clear: () => void }[] = [];
        if (func && this.tableWidth < COL_FUNC) {
            chips.push({ key: 'func', label: name(func), clear: () => this.changeFilter('_') });
        }
        if (room && this.tableWidth < COL_ROOM) {
            chips.push({ key: 'room', label: name(room), clear: () => this.changeFilter(undefined, '_') });
        }
        if (type && this.tableWidth < COL_TYPE) {
            chips.push({
                key: 'type',
                label: I18n.t(`type-${type}`),
                clear: () => this.changeFilter(undefined, undefined, '_'),
            });
        }
        return chips.map(chip => (
            <Chip
                key={chip.key}
                size="small"
                color="primary"
                variant="outlined"
                label={chip.label}
                onDelete={chip.clear}
                style={styles.hiddenFilter}
            />
        ));
    }

    /** What the lines need to know while devices are being chosen; set before they are rendered */
    private selection: { checked: Set<string>; shown: string[]; below: Map<string, Set<string>> } | null = null;

    private renderCheckAll(): React.JSX.Element | null {
        if (!this.selection) {
            return null;
        }
        const { checked, shown } = this.selection;
        const state = getCheck(shown, checked);
        return (
            <Tooltip
                title={I18n.t('select_all')}
                slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
            >
                <Checkbox
                    size="small"
                    style={styles.checkbox}
                    checked={state === 'all'}
                    indeterminate={state === 'some'}
                    disabled={!shown.length}
                    onClick={() => this.setState({ checkedIDs: toggleDevices([...checked], shown) })}
                />
            </Tooltip>
        );
    }

    renderDevices(): React.JSX.Element {
        const rows = this.getTableRows(this.state, this.state.closingIDs);
        return (
            <Paper
                style={
                    this.state.splitScreen !== 'off'
                        ? { ...styles.paperTable, height: '100%', marginTop: 0 }
                        : styles.paperTable
                }
            >
                <Table
                    stickyHeader
                    sx={styles.table}
                    size="small"
                >
                    <TableHead>
                        <TableRow>
                            <TableCell style={styles.tableExpandIconCell}>{this.renderCheckAll()}</TableCell>
                            <TableCell style={styles.tableIconCell} />
                            <TableCell style={{ ...styles.headerCell, ...styles.tableNameCell }}>
                                {I18n.t('Name')}
                                {this.renderHiddenFilters()}
                            </TableCell>
                            {this.tableWidth >= COL_FUNC ? (
                                <TableCell style={styles.headerCell}>
                                    <EnumFilter
                                        title={I18n.t('Function')}
                                        ids={this.funcEnums}
                                        objects={this.objects}
                                        value={this.state.filter.func}
                                        themeType={this.props.themeType}
                                        onChange={func => this.changeFilter(func)}
                                    />
                                </TableCell>
                            ) : null}
                            {this.tableWidth >= COL_ROOM ? (
                                <TableCell style={styles.headerCell}>
                                    <EnumFilter
                                        title={I18n.t('Room')}
                                        ids={this.roomsEnums}
                                        objects={this.objects}
                                        value={this.state.filter.room}
                                        themeType={this.props.themeType}
                                        onChange={room => this.changeFilter(undefined, room)}
                                    />
                                </TableCell>
                            ) : null}
                            {this.tableWidth >= COL_TYPE ? (
                                <TableCell style={styles.headerCell}>
                                    <TypeFilter
                                        devices={this.state.devices}
                                        noInfo={this.state.filter.noInfo}
                                        value={this.state.filter.type}
                                        themeType={this.props.themeType}
                                        onChange={type => this.changeFilter(undefined, undefined, type)}
                                    />
                                </TableCell>
                            ) : null}
                            {this.tableWidth >= COL_STATES ? (
                                <TableCell style={{ ...styles.headerCell, width: 50 }}>{I18n.t('States')}</TableCell>
                            ) : null}
                            <TableCell
                                style={{ ...styles.headerCell, ...styles.toggleCellHeader, textAlign: 'center' }}
                            >
                                {I18n.t('GUI')}
                            </TableCell>
                            <TableCell style={{ ...styles.headerCell, ...styles.buttonsCellHeader }} />
                        </TableRow>
                    </TableHead>
                    <RowWindow
                        ref={this.rowWindowRef}
                        bodyRef={this.tableBodyRef}
                        header={this.renderColumnWidths(rows)}
                        rows={rows}
                        renderRow={this.renderRow}
                        keep={this.state.slidingRows}
                    />
                </Table>
            </Paper>
        );
    }

    handleDragEnd = async (event: DragEndEvent): Promise<void> => {
        const { active, over } = event;
        if (!active?.data?.current) {
            return;
        }

        const draggedItem = active.data.current as DragData;
        if (this.state.groupBy !== 'folder') {
            const to = (over?.data.current as DragData | undefined)?.group;
            if (to && this.canMoveToGroup(draggedItem, to)) {
                await this.moveDeviceToGroup(draggedItem.id, draggedItem.group!, to);
            }
            return;
        }
        const language = I18n.getLanguage();

        let lastPart: string;
        if (this.objects[draggedItem.id]?.common?.name) {
            lastPart = Utils.getObjectName(this.objects, draggedItem.id, language)
                .replace(Utils.FORBIDDEN_CHARS, '_')
                .replace(/\s/g, '_')
                .replace(/\./g, '_');
        } else {
            lastPart = getLastPart(draggedItem.id);
        }

        if (over?.data?.current) {
            const dropTarget = over.data.current as { id: string; type: string };

            let targetPath: string;
            if (dropTarget.type === 'folder') {
                targetPath = `${dropTarget.id}.${lastPart}`;
            } else {
                const parentId = getParentId(dropTarget.id);
                targetPath = `${parentId}.${lastPart}`;
            }

            // Structural targets cannot receive a drop — reject them silently (they are already
            // marked red while dragging).
            if (
                !dropTarget.id?.includes('alias.0') ||
                dropTarget.id?.includes('automatically_detected') ||
                dropTarget.id?.includes('linked_devices')
            ) {
                return;
            }
            // The target looks droppable, but an object with this name already exists there — tell
            // the user instead of silently doing nothing.
            if (this.objects[targetPath]) {
                this.setState({ message: I18n.t('An object with this name already exists in the target folder') });
                return;
            }

            await this.dropDevice(draggedItem.id, targetPath, dropTarget.id);
        } else {
            // Dropped outside any target — copy to alias.0 root
            const targetPath = `alias.0.${lastPart}`;
            if (draggedItem.id === targetPath) {
                return;
            }
            // The root has no drop wrapper that could reject a colliding name while dragging, so
            // check here — without it the copy would overwrite the existing device.
            if (this.objects[targetPath]) {
                this.setState({ message: I18n.t('An object with this name already exists in the target folder') });
                return;
            }

            await this.dropDevice(draggedItem.id, targetPath);
        }
    };

    /** Whether a device can be dragged into this room or function */
    private canMoveToGroup(dragged: DragData, to: string): boolean {
        if (this.state.groupBy === 'type' || !dragged.group || dragged.group === to) {
            return false;
        }
        // The devices of the adapters are in the list only because of their rooms and functions
        return (
            to !== getNoGroupId(this.state.groupBy) ||
            dragged.id.startsWith(ALIAS) ||
            dragged.id.startsWith(LINKEDDEVICES)
        );
    }

    /** Bring a device into another room or function; its ID stays as it is */
    private async moveDeviceToGroup(id: string, from: string, to: string): Promise<void> {
        const device = this.state.devices.find(({ channelId }) => channelId === id);
        const group = this.state.groupItems.find(item => item.id === to);
        if (!device || !group) {
            return;
        }
        try {
            const changes = await moveToGroup(this.props.socket, id, findMainStateId(device), from, to);
            this.toggleExpanded(to, true);
            const name = Utils.getObjectName(this.objects, id, I18n.getLanguage());
            this.offerUndo(I18n.t('Device moved: %s', `${name} → ${group.title}`), () =>
                undoMove(this.props.socket, changes),
            );
        } catch (e: unknown) {
            this.setState({ message: I18n.t('Cannot save: %s', (e as Error)?.message || String(e)) });
        }
    }

    /**
     * Copy a dragged device to its new place; a device from `alias.0` is moved
     *
     * @param id The dragged device
     * @param targetPath Its new ID
     * @param openId The folder it was dropped on
     */
    private async dropDevice(id: string, targetPath: string, openId?: string): Promise<void> {
        const device = this.state.devices.find(d => d.channelId === id);
        const name = Utils.getObjectName(this.objects, id, I18n.getLanguage());
        const removed = id.includes('alias.0')
            ? collectRemoved(
                  this.objects,
                  this.enumIDs,
                  id,
                  device?.states.map(state => state.id).filter((stateId): stateId is string => !!stateId),
              )
            : null;
        const targetWasFree = await isPathFree(this.props.socket, targetPath);
        const copyErrors = await this.onCopyDevice(id, targetPath);
        if (openId) {
            this.toggleExpanded(openId, true);
        }
        if (copyErrors.length) {
            await removePartialCopy(this.props.socket, targetPath, targetWasFree);
            this.setState({ message: I18n.t('Copying the device failed, so the original was kept') });
            return;
        }
        if (removed) {
            await this.deleteSourceDevice(id);
            // Without a free target the copy is mixed with what was there before, so it cannot be removed again
            if (targetWasFree) {
                this.offerUndo(I18n.t('Device moved: %s', name), async () => {
                    const failed = await restoreRemoved(this.props.socket, removed);
                    // Else the copy stays: it is the only complete one now
                    if (!failed.length) {
                        await removeCopy(this.props.socket, this.enumIDs, targetPath);
                    }
                    return failed;
                });
            }
        }
    }

    /**
     * Delete the source device of a completed move, resolved by its channel id at deletion time.
     * An index captured when the drag started may point at a different device by now — the list
     * re-sorts on every object change, and deleting by a stale index removes the wrong device.
     */
    private async deleteSourceDevice(channelId: string): Promise<void> {
        const index = this.state.devices.findIndex(device => device.channelId === channelId);
        if (index !== -1) {
            await this.deleteDevice(index);
        }
    }

    onCopyDevice = async (
        id: string,
        newChannelId: string,
        mode: 'move' | 'duplicate' | 'import' = 'move',
    ): Promise<string[]> => {
        // if this is a device not from linkeddevices or from alias
        const deviceToCopy = this.state.devices.find(device => device.channelId === id);

        if (deviceToCopy) {
            return copyDevice(newChannelId, {
                socket: this.props.socket,
                objects: this.objects,
                deviceToCopy: deviceToCopy,
                mode,
            });
        }
        // Nothing was copied, and the callers must not treat it as a completed copy — a stale
        // list entry would otherwise let the source be deleted without a copy existing.
        return [`${id}: device not found`];
    };

    onEditFinished = async (data: DeviceMapping | null, channelInfo?: PatternControlEx): Promise<void> => {
        if (data) {
            const device = channelInfo || this.state.devices.find(({ channelId }) => channelId === this.state.editId)!;
            // Saved once — the creation is confirmed and can no longer be taken back.
            this.createdDevice = null;
            if (await saveMapping(this.access, device, data, this.state.linkeddevices)) {
                // update enums, name
                describeDevice(device, this.objects, this.enumIDs);
            }
        } else if (this.createdDevice && this.createdDevice.channelId === this.state.editId) {
            // Cancel on a device that was created a moment ago and never saved. `handleOk` also
            // ends up here with `null`, but only after it has passed the edited data through the
            // branch above, which drops the note — so a saved device never reaches this.
            const created = this.createdDevice;
            this.createdDevice = null;
            await discardCreatedDevice(
                this.access,
                created,
                this.state.devices.find(({ channelId }) => channelId === created.channelId),
            );
        }

        await this.setStateAsync({ editId: null });
        Router.doNavigate(null, '', '');
    };

    onSaveProperties = async (data: DialogEditPropertiesState, channelInfo: PatternControlEx): Promise<void> => {
        const device = channelInfo || this.state.devices.find(({ channelId }) => channelId === this.state.editId);
        if (!data || !device) {
            return;
        }
        const { iotInstance, iotNoCommon } = this.state;
        const saved = await saveProperties(this.access, device, data, { instance: iotInstance, noCommon: iotNoCommon });
        const moved = await setEnumsOfDevice(this.access, device.channelId, data.functions, data.rooms);

        if (saved || moved) {
            const devices: PatternControlEx[] = JSON.parse(JSON.stringify(this.state.devices));
            // update enums, name
            this.setState({ devices }, () => describeDevice(device, this.objects, this.enumIDs));
        }
    };

    renderEditDialog(): React.JSX.Element | null {
        if (this.state.editId === null) {
            return null;
        }
        const device = this.state.devices.find(({ channelId }) => channelId === this.state.editId);
        if (!device) {
            return null;
        }
        if (!this.objects[this.state.editId]) {
            window.alert('Device not found');
            Router.doNavigate(null, '', '');
            this.setState({ editId: null });
            return null;
        }

        return (
            <DialogEdit
                channelId={device.channelId}
                type={device.type}
                channelInfo={device}
                isNew={this.createdDevice?.channelId === device.channelId}
                objects={this.objects}
                patterns={this.patterns}
                theme={this.props.theme}
                enumIDs={this.enumIDs}
                iotInstance={this.state.iotInstance}
                iotNoCommon={this.state.iotNoCommon}
                socket={this.props.socket}
                instance={`${this.props.adapterName}.${this.props.instance}`}
                onCopyDevice={async (id, newId, functions, rooms) => {
                    // The edits (name, mappings, possibly newly mapped states) were just written to
                    // the OLD objects. copyDevice reads from the cache, so refresh the channel and its
                    // states first - otherwise the renamed copy would miss them, or skip a state that
                    // was mapped in this same session and still has a stale empty id in deviceToCopy.
                    const dev = this.state.devices.find(device => device.channelId === id);
                    const refreshIds = [id, ...(dev?.states || []).map(state => `${id}.${state.name}`)];
                    for (const refreshId of refreshIds) {
                        try {
                            const obj = await this.props.socket.getObject(refreshId);
                            if (obj) {
                                this.objects[refreshId] = obj;
                            } else {
                                delete this.objects[refreshId];
                            }
                        } catch {
                            // ignore
                        }
                    }
                    // Unlike the two drag paths, a rename has no collision check in front of it,
                    // so the new id may well belong to another device already. Recorded before the
                    // copy, because afterwards the copy's own writes make the path look taken.
                    const targetWasFree = await isPathFree(this.props.socket, newId);
                    const copyErrors = await this.onCopyDevice(id, newId);
                    if (copyErrors.length) {
                        // An incomplete copy must not replace the device — keep the original
                        // (with all edits, they were saved to it above) and remove the debris.
                        await removePartialCopy(this.props.socket, newId, targetWasFree);
                        this.setState({ message: I18n.t('Copying the device failed, so the original was kept') });
                        return;
                    }
                    // Apply the (possibly changed) room/function selection to the new channel id.
                    if (functions || rooms) {
                        await setEnumsOfDevice(this.access, newId, functions, rooms);
                    }
                    const copiedDevice = this.state.devices.find(device => device.channelId === id);
                    if (copiedDevice) {
                        await this.deleteDevice(this.state.devices.indexOf(copiedDevice));
                    }
                }}
                onSaveProperties={(data, channelInfo) => this.onSaveProperties(data, channelInfo)}
                onClose={(data, channelInfo) => this.onEditFinished(data, channelInfo)}
                onReplace={
                    device.channelId.startsWith(ALIAS)
                        ? () => {
                              const replaceDevice = device.channelId;
                              void this.onEditFinished(null).then(() => this.setState({ replaceDevice }));
                          }
                        : undefined
                }
            />
        );
    }

    deleteDevice = async (index: number, devices?: PatternControlEx[]): Promise<PatternControlEx[]> => {
        const _devices: PatternControlEx[] = devices || JSON.parse(JSON.stringify(this.state.devices));
        const device = _devices[index];
        if (device) {
            await deleteDeviceObjects(this.access, device);
            _devices.splice(index, 1);
        }
        return _devices;
    };

    async createDevice(options: NewDevice): Promise<void> {
        const pattern = Object.values(SmartDetector.getPatterns()).find(({ type }) => type === options.type);
        if (!pattern) {
            return await this.setStateAsync({ message: I18n.t('Unknown type!') + options.type });
        }
        const created = await createDeviceObjects(
            this.access,
            options,
            options.states.length ? options.states : pattern.states,
        );
        this.editCreatedId = created.channelId;
        this.createdDevice = created;
    }

    renderAddDialog(): React.JSX.Element | null {
        if (!this.state.showAddDialog) {
            return null;
        }

        const deviceToCopy = this.state.copyId
            ? this.state.devices.find(el => el.channelId === this.state.copyId) || null
            : null;

        return (
            <DialogNew
                themeType={this.props.themeType}
                detector={this.detector}
                objects={this.objects}
                enumIDs={this.enumIDs}
                selected={this.getSelected()}
                // Only what is marked in the current view
                defaultEnum={this.state.groupItems.find(item => item.id === this.state.selected)?.id}
                prefix={this.state.showAddDialog}
                socket={this.props.socket}
                deviceToCopy={deviceToCopy}
                noInfo={this.state.filter.noInfo}
                toggleInfo={() =>
                    this.changeFilter(undefined, undefined, undefined, undefined, !this.state.filter.noInfo)
                }
                onClose={options =>
                    this.setState({ showAddDialog: '', copyId: '' }, () => {
                        if (options) {
                            void this.createDevice(options);
                        }
                    })
                }
            />
        );
    }

    renderImporterDialog = (): React.JSX.Element | null => {
        if (!this.state.showImporterDialog) {
            return null;
        }
        return (
            <DialogImporter
                theme={this.props.theme}
                themeType={this.props.themeType}
                item={this.state.showImporterDialog}
                socket={this.props.socket}
                devices={this.state.devices}
                objects={this.objects}
                onCopyDevice={this.onCopyDevice}
                onClose={() => this.setState({ showImporterDialog: null })}
                listItems={this.state.listItems}
            />
        );
    };

    renderEditFolder = (): React.JSX.Element | null => {
        if (!this.state.showEditFolder && !this.state.newFolder) {
            return null;
        }
        return (
            <DialogEditFolder
                deleteDevice={this.deleteDevice}
                objects={this.objects}
                socket={this.props.socket}
                devices={this.state.devices}
                data={this.state.showEditFolder}
                selected={this.disabledButtons() ? undefined : this.getSelected()}
                newFolder={this.state.newFolder}
                onClose={() => this.setState({ showEditFolder: undefined, newFolder: false })}
                onError={text => this.setState({ message: text })}
            />
        );
    };

    renderEditEnumDialog(): React.JSX.Element | null {
        if (!this.state.editEnum) {
            return null;
        }
        return (
            <DialogEditEnums
                objects={this.objects}
                values={this.state.editEnum.values}
                enumIDs={this.state.editEnum.enums}
                deviceName={this.state.devices[this.state.editEnum.index].name}
                onClose={async values => {
                    if (values && JSON.stringify(values) !== JSON.stringify(this.state.editEnum!.values)) {
                        if (this.state.editEnum!.enums[0]?.startsWith('enum.functions.')) {
                            await setEnumsOfDevice(
                                this.access,
                                this.state.devices[this.state.editEnum!.index].channelId,
                                values,
                            );
                        } else {
                            await setEnumsOfDevice(
                                this.access,
                                this.state.devices[this.state.editEnum!.index].channelId,
                                undefined,
                                values,
                            );
                        }
                        const devices = JSON.parse(JSON.stringify(this.state.devices));
                        // update enums, name
                        describeDevice(devices[this.state.editEnum!.index], this.objects, this.enumIDs);
                        this.setState({ editEnum: null, devices });
                    } else {
                        this.setState({ editEnum: null });
                    }
                }}
            />
        );
    }

    setFilter(value: string): void {
        this.filter = value.toLowerCase();
        if (this.filterTimer) {
            clearTimeout(this.filterTimer);
        }
        this.filterTimer = setTimeout(() => {
            this.filterTimer = null;
            this.changeFilter(undefined, undefined, undefined, this.filter);
        }, 400);
    }

    private setAllExpanded(open: boolean): void {
        if (this.state.filter.text) {
            const ids = getParents(this.shownItems);
            this.changeExpansion({ searchExpanded: Object.fromEntries(ids.map(id => [id, open])) });
            return;
        }
        const expandedIDs = setAllExpanded(this.state.expandedIDs || [], this.shownItems, this.state.groupBy, open);
        this.changeExpansion({ expandedIDs });
        ListDevices.saveExpanded(expandedIDs);
    }

    renderToolbar(): React.JSX.Element {
        const { findings, hiddenFindings, linkeddevices, windowWidth } = this.state;
        const checkedDevices = this.selection ? this.getCheckedDevices() : [];
        const inGui = checkedDevices.filter(({ channelId }) => this.isInGui(channelId)).length;

        return (
            <ListToolbar
                windowWidth={windowWidth}
                filter={this.filter}
                inputRef={this.inputRef}
                onFilter={text => this.setFilter(text)}
                filterOpen={this.state.narrowFilterOpen}
                onFilterOpen={narrowFilterOpen => this.setState({ narrowFilterOpen })}
                groupBy={this.state.groupBy}
                onGroupBy={this.setGroupBy}
                onExpandAll={open => this.setAllExpanded(open)}
                selection={
                    this.selection && {
                        count: checkedDevices.length,
                        hidden:
                            checkedDevices.length -
                            this.selection.shown.filter(id => this.selection!.checked.has(id)).length,
                        busy: this.state.changingChecked,
                        canShow: inGui < checkedDevices.length,
                        canHide: inGui > 0,
                        onRooms: () => this.setState({ editChecked: 'rooms' }),
                        onFunctions: () => this.setState({ editChecked: 'functions' }),
                        onShowInGui: show => void this.showCheckedInGui(show),
                        onClose: this.endSelection,
                    }
                }
                onSelect={() => this.setState({ checkedIDs: [] })}
                disabled={this.disabledButtons()}
                onAddDevice={() => this.setState({ showAddDialog: `${ALIAS}0` })}
                onAddLinkedDevice={linkeddevices ? () => this.setState({ showAddDialog: linkeddevices }) : undefined}
                onAddFolder={() => this.setState({ newFolder: true })}
                loading={this.state.browse}
                onRefresh={() => this.detectDevices()}
                noInfo={this.state.filter.noInfo}
                onNoInfo={noInfo => this.changeFilter(undefined, undefined, undefined, undefined, noInfo)}
                findings={findings?.filter(({ key }) => !hiddenFindings.includes(key)).length}
                onDiagnosis={() => this.setState({ showDiagnosis: true })}
                onFallbackSensors={() => this.setState({ showFallbackSensors: true })}
                onAssignRooms={() => this.setState({ showRooms: true })}
                onPassports={() => this.setState({ showPassports: {} })}
                onVisuApp={() => this.setState({ showVisuApp: true })}
                splitScreen={this.state.splitScreen}
                onSplitScreen={splitScreen => {
                    window.localStorage.setItem('Devices.splitScreen', splitScreen);
                    this.setState({ splitScreen });
                }}
            />
        );
    }

    renderWidgetsManager(extra?: { onBackToDevices?: () => void }): React.JSX.Element {
        return (
            <WidgetsManager
                socket={this.props.socket}
                adapterName={this.props.adapterName}
                instance={this.props.instance}
                themeName={this.props.themeName}
                themeType={this.props.themeType}
                theme={this.props.theme}
                showSettingsButton
                admin
                onBackToDevices={extra?.onBackToDevices}
            />
        );
    }

    renderContent(): React.JSX.Element {
        const narrow = this.state.windowWidth < 1300;
        const { checkedIDs, devices } = this.state;
        const deviceIDs = new Set(checkedIDs ? devices.map(({ channelId }) => channelId) : []);
        this.selection = checkedIDs && {
            checked: new Set(checkedIDs),
            shown: getShownDevices(this.shownItems, deviceIDs),
            below: getDevicesBelow(this.shownItems, deviceIDs),
        };

        return (
            <div style={styles.tab}>
                {this.renderMessage()}
                {this.renderEditDialog()}
                {this.renderAddDialog()}
                {this.renderEditEnumDialog()}
                {this.renderSelectionEnums()}
                {this.renderImporterDialog()}
                {this.renderDiagnosis()}
                {this.renderReplaceDevice()}
                {this.state.showFallbackSensors ? (
                    <DialogFallbackSensors
                        socket={this.props.socket}
                        theme={this.props.theme}
                        instance={`${this.props.adapterName}.${this.props.instance}`}
                        onClose={() => this.setState({ showFallbackSensors: false })}
                    />
                ) : null}
                {this.state.showPassports ? (
                    <DialogPassports
                        socket={this.props.socket}
                        theme={this.props.theme}
                        instance={`${this.props.adapterName}.${this.props.instance}`}
                        device={this.state.showPassports.device}
                        onClose={() => this.setState({ showPassports: null })}
                    />
                ) : null}
                {this.state.showVisuApp ? (
                    <DialogVisuApp
                        socket={this.props.socket}
                        instance={this.props.instance}
                        onClose={() => this.setState({ showVisuApp: false })}
                    />
                ) : null}
                {this.state.showRooms ? (
                    <DialogRooms
                        socket={this.props.socket}
                        instance={this.customKey}
                        onClose={(saved, count) => {
                            this.setState({ showRooms: false });
                            if (saved) {
                                this.offerUndo(I18n.t('rooms_saved', count), () => undoRooms(this.props.socket, saved));
                            }
                        }}
                    />
                ) : null}
                {this.renderEditFolder()}
                {this.renderDeleteDialog()}
                {this.renderUndo()}

                {/* Hide toolbar when only widgets are visible (gui-only or narrow split) */}
                {!(this.state.splitScreen !== 'off' && (narrow || this.state.splitScreen === 'gui')) &&
                    this.renderToolbar()}

                {this.state.splitScreen === 'gui' || (this.state.splitScreen === 'split' && narrow) ? (
                    <div
                        style={{
                            height: '100%',
                            overflow: 'auto',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                        }}
                    >
                        {this.renderWidgetsManager({
                            onBackToDevices: () => {
                                window.localStorage.setItem('Devices.splitScreen', 'off');
                                this.setState({ splitScreen: 'off' });
                            },
                        })}
                    </div>
                ) : this.state.splitScreen === 'split' ? (
                    <div
                        ref={this.splitContainerRef}
                        style={{
                            display: 'flex',
                            height: 'calc(100% - 57px)',
                            overflow: 'hidden',
                        }}
                    >
                        <div
                            style={{
                                width: this.state.splitLeftWidth || undefined,
                                flex: this.state.splitLeftWidth ? undefined : 1,
                                minWidth: ListDevices.MIN_SPLIT_LEFT_WIDTH,
                                overflow: 'auto',
                            }}
                        >
                            {this.renderDevices()}
                        </div>
                        {/* Draggable divider */}
                        <div
                            onMouseDown={this.onSplitDividerMouseDown}
                            style={{
                                width: 6,
                                cursor: 'col-resize',
                                background: this.state.splitDragging
                                    ? 'rgba(100,149,237,0.5)'
                                    : 'rgba(128,128,128,0.3)',
                                flexShrink: 0,
                                zIndex: 1,
                                transition: this.state.splitDragging ? undefined : 'background 0.2s',
                            }}
                            title={I18n.t('Drag to resize')}
                        />
                        <div
                            style={{
                                flex: 1,
                                minWidth: ListDevices.MIN_SPLIT_RIGHT_WIDTH,
                                overflow: 'auto',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                userSelect: this.state.splitDragging ? 'none' : undefined,
                            }}
                        >
                            {this.renderWidgetsManager()}
                        </div>
                        {/* Overlay to capture mouse while dragging */}
                        {this.state.splitDragging ? (
                            <div
                                style={{
                                    position: 'fixed',
                                    top: 0,
                                    left: 0,
                                    right: 0,
                                    bottom: 0,
                                    cursor: 'col-resize',
                                    zIndex: 9999,
                                }}
                            />
                        ) : null}
                    </div>
                ) : (
                    this.renderDevices()
                )}
            </div>
        );
    }

    render(): React.JSX.Element {
        if (this.state.loading) {
            return <Loader themeType={this.props.themeType} />;
        }
        // Do not allow to move elements on touch devices, as scroll could be misunderstood as reordering
        if (this.isTouchDevice) {
            return this.renderContent();
        }

        return (
            <DndWrapper
                onDragEnd={this.handleDragEnd}
                renderOverlay={data => {
                    const id = data.id as string;
                    const name = this.objects[id]?.common?.name
                        ? Utils.getObjectName(this.objects, id, I18n.getLanguage())
                        : getLastPart(id);
                    return (
                        <div
                            style={{
                                padding: '8px 16px',
                                background: this.props.themeType === 'dark' ? '#333' : '#fff',
                                color: this.props.themeType === 'dark' ? '#fff' : '#000',
                                border: '1px solid rgba(128,128,128,0.5)',
                                borderRadius: 4,
                                boxShadow: '0 2px 8px rgba(0,0,0,0.2)',
                                fontSize: 14,
                                whiteSpace: 'nowrap',
                            }}
                        >
                            {name}
                        </div>
                    );
                }}
            >
                {this.renderContent()}
            </DndWrapper>
        );
    }
}
