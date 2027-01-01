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
    ButtonBase,
    IconButton,
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableRow,
    Paper,
    Toolbar,
    InputAdornment,
    ListItemIcon,
    TextField,
    Tooltip,
    MenuItem,
    Select,
    Box,
    Switch,
    type SxProps,
} from '@mui/material';

import { MdAdd as IconAdd, MdModeEdit as IconEdit } from 'react-icons/md';

import type { IconType } from 'react-icons';

import {
    FaInfoCircle as IconInfo,
    FaPowerOff as IconOn,
    FaThermometerHalf as IconTemperature,
    FaLongArrowAltUp as IconUp,
    FaLongArrowAltDown as IconDown,
    FaPercentage as IconPercentage,
    FaPalette as IconColor,
    FaLightbulb as IconBulb,
    FaLockOpen as IconLock,
    FaThermometer as IconThermometer,
} from 'react-icons/fa';

import { HiLink } from 'react-icons/hi';

import {
    AssignmentOutlined as PassportIcon,
    FileCopy as CopyIcon,
    CreateNewFolder as CreateNewFolderIcon,
    PlayArrow,
    QrCode2 as QrCodeIcon,
    SensorsOutlined as SensorsIcon,
    VerticalSplit as VerticalSplitIcon,
    type SvgIconComponent,
} from '@mui/icons-material';

import { Types, type ExternalPatternControl, type ExternalDetectorState } from '@iobroker/type-detector';
import {
    Icon,
    Utils,
    I18n,
    Message as MessageDialog,
    Router,
    SelectWithIcon,
    type IobTheme,
    type AdminConnection,
    type ThemeType,
    type ThemeName,
    Loader,
    IconFilter,
    IconFolder,
    IconRefresh,
    IconTrash,
} from '@iobroker/gui-components';

import {
    copyDevice,
    findMainStateId,
    getAliasCommonType,
    getLastPart,
    getAddedChannelStates,
    getAutoStateName,
    getParentId,
    getSmartName,
    getStateCommonType,
    getStatesToCreate,
    inheritCommonFromSource,
    keepStateWhenCleared,
    normalizeStates,
    resolveAliasWrite,
    setSmartName,
} from '../Components/helpers/utils';
import {
    isFormulaChanged,
    isSameAliasSource,
    isStatesChanged,
    needsAutoStateName,
} from '../Components/helpers/aliasMapping';
import type { PatternControlEx, ListItem } from '../types';
import { getIconForRole } from '../Components/helpers/roleIcons';
import SmartDetector, { removeDuplicateStateIds, removeForeignAliasStates } from '../Devices/SmartDetector';
import DialogEdit from '../Dialogs/DialogEditDevice';
import DialogNew from '../Dialogs/DialogNewDevice';
import LocalUtils from '../Components/helpers/LocalUtils';
import DialogEditEnums from '../Dialogs/DialogEditEnums';
import DialogDeleteFolder from '../Dialogs/DialogDeleteFolder';
import DialogEditFolder from '../Dialogs/DialogEditFolder';
import TYPE_OPTIONS, { type ApplicationType, ICONS_TYPE } from '../Components/TypeOptions';
import DragWrapper from '../Components/DragWrapper';
import TypeIcon from '../Components/TypeIcon';
import DropWrapper from '../Components/DropWrapper';
import DialogImporter from '../Dialogs/DialogImporter';
import DialogFallbackSensors from '../Dialogs/DialogFallbackSensors';
import DialogPassports from '../Dialogs/DialogPassports';
import DialogVisuApp from '../Dialogs/DialogVisuApp';
import { type DialogEditPropertiesState } from '../Dialogs/DialogEditProperties';
import WidgetsManager from '../Components/WidgetsManager';

const colorOn = '#aba613';
const colorOff = '#444';
const colorSet = '#00c6ff';
const colorRead = '#00bc00';
const colorLinkedDevices = '#2cbd1c';
const colorNativeDevices = '#F1C40F';

let actionsTranslated = false;
const actionsMapping: Record<string, { color: string; icon: IconType; desc: string }> = {
    turnOn: { color: colorOn, icon: IconOn, desc: 'Turn on' },
    turnOff: { color: colorOff, icon: IconOn, desc: 'Turn off' },

    setTargetTemperature: { color: colorSet, icon: IconTemperature, desc: 'Set target temperature' },
    incrementTargetTemperature: { color: colorOn, icon: IconUp, desc: 'Increment target temperature' },
    decrementTargetTemperature: { color: colorOff, icon: IconDown, desc: 'Decrement target temperature' },

    setPercentage: { color: colorSet, icon: IconPercentage, desc: 'Set percentage' },
    incrementPercentage: { color: colorOn, icon: IconUp, desc: 'Increment percentage' },
    decrementPercentage: { color: colorOff, icon: IconDown, desc: 'Decrement percentage' },

    setColor: { color: colorSet, icon: IconColor, desc: 'Set color' },

    setColorTemperature: { color: colorSet, icon: IconBulb, desc: 'Set color temperature' },
    incrementColorTemperature: { color: colorOn, icon: IconUp, desc: 'Increment color temperature' },
    decrementColorTemperature: { color: colorOff, icon: IconDown, desc: 'Decrement color temperature' },

    getTargetTemperature: { color: colorRead, icon: IconThermometer, desc: 'Get target temperature' },
    getTemperatureReading: { color: colorRead, icon: IconThermometer, desc: 'Get actual temperature' },

    setLockState: { color: colorSet, icon: IconLock, desc: 'Set lock state' },
    getLockState: { color: colorRead, icon: IconLock, desc: 'Read lock state' },
};

const UNSUPPORTED_TYPES = [Types.unknown];

// Number of devices detected per chunk in updateListItems() before yielding to the browser,
// so detecting many devices does not block the main thread (UI freeze, esp. in Safari).
const DETECT_CHUNK = 10;

/**
 * A device that `createDevice` wrote and the user has not confirmed yet. The editor opens on the
 * fresh device automatically as the second step of the wizard: Save is enabled right away and
 * confirms the creation as it is, Cancel takes it back. Only that automatic opening keeps the
 * note — opening the device any other way, saving it once, or navigating elsewhere drops it.
 */
interface CreatedDevice {
    channelId: string;
    /**
     * The channel path was unused on the server when `createDevice` started. Then everything below
     * it was written during this creation — by `createDevice` itself, or by the editor's dialogs
     * that write straight away (add state, import state, edit state) — and the whole subtree can go.
     * If the path was taken (the object cache lagging behind the wizard's check), only what
     * `createDevice` itself wrote is removed, so a foreign object never loses its children.
     */
    wasFree: boolean;
    /** What `createDevice` wrote — the fallback when `wasFree` is false. */
    stateIds: string[];
    /** The enums `createDevice` put the channel into — the only ones it may leave when `wasFree` is false. */
    functions: string[];
    rooms: string[];
}

interface InternalObject {
    common: {
        name: string;
        nondeletable?: boolean;
        color?: string | null;
        icon?: string | null | React.JSX.Element;
        noEdit?: boolean;
        showId?: boolean;
        importer?: boolean;
    };
    native?: {
        originalId?: string;
    };
    obj?: ioBroker.Object;
    type?: ioBroker.ObjectType;
    role?: string | null;
}

const prepareList = (
    data: Record<string, InternalObject>,
    root: string | null,
    objects: Record<string, ioBroker.Object>,
): ListItem[] => {
    const result: ListItem[] = [];
    const ids: string[] = Object.keys(data);
    root ||= '';

    // place common and global scripts at the end
    ids.sort();

    for (let i = 0; i < ids.length; i++) {
        const obj = data[ids[i]];
        const parts = ids[i].split('.');
        parts.pop();

        let icon = obj.common.icon || null;
        if (icon && typeof icon === 'string' && !icon.includes('/')) {
            icon = `../../adapter/${(obj.obj?._id || ids[i]).split('.')[0]}/${icon}`;
        }

        result.push({
            id: obj.obj?._id || ids[i],
            title: Utils.getObjectName(data as unknown as Record<string, ioBroker.Object>, ids[i], I18n.getLanguage()),
            icon,
            color: obj.common.color || null,
            depth: parts.length - 1,
            type: obj.type,
            role: obj.role,
            obj: obj.obj,
            noEdit: !!obj?.common.noEdit,
            showId: !!obj?.common.showId,
            importer: !!obj?.common.importer,
            originalId: obj?.native?.originalId || null,
            parent: parts.length > 2 ? parts.join('.') : null,
            // instance: obj.common?.engine ? parseInt(obj.common.engine.split('.').pop(), 10) || 0 : null,
            index: 0,
        });
    }

    // Place all folder-less items at start
    result
        .sort((a, b) => {
            if (a.title === b.title) {
                return 0;
            }
            return a.title > b.title ? 1 : -1;
        })
        .sort((a, b) => {
            if (a.id === 'alias.0.automatically_detected' && b.type === 'folder') {
                return 1;
            }
            if (b.id === 'alias.0.automatically_detected' && a.type !== 'folder') {
                return -1;
            }
            if (b.id === 'alias.0.automatically_detected' && a.type === 'folder') {
                return -1;
            }
            if (a.id === 'alias.0.linked_devices' && b.type === 'folder') {
                return 1;
            }
            if (b.id === 'alias.0.linked_devices' && a.type !== 'folder') {
                return -1;
            }
            if (b.id === 'alias.0.linked_devices' && a.type === 'folder') {
                return -1;
            }
            return 0;
        })
        .sort((a, b) => {
            if (!a.parent && a.type !== 'folder' && !b.parent && b.type !== 'folder') {
                if (a.title === b.title) {
                    return 0;
                }
                return a.title > b.title ? 1 : -1;
            }
            if (!a.parent && a.type !== 'folder') {
                return 1;
            }
            if (!b.parent && b.type !== 'folder') {
                return -1;
            }
            return 0;
        });

    // Fill all indexes
    result.forEach((item, i) => (item.index = i));

    let modified: boolean;
    const regEx = new RegExp(`^${root.replace(/\./g, '\\.')}`);
    do {
        modified = false;

        // check if all parents exist
        result.forEach(item => {
            if (item.parent) {
                const parent = result.find(it => it.id === item.parent);
                if (!parent) {
                    let obj: ioBroker.Object = { common: {} } as ioBroker.Object;
                    if (item.id.startsWith('linkeddevices.')) {
                        obj = objects[getParentId(item.id)];
                    }
                    const parts = item.parent.split('.');
                    parts.pop();
                    result.push({
                        id: item.parent,
                        title: root ? item.parent.replace(regEx, '') : item.parent.split('.').pop() || '',
                        depth: parts.length - 1,
                        type: 'folder',
                        obj,
                        noEdit: false,
                        showId: false,
                        originalId: obj?.native?.originalId || null,
                        importer: false,
                        parent: parts.length >= 2 ? parts.join('.') : null,
                    });
                    modified = true;
                }
            }
        });
    } while (modified);

    // Fill all parentIndex
    result.forEach(item => {
        if (item.parent) {
            const parent = result.find(it => it.id === item.parent);
            if (parent) {
                item.parentIndex = parent.index;
            }
        }
    });

    return result;
};

const WIDTHS = [1350, 1050, 950, 1250, 600, 500, 450];

/**
 * Minimum windowWidth to show each optional column.
 *  Hide order (first hidden as screen shrinks): Function → Room → Type → States
 */
const COL_FUNC = 1250;
const COL_ROOM = 1100;
const COL_TYPE = 1000;
const COL_STATES = 900;

const ALIAS = 'alias.';
const LINKEDDEVICES = 'linkeddevices.';
const IS_CHROME = /Chrome/.test(navigator.userAgent) && /Google Inc/.test(navigator.vendor);

const styles: Record<string, any> = {
    tab: {
        width: '100%',
        height: '100%',
    },
    column: {
        display: 'inline-block',
        verticalAlign: 'top',
        marginRight: 20,
        height: '100%',
        overflow: 'hidden',
    },
    columnDiv: {
        height: 'calc(100% - 40px)',
        overflow: 'auto',
        minWidth: 300,
    },
    filter: {
        margin: 0,
    },
    button: {
        marginRight: 20,
    },
    buttonLinkedDevices: {
        background: '#17faff',
    },
    devLineExpand: {
        marginRight: 10,
    },
    devLineEnabled: {
        position: 'absolute',
        right: 0,
        top: 0,
    },
    devLineEdit: {
        position: 'absolute',
        top: 5,
        right: 50,
    },
    devLineDelete: {
        position: 'absolute',
        top: 5,
        right: 0,
    },
    devLineName: {},
    devLineNumber: {
        display: 'inline-block',
        verticalAlign: 'middle',
        width: 15,
    },
    editedId: {
        fontStyle: 'italic',
    },
    enumLineSubName: {
        fontStyle: 'italic',
    },
    devLine: {
        height: 48,
        width: '100%',
        position: 'relative',
    },
    devLineDescription: {
        display: 'block',
        fontStyle: 'italic',
        fontSize: 12,
    },
    devLineActions: {
        fontStyle: 'italic',
        fontSize: 12,
        paddingLeft: 50,
        display: 'inline-block',
    },
    devLineProgress: {
        position: 'absolute',
        top: 0,
        left: 0,
    },
    channelLineActions: {
        width: 80,
    },
    devLineNameBlock: {
        display: 'inline-block',
        width: 'calc(100% - 350px)',
    },
    devModified: {
        fontStyle: 'italic',
    },
    actionIcon: {
        width: 16,
    },
    devSubLine: {
        position: 'relative',
        height: 48,
    },
    devSubLineName: {
        marginLeft: 5,
        marginTop: 14,
        display: 'inline-block',
        fontSize: 13,
        width: 'calc(100% - 400px)',
    },
    devSubSubLineName: {
        fontSize: 8,
        fontStyle: 'italic',
        display: 'block',
    },
    devSubLineByOn: {
        marginLeft: 5,
    },
    devSubLineDelete: {
        position: 'absolute',
        top: 12,
        right: 12,
        padding: 0,
    },
    devSubLineEdit: {
        position: 'absolute',
        top: 12,
        right: 62,
        padding: 0,
    },
    devSubLineTypeTitle: {
        marginTop: 0,
    },
    orderSelector: {
        marginRight: 10,
    },
    paperTable: {
        width: '100%',
        height: 'calc(100% - 57px)',
        overflowX: 'hidden',
        overflowY: 'auto',
        marginTop: 5,
    },
    tableIconImg: {
        width: 20,
        height: 20,
    },
    tableIcon: (theme: IobTheme): SxProps => ({
        width: 24,
        height: 24,
        display: 'flex',
        p: '2px',
        background: theme.palette.mode === 'dark' ? '#3b3b3b' : '#e0e0e0',
        borderRadius: '3px',
        alignItems: 'center',
        justifyContent: 'center',
        color: theme.palette.mode === 'dark' ? '#FFF' : '#000',
    }),
    tableNameCell: {
        whiteSpace: 'nowrap',
        width: IS_CHROME ? undefined : 150,
        textOverflow: 'ellipsis',
    },
    tableSmartName: {
        fontSize: 10,
        opacity: 0.8,
    },
    tableIdCell: {
        whiteSpace: 'nowrap',
        textOverflow: 'ellipsis',
        maxWidth: 150,
        overflow: 'hidden',
        direction: 'rtl',
        textAlign: 'left',
    },
    headerCell: {
        fontWeight: 'bold',
    },
    tableExpandIconCell: {
        padding: 0,
        width: 40,
    },
    tableIconCell: {
        padding: 0,
        width: 40,
    },
    tableEditButtonCell: {
        padding: 0,
        width: 40,
    },
    buttonsCellHeader: {
        width: 124,
    },
    toggleCellHeader: {
        width: 60,
        padding: 0,
    },
    toggleCell: {
        width: 60,
        padding: '0 !important',
    },
    buttonsCell: {
        width: IS_CHROME ? undefined : 124,
        padding: '0 !important',
    },
    tableGroupCell: {
        fontWeight: 'bold',
        fontSize: 18,
        color: '#FFF',
        cursor: 'pointer',
        textTransform: 'uppercase',
    },
    tableExpandIcon: {
        marginRight: 5,
        marginLeft: 10,
        marginTop: 6,
        color: '#FFF',
        width: 20,
        height: 20,
        cursor: 'pointer',
    },
    tableGroupIcon: {
        height: 20,
        marginRight: 5,
        color: '#ffffff',
    },

    enumsEdit: {
        minHeight: 20,
        minWidth: 100,
        textAlign: 'left',
        justifyContent: 'left',
        p: '3px',
        whiteSpace: 'nowrap',
        '&:hover, &$focusVisible': {
            zIndex: 1,
            opacity: 0.7,
            borderRadius: '3px',
            background: 'gray',
        },
    },
    wrapperButtonEnum: {
        maxWidth: 200,
        display: 'flex',
        overflow: 'hidden',
    },
    wrapperButton: {
        display: 'flex',
        justifyContent: 'flex-end',
        width: 136,
    },
    emptyBlock: {
        width: 34,
    },
    displayFlex: {
        display: 'flex',
        alignItems: 'center',
    },
    iconCommon: {
        width: 20,
        height: 20,
        position: 'absolute',
        top: 10,
        left: 8,
        opacity: 0.8,
    },
    iconStyle: {
        position: 'relative',
        minWidth: 24,
    },
    fontStyle: {
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        fontWeight: 'bold',
        '@media screen and (max-width: 440px)': {
            fontSize: 11,
        },
    },
    wrapperTitleAndId: {
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        '@media screen and (max-width: 360px)': {
            maxWidth: 120,
        },
        '@media screen and (max-width: 440px)': {
            maxWidth: 150,
        },
        '@media screen and (max-width: 500px)': {
            maxWidth: 200,
        },
    },
    fontStyleId: {
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        fontWeight: 'bold',
        fontSize: 9,
        opacity: 0.6,
        fontStyle: 'italic',
        '@media screen and (max-width: 440px)': {
            fontSize: 7,
        },
    },
    wrapperIconEnumCell: {
        display: 'flex',
        alignItems: 'center',
        marginLeft: 3,
        marginRight: 3,
    },
    enumIcon: {
        width: 16,
        height: 16,
    },
    iconInSelect: {
        marginRight: 4,
    },
    nameEnumCell: {
        marginLeft: 3,
    },
    emptyBlockFlex: {
        flexGrow: 1,
    },
    wrapperName: {
        fontWeight: 800,
        display: 'flex',
        alignItems: 'center',
        mr: '10px',
        '@media screen and (max-width: 700px)': {
            ml: '10px',
        },
        '@media screen and (max-width: 440px)': {
            '& span': {
                display: 'none',
            },
        },
    },
    table: (theme: IobTheme): SxProps => ({
        '& th': {
            // Taken from the palette instead of being picked per theme name: the previous list only
            // knew "dark" and "blue", so every new theme - "modernDark" above all - fell into the
            // final branch and got a white header on a dark table.
            background: theme.palette.background.paper,
        },
    }),
    spaceBetween: {
        justifyContent: 'space-between',
    },
    iconWrapper: {
        display: 'flex',
        alignItems: 'center',
    },
    iconStyleType: {
        width: 16,
        height: 16,
        margin: '0 3px',
    },
    emptyIcon: {
        width: 16,
        height: 16,
        margin: '0 3px',
    },
    typeCellNameAndIcon: {
        display: 'flex',
        alignItems: 'center',
    },
    iconOpen: {
        transform: 'skew(147deg, 183deg) scale(0.5) translate(-43px, 11px)',
    },
    hoverRow: (theme: IobTheme): SxProps => ({
        // Safari: `transform: scale(1)` promotes every row to its own compositing layer
        // (~one GPU layer per device row), and the animated `::after` overlay forces a
        // full-width row repaint on hover — together they make the list very laggy in Safari
        // (fine in Firefox/Chrome). Plain row-background hover keeps it cheap. Also fixes the
        // dark-mode "big block" hover artifact (#464).
        '&:hover': {
            // Theme-aware hover: a fixed white overlay is nearly invisible on light themes,
            // so use the MUI action.hover token (as elsewhere in this app) which adapts to
            // the palette mode.
            background: theme.palette.action.hover,
        },
    }),
    selected: (theme: IobTheme): SxProps => ({
        background: theme.palette.mode === 'dark' ? theme.palette.primary.dark : theme.palette.primary.light,
    }),
    // The rows of an opened folder slide out from under it, like in the object browser. One-time
    // animation on mount, so no row keeps a compositing layer afterwards (see `hoverRow` for Safari).
    rowSlideIn: {
        '@keyframes devicesRowSlideIn': {
            from: { opacity: 0, transform: 'translateY(-8px)' },
            to: { opacity: 1, transform: 'none' },
        },
        animation: 'devicesRowSlideIn 0.2s ease-out',
        '@media (prefers-reduced-motion: reduce)': {
            animation: 'none',
        },
    },
    wrapperHeadButtons: {
        display: 'flex',
        overflowY: 'auto',
        marginRight: 'auto',
    },
    hide700: {
        '@media screen and (max-width: 700px)': {
            display: 'none',
        },
    },
    filterType: {
        minWidth: 100,
    },
    searchText: {
        color: 'orange',
    },
    textStyle: {
        overflow: 'hidden',
        whiteSpace: 'nowrap',
        padding: '0 16px 0 16px',
    },
    cell: {
        paddingTop: 0,
        paddingRight: 24,
        paddingBottom: 0,
    },
    cellMobile: {
        paddingTop: 6,
        paddingRight: 24,
        paddingBottom: 6,
    },
};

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
    expandedIDs: string[] | null;

    windowWidth: number;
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
    filter: {
        func: string;
        room: string;
        type: Types | '_' | '';
        text: string;
        noInfo: boolean;
    };
    selected: string;
    iotInstance: string;
    iotNoCommon: boolean;
    showImporterDialog: ListItem | null;
    showFallbackSensors: boolean;
    /** The device passports: all of them or those of a device */
    showPassports: { device?: { id: string; name: string } } | null;
    showVisuApp: boolean;
    showEditFolder?: ioBroker.Object;
    newFolder: boolean;
    onlyAliases: boolean;
    updating: string[];

    deleteFolderAndDevice: null | { id: string; device?: false } | { index: number; device: true };
    /** 'off' = device list only, 'split' = both panels, 'gui' = widget preview only */
    splitScreen: 'off' | 'split' | 'gui';
    splitLeftWidth: number | null;
    splitDragging: boolean;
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
    private readonly customKey = `${this.props.adapterName}.${this.props.instance}`;

    private updateTimeout: ReturnType<typeof setTimeout> | null = null;
    private resizeTimer: ReturnType<typeof setTimeout> | null = null;
    private deleteTimeout: ReturnType<typeof setTimeout> | null = null;
    private filterTimer: ReturnType<typeof setTimeout> | null = null;

    private enumIDs: string[] = [];

    private objects: Record<string, ioBroker.Object>;

    private instances: ioBroker.AdapterObject[];

    private enumObj: Record<string, ioBroker.EnumObject>;

    private prefix: string = 'alias.0';

    private typesWords: Partial<Record<Types, string>> = {};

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

    constructor(props: ListDevicesProps) {
        super(props);

        if (!actionsTranslated) {
            Object.keys(actionsMapping).forEach(a => (actionsMapping[a].desc = I18n.t(actionsMapping[a].desc)));
            actionsTranslated = true;
        }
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
            listItems: [],
            expandedIDs,

            windowWidth: window.innerWidth,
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
            newFolder: false,
            onlyAliases: false,
            updating: [],
            deleteFolderAndDevice: null,
            splitScreen:
                (window.localStorage.getItem('Devices.splitScreen') as 'off' | 'split' | 'gui') ||
                (window.localStorage.getItem('Devices.splitScreen') === 'true' ? 'split' : 'off'),
            splitLeftWidth: parseFloat(window.localStorage.getItem('Devices.splitLeftWidth') || '0') || null,
            splitDragging: false,
        };

        this.inputRef = createRef();
        this.splitContainerRef = createRef();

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

    setStateAsync(newState: Partial<ListDevicesState>): Promise<void> {
        return new Promise<void>(resolve => this.setState(newState as ListDevicesState, () => resolve()));
    }

    componentDidMount(): void {
        window.addEventListener('resize', this.onResize, false);
        void this.props.socket.subscribeObject('*', this.onObjectChanged);
        window.addEventListener('hashchange', this.onHashChange, false);
        // Leftover from when folder deletion could be suppressed for 5 minutes — it is always
        // confirmed now, so the timestamp is never read again.
        window.localStorage.removeItem('DeleteFolderTime');

        setTimeout(() => {
            const el = document.getElementById(`td_${this.state.selected}`);
            el?.scrollIntoView({ block: 'center' });
        }, 300);
    }

    componentWillUnmount(): void {
        window.removeEventListener('resize', this.onResize, false);
        window.removeEventListener('hashchange', this.onHashChange, false);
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

    onToggleGuiEnabled = async (channelId: string): Promise<void> => {
        const obj = await this.props.socket.getObject(channelId);
        if (!obj) {
            return;
        }
        obj.common ||= {} as ioBroker.StateCommon;
        obj.common.custom ||= {};
        obj.common.custom[this.customKey] ||= {};
        obj.common.custom[this.customKey].enabled = !obj.common.custom[this.customKey].enabled;
        await this.props.socket.setObject(channelId, obj);
        // Update local cache so the UI re-renders immediately
        this.objects[channelId] = obj;
        this.forceUpdate();
    };

    disabledButtons(): boolean {
        return (
            this.state.selected.startsWith('alias.0.automatically_detected') ||
            this.state.selected.startsWith('alias.0.linked_devices') ||
            (!!this.state.selected && !this.state.selected.startsWith('alias.0'))
        );
    }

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
        const idsInEnums: string[] = [];

        this.enumIDs.forEach(en => {
            const e = this.enumObj[en];
            e?.common?.members?.forEach(id => !idsInEnums.includes(id) && idsInEnums.push(id));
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
                !idsInEnums.includes(keys[i])
            ) {
                if (this.objects[keys[i]].type === 'device') {
                    idsInEnums.push(keys[i]);
                } else if (this.objects[keys[i]].type === 'channel') {
                    const parentId = getParentId(keys[i]);
                    // if parent was not yet included
                    if (!this.objects[parentId] || !idsInEnums.includes(parentId)) {
                        idsInEnums.push(keys[i]);
                    }
                }
            }
        }

        idsInEnums.sort();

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
        // undescribable device must not cost the whole list (see updateEnumsForOneDevice).
        for (let d = devices.length - 1; d >= 0; d--) {
            if (!this.updateEnumsForOneDevice(devices[d], this.funcEnums, this.roomsEnums)) {
                devices.splice(d, 1);
            }
        }

        const listItems = this.onObjectsGenerate(
            this.objects || {},
            JSON.parse(JSON.stringify(devices)) as PatternControlEx[],
        );

        let expandedIDs: string[] | null = this.state.expandedIDs;
        if (expandedIDs === null) {
            expandedIDs = [];
            listItems.forEach(
                item => item.parent && !expandedIDs!.includes(item.parent) && expandedIDs!.push(item.parent),
            );
        }

        this.applyFilter(listItems, devices);

        await this.setStateAsync({ devices, expandedIDs, listItems, loading: false, browse: false });

        // One-time workarounds for alias states written by older versions: the min/max placeholder
        // (issue #22), the pattern's value list (issue #654), the missing read/write (issue #535)
        // and the write claim a read-only source never backed. One after the other rather than side
        // by side — they all read a state object and write it back, so on a state that needs two of
        // them the later write would drop the earlier one's change.
        void this.fixThermostatAliasRanges(devices)
            .then(() => this.fixAliasStateLists(devices))
            .then(() => this.fixMissingReadWrite(devices))
            .then(() => this.fixAliasWriteClaims(devices));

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

    onObjectsGenerate = (objects: Record<string, ioBroker.Object>, devices: PatternControlEx[]): ListItem[] => {
        this.prefix = this.props.prefix || 'alias.0';

        const keys = Object.keys(objects).sort();

        const prefix = this.prefix.startsWith('alias.') ? this.prefix.replace(/\d+$/, '') : this.prefix; // alias.0 => alias.

        const ids: string[] = [];

        for (let j = 0; j < keys.length; j++) {
            const id = keys[j];
            if (id < prefix) {
                // skip all before prefix
            } else if (
                id.startsWith(prefix) &&
                objects[id]?.common &&
                (objects[id].type === 'channel' || objects[id].type === 'device' || objects[id].type === 'folder')
            ) {
                let parentId;
                // getParentId
                if (objects[id].type === 'channel' || objects[id].type === 'device' || objects[id].type === 'folder') {
                    parentId = id;
                } else {
                    parentId = getParentId(id);
                }

                if (parentId && !ids.includes(parentId)) {
                    ids.push(parentId);
                }
            } else if (id > `${prefix}\u9999`) {
                // stop after prefix
                break;
            }
        }

        this.typesWords = {};

        Object.keys(Types)
            .filter(id => !UNSUPPORTED_TYPES.includes(id as Types))
            .forEach(typeId => (this.typesWords[typeId as Types] = I18n.t(`type-${Types[typeId as Types]}`)));

        const stateIds: Record<string, InternalObject> = {};
        const language = I18n.getLanguage();

        ids.forEach(id => {
            let icon = objects[id]?.common?.icon || this.searchIcon(id);
            if (icon && !icon.includes('/')) {
                // add adapter prefix
                const parts = id.split('.');
                icon = `../../adapter/${parts[0]}/${icon}`;
            }

            stateIds[id] = {
                common: {
                    name: objects[id]?.type === 'folder' ? Utils.getObjectName(objects, id, language) : getLastPart(id),
                    nondeletable: true,
                    color: objects[id]?.common?.color || undefined,
                    icon,
                },
                obj: objects[id],
                type: objects[id].type,
                role: objects[id].type !== 'folder' && objects[id].common ? objects[id].common.role || null : null,
            };
        });

        stateIds[`${this.prefix}.automatically_detected`] = {
            common: {
                name: I18n.t('Automatically detected'),
                nondeletable: true,
                noEdit: true,
                showId: true,
            },
            type: 'folder',
        };

        const devicesArr = (devices || this.state.devices).filter(
            ({ channelId }) => !channelId.startsWith('alias.0') && !channelId.startsWith('linkeddevices.0'),
        );

        devicesArr.forEach(device => {
            const [adapter, instance] = device.channelId.split('.');
            const name = `${adapter}-${instance}`;
            if (!stateIds[`${this.prefix}.automatically_detected.${name}`]) {
                const instances = this.instances.find(inst => inst._id.replace('system.adapter.', '') === adapter);
                stateIds[`${this.prefix}.automatically_detected.${name}`] = {
                    common: {
                        name,
                        nondeletable: true,
                        icon: instances?.common?.extIcon || this.searchIcon(device.channelId),
                        noEdit: true,
                        showId: true,
                        importer: true,
                    },
                    // obj: instances,
                    type: 'folder',
                };
            }
        });

        devicesArr.forEach(device => {
            const [adapter, instance] = device.channelId.split('.');
            const name = `${adapter}-${instance}`;
            stateIds[`${this.prefix}.automatically_detected.${name}.${device.channelId.replace(/[\s.,%]/g, '')}`] = {
                common: {
                    name: Utils.getObjectName(objects, device.channelId, language),
                    nondeletable: true,
                    color: objects[device.channelId]?.common?.color || undefined,
                    icon: objects[device.channelId]?.common?.icon || this.searchIcon(device.channelId),
                },
                obj: objects[device.channelId],
                type: objects[device.channelId]?.type,
                role: device.type,
            };
        });

        if (this.state.linkeddevices) {
            let devicesArrLinkeddevices = devices || this.state.devices;

            devicesArrLinkeddevices = devicesArrLinkeddevices.filter(({ channelId }) =>
                channelId.startsWith('linkeddevices.0'),
            );

            stateIds[`${this.prefix}.linked_devices`] = {
                common: {
                    name: I18n.t('Linked devices'),
                    nondeletable: true,
                    noEdit: true,
                    showId: true,
                    icon: <HiLink style={{ ...styles.iconCommon, color: 'black' }} />,
                },
                type: 'folder',
            };

            devicesArrLinkeddevices.forEach(device => {
                let icon = objects[device.channelId]?.common?.icon
                    ? objects[device.channelId].common.icon
                    : this.searchIcon(device.channelId);
                if (icon && !icon.includes('/')) {
                    // add adapter prefix
                    const parts = device.channelId.split('.');
                    icon = `../../adapter/${parts[0]}/${icon}`;
                }

                stateIds[`${this.prefix}.linked_devices.${device.channelId.replace('linkeddevices.0.', '')}`] = {
                    common: {
                        name: Utils.getObjectName(objects, device.channelId, language),
                        nondeletable: true,
                        color: objects[device.channelId]?.common?.color || undefined,
                        icon,
                    },
                    obj: objects[device.channelId],
                    type: objects[device.channelId]?.type,
                    role: device.type,
                };
            });
        }

        return prepareList(stateIds, null, objects);
    };

    /**
     * Fill in the channel id, enums, name and icon of one detected device.
     *
     * @param device Detected device
     * @param funcEnums Function enum ids; read from `enumIDs` when not passed
     * @param roomsEnums Room enum ids; read from `enumIDs` when not passed
     * @returns whether the device could be described. Everything below the channel — enums, name,
     * icon — is derived from the mandatory state, so a device without one cannot be listed and the
     * caller drops it.
     */
    updateEnumsForOneDevice(
        device: PatternControlEx,
        funcEnums?: string[] | null,
        roomsEnums?: string[] | null,
    ): boolean {
        funcEnums ||= this.enumIDs.filter(id => id.startsWith('enum.functions.'));
        roomsEnums ||= this.enumIDs.filter(id => id.startsWith('enum.rooms.'));
        if (!device) {
            return false;
        }
        const mainStateId = findMainStateId(device);
        if (!mainStateId) {
            // Reachable: `chart` is the one type-detector pattern that declares no mandatory state
            // at all, so an echarts object that is a member of a room or function is detected and
            // arrives here. Throwing aborted the whole list rebuild before `loading` was cleared,
            // and `onObjectChanged` returns early while `loading` is set, so nothing retried: the
            // devices tab stayed on its loading spinner for good — including every device already
            // processed. The backend twin `resolveChannelId` (src/lib/WidgetsManagement.ts) skips
            // such a device instead, and this now does the same.
            return false;
        }

        const statesCount = device.states.filter(state => state.id).length;
        let channelId = mainStateId;
        if (
            mainStateId.includes('.') &&
            (statesCount > 1 || channelId.startsWith(ALIAS) || channelId.startsWith(LINKEDDEVICES))
        ) {
            channelId = getParentId(mainStateId);
            if (
                !this.objects[channelId]?.common ||
                (this.objects[channelId].type !== 'channel' &&
                    this.objects[channelId].type !== 'device' &&
                    this.objects[channelId].type !== 'folder')
            ) {
                channelId = mainStateId;
            }
        }

        device.channelId = channelId;

        const functions = funcEnums.filter(id => {
            const obj = this.objects[id];
            return (
                obj?.common?.members &&
                (obj.common.members.includes(device.channelId) ||
                    (mainStateId && obj.common.members.includes(mainStateId)))
            );
        });

        const rooms = roomsEnums.filter(id => {
            const obj = this.objects[id];
            return (
                obj?.common?.members &&
                (obj.common.members.includes(device.channelId) ||
                    (mainStateId && obj.common.members.includes(mainStateId)))
            );
        });

        device.functions = functions;
        device.functionsNames = functions
            .map(id => Utils.getObjectNameFromObj(this.objects[id], null, { language: I18n.getLanguage() }))
            .join(', ');
        device.rooms = rooms;
        device.roomsNames = rooms
            .map(id => Utils.getObjectNameFromObj(this.objects[id], null, { language: I18n.getLanguage() }))
            .join(', ');
        device.name = LocalUtils.getObjectName(this.objects, device.channelId, null, null, this.enumIDs);

        device.icon =
            Utils.getObjectIcon(device.channelId, this.objects[device.channelId]) || this.searchIcon(device.channelId);

        device.color = this.objects[device.channelId]?.common?.color || null;

        if (!device.icon) {
            const parts = device.channelId.split('.');
            parts.pop();
            const deviceId = parts.join('.');

            if (
                this.objects[deviceId] &&
                (this.objects[deviceId].type === 'channel' || this.objects[deviceId].type === 'device')
            ) {
                device.icon =
                    Utils.getObjectIcon(deviceId, this.objects[deviceId]) || this.searchIcon(device.channelId);
            }
        }
        // all new created or modified objects will be reported to onObjectChange and there is no need to update
        return true;
    }

    searchIcon = (channelId: string): string | null => {
        if (!this.objects) {
            return null;
        }
        let icon = null;
        if (channelId) {
            // check the parent
            if (channelId && channelId.split('.').length > 2) {
                const channelObj = this.objects[channelId];
                if (
                    channelObj &&
                    (channelObj.type === 'channel' || channelObj.type === 'device' || channelObj.type === 'state')
                ) {
                    if (channelObj.common?.icon) {
                        icon = channelObj.common?.icon;
                    } else {
                        // check the parent
                        const deviceId = getParentId(channelId);
                        if (deviceId && deviceId.split('.').length > 2) {
                            const arrayParent = deviceId.split('.');
                            let parentId: string | null = deviceId;
                            for (let i = 0; i < arrayParent.length - 2; i++) {
                                if (parentId) {
                                    const deviceObj = this.objects[parentId];
                                    if (deviceObj && (deviceObj.type === 'channel' || deviceObj.type === 'device')) {
                                        if (deviceObj.common?.icon) {
                                            icon = deviceObj.common?.icon;
                                            break;
                                        }
                                    }
                                    parentId = getParentId(parentId);
                                }
                            }
                        }
                    }
                }
            }
        }

        const imagePrefix = '../..';

        const objects = this.objects;
        const cIcon = icon;
        const id = channelId;

        if (cIcon?.includes('.') && !cIcon.includes('data:image/')) {
            let instance;
            if (objects[id].type === 'instance' || objects[id].type === 'adapter') {
                icon = `${imagePrefix}/adapter/${objects[id].common.name}/${cIcon}`;
            } else if (id && id.startsWith('system.adapter.')) {
                instance = id.split('.', 3);
                if (cIcon[0] === '/') {
                    instance[2] += cIcon;
                } else {
                    instance[2] += `/${cIcon}`;
                }
                icon = `${imagePrefix}/adapter/${instance[2]}`;
            } else {
                instance = id.split('.', 2);
                if (cIcon[0] === '/') {
                    instance[0] += cIcon;
                } else {
                    instance[0] += `/${cIcon}`;
                }
                icon = `${imagePrefix}/adapter/${instance[0]}`;
            }
        }
        return icon;
    };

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

    renderEnumCell(values: string[], enums: string[], index: number): React.JSX.Element {
        const objs = values.map(id => ({
            icon: Utils.getObjectIcon(id, this.objects[id]),
            name: Utils.getObjectName(this.objects, id, I18n.getLanguage()),
            id,
        }));

        const content = objs.map(obj => (
            <div
                style={styles.wrapperIconEnumCell}
                key={obj.id}
            >
                {obj.icon && (
                    <Icon
                        style={styles.enumIcon}
                        src={obj.icon}
                        alt={obj.id}
                    />
                )}
                <div style={styles.nameEnumCell}>{obj.name}</div>
            </div>
        ));

        return (
            <Tooltip
                title={content}
                slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
            >
                <ButtonBase
                    focusRipple
                    onClick={() => this.onEditEnum(values, enums, index)}
                    sx={styles.enumsEdit}
                >
                    <div style={styles.wrapperButtonEnum}>
                        {objs.map(obj => (
                            <div
                                style={styles.wrapperIconEnumCell}
                                key={obj.id}
                            >
                                {obj.icon && (
                                    <Icon
                                        style={styles.enumIcon}
                                        src={obj.icon}
                                        alt={obj.id}
                                    />
                                )}
                                <div style={styles.nameEnumCell}>{obj.name}</div>
                            </div>
                        ))}
                    </div>
                </ButtonBase>
            </Tooltip>
        );
    }

    static renderTypeCell(type: Types): React.JSX.Element {
        return (
            <div style={{ ...styles.wrapperIconEnumCell, ...styles.spaceBetween }}>
                <div style={styles.typeCellNameAndIcon}>
                    <TypeIcon
                        style={styles.enumIcon}
                        type={type}
                    />
                    <div style={styles.nameEnumCell}>{I18n.t(`type-${type}`)}</div>
                </div>
                <div style={styles.iconWrapper}>
                    {TYPE_OPTIONS[type]
                        ? Object.keys(TYPE_OPTIONS[type]).map(key =>
                              TYPE_OPTIONS[type][key as ApplicationType] ? (
                                  <Icon
                                      key={key}
                                      style={styles.iconStyleType}
                                      src={ICONS_TYPE[key as ApplicationType]}
                                      title={I18n.t('Supported by "%s"', key)}
                                  />
                              ) : (
                                  <div
                                      key={key}
                                      style={styles.emptyIcon}
                                  />
                              ),
                          )
                        : null}
                </div>
            </div>
        );
    }

    static saveExpanded(expandedIDs: string[]): void {
        window.localStorage.setItem('IDs.expanded', JSON.stringify(expandedIDs));
    }

    toggleExpanded(id: string, open?: boolean): void {
        const expandedIDs = (this.state.expandedIDs || []).slice();
        const pos = expandedIDs.indexOf(id);
        if (pos === -1) {
            expandedIDs.push(id);
            expandedIDs.sort();
        } else if (!open) {
            expandedIDs.splice(pos, 1);
        }
        this.setState({ expandedIDs });
        ListDevices.saveExpanded(expandedIDs);
    }

    applyFilter(
        listItems: ListItem[],
        devices?: PatternControlEx[],
        filter?: {
            func: string;
            room: string;
            type: Types | '_' | '';
            text: string;
            noInfo: boolean;
        },
    ): void {
        filter ||= this.state.filter;
        devices ||= this.state.devices;

        let setState: boolean | undefined;
        if (!listItems) {
            listItems = JSON.parse(JSON.stringify(this.state.listItems));
            setState = true;
        }

        // hasVisibleChildren
        // visible
        listItems.forEach(item => {
            const device = devices.find(el => el.channelId === item.id);
            item.visible = true;

            if (device) {
                if (filter.type && device.type !== filter.type) {
                    item.visible = false;
                } else if (filter.room && !device.rooms.includes(filter.room)) {
                    item.visible = false;
                } else if (filter.func && !device.functions.includes(filter.func)) {
                    item.visible = false;
                } else if (filter.noInfo && device.type === 'info') {
                    item.visible = false;
                }
            }

            if (
                item.visible &&
                filter.text &&
                !item.title.toLowerCase().includes(filter.text) &&
                !item.id.toLowerCase().includes(filter.text)
            ) {
                item.visible = false;
            }
        });

        const someFilterActive = filter.type || filter.func || filter.room || filter.text;

        let someChanges = false;
        const folders = listItems.filter(item => item.type === 'folder');
        do {
            someChanges = false;
            for (let f = 0; f < folders.length; f++) {
                const item = folders[f];
                item.hasVisibleChildren = listItems.filter(_item => _item.parent === item.id && _item.visible).length;
                if (someFilterActive && !item.hasVisibleChildren && item.visible) {
                    item.visible = false;
                    someChanges = true;
                }
            }
        } while (someChanges);

        if (setState) {
            this.setState({ listItems });
        }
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
                            if (_deleteFolderAndDevice.device) {
                                void this.deleteDevice(_deleteFolderAndDevice.index);
                            } else {
                                void this.props.socket.delObjects(_deleteFolderAndDevice.id, true);
                            }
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

                            if ((this.state.deleteFolderAndDevice as { index: number; device: true }).device) {
                                void this.deleteDevice(
                                    (this.state.deleteFolderAndDevice as { index: number; device: true }).index,
                                );
                            } else {
                                void this.props.socket.delObjects(
                                    (this.state.deleteFolderAndDevice as { id: string; device?: false }).id,
                                    true,
                                );
                            }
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
     * Icon for a detected device derived from the role/unit of its primary state — the same
     * mapping the widget manager uses, so a device looks the same in both views.
     *
     * @param device Detected device
     * @returns Icon component, or null when no pattern matches
     */
    private getRoleIcon(device: PatternControlEx): SvgIconComponent | null {
        const state = device.states.find(s => s.id && s.name === 'ACTUAL') || device.states.find(s => s.id);
        const common = state?.id ? (this.objects[state.id] as ioBroker.StateObject | undefined)?.common : undefined;
        if (!common) {
            return null;
        }
        const icon = getIconForRole(common.role || '', common.unit || '');
        if (icon) {
            return icon;
        }
        // Aliases often carry only a generic `state` role; the meaningful one sits on the physical
        // source. That is also the role the backend hands to the GUI, so following it keeps both views in sync.
        const aliasId = common.alias?.id;
        const targetId = typeof aliasId === 'object' ? aliasId?.read : aliasId;
        const target = targetId ? (this.objects[targetId] as ioBroker.StateObject | undefined)?.common : undefined;
        return target ? getIconForRole(target.role || '', target.unit || '') : null;
    }

    renderOneItem(items: ListItem[], item: ListItem, idx: number): (React.JSX.Element | null)[] | null {
        if (!item.visible && !item.hasVisibleChildren) {
            return null;
        }

        const children: ListItem[] = items.filter(i => i.parent === item.id);

        let isExpanded = false;
        if (children.length) {
            isExpanded = !!this.state.expandedIDs?.includes(item.id);
        }

        const depthPx = item.depth * (this.state.windowWidth <= WIDTHS[6] ? 8 : 20) + 10;

        let title: string | React.JSX.Element[] = item.title;
        let searchId: string | React.JSX.Element[] = item.id;

        if (this.state.filter.text) {
            let pos = title.toLowerCase().indexOf(this.state.filter.text);
            if (pos !== -1) {
                title = [
                    <span key="0">{title.substring(0, pos)}</span>,
                    <span
                        key="1"
                        style={styles.searchText}
                    >
                        {title.substring(pos, pos + this.state.filter.text.length)}
                    </span>,
                    <span key="2">{title.substring(pos + this.state.filter.text.length)}</span>,
                ];
            }

            pos = searchId.toLowerCase().indexOf(this.state.filter.text);
            if (pos !== -1) {
                searchId = [
                    <span key="0">{searchId.substring(0, pos)}</span>,
                    <span
                        key="1"
                        style={styles.searchText}
                    >
                        {searchId.substring(pos, pos + this.state.filter.text.length)}
                    </span>,
                    <span key="2">{searchId.substring(pos + this.state.filter.text.length)}</span>,
                ];
            }
        }

        const style = {
            paddingLeft: depthPx,
            cursor: 'pointer',
            opacity: item.visible ? 1 : 0.5,
        };

        const iconStyle: React.CSSProperties = {};
        const countSpan = children.length ? (
            <span style={styles.childrenCount}>
                {children.length !== item.hasVisibleChildren
                    ? `${item.hasVisibleChildren} (${children.length})`
                    : children.length}
            </span>
        ) : null;

        const searchStyle: React.CSSProperties = {};

        if (!countSpan) {
            iconStyle.opacity = 0.5;
        }
        if (!countSpan && item.type === 'folder') {
            searchStyle.opacity = 0.5;
        }

        if (item.hasVisibleChildren && !item.visible) {
            searchStyle.opacity = 0.5;
            iconStyle.opacity = 0.5;
        }

        iconStyle.color = '#448dde';
        iconStyle.width = 36;
        iconStyle.height = 36;

        let backgroundRow = null;

        if ((item.id === 'alias.0.automatically_detected' || item.id === 'alias.0.linked_devices') && !countSpan) {
            return null;
        }
        if (item.id === 'alias.0.automatically_detected') {
            iconStyle.color = colorNativeDevices;
            backgroundRow = `${colorNativeDevices}33`;
        } else if (item.id === 'alias.0.linked_devices') {
            iconStyle.color = colorLinkedDevices;
            backgroundRow = `${colorLinkedDevices}33`;
        }

        let background: string | undefined | null;
        let color: string | undefined;
        let index: number | null = null;

        const device = this.state.devices.find(el => el.channelId === item.id)!;
        const roomsEnums = this.enumIDs.filter(id => id.startsWith('enum.rooms.'));
        const funcEnums = this.enumIDs.filter(id => id.startsWith('enum.functions.'));

        if (device) {
            background = this.objects[device.channelId]?.common?.color;
            color = Utils.invertColor(background || '', true);
            index = this.state.devices.indexOf(device);
        } else {
            background = item.color;
            color = Utils.invertColor(background || '', true);
        }

        if (background && item.type === 'folder') {
            iconStyle.color = background;
        }

        // Prefer the role/unit based symbol the GUI uses for this device (a sun for illuminance, a
        // thermometer for temperature, …). Only as a fallback: an explicitly configured object icon
        // always wins, and without a role match the device type icon is still used.
        const roleIconComp = !item.icon && device ? this.getRoleIcon(device) : null;
        const roleIcon = roleIconComp ? { Comp: roleIconComp } : null;

        const WrapperRow = item.type === 'folder' ? DropWrapper : DragWrapper;
        const inner = (
            <WrapperRow
                id={item.id}
                objects={this.objects}
                deleteDevice={this.deleteDevice}
                onCopyDevice={this.onCopyDevice}
                openFolder={() => this.toggleExpanded(item.id, true)}
                backgroundRow={backgroundRow}
                sx={Utils.getStyle(
                    this.props.theme,
                    styles.hoverRow,
                    this.state.selected === item.id && styles.selected,
                    !!item.parent && styles.rowSlideIn,
                )}
                key={item.id || (typeof title === 'string' ? title : idx.toString())}
                onClick={() => this.onSelect(item.id)}
            >
                <TableCell
                    id={`td_${item.id}`}
                    colSpan={3}
                    size="small"
                    onDoubleClick={() => this.toggleExpanded(item.id)}
                    style={{
                        maxWidth: 300,
                        ...(this.state.windowWidth > WIDTHS[2] ? styles.cell : styles.cellMobile),
                        ...style,
                    }}
                >
                    <div style={styles.displayFlex}>
                        <ListItemIcon style={styles.iconStyle}>
                            {item.type === 'folder' ? (
                                <IconFolder
                                    open={isExpanded}
                                    onClick={() => this.toggleExpanded(item.id)}
                                    style={iconStyle}
                                />
                            ) : (
                                <Tooltip
                                    title={I18n.t('You can drag & drop device')}
                                    slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                                >
                                    <Box
                                        style={{ background: background || undefined }}
                                        sx={styles.tableIcon}
                                    >
                                        {roleIcon ? (
                                            <roleIcon.Comp style={{ ...styles.tableIconImg, color }} />
                                        ) : (
                                            <TypeIcon
                                                src={item.icon}
                                                style={{ ...styles.tableIconImg, color }}
                                                // DeviceTypeIcon ignores `src` as soon as `type` is set,
                                                // which silently dropped the icon the user picked for
                                                // the widget. Fall back to the type icon only.
                                                type={item.icon ? undefined : (item.role as Types)}
                                            />
                                        )}
                                    </Box>
                                </Tooltip>
                            )}
                            {item.type === 'folder' && item.icon && (
                                <div
                                    style={isExpanded ? styles.iconOpen : undefined}
                                    onClick={() => this.toggleExpanded(item.id)}
                                >
                                    <Icon
                                        style={styles.iconCommon}
                                        alt={item.type}
                                        src={item.icon}
                                    />
                                </div>
                            )}
                        </ListItemIcon>
                        <Tooltip
                            title={
                                <div>
                                    <div>
                                        <span style={{ marginRight: 8 }}>{I18n.t('Name')}:</span>
                                        {title}
                                    </div>
                                    {!item.showId &&
                                        item.id !== 'alias.0.automatically_detected' &&
                                        item.id !== 'alias.0.linked_devices' && (
                                            <div>{`${I18n.t('Id')}: ${item.id}`}</div>
                                        )}
                                </div>
                            }
                            slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                        >
                            <Box sx={styles.wrapperTitleAndId}>
                                <Box
                                    style={{ ...styles.textStyle, ...searchStyle }}
                                    sx={styles.fontStyle}
                                >
                                    {title}
                                </Box>
                                {!item.showId &&
                                    item.id !== 'alias.0.automatically_detected' &&
                                    item.id !== 'alias.0.linked_devices' && (
                                        <Box
                                            style={{ ...styles.textStyle, ...searchStyle }}
                                            sx={styles.fontStyleId}
                                        >
                                            {searchId}
                                        </Box>
                                    )}
                            </Box>
                        </Tooltip>
                    </div>
                </TableCell>
                {device && this.tableWidth >= COL_FUNC ? (
                    <TableCell
                        size="small"
                        style={this.tableWidth > COL_TYPE ? styles.cell : styles.cellMobile}
                    >
                        {this.renderEnumCell(device.functions, funcEnums, index!)}
                    </TableCell>
                ) : null}

                {device && this.tableWidth >= COL_ROOM ? (
                    <TableCell
                        size="small"
                        style={this.tableWidth > COL_TYPE ? styles.cell : styles.cellMobile}
                    >
                        {this.renderEnumCell(device.rooms, roomsEnums, index!)}
                    </TableCell>
                ) : null}

                {device && this.tableWidth >= COL_TYPE ? (
                    <TableCell
                        size="small"
                        style={styles.cell}
                    >
                        {ListDevices.renderTypeCell(device.type)}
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
                                checked={!!this.objects[device.channelId]?.common?.custom?.[this.customKey]?.enabled}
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
                        <div style={styles.wrapperButton}>
                            <Tooltip
                                title={I18n.t('passport_open')}
                                slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                            >
                                <IconButton
                                    size="small"
                                    style={styles.emptyBlock}
                                    onClick={() =>
                                        this.setState({
                                            showPassports: { device: { id: device.channelId, name: item.title } },
                                        })
                                    }
                                >
                                    <PassportIcon />
                                </IconButton>
                            </Tooltip>
                            <Tooltip
                                title={I18n.t('Copy device')}
                                slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                            >
                                <IconButton
                                    size="small"
                                    style={styles.emptyBlock}
                                    onClick={e => this.onCopy(item.id, e)}
                                >
                                    <CopyIcon />
                                </IconButton>
                            </Tooltip>
                            <Tooltip
                                title={I18n.t('Edit states')}
                                slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                            >
                                <IconButton
                                    size="small"
                                    style={styles.emptyBlock}
                                    onClick={e => this.onEdit(item.id, e)}
                                >
                                    <IconEdit />
                                </IconButton>
                            </Tooltip>
                            {device.channelId.startsWith(ALIAS) || device.channelId.startsWith(LINKEDDEVICES) ? (
                                <Tooltip
                                    title={I18n.t('Delete device with all states')}
                                    slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                                >
                                    <IconButton
                                        style={styles.emptyBlock}
                                        size="small"
                                        onClick={() =>
                                            this.setState({ deleteFolderAndDevice: { index: index!, device: true } })
                                        }
                                    >
                                        <IconTrash
                                            fontSize="inherit"
                                            open={
                                                !!this.state.deleteFolderAndDevice?.device &&
                                                this.state.deleteFolderAndDevice.index === index
                                            }
                                        />
                                    </IconButton>
                                </Tooltip>
                            ) : (
                                <div style={styles.emptyBlock} />
                            )}
                        </div>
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
                        {item.importer && (
                            <div style={styles.wrapperButton}>
                                <Tooltip
                                    title={I18n.t('Importer')}
                                    slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                                >
                                    <IconButton
                                        style={styles.emptyBlock}
                                        size="small"
                                        onClick={() => this.setState({ showImporterDialog: item })}
                                    >
                                        <CopyIcon />
                                    </IconButton>
                                </Tooltip>
                                <div style={styles.emptyBlock} />
                                <div style={styles.emptyBlock} />
                            </div>
                        )}
                        {!item.noEdit &&
                            item.id !== 'alias.0.automatically_detected' &&
                            item.id !== 'alias.0.linked_devices' && (
                                <div style={styles.wrapperButton}>
                                    <Tooltip
                                        title={I18n.t('Edit folder')}
                                        slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                                    >
                                        <IconButton
                                            style={styles.emptyBlock}
                                            size="small"
                                            onClick={_ => this.setState({ showEditFolder: item.obj })}
                                        >
                                            <IconEdit />
                                        </IconButton>
                                    </Tooltip>
                                    {!countSpan ? (
                                        <Tooltip
                                            title={I18n.t('Delete folder')}
                                            slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                                        >
                                            <IconButton
                                                style={styles.emptyBlock}
                                                size="small"
                                                onClick={() =>
                                                    this.setState({ deleteFolderAndDevice: { id: item.id } })
                                                }
                                            >
                                                <IconTrash
                                                    fontSize="inherit"
                                                    open={
                                                        !!this.state.deleteFolderAndDevice &&
                                                        !this.state.deleteFolderAndDevice.device &&
                                                        this.state.deleteFolderAndDevice.id === item.id
                                                    }
                                                />
                                            </IconButton>
                                        </Tooltip>
                                    ) : (
                                        <div style={styles.emptyBlock} />
                                    )}
                                </div>
                            )}
                    </TableCell>
                ) : null}
            </WrapperRow>
        );

        const result: (React.JSX.Element | null)[] = [inner];

        if (isExpanded) {
            if (!children.length && item.id === 'alias.0.automatically_detected') {
                // Add text about enums
                result.push(
                    <TableRow key="automatically_detected_info">
                        <TableCell />
                        <TableCell colSpan={3}>{I18n.t('auto_detected_empty_info')}</TableCell>
                    </TableRow>,
                );
            } else {
                children.forEach((it: ListItem, i: number) =>
                    result.push(this.renderOneItem(items, it, i) as unknown as React.JSX.Element | null),
                );
            }
        }
        return result;
    }

    changeFilter(
        func: undefined | string,
        room?: string,
        type?: Types | '_' | '',
        text?: string,
        noInfo?: boolean,
    ): void {
        const filter: {
            func: string;
            room: string;
            type: Types | '_' | '';
            text: string;
            noInfo: boolean;
        } = JSON.parse(JSON.stringify(this.state.filter));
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
            window.localStorage.setItem('Devices.filter.text', filter.text);
        }
        if (noInfo !== undefined) {
            filter.noInfo = noInfo;
            window.localStorage.setItem('Devices.filter.noInfo', filter.noInfo ? 'true' : 'false');
        }

        const listItems = this.state.listItems; //JSON.parse(JSON.stringify(this.state.listItems));
        this.applyFilter(listItems, undefined, filter);
        this.setState({ /*listItems,*/ filter });
    }

    renderAllItems(items: ListItem[]): React.JSX.Element[] {
        return items
            .filter(item => !item.parent)
            .map((item: ListItem, i: number) => this.renderOneItem(items, item, i) as unknown as React.JSX.Element);
    }

    renderHeaderType(): React.JSX.Element {
        const noInfo = this.state.filter.noInfo;
        const preResult: Types[] = [];
        this.state.devices.forEach(
            el => (!noInfo || el.type !== 'info') && !preResult.includes(el.type) && preResult.push(el.type),
        );
        const result: { value: Types; label: string }[] = preResult.map(type => ({
            value: type,
            label: I18n.t(`type-${type}`),
        }));

        result.sort((a, b) => (a.label > b.label ? 1 : a.label < b.label ? -1 : 0));

        return (
            <Select
                variant="standard"
                value={this.state.filter.type || '_'}
                onChange={e => this.changeFilter(undefined, undefined, e.target.value)}
            >
                <MenuItem value={'_'}>
                    <span style={{ color: this.props.themeType === 'dark' ? '#FFFFFF40' : '#00000040' }}>
                        {I18n.t('Type')}
                    </span>
                </MenuItem>
                {result.map(item => (
                    <MenuItem
                        key={item.value}
                        value={item.value}
                    >
                        <TypeIcon
                            style={{ ...styles.enumIcon, ...styles.iconInSelect }}
                            type={item.value}
                        />
                        {item.label}
                    </MenuItem>
                ))}
            </Select>
        );
    }

    renderHeaderFunction(): React.JSX.Element | string {
        if (!this.funcEnums) {
            return I18n.t('Function');
        }
        const list = this.funcEnums.map(id => this.objects[id] as ioBroker.EnumObject).filter(o => o);
        list.unshift({
            _id: '_',
            common: {
                name: I18n.t('Function'),
                color: this.props.themeType === 'dark' ? '#FFFFFF40' : '#00000040',
            },
            native: {},
            type: 'enum',
        });

        return (
            <SelectWithIcon
                t={I18n.t}
                dense
                style={{ width: '100%' }}
                lang={I18n.getLanguage()}
                themeType={this.props.themeType}
                value={this.state.filter.func || '_'}
                list={list}
                onChange={text => this.changeFilter(text)}
            />
        );
    }

    renderHeaderRoom(): React.JSX.Element | string {
        if (!this.roomsEnums) {
            return I18n.t('Room');
        }
        const list: ioBroker.EnumObject[] = this.roomsEnums
            .map(id => this.objects[id] as ioBroker.EnumObject)
            .filter(o => o);

        list.unshift({
            _id: '_',
            common: {
                name: I18n.t('Room'),
                color: this.props.themeType === 'dark' ? '#FFFFFF40' : '#00000040',
            },
            type: 'enum',
            native: {},
        });

        return (
            <SelectWithIcon
                t={I18n.t}
                dense
                style={{ width: '100%' }}
                lang={I18n.getLanguage()}
                themeType={this.props.themeType}
                value={this.state.filter.room || '_'}
                list={list}
                onChange={text => this.changeFilter(undefined, text)}
            />
        );
    }

    renderDevices(): React.JSX.Element {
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
                            <TableCell style={styles.tableExpandIconCell} />
                            <TableCell style={styles.tableIconCell} />
                            <TableCell style={{ ...styles.headerCell, ...styles.tableNameCell }}>
                                {I18n.t('Name')}
                            </TableCell>
                            {this.tableWidth >= COL_FUNC ? (
                                <TableCell style={styles.headerCell}>{this.renderHeaderFunction()}</TableCell>
                            ) : null}
                            {this.tableWidth >= COL_ROOM ? (
                                <TableCell style={styles.headerCell}>{this.renderHeaderRoom()}</TableCell>
                            ) : null}
                            {this.tableWidth >= COL_TYPE ? (
                                <TableCell style={styles.headerCell}>{this.renderHeaderType()}</TableCell>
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
                    <TableBody>{this.renderAllItems(this.state.listItems)}</TableBody>
                </Table>
            </Paper>
        );
    }

    handleDragEnd = async (event: DragEndEvent): Promise<void> => {
        const { active, over } = event;
        if (!active?.data?.current) {
            return;
        }

        const draggedItem = active.data.current as { id: string };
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

            const targetWasFree = await this.isPathFree(targetPath);
            const copyErrors = await this.onCopyDevice(draggedItem.id, targetPath);
            this.toggleExpanded(dropTarget.id, true);
            if (copyErrors.length) {
                await this.removePartialCopy(targetPath, targetWasFree);
                this.setState({ message: I18n.t('Copying the device failed, so the original was kept') });
                return;
            }
            if (draggedItem.id.includes('alias.0')) {
                await this.deleteSourceDevice(draggedItem.id);
            }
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

            const targetWasFree = await this.isPathFree(targetPath);
            const copyErrors = await this.onCopyDevice(draggedItem.id, targetPath);
            if (copyErrors.length) {
                await this.removePartialCopy(targetPath, targetWasFree);
                this.setState({ message: I18n.t('Copying the device failed, so the original was kept') });
                return;
            }
            if (draggedItem.id.includes('alias.0')) {
                await this.deleteSourceDevice(draggedItem.id);
            }
        }
    };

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

    /**
     * Is `id` unused on the server? Asked before every copy, because the answer decides whether a
     * failed one may be cleaned up afterwards. The object cache can lag behind, so this asks the
     * server, and any error counts as "occupied" — a doubtful answer must never license a delete.
     */
    private async isPathFree(id: string): Promise<boolean> {
        try {
            return !(await this.props.socket.getObject(id));
        } catch {
            return false;
        }
    }

    /**
     * Remove what a failed copy left behind at the target path — but only if that path was free
     * before the copy started, which is what `targetWasFree` records. Then everything below it was
     * written by this copy, and removing it keeps an incomplete device from shadowing the original.
     *
     * If the path was already taken, the copy wrote INTO a foreign device rather than creating one.
     * A recursive delete would then destroy that device's whole subtree — objects the user never
     * asked to touch — so the debris is left in place and only logged.
     */
    private async removePartialCopy(targetPath: string, targetWasFree: boolean): Promise<void> {
        if (!targetWasFree) {
            console.warn(`Partial copy left at ${targetPath}: the path was already in use, so it is not deleted`);
            return;
        }
        try {
            await this.props.socket.delObjects(targetPath, true);
        } catch {
            // The copy already failed — a failing cleanup must not mask that with a second error.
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

    /**
     * Resolve the `common` of the state an alias points to, so the alias can inherit its display
     * metadata (min/max/unit/step/states). Issue #22. The id may be a plain string or a `{read, write}` map.
     *
     * @param idEntry The mapping the editor holds for one state — one id, or a read/write pair
     * @param prefer Which half of a read/write pair to resolve. Display metadata describes what the
     * alias reports, so it comes from the read id; whether the alias can be written is decided by
     * the datapoint a write lands on, so `resolveAliasWrite` asks for the write one.
     */
    private async getAliasSourceCommon(
        idEntry: string | { read: string; write: string } | undefined,
        prefer: 'read' | 'write' = 'read',
    ): Promise<ioBroker.StateCommon | undefined> {
        const sourceId =
            typeof idEntry === 'string'
                ? idEntry
                : prefer === 'write'
                  ? idEntry?.write || idEntry?.read
                  : idEntry?.read || idEntry?.write;
        if (!sourceId) {
            return undefined;
        }
        let obj = this.objects[sourceId] as ioBroker.StateObject | undefined;
        if (!obj) {
            try {
                obj = ((await this.props.socket.getObject(sourceId)) as ioBroker.StateObject | null) || undefined;
            } catch {
                return undefined;
            }
        }
        return obj?.common;
    }

    /**
     * The `common` of the datapoint a write to this mapping would land on.
     *
     * The same as the source unless the editor maps read and write onto two different datapoints —
     * then only the write half decides whether the alias can be written at all.
     *
     * @param idEntry The mapping the editor holds for one state — one id, or a read/write pair
     * @param sourceCommon The already resolved read-side common, reused where both halves agree
     */
    private async getAliasWriteTargetCommon(
        idEntry: string | { read: string; write: string } | undefined,
        sourceCommon: ioBroker.StateCommon | undefined,
    ): Promise<ioBroker.StateCommon | undefined> {
        if (typeof idEntry === 'string' || !idEntry?.write || idEntry.write === idEntry.read) {
            return sourceCommon;
        }
        return this.getAliasSourceCommon(idEntry, 'write');
    }

    /** One-time guard for the alias write-claim workaround. */
    private aliasWriteClaimsFixed = false;

    /**
     * Workaround for alias states that claim to be writable although the datapoint behind them is
     * not. `common.write` used to be taken from the pattern alone, so a slot the pattern declares
     * writable — a thermostat's `SET` — kept `write: true` even when it was mapped onto a plain
     * temperature sensor. The widget reads exactly that attribute to decide whether a setpoint can
     * be set, so it offered a dial that writes into a datapoint nobody can write.
     *
     * The signature is deliberately narrow: only an alias that forwards values verbatim (a
     * read/write conversion may well be what makes a write meaningful), whose pattern slot is
     * writable, and whose source says `write: false` outright — a source that leaves the attribute
     * undefined has said nothing and is left alone. Runs once per session; corrected objects no
     * longer match.
     *
     * @param devices Detected devices of the current list
     */
    private async fixAliasWriteClaims(devices: PatternControlEx[]): Promise<void> {
        if (this.aliasWriteClaimsFixed) {
            return;
        }
        this.aliasWriteClaimsFixed = true;
        let fixed = 0;
        for (const device of devices) {
            for (const state of device.states) {
                if (!state.id || !state.id.startsWith(ALIAS) || state.write !== true) {
                    continue;
                }
                const cc = (this.objects[state.id] as ioBroker.StateObject | undefined)?.common;
                if (!cc?.alias?.id || cc.alias.read || cc.alias.write || cc.write !== true) {
                    continue;
                }
                const sourceCommon = await this.getAliasSourceCommon(cc.alias.id);
                if (sourceCommon?.write !== false) {
                    continue;
                }
                try {
                    const obj = (await this.props.socket.getObject(state.id)) as ioBroker.StateObject | null;
                    // Re-check on the fresh object so a meanwhile-edited flag is never overwritten.
                    if (!obj?.common || obj.common.write !== true) {
                        continue;
                    }
                    obj.common.write = false;
                    await this.props.socket.setObject(obj._id, obj);
                    fixed++;
                } catch (e) {
                    console.error(`Cannot correct common.write of ${state.id}: ${e}`);
                }
            }
        }
        if (fixed) {
            console.log(`[devices] Marked ${fixed} alias state(s) read-only — their source cannot be written`);
        }
    }

    /** One-time guard for the thermostat min/max workaround (issue #22). */
    private thermostatRangesFixed = false;

    /**
     * Workaround for thermostat aliases created before the min/max inheritance fix: they still carry
     * the old placeholder range `min=0/max=100` on their temperature state. Read the real range from
     * the aliased source and write it back. Strictly scoped to thermostat devices + `temperature`
     * roles + the exact 0/100 signature, so legitimate 0..100 ranges (dimmer level, humidity, valve)
     * are never touched. Runs once per session; the corrected objects no longer match the signature.
     */
    private async fixThermostatAliasRanges(devices: PatternControlEx[]): Promise<void> {
        if (this.thermostatRangesFixed) {
            return;
        }
        this.thermostatRangesFixed = true;
        let fixed = 0;
        for (const device of devices) {
            if (device.type !== Types.thermostat) {
                continue;
            }
            for (const state of device.states) {
                if (!state.id || !state.id.startsWith(ALIAS)) {
                    continue;
                }
                const cc = (this.objects[state.id] as ioBroker.StateObject | undefined)?.common;
                // Only the bogus placeholder range on a temperature state that points to a real source.
                if (!cc?.alias?.id || cc.min !== 0 || cc.max !== 100 || !/temperature/.test(cc.role || '')) {
                    continue;
                }
                const sourceCommon = await this.getAliasSourceCommon(cc.alias.id);
                if (!sourceCommon || (sourceCommon.min === undefined && sourceCommon.max === undefined)) {
                    continue;
                }
                try {
                    const obj = (await this.props.socket.getObject(state.id)) as ioBroker.StateObject | null;
                    // Re-check on the fresh object so we never overwrite a meanwhile-edited range.
                    if (!obj?.common || obj.common.min !== 0 || obj.common.max !== 100) {
                        continue;
                    }
                    let changed = false;
                    if (sourceCommon.min !== undefined) {
                        obj.common.min = sourceCommon.min;
                        changed = true;
                    }
                    if (sourceCommon.max !== undefined) {
                        obj.common.max = sourceCommon.max;
                        changed = true;
                    }
                    if (obj.common.step === undefined && sourceCommon.step !== undefined) {
                        obj.common.step = sourceCommon.step;
                        changed = true;
                    }
                    if (!obj.common.unit && sourceCommon.unit) {
                        obj.common.unit = sourceCommon.unit;
                        changed = true;
                    }
                    if (changed) {
                        await this.props.socket.setObject(obj._id, obj);
                        fixed++;
                    }
                } catch (e) {
                    console.error(`Cannot fix thermostat range for ${state.id}: ${e}`);
                }
            }
        }
        if (fixed) {
            console.log(`[devices] Inherited real min/max for ${fixed} thermostat alias state(s) (issue #22)`);
        }
    }

    /** One-time guard for the alias value-list workaround (issue #654). */
    private aliasStateListsFixed = false;

    /**
     * Workaround for aliases created before `states` was inherited from the source: they still carry
     * the *pattern's* `defaultStates` (SWING e.g. AUTO/HORIZONTAL/STATIONARY/VERTICAL) instead of the
     * value list of the datapoint they point at, so the widget offers options the device does not
     * have — and hides the ones it does.
     *
     * The signature is deliberately narrow: only a list that still matches the pattern default byte
     * for byte is replaced. Once a user has edited the list in the "edit state common" dialog it no
     * longer matches and is left alone. Runs once per session; corrected objects stop matching.
     *
     * @param devices Detected devices of the current list
     */
    private async fixAliasStateLists(devices: PatternControlEx[]): Promise<void> {
        if (this.aliasStateListsFixed) {
            return;
        }
        this.aliasStateListsFixed = true;
        let fixed = 0;
        for (const device of devices) {
            for (const state of device.states) {
                // Only aliases that forward values verbatim: with a read/write conversion the alias
                // value range is deliberately a different one than the source's.
                if (!state.id || !state.id.startsWith(ALIAS) || !state.defaultStates) {
                    continue;
                }
                const cc = (this.objects[state.id] as ioBroker.StateObject | undefined)?.common;
                if (!cc?.alias?.id || cc.alias.read || cc.alias.write) {
                    continue;
                }
                if (JSON.stringify(cc.states) !== JSON.stringify(state.defaultStates)) {
                    continue;
                }
                const sourceCommon = await this.getAliasSourceCommon(cc.alias.id);
                if (!sourceCommon?.states || JSON.stringify(sourceCommon.states) === JSON.stringify(cc.states)) {
                    continue;
                }
                try {
                    const obj = (await this.props.socket.getObject(state.id)) as ioBroker.StateObject | null;
                    // Re-check on the fresh object so a meanwhile-edited list is never overwritten
                    if (!obj?.common || JSON.stringify(obj.common.states) !== JSON.stringify(state.defaultStates)) {
                        continue;
                    }
                    obj.common.states = sourceCommon.states;
                    await this.props.socket.setObject(obj._id, obj);
                    fixed++;
                } catch (e) {
                    console.error(`Cannot inherit value list for ${state.id}: ${e}`);
                }
            }
        }
        if (fixed) {
            console.log(`[devices] Inherited the source value list for ${fixed} alias state(s) (issue #654)`);
        }
    }

    /** One-time guard for the missing read/write workaround (issue #535). */
    private missingReadWriteFixed = false;

    /**
     * States written before the adapter filled `common.read` and `common.write` still lack them
     * today: both are only ever set while a state is created, and every later edit writes the object
     * back without adding what is not there. The two are mandatory on a state object, so such an
     * object fails validation in everything typed against the js-controller schema (issues #535,
     * #533, #463).
     *
     * A missing value is taken from the pattern the state belongs to, then from the aliased source,
     * and only then from the defaults — declaring a state not writable when the device really can
     * write it would turn a working control read-only, so `write: false` is the last resort rather
     * than the first guess. Only states of the adapter's own devices are touched; rewriting a
     * foreign adapter's object is not this adapter's business.
     *
     * Runs once per session; a corrected object no longer matches. Scoped to the states the detector
     * returns: finding the datapoints a user added next to them costs a scan of every object per
     * device, and those were written with both attributes anyway — bar the `file` type, which the
     * "add state" dialog skipped until now and which one save from that dialog repairs.
     *
     * @param devices Detected devices of the current list
     */
    private async fixMissingReadWrite(devices: PatternControlEx[]): Promise<void> {
        if (this.missingReadWriteFixed) {
            return;
        }
        this.missingReadWriteFixed = true;
        let fixed = 0;
        for (const device of devices) {
            for (const state of device.states) {
                if (!state.id || (!state.id.startsWith(ALIAS) && !state.id.startsWith(LINKEDDEVICES))) {
                    continue;
                }
                const cc = (this.objects[state.id] as ioBroker.StateObject | undefined)?.common;
                if (!cc || (cc.read !== undefined && cc.write !== undefined)) {
                    continue;
                }
                const sourceCommon = cc.alias?.id ? await this.getAliasSourceCommon(cc.alias.id) : undefined;
                try {
                    const obj = (await this.props.socket.getObject(state.id)) as ioBroker.StateObject | null;
                    // Re-check on the fresh object so a meanwhile-edited value is never overwritten.
                    if (!obj?.common || (obj.common.read !== undefined && obj.common.write !== undefined)) {
                        continue;
                    }
                    obj.common.read = obj.common.read ?? state.read ?? sourceCommon?.read ?? true;
                    obj.common.write = obj.common.write ?? state.write ?? sourceCommon?.write ?? false;
                    await this.props.socket.setObject(obj._id, obj);
                    fixed++;
                } catch (e) {
                    console.error(`Cannot add read/write to ${state.id}: ${e}`);
                }
            }
        }
        if (fixed) {
            console.log(`[devices] Added the missing common.read/common.write to ${fixed} state(s) (issue #535)`);
        }
    }

    onEditFinished = async (
        data: {
            ids: Record<
                string,
                | string
                | {
                      read: string;
                      write: string;
                  }
            >;
            fx: Record<string, { read?: string; write?: string }>;
            states: Record<string, { [value: string]: string } | undefined>;
        } | null,
        channelInfo?: PatternControlEx,
    ): Promise<void> => {
        let somethingChanged = false;
        const device = channelInfo || this.state.devices.find(({ channelId }) => channelId === this.state.editId)!;
        if (data) {
            // Saved once — the creation is confirmed and can no longer be taken back.
            this.createdDevice = null;
            // const device = this.state.devices[this.state.editIndex];
            const channelId = device.channelId;

            if (channelId.startsWith(ALIAS)) {
                const processed: string[] = [];
                for (let s = 0; s < device.states.length; s++) {
                    const state = device.states[s];
                    // If a state with the same name already processed, ignore it
                    if (processed.includes(state.name)) {
                        continue;
                    }
                    processed.push(state.name);

                    const obj = state.id ? await this.props.socket.getObject(state.id) : null;
                    if (obj?.common?.alias) {
                        // Only what the editor really changed: the editor shows a missing formula as an
                        // empty one, and taking them as different rewrote every state of the device on
                        // each save - with its name and type (issue #725)
                        const sourceChanged = !isSameAliasSource(obj.common.alias.id, data.ids[state.name]);
                        if (!keepStateWhenCleared(state, device.states, data.ids) && !data.ids[state.name]) {
                            // delete state
                            await this.props.socket.delObject(state.id);
                        } else if (
                            sourceChanged ||
                            isFormulaChanged(obj.common.alias, data.fx[state.name]) ||
                            isStatesChanged(normalizeStates(obj.common.states), data.states[state.name])
                        ) {
                            // update state
                            const stateObj: ioBroker.StateObject | null | undefined =
                                (await this.props.socket.getObject(state.id)) as
                                    | ioBroker.StateObject
                                    | null
                                    | undefined;

                            if (stateObj) {
                                stateObj.common ||= {} as ioBroker.StateCommon;
                                if (needsAutoStateName(stateObj.common.name, state.name, sourceChanged)) {
                                    stateObj.common.name = getAutoStateName(stateObj._id);
                                }
                                if (stateObj.common.alias) {
                                    stateObj.common.alias.id = data.ids[state.name];
                                } else {
                                    stateObj.common.alias = { id: data.ids[state.name] };
                                }
                                if (!data.fx[state.name].read) {
                                    delete stateObj.common.alias.read;
                                } else {
                                    stateObj.common.alias.read = data.fx[state.name].read;
                                }
                                if (!data.fx[state.name].write) {
                                    delete stateObj.common.alias.write;
                                } else {
                                    stateObj.common.alias.write = data.fx[state.name].write;
                                }

                                // Update states of state
                                if (data.states[state.name]) {
                                    stateObj.common.states = data.states[state.name];
                                }

                                const sourceCommon = await this.getAliasSourceCommon(data.ids[state.name]);

                                // The mapping just changed, so the source may be one that uses
                                // another of the types the pattern allows — issue #614.
                                stateObj.common.type = getAliasCommonType(
                                    state,
                                    sourceCommon?.type,
                                    !stateObj.common.alias?.read && !stateObj.common.alias?.write,
                                );

                                // Inherit min/max/unit/step from the (possibly new) source if the
                                // alias does not define them yet — issue #22.
                                inheritCommonFromSource(stateObj.common, sourceCommon);

                                // The new mapping may reach a datapoint that cannot be written —
                                // a thermostat setpoint pointed at a bare temperature sensor. The
                                // alias has to say so, or the widget keeps offering a dial for it.
                                stateObj.common.write = resolveAliasWrite(
                                    state.write,
                                    stateObj.common.write,
                                    await this.getAliasWriteTargetCommon(data.ids[state.name], sourceCommon),
                                );

                                await this.props.socket.setObject(stateObj._id, stateObj);
                            }
                        } // else nothing changed
                    } else if (data.ids[state.name]) {
                        state.id ||= `${channelId}.${state.name}`;

                        // Object not yet exists or invalid
                        let stateObj: ioBroker.StateObject | null | undefined;
                        try {
                            stateObj = (await this.props.socket.getObject(state.id)) as
                                | ioBroker.StateObject
                                | null
                                | undefined;
                        } catch {
                            // ignore
                        }
                        stateObj ||= {} as ioBroker.StateObject;
                        stateObj._id = state.id;
                        stateObj.native ||= {};
                        stateObj.type = 'state';
                        stateObj.common ||= {} as ioBroker.StateCommon;

                        const common = stateObj.common;
                        if (common.alias) {
                            common.alias.id = data.ids[state.name];
                        } else {
                            common.alias = { id: data.ids[state.name] };
                        }
                        // Take as name the full path without alias.0, so the user understands what state it is
                        common.name ||= getAutoStateName(state.id);

                        common.role = state.defaultRole || 'state';

                        const sourceCommon = await this.getAliasSourceCommon(data.ids[state.name]);

                        common.read = state.read ?? common.read ?? true;
                        // Not further than the source reaches: a setpoint slot filled with a sensor
                        // is a readout, and only `common.write` tells the widget so.
                        common.write = resolveAliasWrite(
                            state.write,
                            common.write,
                            await this.getAliasWriteTargetCommon(data.ids[state.name], sourceCommon),
                        );

                        if (state.defaultStates) {
                            common.states = state.defaultStates;
                        }

                        if (data.fx[state.name].read) {
                            stateObj.common.alias!.read = data.fx[state.name].read;
                        }
                        if (data.fx[state.name].write) {
                            stateObj.common.alias!.write = data.fx[state.name].write;
                        }

                        // Follow the source where the pattern allows several types — a mode that
                        // the device spells out must not be written as a number (issue #614).
                        common.type = getAliasCommonType(
                            state,
                            sourceCommon?.type,
                            !common.alias?.read && !common.alias?.write,
                        );

                        // Inherit min/max/unit/step from the aliased source state — issue #22.
                        // Only fill fields the alias does not define yet.
                        inheritCommonFromSource(common, sourceCommon);

                        // Fall back to the pattern's default unit if neither alias nor source has one.
                        if (!common.unit) {
                            if (state.defaultUnit) {
                                common.unit = state.defaultUnit;
                            } else if (state.unit) {
                                common.unit = state.unit;
                            }
                        }
                        somethingChanged = true;

                        // Update states of state
                        if (data.states[state.name]) {
                            common.states = data.states[state.name];
                        }

                        await this.props.socket.setObject(stateObj._id, stateObj);
                    }
                }
            } else if (channelId.startsWith(LINKEDDEVICES)) {
                const processed: string[] = [];
                for (let s = 0; s < device.states.length; s++) {
                    const state = device.states[s];
                    // If a state with the same name already processed, ignore it
                    if (processed.includes(state.name)) {
                        continue;
                    }
                    processed.push(state.name);
                    const obj = state.id
                        ? ((await this.props.socket.getObject(state.id)) as ioBroker.StateObject | null | undefined)
                        : null;
                    let attrs;
                    if (
                        state.id &&
                        obj?.common?.custom &&
                        (attrs = Object.keys(obj.common.custom).filter(id => id.startsWith(LINKEDDEVICES))).length
                    ) {
                        const attr = attrs[0];
                        if (
                            data.ids[state.name] !== obj.common.custom[attr].parentId ||
                            !obj.common.custom[attr].enabled ||
                            !obj.common.custom[attr].isLinked
                        ) {
                            // update alias ID
                            if (!keepStateWhenCleared(state, device.states, data.ids) && !data.ids[state.name]) {
                                // delete state
                                await this.props.socket.delObject(state.id);
                                somethingChanged = true;
                            } else {
                                // update state
                                obj.common ||= {} as ioBroker.StateCommon;
                                obj.common.custom ||= {};
                                obj.common.custom[attr] ||= {};
                                obj.common.custom[attr].parentId = data.ids[state.name];
                                obj.common.custom[attr].enabled = true;
                                obj.common.custom[attr].isLinked = true;
                                somethingChanged = true;
                                await this.props.socket.setObject(obj._id, obj);
                            }
                        } // else nothing changed
                    } else if (data.ids[state.name]) {
                        state.id = state.id || `${channelId}.${state.name}`;

                        // Object not yet exists or invalid
                        let stateObj: ioBroker.StateObject | null | undefined;
                        try {
                            stateObj = (await this.props.socket.getObject(state.id)) as
                                | ioBroker.StateObject
                                | null
                                | undefined;
                        } catch {
                            // ignore
                        }
                        stateObj ||= {} as ioBroker.StateObject;
                        stateObj._id = state.id;
                        stateObj.native ||= {};
                        stateObj.type = 'state';
                        stateObj.common ||= {} as ioBroker.StateCommon;

                        const common = stateObj.common;
                        const attr = this.state.linkeddevices;
                        common.custom ||= {};
                        common.custom[attr] ||= {};
                        common.custom[attr].parentId = data.ids[state.name];
                        common.custom[attr].enabled = true;
                        common.custom[attr].isLinked = true;
                        common.custom[attr].parentType = 'mixed';

                        common.name ||= state.name;
                        common.role = state.defaultRole || 'state';

                        const sourceCommon = await this.getAliasSourceCommon(data.ids[state.name]);

                        common.read = state.read ?? common.read ?? true;
                        // Not further than the source reaches — same contract as on the alias path.
                        common.write = resolveAliasWrite(state.write, common.write, sourceCommon);

                        if (state.defaultStates) {
                            common.states = state.defaultStates;
                        }

                        // A linked state forwards its source verbatim — there is no read/write
                        // conversion here — so the source decides among the types the pattern
                        // allows (issue #614).
                        common.type = getAliasCommonType(state, sourceCommon?.type, true);

                        // Inherit min/max/unit/step from the linked source state — same fix the
                        // alias path received for issue #22. The previous code wrote a hard
                        // 0/100 whenever the pattern declares a min/max TYPE MARKER (its value
                        // is the string 'number', not a number), overwriting the real source
                        // range: a linked thermostat showed 0..100 instead of e.g. 5..35.
                        inheritCommonFromSource(common, sourceCommon);

                        // Fall back to the pattern's default unit if the source has none.
                        if (!common.unit) {
                            if (state.defaultUnit) {
                                common.unit = state.defaultUnit;
                            } else if (state.unit) {
                                common.unit = state.unit;
                            }
                        }

                        // Update states of state
                        if (data.states[state.name]) {
                            stateObj.common.states = data.states[state.name];
                        }

                        somethingChanged = true;
                        await this.props.socket.setObject(stateObj._id, stateObj);
                    }
                }
            }

            if (somethingChanged) {
                // update enums, name
                this.updateEnumsForOneDevice(device);
            }
        } else if (this.createdDevice && this.createdDevice.channelId === this.state.editId) {
            // Cancel on a device that was created a moment ago and never saved. `handleOk` also
            // ends up here with `null`, but only after it has passed the edited data through the
            // branch above, which drops the note — so a saved device never reaches this.
            const created = this.createdDevice;
            this.createdDevice = null;
            await this.discardCreatedDevice(created);
        }

        await this.setStateAsync({ editId: null });
        Router.doNavigate(null, '', '');
    };

    onSaveProperties = async (data: DialogEditPropertiesState, channelInfo: PatternControlEx): Promise<void> => {
        let somethingChanged = false;
        const device = channelInfo || this.state.devices.find(({ channelId }) => channelId === this.state.editId);
        if (data && device) {
            const language = I18n.getLanguage();
            const channelId = device.channelId;
            const oldName = Utils.getObjectNameFromObj(this.objects[channelId], language);
            let mainStateObj: ioBroker.StateObject | null | undefined;
            let oldSmartName: string | false | undefined | null;

            // Find mainStateID anew
            const mainStateId = findMainStateId(device);

            if (mainStateId) {
                mainStateObj = (await this.props.socket.getObject(mainStateId)) as
                    | ioBroker.StateObject
                    | null
                    | undefined;
                if (mainStateObj) {
                    oldSmartName = getSmartName(mainStateObj, this.state.iotNoCommon, this.state.iotInstance, language);
                }
            }
            if (
                this.objects[channelId]?.common &&
                (oldName !== data.name ||
                    oldSmartName !== data.smartName ||
                    (this.objects[channelId].common.color || '') !== data.color ||
                    (this.objects[channelId].common.icon || '') !== data.icon)
            ) {
                // update channel
                let obj: ioBroker.Object | null | undefined = await this.props.socket.getObject(channelId);
                obj ||= {} as ioBroker.Object;
                obj.common ||= {} as ioBroker.ObjectCommon;
                obj.native ||= {};

                if (!obj.common.name || typeof obj.common.name !== 'object') {
                    obj.common.name = { [language]: data.name } as ioBroker.StringOrTranslated;
                } else {
                    obj.common.name[language] = data.name || '';
                }
                // obj._id = data.name.replace(Utils.FORBIDDEN_CHARS, '_').replace(/\s/g, '_').replace(/\./g, '_');
                if (obj.type !== 'state') {
                    // The role of a state says what it is: with the device type in it, the device was not detected anymore
                    obj.common.role = device.type;
                }
                obj.common.color = data.color;
                if (!data.color) {
                    delete obj.common.color;
                }
                obj.common.icon = data.icon;
                if (!data.icon) {
                    delete obj.common.icon;
                }
                obj.type ||= 'channel';

                if (mainStateObj && oldSmartName !== data.smartName) {
                    // The device can be the state itself. Then the name goes into the object that is written below,
                    // which would overwrite it otherwise
                    const isSameObject = mainStateObj._id === obj._id;
                    setSmartName(
                        isSameObject ? (obj as ioBroker.StateObject) : mainStateObj,
                        data.smartName,
                        this.state.iotNoCommon,
                        this.state.iotInstance,
                        language,
                    );
                    if (!isSameObject) {
                        await this.props.socket.setObject(mainStateObj._id, mainStateObj);
                    }
                }

                await this.props.socket.setObject(obj._id, obj);
                somethingChanged = true;
            }

            if (await this.setEnumsOfDevice(channelId, data.functions, data.rooms)) {
                somethingChanged = true;
            }
        }

        if (somethingChanged) {
            const devices: PatternControlEx[] = JSON.parse(JSON.stringify(this.state.devices));
            this.setState({ devices }, () => {
                // update enums, name
                if (device) {
                    this.updateEnumsForOneDevice(device);
                }
            });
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
                    const targetWasFree = await this.isPathFree(newId);
                    const copyErrors = await this.onCopyDevice(id, newId);
                    if (copyErrors.length) {
                        // An incomplete copy must not replace the device — keep the original
                        // (with all edits, they were saved to it above) and remove the debris.
                        await this.removePartialCopy(newId, targetWasFree);
                        this.setState({ message: I18n.t('Copying the device failed, so the original was kept') });
                        return;
                    }
                    // Apply the (possibly changed) room/function selection to the new channel id.
                    if (functions || rooms) {
                        await this.setEnumsOfDevice(newId, functions, rooms);
                    }
                    const copiedDevice = this.state.devices.find(device => device.channelId === id);
                    if (copiedDevice) {
                        await this.deleteDevice(this.state.devices.indexOf(copiedDevice));
                    }
                }}
                onSaveProperties={(data, channelInfo) => this.onSaveProperties(data, channelInfo)}
                onClose={(data, channelInfo) => this.onEditFinished(data, channelInfo)}
            />
        );
    }

    async setEnumsOfDevice(channelId: string, functions?: string[], rooms?: string[]): Promise<boolean> {
        let somethingChanged = false;

        for (let e = 0; e < this.enumIDs.length; e++) {
            const id = this.enumIDs[e];
            const members = this.objects[id]?.common?.members || [];
            // if this channel is in enum
            if (id.startsWith('enum.functions.') && functions) {
                if (functions.includes(id)) {
                    if (!members.includes(channelId)) {
                        const obj: ioBroker.EnumObject | null | undefined = (await this.props.socket.getObject(id)) as
                            | ioBroker.EnumObject
                            | null
                            | undefined;
                        if (obj) {
                            obj.common ||= {} as ioBroker.EnumCommon;
                            obj.common.members ||= [];
                            obj.common.members.push(channelId);
                            obj.common.members.sort();
                            await this.props.socket.setObject(obj._id, obj);
                            somethingChanged = true;
                        }
                    }
                } else {
                    if (members.includes(channelId)) {
                        const obj: ioBroker.EnumObject | null | undefined = (await this.props.socket.getObject(id)) as
                            | ioBroker.EnumObject
                            | null
                            | undefined;
                        if (obj) {
                            obj.common ||= {} as ioBroker.EnumCommon;
                            obj.common.members ||= [];
                            const pos = obj.common.members.indexOf(channelId);
                            if (pos !== -1) {
                                obj.common.members.splice(pos, 1);
                                obj.common.members.sort();
                                await this.props.socket.setObject(obj._id, obj);
                                somethingChanged = true;
                            }
                        }
                    }
                }
            }

            if (id.startsWith('enum.rooms.') && rooms) {
                if (rooms.includes(id)) {
                    if (!members.includes(channelId)) {
                        const obj: ioBroker.EnumObject | null | undefined = (await this.props.socket.getObject(id)) as
                            | ioBroker.EnumObject
                            | null
                            | undefined;
                        if (obj) {
                            obj.common ||= {} as ioBroker.EnumCommon;
                            obj.common.members ||= [];
                            obj.common.members.push(channelId);
                            obj.common.members.sort();
                            await this.props.socket.setObject(obj._id, obj);
                            somethingChanged = true;
                        }
                    }
                } else {
                    if (members.includes(channelId)) {
                        const obj: ioBroker.EnumObject | null | undefined = (await this.props.socket.getObject(id)) as
                            | ioBroker.EnumObject
                            | null
                            | undefined;
                        if (obj) {
                            obj.common ||= {} as ioBroker.EnumCommon;
                            obj.common.members ||= [];
                            const pos = obj.common.members.indexOf(channelId);
                            if (pos !== -1) {
                                obj.common.members.splice(pos, 1);
                                obj.common.members.sort();
                                await this.props.socket.setObject(obj._id, obj);
                                somethingChanged = true;
                            }
                        }
                    }
                }
            }
        }

        return somethingChanged;
    }

    deleteDevice = async (index: number, devices?: PatternControlEx[]): Promise<PatternControlEx[]> => {
        const _devices: PatternControlEx[] = devices || JSON.parse(JSON.stringify(this.state.devices));
        const device = _devices[index];
        if (!device) {
            return _devices;
        }

        // remove this device from all enums
        for (let i = 0; i < this.enumIDs.length; i++) {
            const enumId = this.enumIDs[i];
            if (this.objects[enumId]?.common?.members) {
                if (
                    device.states.find(state => state.id && this.objects[enumId].common.members.includes(state.id)) ||
                    this.objects[enumId].common.members.includes(device.channelId)
                ) {
                    const obj: ioBroker.EnumObject | null | undefined = (await this.props.socket.getObject(enumId)) as
                        | ioBroker.EnumObject
                        | null
                        | undefined;
                    if (!obj?.common?.members) {
                        continue;
                    }
                    const members: string[] = [];

                    obj.common.members.forEach(sid => {
                        if (!device.states.find(state => state.id === sid) && sid !== device.channelId) {
                            members.push(sid);
                        }
                    });

                    if (JSON.stringify(members) !== JSON.stringify(obj.common.members)) {
                        obj.common.members = members;
                        await this.props.socket.setObject(obj._id, obj);
                    }
                }
            }
        }

        // delete all states of this device
        for (let i = 0; i < device.states.length; i++) {
            const state = device.states[i];
            if (state.id) {
                const id = state.id;
                await this.props.socket.delObject(id);
            }
        }

        // Also delete the states the type-detector did not map (manually added ones).
        // copyDevice copies them via getAddedChannelStates, but they are not part of
        // device.states, so a move/rename (copy + delete) or a plain delete left them
        // behind under the old channel as orphans.
        const addedStates = getAddedChannelStates(device, this.objects);
        for (let i = 0; i < addedStates.length; i++) {
            if (addedStates[i].id) {
                await this.props.socket.delObject(addedStates[i].id);
            }
        }

        const mainStateId = findMainStateId(device);

        if (device.channelId && mainStateId && device.channelId !== mainStateId) {
            await this.props.socket.delObject(device.channelId);
        }

        _devices.splice(index, 1);
        return _devices;
    };

    async createDevice(options: {
        id: string;
        type: string;
        icon: string;
        color?: string;
        name: string;
        states: ExternalDetectorState[];
        functions?: string[];
        rooms?: string[];
    }): Promise<void> {
        const patterns = SmartDetector.getPatterns();
        const statesName = Object.keys(patterns).find(t => patterns[t].type === options.type);
        if (!statesName) {
            return await this.setStateAsync({ message: I18n.t('Unknown type!') + options.type });
        }
        let states: ExternalDetectorState[] = patterns[statesName].states;
        if (options.states.length) {
            states = options.states;
        }

        // try to find channelRole
        const role = states.find(item => item.defaultChannelRole);

        const obj: ioBroker.ChannelObject = {
            _id: options.id,
            common: {
                name: { [I18n.getLanguage()]: options.name } as ioBroker.StringOrTranslated,
                role: role?.defaultChannelRole || options.type,
                icon: options.icon,
                color: options.color,
            },
            native: {},
            type: 'channel',
        };

        // Note down what is written here. The editor opens on this device by itself, and its
        // Cancel has to be able to undo the creation — see `discardCreatedDevice`. Asked before
        // the first write, and on the server, for the same reason `removePartialCopy` does.
        const created: CreatedDevice = {
            channelId: options.id,
            wasFree: await this.isPathFree(options.id),
            stateIds: [],
            functions: options.functions || [],
            rooms: options.rooms || [],
        };

        // create a channel
        await this.props.socket.setObject(options.id, obj);

        for (const state of getStatesToCreate(states)) {
            const common: ioBroker.StateCommon = {
                // Named like the states the editor creates later, after the device's path (issue #696)
                name: getAutoStateName(`${options.id}.${state.name}`),
                role: state.defaultRole,
                type: getStateCommonType(state),
                read: state.read === undefined ? true : state.read,
                write: state.write === undefined ? false : state.write,
                alias: {
                    id: '',
                },
            };
            if (state.defaultStates) {
                common.states = state.defaultStates;
            }

            // min/max/step are intentionally left unset here: at creation the alias has no source
            // yet (alias.id === ''). They are inherited from the source when an id is assigned in
            // the editor (issue #22). Only the pattern's default unit is applied up-front.
            if (state.defaultUnit) {
                common.unit = state.defaultUnit;
            } else if (state.unit) {
                common.unit = state.unit;
            }

            const obj: ioBroker.StateObject = {
                _id: `${options.id}.${state.name}`,
                common,
                native: {},
                type: 'state',
            };
            await this.props.socket.setObject(`${options.id}.${state.name}`, obj);
            created.stateIds.push(obj._id);
        }

        await this.setEnumsOfDevice(options.id, options.functions, options.rooms);

        this.editCreatedId = obj._id;
        this.createdDevice = created;
    }

    /**
     * Take back a device that was created but never confirmed.
     *
     * Creating a device writes the channel, its mandatory states and the enum memberships straight
     * away, and only then opens the editor. Cancelling that editor used to leave all of it behind,
     * although the user had saved nothing.
     *
     * The channel was free when the creation started (the wizard refuses a taken name, and
     * `wasFree` re-checked it on the server), so everything below it belongs to this creation —
     * including what the editor's own dialogs wrote in the meantime, which do not wait for Save
     * (add state, import state, edit state). Hence the whole subtree is removed, the same way a
     * folder is deleted. `deleteDevice` is deliberately not used: it enumerates a device from the
     * detector's view, which is right for a device that has lived for a while and wrong for one
     * whose contents were written a moment ago.
     *
     * Enums first, while the channel still exists. The same distinction as for the objects: a
     * channel that was free belonged to no enum before `createDevice` put it there, so it may
     * leave them all (empty lists make `setEnumsOfDevice` remove it everywhere). A channel that
     * already existed may have been in rooms of its own — then only the memberships this creation
     * added are taken back, by removing exactly those from the lists the channel is kept in.
     *
     * @param created The device `createDevice` wrote
     */
    private async discardCreatedDevice(created: CreatedDevice): Promise<void> {
        try {
            if (created.wasFree) {
                await this.setEnumsOfDevice(created.channelId, [], []);
            } else {
                const device = this.state.devices.find(d => d.channelId === created.channelId);
                await this.setEnumsOfDevice(
                    created.channelId,
                    (device?.functions || []).filter(id => !created.functions.includes(id)),
                    (device?.rooms || []).filter(id => !created.rooms.includes(id)),
                );
            }
        } catch (e) {
            console.warn(`Cannot remove ${created.channelId} from its enums: ${e as Error}`);
        }
        if (created.wasFree) {
            try {
                await this.props.socket.delObjects(created.channelId, true);
            } catch (e) {
                console.warn(`Cannot delete ${created.channelId}: ${e as Error}`);
            }
            return;
        }
        // The path was already taken when the creation started, so only the objects written by
        // `createDevice` are removed — never the children of whatever was there before.
        for (const id of created.stateIds) {
            try {
                await this.props.socket.delObject(id);
            } catch (e) {
                console.warn(`Cannot delete ${id}: ${e as Error}`);
            }
        }
        try {
            await this.props.socket.delObject(created.channelId);
        } catch (e) {
            console.warn(`Cannot delete ${created.channelId}: ${e as Error}`);
        }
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
                selected={this.state.selected}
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
                selected={this.disabledButtons() ? undefined : this.state.selected}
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
                            await this.setEnumsOfDevice(
                                this.state.devices[this.state.editEnum!.index].channelId,
                                values,
                            );
                        } else {
                            await this.setEnumsOfDevice(
                                this.state.devices[this.state.editEnum!.index].channelId,
                                undefined,
                                values,
                            );
                        }
                        const devices = JSON.parse(JSON.stringify(this.state.devices));
                        // update enums, name
                        this.updateEnumsForOneDevice(devices[this.state.editEnum!.index]);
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

    onCollapseAll(): void {
        this.setState({ expandedIDs: [] });
        ListDevices.saveExpanded([]);
    }

    onExpandAll(): void {
        const expandedIDs: string[] = [];
        this.state.listItems.forEach(
            item => this.state.listItems.find(it => it.parent === item.id) && expandedIDs.push(item.id),
        );
        this.setState({ expandedIDs });
        ListDevices.saveExpanded(expandedIDs);
    }

    renderToolbar(): React.JSX.Element {
        const disabledButtons = this.disabledButtons();

        return (
            <Toolbar variant="dense">
                <div style={styles.wrapperHeadButtons}>
                    <Tooltip
                        title={I18n.t('Create new device with Aliases')}
                        slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                    >
                        <span>
                            <IconButton
                                disabled={disabledButtons}
                                onClick={() => this.setState({ showAddDialog: `${ALIAS}0` })}
                            >
                                <IconAdd />
                            </IconButton>
                        </span>
                    </Tooltip>
                    {this.state.linkeddevices && (
                        <Tooltip
                            title={I18n.t('Create new device with LinkedDevices')}
                            slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                        >
                            <IconButton onClick={() => this.setState({ showAddDialog: this.state.linkeddevices })}>
                                <IconAdd style={{ color: colorLinkedDevices }} />
                            </IconButton>
                        </Tooltip>
                    )}
                    <Tooltip
                        title={I18n.t('Refresh')}
                        slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                    >
                        <IconButton
                            onClick={() => this.detectDevices()}
                            disabled={this.state.browse}
                        >
                            <IconRefresh
                                fontSize="inherit"
                                loading={this.state.browse}
                            />
                        </IconButton>
                    </Tooltip>
                    <Tooltip
                        title={I18n.t(this.state.filter.noInfo ? 'Show info devices' : 'Hide info devices')}
                        slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                    >
                        {/* Highlighted while the filter is active, i.e. while info devices are hidden.
                            The colour is set via `sx` (not the `color` prop) so it also reaches the
                            react-icons SVG, which does not pick up the IconButton colour variant. */}
                        <IconButton
                            sx={theme => ({
                                color: this.state.filter.noInfo ? theme.palette.primary.main : 'inherit',
                            })}
                            onClick={() =>
                                this.changeFilter(undefined, undefined, undefined, undefined, !this.state.filter.noInfo)
                            }
                        >
                            <IconInfo />
                        </IconButton>
                    </Tooltip>
                    <Tooltip
                        title={disabledButtons ? I18n.t('Create new folder in root') : I18n.t('Create new folder')}
                        slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                    >
                        <IconButton
                            color={disabledButtons ? 'secondary' : 'primary'}
                            onClick={_ => this.setState({ newFolder: true })}
                        >
                            <CreateNewFolderIcon />
                        </IconButton>
                    </Tooltip>
                    <Tooltip
                        title={I18n.t('Expand all nodes')}
                        slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                    >
                        <IconButton
                            color="primary"
                            onClick={() => this.onExpandAll()}
                        >
                            {/* Closed folder that opens on hover: shows what the click will do */}
                            <IconFolder
                                open={false}
                                toggleOnHover
                            />
                        </IconButton>
                    </Tooltip>
                    <Tooltip
                        title={I18n.t('Collapse all nodes')}
                        slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                    >
                        <IconButton
                            color="primary"
                            onClick={() => this.onCollapseAll()}
                        >
                            <IconFolder
                                open
                                toggleOnHover
                            />
                        </IconButton>
                    </Tooltip>
                    <Tooltip
                        title={I18n.t('fallback_title')}
                        slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                    >
                        <IconButton onClick={() => this.setState({ showFallbackSensors: true })}>
                            <SensorsIcon />
                        </IconButton>
                    </Tooltip>
                    <Tooltip
                        title={I18n.t('passport_title')}
                        slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                    >
                        <IconButton onClick={() => this.setState({ showPassports: {} })}>
                            <PassportIcon />
                        </IconButton>
                    </Tooltip>
                    <Tooltip
                        title={I18n.t('visu_app_title')}
                        slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                    >
                        <IconButton onClick={() => this.setState({ showVisuApp: true })}>
                            <QrCodeIcon />
                        </IconButton>
                    </Tooltip>
                    <Tooltip
                        title={I18n.t(
                            this.state.splitScreen === 'off'
                                ? 'Toggle split screen'
                                : this.state.splitScreen === 'split'
                                  ? 'GUI only'
                                  : 'Close preview',
                        )}
                        slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                    >
                        <IconButton
                            color={this.state.splitScreen !== 'off' ? 'primary' : 'inherit'}
                            onClick={() => {
                                // Cycle: off → split → gui → off
                                const next =
                                    this.state.splitScreen === 'off'
                                        ? 'split'
                                        : this.state.splitScreen === 'split'
                                          ? 'gui'
                                          : 'off';
                                window.localStorage.setItem('Devices.splitScreen', next);
                                this.setState({ splitScreen: next });
                            }}
                        >
                            {this.state.splitScreen === 'gui' ? (
                                <PlayArrow sx={{ color: '#4caf50' }} />
                            ) : (
                                <VerticalSplitIcon />
                            )}
                        </IconButton>
                    </Tooltip>
                </div>
                <TextField
                    variant="standard"
                    margin="dense"
                    inputRef={this.inputRef}
                    placeholder={I18n.t('Filter')}
                    defaultValue={this.filter}
                    sx={styles.hide700}
                    onChange={e => this.setFilter(e.target.value)}
                    slotProps={{
                        inputLabel: {
                            shrink: true,
                        },
                        input: {
                            // Always rendered, so the cross of the funnel can jump away when the filter is cleared
                            endAdornment: (
                                <InputAdornment position="end">
                                    <IconButton
                                        size="small"
                                        disabled={!this.filter}
                                        onClick={() => {
                                            this.setFilter('');
                                            if (this.inputRef.current) {
                                                this.inputRef.current.value = '';
                                            }
                                        }}
                                    >
                                        <IconFilter
                                            active={!!this.filter}
                                            fontSize="small"
                                        />
                                    </IconButton>
                                </InputAdornment>
                            ),
                        },
                    }}
                />
                <div style={styles.emptyBlockFlex} />
                <Box sx={styles.wrapperName}>
                    <img
                        src="./devices.svg"
                        color="primary"
                        alt="logo"
                        style={{ marginRight: 5, width: 32, height: 32 }}
                    />
                    <span>{I18n.t('Devices')}</span>
                </Box>
            </Toolbar>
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

        return (
            <div style={styles.tab}>
                {this.renderMessage()}
                {this.renderEditDialog()}
                {this.renderAddDialog()}
                {this.renderEditEnumDialog()}
                {this.renderImporterDialog()}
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
                {this.renderEditFolder()}
                {this.renderDeleteDialog()}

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
