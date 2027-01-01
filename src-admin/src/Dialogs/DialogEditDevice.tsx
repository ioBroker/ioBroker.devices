/**
 * Copyright 2019-2026 bluefox <dogafox@gmail.com>
 *
 * MIT License
 *
 */
import React from 'react';

import {
    Alert,
    AlertTitle,
    Button,
    Dialog,
    DialogTitle,
    DialogActions,
    DialogContent,
    TextField,
    AppBar,
    IconButton,
    LinearProgress,
    Paper,
    Tab,
    Tabs,
    Tooltip,
    Box,
    type SxProps,
} from '@mui/material';

import {
    Close as IconClose,
    Check as IconCheck,
    Add as IconAdd,
    Edit as IconEdit,
    OpenInNew as IconExtended,
    HelpOutlined as IconHelpOutline,
    ImportExport as ImportExportIcon,
    SwapHoriz as IconReplace,
    Clear as ClearIcon,
} from '@mui/icons-material';
import { AiOutlineEdit as IconEditStates } from 'react-icons/ai';
import type { IconType } from 'react-icons';

import {
    I18n,
    Utils,
    DialogSelectID,
    DialogError,
    IconFx as IconFunction,
    type IobTheme,
    type AdminConnection,
    Icon,
    STATES_NAME_ICONS,
    extendDeviceTypeTranslation,
    IconTrash,
    IconUpload,
} from '@iobroker/gui-components';
import ChannelDetector, { type Types, type DetectorState, type ExternalPatternControl } from '@iobroker/type-detector';
import { removeDuplicateStateIds, removeForeignAliasStates } from '../Devices/SmartDetector';

import DialogEditProperties, { type DialogEditPropertiesState } from './DialogEditProperties';
import DialogAddState from './DialogAddState';
import DialogEditFx from './DialogEditFx';
import {
    getAddedChannelStates,
    getAutoStateName,
    getLastPart,
    getParentId,
    getRenamedId,
    isStateRequired,
    normalizeStates,
    renameMultipleEntries,
} from '../Components/helpers/utils';
import { resolvePickedSource } from '../Components/helpers/aliasMapping';
import TypeIcon from '../Components/TypeIcon';
import DialogEditStates from './DialogEditStates';
import IconPickerDialog from '../WidgetsManager/IconPickerDialog';
import type { PatternControlEx } from '../types';

const styles: Record<string, any> = {
    divOidField: {
        width: '100%',
        display: 'flex',
        alignItems: 'baseline',
        pt: '5px',
        pb: '5px',
        height: 69,
        '@media screen and (max-width: 450px)': {
            flexDirection: 'column',
        },
    },
    oidName: {
        minWidth: 100,
        display: 'block',
        flexDirection: 'column',
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        mr: '8px',
        '@media screen and (max-width: 650px)': {
            fontSize: 12,
            minWidth: 60,
            marginTop: 0,
            maxWidth: 150,
            display: 'block',
            textOverflow: 'ellipsis',
        },
        '@media screen and (max-width: 450px)': {
            maxWidth: 'max-content',
        },
    },
    oidField: {
        display: 'inline-block',
        marginTop: 0,
        marginBottom: 0,
        width: '100%',
        '@media screen and (max-width: 650px)': {
            '& p': {
                fontSize: 7,
            },
            '& input': {
                fontSize: 11,
            },
        },
        '@media screen and (max-width: 450px)': {
            paddingTop: '0 !important',
        },
    },
    divIndicators: {
        display: 'inline-block',
        verticalAlign: 'top',
    },
    menuWrapperIcons: {
        display: 'flex',
    },
    divExtended: {
        width: 'calc(50% - 55px)',
    },
    divDialogContent: {
        fontSize: '1rem',
        fontFamily: '"Roboto", "Helvetica", "Arial", sans-serif',
    },
    buttonPen: {
        color: '#ffffff',
    },
    headerButtons: {
        textAlign: 'right',
    },
    headerButton: {
        float: 'right',
        marginLeft: 3,
    },
    enumIcon: {
        width: 24,
        height: 24,
    },
    icon: (theme: IobTheme): SxProps => ({
        color: theme.palette.mode === 'light' ? 'black' : 'white',
        display: 'inline-block',
        verticalAlign: 'middle',
        '@media screen and (max-width: 650px)': {
            '& svg': {
                width: 20,
                height: 20,
            },
            '& img': {
                width: 20,
                height: 20,
            },
        },
    }),
    deviceText: {
        verticalAlign: 'middle',
        '@media screen and (max-width: 650px)': {
            fontSize: 12,
        },
    },
    wrapperIconHead: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: 18,
        fontWeight: 900,
        marginTop: 5,
    },
    iconStyle: {
        marginRight: 7,
    },
    wrapperItemButtons: {
        display: 'flex',
        margin: 'auto 0',
        marginLeft: 'auto',
        '@media screen and (max-width: 650px)': {
            marginLeft: 'auto',
        },
    },
    emptyButton: {
        width: 34,
        height: 34,
        '@media screen and (max-width: 650px)': {
            width: 24,
            height: 24,
        },
    },
    divOidFieldObj: {
        height: 140,
    },
    displayFlex: {
        display: 'flex',
        flexDirection: 'column',
        width: '100%',
    },
    displayFlexRow: {
        display: 'flex',
    },
    stateSubCategory: {
        fontSize: 12,
        opacity: 0.6,
    },
    wrapperHeaderIndicators: {
        display: 'flex',
        padding: 30,
    },
    headerIndicatorsLine: {
        flexGrow: 1,
        borderTop: '1px solid #4dabf5',
        margin: '0 10px',
        marginTop: 11,
        opacity: 0.8,
    },
    headerIndicatorsName: {
        color: '#4dabf5',
        fontSize: 18,
    },
    wrapperOidName: {
        display: 'flex',
        alignItems: 'center',
        overflow: 'hidden',
    },
    wrapperOidNameIcon: {
        '@media screen and (max-width: 650px)': {
            '& svg': {
                width: 10,
                height: 10,
                marginTop: 0,
            },
            '& img': {
                width: 10,
                height: 10,
                marginTop: 0,
            },
        },
    },
    oidNameIcon: {
        marginRight: 3,
        width: 24,
        height: 24,
    },
    addedName: {
        color: '#e67e229e',
    },
    indicators: {
        color: '#4dabf5',
    },
    helperText: {
        opacity: 0.8,
    },
    titleHead: {
        '& h2': {
            textOverflow: 'ellipsis',
            overflow: 'hidden',
        },
    },
    deviceIconStyle: {
        marginTop: 4,
        marginLeft: 4,
        width: 32,
        height: 32,
    },
    wrapperButtonsAndOidField: {
        display: 'flex',
        flex: 1,
    },
    wrapperTabPanel: {
        padding: `10px 20px`,
        '@media screen and (max-width: 450px)': {
            padding: `10px 10px`,
        },
    },
    mobileWidth: {
        '@media screen and (max-width: 450px)': {
            margin: 0,
            width: 'calc(100% - 12px)',
            height: 'calc(100% - 12px)',
            maxHeight: 'calc(100% - 12px)',
        },
    },
    button: {
        height: 34,
        width: 34,
        '@media screen and (max-width: 650px)': {
            width: 24,
            height: 24,
        },
    },
};

interface AddedState {
    defaultRole?: string;
    id: string;
    noType: boolean;
    name: string;
    type: ioBroker.CommonType;
    write?: boolean;
    read?: boolean;
    indicator: boolean;
    required: boolean;
    states?: { [value: string]: string };
}

// const FORBIDDEN_CHARS = /[\][*,;'"`<>\\?]/g;

function TabPanel(props: {
    children: React.ReactNode;
    value: number | null;
    index: number;
    style?: React.CSSProperties;
    paperStyle?: React.CSSProperties;
}): React.JSX.Element {
    const { children, value, index } = props;

    return (
        <div
            role="tabpanel"
            hidden={value !== index}
            id={`scrollable-auto-tabpanel-${index}`}
            aria-labelledby={`scrollable-auto-tab-${index}`}
            style={props.style}
        >
            {value === index && (
                <Paper
                    style={{
                        padding: 24,
                        ...props.paperStyle,
                    }}
                    sx={styles.wrapperTabPanel}
                >
                    {children}
                </Paper>
            )}
        </div>
    );
}

interface DialogEditDeviceProps {
    theme: IobTheme;
    socket: AdminConnection;
    objects: Record<string, ioBroker.Object>;
    patterns: {
        [type: string]: ExternalPatternControl;
    };
    enumIDs: string[];
    iotNoCommon: boolean;
    iotInstance: string;
    instance: string; // adapterName.X
    channelId: string;
    type: Types;
    channelInfo: PatternControlEx;
    onClose: (
        data: null | {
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
        },
        channelInfo?: PatternControlEx,
    ) => Promise<void>;
    onSaveProperties: (properties: DialogEditPropertiesState, channelInfo: PatternControlEx) => Promise<void>;
    onCopyDevice: (id: string, newChannelId: string, functions?: string[], rooms?: string[]) => Promise<void>;
    /**
     * The device was created a moment ago and has not been saved yet. The editor is then the second
     * step of the wizard: Save confirms the creation as it is, so it is enabled even before anything
     * was changed, and the other button reads Cancel and takes the creation back (see
     * `discardCreatedDevice`). Without this flag an untouched fresh device only offered
     * a disabled Save and a "Close" button that would have discarded it.
     */
    isNew?: boolean;
    /** Leaves the editor and gives the aliases the datapoints of another device */
    onReplace?: () => void;
}

interface DialogEditDeviceState {
    ids: Record<
        string,
        | string
        | {
              read: string;
              write: string;
          }
    >;
    idsInit: string;
    statesInit: string;
    fxInit: string;
    name: string;
    addedStates: AddedState[];
    showIndicators: boolean;
    selectIdFor: string;
    newState: boolean;
    selectIdPrefix: 'read' | 'write' | '';
    editFxFor: string;
    fxRead: string;
    fxReadOriginal: string;
    fxWrite: string;
    fxWriteOriginal: string;
    newChannelId: string;
    indicatorsVisible: boolean;
    newChannelError: boolean;
    startTheProcess: boolean;
    /** Shown in an error dialog, e.g. when Save failed */
    errorText: string;
    disabledButton: boolean;
    extendedAvailable: boolean;
    indicatorsAvailable: boolean;
    tab: number | null;
    initChangeProperties: DialogEditPropertiesState;
    changeProperties: DialogEditPropertiesState;
    editStates: string | null;
    states: Record<string, { [value: string]: string } | undefined>;
    /** Dialog for editing alias state common: name, type, role, min, max, unit, step */
    editStateCommon: {
        stateId: string;
        name: string;
        type: ioBroker.CommonType;
        role: string;
        min: string;
        max: string;
        unit: string;
        step: string;
        originalName: string;
        originalType: ioBroker.CommonType;
        originalRole: string;
        originalMin: string;
        originalMax: string;
        originalUnit: string;
        originalStep: string;
    } | null;
    dialogAddState: {
        editState: string | null;
        name?: string;
        item?: DetectorState | AddedState;
        onClose: boolean | null;
    } | null;
    channelInfo: PatternControlEx;
    iconPickerOpen: boolean;
    deviceIcon: string;
    /** States marked by the trash button; deleted only on Save, so Cancel really cancels. */
    pendingDeleteIds: string[];
    /** Icon picked in the header ('' = remove); written only on Save. undefined = untouched. */
    pendingIcon?: string;
}

class DialogEditDevice extends React.Component<DialogEditDeviceProps, DialogEditDeviceState> {
    private readonly fx: Record<string, { read?: string; write?: string }>;
    private readonly channelId: string;
    private pattern: ExternalPatternControl;

    constructor(props: DialogEditDeviceProps) {
        super(props);
        this.fx = {};
        const ids: Record<string, string | { read: string; write: string }> = {};
        const states: Record<string, { [value: string]: string } | undefined> = {};

        // Process multiple states
        const channelInfo: PatternControlEx = JSON.parse(JSON.stringify(props.channelInfo));

        renameMultipleEntries(channelInfo, props.objects);

        // States of the state (common.states)
        this.getStatesInformation(ids, states, channelInfo);

        const { addedStates } = this.updateFx(getAddedChannelStates(channelInfo, props.objects), ids, states);

        // Load types translations
        extendDeviceTypeTranslation();

        this.channelId = channelInfo.channelId;
        let name = '';
        let deviceIcon = '';
        const channelObj = props.objects[this.channelId];

        if (channelObj?.common) {
            name = Utils.getObjectNameFromObj(channelObj, null, { language: I18n.getLanguage() });
            deviceIcon = (channelObj.common as Record<string, any>).icon || '';
        }

        const indicatorsAvailable = !!channelInfo.states.filter(item => item.indicator).length;
        const indicatorsVisible =
            this.channelId.startsWith('alias.') ||
            this.channelId.startsWith('linkeddevices.') ||
            (indicatorsAvailable && !!channelInfo.states.filter(item => item.indicator && item.id).length);

        const extendedAvailable =
            indicatorsAvailable && (this.channelId.startsWith('alias.') || this.channelId.startsWith('linkeddevices.'));

        this.state = {
            ids,
            idsInit: JSON.stringify(ids),
            statesInit: JSON.stringify(states),
            fxInit: JSON.stringify(this.fx),
            name,
            addedStates,
            showIndicators: indicatorsAvailable && window.localStorage.getItem('Devices.editExtended') === 'true',
            selectIdFor: '',
            newState: false,
            selectIdPrefix: '',
            editFxFor: '',
            fxRead: '',
            fxReadOriginal: '',
            fxWrite: '',
            fxWriteOriginal: '',
            newChannelId: '',
            indicatorsVisible,
            newChannelError: false,
            startTheProcess: false,
            errorText: '',
            disabledButton: false,
            extendedAvailable,
            indicatorsAvailable,
            tab: localStorage.getItem('EditDevice.tab') ? JSON.parse(localStorage.getItem('EditDevice.tab')!) || 0 : 0,
            initChangeProperties: {},
            changeProperties: {},
            editStates: null,
            states,
            editStateCommon: null,
            dialogAddState: null,
            channelInfo,
            iconPickerOpen: false,
            deviceIcon,
            pendingDeleteIds: [],
        };

        this.pattern =
            props.patterns[Object.keys(props.patterns).find(type => props.patterns[type].type === channelInfo.type)!];
    }

    componentDidMount(): void {
        if (this.state.indicatorsVisible && this.state.indicatorsAvailable && !this.state.showIndicators) {
            const checkIndicators = this.state.channelInfo.states
                .filter(item => item.indicator && item.defaultRole)
                .find(obj => this.state.ids[obj.name]);

            if (checkIndicators) {
                this.setState({ showIndicators: true });
            }
        }
    }

    renderEditStates(): React.JSX.Element | null {
        if (!this.state.editStates) {
            return null;
        }
        return (
            <DialogEditStates
                states={this.state.states[this.state.editStates]}
                onClose={(states: { [value: string]: string } | undefined) => {
                    if (states) {
                        const name = this.state.editStates!;
                        const newStates: Record<string, { [value: string]: string } | undefined> = JSON.parse(
                            JSON.stringify(this.state.states),
                        );
                        newStates[name] = states;
                        this.setState({ editStates: null, states: newStates });
                    } else {
                        this.setState({ editStates: null });
                    }
                }}
            />
        );
    }

    renderDialogAddState(): React.JSX.Element | null {
        if (this.state.dialogAddState) {
            const processed: string[] = [];
            const arrayStateDefault = this.state.channelInfo.states.filter(item => {
                if (item.indicator && item.defaultRole && !processed.includes(item.name)) {
                    processed.push(item.name);
                    return true;
                }
                return false;
            });

            return (
                <DialogAddState
                    onClose={async (obj?: ioBroker.StateObject): Promise<void> => {
                        if (!obj) {
                            this.setState({ dialogAddState: null });
                            return;
                        }
                        // An added state is keyed by the last part of its id, as in getAddedChannelStates()
                        const newName = getLastPart(obj._id);

                        // Delete the old object only on a real rename: with an unchanged name the
                        // dialog has overwritten the object in place, so `item.id` IS the object
                        // that was just saved.
                        if (
                            this.state.dialogAddState!.onClose &&
                            newName &&
                            newName !== this.state.dialogAddState!.name
                        ) {
                            await this.onDelete(this.state.dialogAddState!.item!.id);
                            const newIds: Record<
                                string,
                                | string
                                | {
                                      read: string;
                                      write: string;
                                  }
                            > = JSON.parse(JSON.stringify(this.state.ids));

                            // Carry the unsaved in-session mapping over to the state's new name —
                            // keyed by the old name it would no longer reach the state, keyed by ''
                            // it would leak into `ids` as a ghost entry.
                            const newValue = newIds[this.state.dialogAddState!.name!];
                            delete newIds[this.state.dialogAddState!.name!];
                            if (newValue !== undefined) {
                                newIds[newName] = newValue;
                            }
                            this.setState({ ids: newIds, dialogAddState: null });
                        } else {
                            this.setState({ dialogAddState: null });
                        }
                    }}
                    editState={this.state.dialogAddState.editState}
                    objects={this.props.objects}
                    socket={this.props.socket}
                    channelId={this.channelId}
                    arrayStateDefault={arrayStateDefault}
                />
            );
        }
        return null;
    }

    processOneItem(
        state: {
            id: string;
            name: string;
            defaultRole?: string;
            write?: boolean;
        },
        ids: Record<string, string | { read: string; write: string }>,
        states: Record<string, { [value: string]: string } | undefined>,
    ): void {
        if (state.id) {
            const obj = this.props.objects[state.id];
            if (obj?.common?.alias) {
                ids[state.name] = obj.common.alias.id || '';
                this.fx[state.name] = {
                    read: obj.common.alias.read || '',
                    write: obj.common.alias.write || '',
                };
                if (obj.common.states) {
                    states[state.name] = normalizeStates(obj.common.states);
                }
            } else {
                this.fx[state.name] = { read: '', write: '' };
                if (states[state.name]) {
                    delete states[state.name];
                }
            }

            if (obj?.common?.custom) {
                const attr = Object.keys(obj.common.custom).filter(id => id.startsWith('linkeddevices.'));
                if (attr?.length && obj.common.custom[attr[0]] && obj.common.custom[attr[0]].parentId) {
                    ids[state.name] = obj.common.custom[attr[0]].parentId;
                }
            }

            if (state.defaultRole?.startsWith('button')) {
                delete this.fx[state.name].read;
            }
            if (
                !state.write ||
                (state.defaultRole &&
                    (state.defaultRole.startsWith('indicator') || state.defaultRole.startsWith('value')))
            ) {
                delete this.fx[state.name].write;
            }
        } else {
            this.fx[state.name] = { read: '', write: '' };
            if (states[state.name]) {
                delete states[state.name];
            }
        }
    }

    getStatesInformation(
        ids: Record<string, string | { read: string; write: string }>,
        states: Record<string, { [value: string]: string } | undefined>,
        channelInfo?: PatternControlEx,
    ): void {
        channelInfo ||= this.state.channelInfo;
        const processed: string[] = [];
        channelInfo.states.forEach(state => {
            if (!processed.includes(state.name) || state.id) {
                processed.push(state.name);
                this.processOneItem(state, ids, states);
            }
        });
    }

    updateFx(
        addedStates: AddedState[],
        ids?: Record<string, { read: string; write: string } | string>,
        states?: Record<string, { [value: string]: string } | undefined>,
    ): {
        addedStates: AddedState[];
        newIds: Record<string, { read: string; write: string } | string>;
        newStates: Record<string, { [value: string]: string }>;
    } {
        const newIds: Record<string, { read: string; write: string } | string> =
            ids || JSON.parse(JSON.stringify(this.state.ids));
        const newStates: Record<string, { [value: string]: string }> =
            states || JSON.parse(JSON.stringify(this.state.states));

        addedStates.forEach(state => {
            if (state.id) {
                const obj = this.props.objects[state.id];
                if (obj?.common?.alias) {
                    newIds[state.name] = obj.common.alias.id || '';
                    this.fx[state.name] ||= {
                        read: obj.common.alias.read || '',
                        write: obj.common.alias.write || '',
                    };
                } else {
                    this.fx[state.name] ||= { read: '', write: '' };
                }
                if (obj?.common?.custom) {
                    const attr = Object.keys(obj.common.custom).filter(id => id.startsWith('linkeddevices.'));
                    if (attr?.length && obj.common.custom[attr[0]] && obj.common.custom[attr[0]].parentId) {
                        newIds[state.name] = newIds[state.name] || obj.common.custom[attr[0]].parentId;
                    }
                }

                if (state.defaultRole && state.defaultRole.startsWith('button')) {
                    delete this.fx[state.name].read;
                }
                if (
                    !state.write ||
                    (state.defaultRole &&
                        (state.defaultRole.startsWith('indicator') || state.defaultRole.startsWith('value')))
                ) {
                    delete this.fx[state.name].write;
                }
                if (state.states) {
                    newStates[state.name] = state.states;
                } else if (newStates[state.name]) {
                    delete newStates[state.name];
                }
            } else {
                this.fx[state.name] = this.fx[state.name] || { read: '', write: '' };
            }
        });

        return { addedStates, newIds, newStates };
    }

    UNSAFE_componentWillReceiveProps(): void {
        const addedStates = getAddedChannelStates(this.state.channelInfo, this.props.objects);
        const newStates: Record<string, { [value: string]: string }> = JSON.parse(JSON.stringify(this.state.states));

        addedStates.forEach(state => {
            if (state.states) {
                newStates[state.name] = state.states;
            } else if (newStates[state.name]) {
                delete newStates[state.name];
            }
        });

        if (
            JSON.stringify(addedStates) !== JSON.stringify(this.state.addedStates) ||
            JSON.stringify(newStates) !== JSON.stringify(this.state.states)
        ) {
            const { newIds, newStates } = this.updateFx(addedStates);

            this.setState({ addedStates, ids: newIds, states: newStates });
        }
    }

    /**
     * When a required state is selected, run the type-detector on the parent
     * (limited to the current device type) to auto-fill other empty states.
     */
    private autoDetectSiblingStates(
        selectedId: string,
        _selectedStateName: string,
        ids: Record<string, string | { read: string; write: string }>,
    ): void {
        const parentId = selectedId.substring(0, selectedId.lastIndexOf('.'));
        if (!parentId) {
            return;
        }

        const detector = new ChannelDetector();
        const deviceType = this.state.channelInfo.type;
        const detected = detector.detect({
            id: parentId,
            objects: this.props.objects,
            allowedTypes: [deviceType],
            ignoreCache: true,
        });

        if (!detected?.length) {
            return;
        }

        // #597/#536: strip indicator datapoints that leaked in from sibling channels
        // of an alias-device grouping so auto-fill does not re-introduce them.
        detected.forEach(control => {
            removeForeignAliasStates(control, this.props.objects);
            // ...and the same datapoint arriving on a second slot of the pattern.
            removeDuplicateStateIds(control);
        });

        // Use the first detection result matching our device type
        const match = detected.find(d => d.type === deviceType);
        if (!match?.states) {
            return;
        }

        // Fill empty states from the detection result
        for (const detectedState of match.states) {
            if (!detectedState.id || !detectedState.name) {
                continue;
            }
            // Skip already assigned states
            const currentVal = ids[detectedState.name];
            if (currentVal) {
                if (typeof currentVal === 'string' && currentVal) {
                    continue;
                }
                if (typeof currentVal === 'object' && (currentVal.read || currentVal.write)) {
                    continue;
                }
            }
            // Verify this state name exists in our device pattern
            if (!this.state.channelInfo.states.find(s => s.name === detectedState.name)) {
                continue;
            }

            ids[detectedState.name] = detectedState.id;
            this.fx[detectedState.name] ||= { read: '', write: '' };
        }
    }

    /**
     * If BATTERY is assigned to a number (percentage) state and LOWBAT is empty,
     * auto-fill LOWBAT with the same ID and a read function "val < 30".
     */
    private deriveLowBatFromBattery(ids: Record<string, string | { read: string; write: string }>): void {
        const batteryId = typeof ids.BATTERY === 'string' ? ids.BATTERY : '';
        if (!batteryId) {
            return;
        }

        // Check if LOWBAT is already assigned
        const lowbatVal = ids.LOWBAT;
        if (lowbatVal && (typeof lowbatVal === 'string' ? lowbatVal : lowbatVal.read || lowbatVal.write)) {
            return;
        }

        // Check LOWBAT exists in the device pattern
        if (!this.state.channelInfo.states.find(s => s.name === 'LOWBAT')) {
            return;
        }

        // Check the BATTERY source is a number (percentage)
        const batteryObj = this.props.objects[batteryId];
        if (!batteryObj || (batteryObj.common as ioBroker.StateCommon)?.type !== 'number') {
            return;
        }

        ids.LOWBAT = batteryId;
        this.fx.LOWBAT = { read: 'val < 30' };
    }

    renderSelectDialog(): React.JSX.Element | null {
        if (!this.state.selectIdFor && !this.state.newState) {
            return null;
        }
        const selected: string =
            this.state.selectIdPrefix && typeof this.state.ids[this.state.selectIdFor] === 'object'
                ? (this.state.ids[this.state.selectIdFor] as { read: string; write: string })[this.state.selectIdPrefix]
                : (this.state.ids[this.state.selectIdFor] as string);

        return (
            <DialogSelectID
                theme={this.props.theme}
                key="selectDialog"
                imagePrefix="../.."
                socket={this.props.socket}
                dialogName="devicesEdit"
                title={
                    this.state.newState ? I18n.t('Importer state') : I18n.t('Select for "%s"', this.state.selectIdFor)
                }
                selected={selected || this.findRealDevice(this.state.selectIdPrefix)}
                onOk={async _id => {
                    const id = Array.isArray(_id) ? _id[0] : _id;
                    if (!id) {
                        return;
                    }

                    const ids: Record<
                        string,
                        | string
                        | {
                              read: string;
                              write: string;
                          }
                    > = JSON.parse(JSON.stringify(this.state.ids));
                    if (!this.state.newState) {
                        const part =
                            this.state.selectIdPrefix && typeof ids[this.state.selectIdFor] === 'object'
                                ? this.state.selectIdPrefix
                                : '';
                        // An alias cannot point to another alias: take the source of the picked one
                        const source = resolvePickedSource(id, this.props.objects[id], part);
                        if (!source) {
                            this.setState({
                                selectIdPrefix: '',
                                selectIdFor: '',
                                errorText: I18n.t('alias_of_alias', id),
                            });
                            return;
                        }
                        if (part) {
                            (ids[this.state.selectIdFor] as { read: string; write: string })[part] = source as string;
                        } else {
                            ids[this.state.selectIdFor] = source;
                            // Auto-detect sibling states when a required state is selected
                            const selectedState = this.state.channelInfo.states.find(
                                s => s.name === this.state.selectIdFor,
                            );
                            if (typeof source === 'string' && selectedState && isStateRequired(selectedState)) {
                                this.autoDetectSiblingStates(source, this.state.selectIdFor, ids);
                            }
                        }
                    } else {
                        const isAlias = id.startsWith('alias.') || id.startsWith('linkeddevices.');
                        const obj: ioBroker.StateObject = JSON.parse(JSON.stringify(this.props.objects[id]));
                        const parts = id.split('.');
                        const lastPart = parts.pop() || '';
                        obj._id = `${this.channelId}.${lastPart}`;
                        obj.native = {};
                        // Take as name the full path without alias.0, so the user understands what state it is
                        obj.common.name = getAutoStateName(obj._id);

                        if (!isAlias) {
                            obj.common.alias = { id };
                        }
                        await this.props.socket.setObject(`${this.channelId}.${lastPart}`, obj);
                        // The import may land on an id that is staged for deletion — unstage it,
                        // or Save would delete what was just imported.
                        if (this.state.pendingDeleteIds.includes(obj._id)) {
                            this.setState(prevState => ({
                                pendingDeleteIds: prevState.pendingDeleteIds.filter(i => i !== obj._id),
                            }));
                        }
                        //const newObject = await this.props.socket.getObject(`${this.channelId}.${parts}`);
                        //this.props.objects[`${this.channelId}.${parts}`] = newObject;
                        //if (newObject.common) {
                        //    ids[newObject.common.name] = newObject?.common?.alias?.id;
                        //}
                    }
                    // Derive LOWBAT from BATTERY percentage if applicable
                    this.deriveLowBatFromBattery(ids);

                    this.setState({ selectIdPrefix: '', selectIdFor: '', ids });
                }}
                onClose={() => this.setState({ selectIdFor: '', selectIdPrefix: '', newState: false })}
            />
        );
    }

    handleClose = (): void => {
        void this.props.onClose(null);
    };

    updateNewState = async (): Promise<void> => {
        const array = this.state.addedStates.filter(
            item =>
                Object.keys(this.state.ids).includes(item.name) &&
                // do not write a mapping onto a state that Save is about to delete
                !this.state.pendingDeleteIds.includes(item.id),
        );
        for (let i = 0; i < array.length; i++) {
            const item = array[i];
            let stateObj = this.props.objects[item.id] as ioBroker.Object | undefined;
            if (!stateObj) {
                // A freshly created/mapped state may not be in the local object cache yet. Read it
                // directly — silently skipping would drop the alias assignment without telling anyone.
                try {
                    stateObj = (await this.props.socket.getObject(item.id)) as ioBroker.Object | undefined;
                } catch (error) {
                    console.warn(`Cannot read ${item.id}: ${error as Error}`);
                }
                if (!stateObj) {
                    console.warn(`Cannot assign alias for "${item.name}": object ${item.id} does not exist`);
                    continue;
                }
            }
            stateObj.common ||= {} as ioBroker.StateCommon;
            stateObj.common.alias ||= {};
            stateObj.common.alias.id = this.state.ids[item.name];
            if (!this.fx[item.name].read) {
                delete stateObj.common.alias.read;
            } else {
                stateObj.common.alias.read = this.fx[item.name].read;
            }
            if (!this.fx[item.name].write) {
                delete stateObj.common.alias.write;
            } else {
                stateObj.common.alias.write = this.fx[item.name].write;
            }
            await this.props.socket.setObject(stateObj._id, stateObj);
        }
    };

    handleOk = async (): Promise<void> => {
        this.setState({ startTheProcess: true });
        try {
            if (
                JSON.stringify(this.state.initChangeProperties) !== JSON.stringify(this.state.changeProperties) &&
                this.props.onSaveProperties
            ) {
                await this.props.onSaveProperties(this.state.changeProperties, this.state.channelInfo);
            }

            await this.props.onClose(
                {
                    ids: this.state.ids,
                    fx: this.fx,
                    states: this.state.states,
                },
                this.state.channelInfo,
            );

            await this.updateNewState();

            // The deletions staged by the trash buttons — executed only now, so a cancelled dialog
            // really deleted nothing. Before the rename-copy below, so a renamed device does not take
            // the removed states along to its new id; the cache entry goes with it because copyDevice
            // collects the channel's children from this cache.
            for (const id of this.state.pendingDeleteIds) {
                try {
                    await this.props.socket.delObject(id);
                    delete this.props.objects[id];
                } catch (e) {
                    console.warn(`Cannot delete ${id}: ${e as Error}`);
                }
            }

            // The icon staged by the header icon picker — same contract as the deletions above, and
            // before the rename-copy so the new channel id starts with the picked icon.
            if (this.state.pendingIcon !== undefined) {
                try {
                    const channelObj = await this.props.socket.getObject(this.channelId);
                    if (channelObj) {
                        if (this.state.pendingIcon) {
                            channelObj.common.icon = this.state.pendingIcon;
                        } else {
                            delete (channelObj.common as Record<string, any>).icon;
                        }
                        await this.props.socket.setObject(channelObj._id, channelObj);
                    }
                } catch (e) {
                    console.warn(`Cannot save icon of ${this.channelId}: ${e as Error}`);
                }
            }

            // Destroy and create new device if name was changed. A device of another adapter keeps its ID and has
            // got its new name in `onSaveProperties` above
            if (
                this.state.changeProperties.name &&
                this.state.initChangeProperties.name &&
                this.state.initChangeProperties.name !== this.state.changeProperties.name
            ) {
                const newId = getRenamedId(this.channelId, this.state.changeProperties.name);
                if (newId) {
                    await this.props.onCopyDevice(
                        this.channelId,
                        newId,
                        this.state.changeProperties.functions,
                        this.state.changeProperties.rooms,
                    );
                }
            }
        } catch (e) {
            // A refused write, e.g. a mapping js-controller does not accept, left the dialog saving forever
            // with the error only in the browser console (issue #748)
            const error = e instanceof Error ? e.message : String(e);
            console.error(`Cannot save ${this.channelId}: ${error}`);
            this.setState({ startTheProcess: false, errorText: I18n.t('Cannot save: %s', error) });
            return;
        }
        this.setState({ startTheProcess: false });
        void this.props.onClose(null);
    };

    showDeviceIcon(): React.JSX.Element {
        const iconColor = this.props.theme.palette.mode === 'dark' ? '#FFFFFF' : '#000';
        return (
            <Box
                sx={{
                    ...styles.icon(this.props.theme),
                    cursor: 'pointer',
                    '&:hover': { opacity: 0.7 },
                }}
                onClick={() => this.setState({ iconPickerOpen: true })}
            >
                {this.state.deviceIcon ? (
                    <Icon
                        src={this.state.deviceIcon}
                        style={styles.deviceIconStyle as React.CSSProperties}
                    />
                ) : (
                    <TypeIcon
                        type={this.state.channelInfo.type}
                        style={{
                            ...styles.deviceIconStyle,
                            color: iconColor,
                        }}
                    />
                )}
            </Box>
        );
    }

    renderIconPicker(): React.JSX.Element | null {
        if (!this.state.iconPickerOpen) {
            return null;
        }
        return (
            <IconPickerDialog
                open
                title={I18n.t('Icon')}
                value={this.state.deviceIcon}
                onClose={() => this.setState({ iconPickerOpen: false })}
                onSelect={(iconValue: string) => {
                    // Only staged: the dialog still offers Cancel, so the channel object is
                    // written in handleOk. The header preview follows `deviceIcon`.
                    this.setState({ deviceIcon: iconValue, pendingIcon: iconValue, iconPickerOpen: false });
                }}
                socket={this.props.socket}
                theme={this.props.theme}
                instance={this.props.instance}
                admin
            />
        );
    }

    /**
     * True when a slot has no datapoint behind it.
     *
     * Mirrors the emptiness test the state rows use for their dimmed look. The `{read, write}` form
     * is an object and therefore always truthy, so it has to be looked into rather than just tested.
     *
     * @param item State slot of the detected pattern
     * @returns Whether the slot is unassigned
     */
    private isSlotEmpty(item: DetectorState): boolean {
        const id = this.state.ids[item.name];
        if (typeof id === 'object' && id) {
            return !id.read && !id.write;
        }
        return !item.id && !id;
    }

    /**
     * Warning about unfilled mandatory slots.
     *
     * The type-detector only recognises a device as its type while every `required` slot is filled.
     * Clearing one silently downgrades the device to a different (smaller) type, which makes whole
     * sections disappear from the widget — for an air conditioner without MODE, both the mode and
     * the swing control vanish at once. Nothing in the editor used to hint at that connection, and
     * the way back was not obvious (issue #654).
     *
     * Deliberately only a warning: saving stays possible, since a half-configured device is a
     * legitimate intermediate step.
     *
     * @returns The warning, or null while every mandatory slot is filled
     */
    renderRequiredWarning(): React.JSX.Element | null {
        const missing = this.state.channelInfo.states.filter(
            item => item.required && !item.indicator && this.isSlotEmpty(item),
        );
        if (!missing.length) {
            return null;
        }
        return (
            <Alert
                severity="warning"
                variant="outlined"
                sx={{ mr: 3, mb: 1, py: 0.25, alignItems: 'center' }}
            >
                <AlertTitle sx={{ mb: 0, fontSize: '0.875rem' }}>
                    {I18n.t('Required datapoints are not assigned: %s', missing.map(item => item.name).join(', '))}
                </AlertTitle>
                {I18n.t(
                    'Without them the device is no longer recognised as "%s" and controls will disappear from the widget.',
                    I18n.t(`type-${this.state.channelInfo.type}`),
                )}
            </Alert>
        );
    }

    renderHeader(): React.JSX.Element {
        const checkIndicators = this.state.channelInfo.states
            .filter(item => item.indicator && item.defaultRole)
            .find(obj => this.state.ids[obj.name]);

        return (
            <div
                style={{
                    width: '100%',
                    fontSize: 16,
                    textTransform: 'capitalize',
                    textAlign: 'center',
                    color: '#000',
                }}
            >
                <div style={styles.menuWrapperIcons}>
                    {this.state.indicatorsVisible && this.state.indicatorsAvailable && !this.state.startTheProcess && (
                        <Tooltip
                            title={I18n.t('Show hide indicators')}
                            slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                        >
                            <IconButton
                                style={{
                                    color: this.state.showIndicators ? '#4DABF5' : undefined,
                                    border:
                                        checkIndicators && !this.state.showIndicators ? '1px solid #4DABF5' : undefined,
                                }}
                                onClick={() => {
                                    window.localStorage.setItem(
                                        'Devices.editExtended',
                                        this.state.showIndicators ? 'false' : 'true',
                                    );
                                    this.setState({ showIndicators: !this.state.showIndicators });
                                }}
                            >
                                <IconExtended
                                    style={{ transform: !this.state.showIndicators ? 'rotate(180deg)' : '' }}
                                />
                            </IconButton>
                        </Tooltip>
                    )}
                    {this.state.extendedAvailable && !this.state.startTheProcess && (
                        <Tooltip
                            title={I18n.t('Add state')}
                            slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                        >
                            <IconButton
                                onClick={() =>
                                    this.setState({
                                        dialogAddState: {
                                            onClose: null,
                                            editState: null,
                                        },
                                    })
                                }
                            >
                                <IconAdd />
                            </IconButton>
                        </Tooltip>
                    )}
                    {this.state.extendedAvailable && !this.state.startTheProcess && (
                        <Tooltip
                            title={I18n.t('Import state')}
                            slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                        >
                            <IconButton
                                style={{ color: '#e67e229e' }}
                                onClick={() => this.setState({ newState: true })}
                            >
                                <IconUpload />
                            </IconButton>
                        </Tooltip>
                    )}
                </div>
            </div>
        );
    }

    onDelete = async (id: string): Promise<void> => {
        await this.props.socket.delObject(id);
    };

    /**
     * Stage a state for deletion instead of deleting it right away — the dialog still offers
     * Cancel, so nothing may leave the server before Save. The row disappears through the render
     * filter and simply reappears when the dialog is cancelled.
     */
    markStateForDeletion = (id: string): void => {
        this.setState(prevState => ({ pendingDeleteIds: [...prevState.pendingDeleteIds, id] }));
    };

    findRealDevice(prefix: string): string {
        if (prefix) {
            return '';
        }
        // take the first non-empty element in ids
        let realParent: string | undefined | { read: string; write: string } = Object.keys(this.state.ids).find(
            id => this.state.ids[id],
        );
        if (realParent) {
            realParent = this.state.ids[realParent];
            if (typeof realParent === 'string') {
                const parts = realParent.split('.');
                parts.pop();
                realParent = getParentId(realParent);
            } else if (typeof realParent === 'object') {
                realParent = Object.keys(realParent)[0];
                realParent = getParentId(realParent);
            }
        }
        return realParent || '';
    }

    renderEditFxDialog(): React.JSX.Element | null {
        if (!this.state.editFxFor) {
            return null;
        }

        return (
            <DialogEditFx
                socket={this.props.socket}
                aliasId={this.state.ids[this.state.editFxFor]}
                editFxFor={`${this.props.channelId}.${this.state.editFxFor}`}
                fxRead={this.fx[this.state.editFxFor]?.read}
                fxWrite={this.fx[this.state.editFxFor]?.write}
                onClose={(result?: { read?: string; write?: string }): void => {
                    if (result) {
                        this.fx[this.state.editFxFor] = { read: result.read, write: result.write };
                    }
                    this.setState({ editFxFor: '' });
                }}
            />
        );
    }

    onToggleTypeStates = (name: string): void => {
        let stateDevice = this.state.ids[name];
        if (typeof stateDevice === 'object') {
            stateDevice = stateDevice.read;
        } else {
            stateDevice = {
                read: stateDevice,
                write: '',
            };
        }
        const newIds: Record<string, string | { read: string; write: string }> = JSON.parse(
            JSON.stringify(this.state.ids),
        );
        newIds[name] = stateDevice;
        this.setState({ ids: newIds });
    };

    static getStateIcon(name: string, role: string): IconType {
        // Get icon by role
        if (role.includes('humidity')) {
            return STATES_NAME_ICONS.HUMIDITY;
        }
        if (role.includes('color.temperature')) {
            return STATES_NAME_ICONS.COLOR_TEMP;
        }
        if (role.includes('temperature')) {
            return STATES_NAME_ICONS.TEMPERATURE;
        }
        if (role.includes('water')) {
            return STATES_NAME_ICONS.WATER;
        }
        if (role.includes('fire')) {
            return STATES_NAME_ICONS.FIRE;
        }
        if (role.includes('smoke')) {
            return STATES_NAME_ICONS.SMOKE;
        }
        if (role.includes('speed')) {
            return STATES_NAME_ICONS.SPEED;
        }
        if (role.includes('brightness')) {
            return STATES_NAME_ICONS.BRIGHTNESS;
        }
        if (role.includes('motion') || role.includes('presence')) {
            return STATES_NAME_ICONS.MOTION;
        }
        if (role.includes('window')) {
            return STATES_NAME_ICONS.WINDOW;
        }
        return STATES_NAME_ICONS[name] || IconHelpOutline;
    }

    renderVariable(
        item: DetectorState | AddedState,
        isAddedName: 'add' | 'indicators' | 'def',
        index: number,
    ): React.JSX.Element | null {
        if (!item.id && !this.channelId.startsWith('alias.') && !this.channelId.startsWith('linkeddevices.')) {
            return null;
        }
        const props = [item.type || 'any'];
        const name = item.name;
        const dName = name.replace(/\d+$/, '%d');
        // let's try to find the state that has a default role first (fixes issues with double states, for example, ON in lights).
        let pattern = this.pattern.states.find(
            state => (state.name === name || state.name === dName) && state.defaultRole,
        );
        if (!pattern) {
            pattern = this.pattern.states.find(state => state.name === name || state.name === dName);
        }
        if (item.write) {
            props.push('write');
        }
        if (item.read) {
            props.push('read');
        }
        if (pattern?.defaultRole) {
            props.push(`role=${pattern.defaultRole}`);
        } else if (item.defaultRole) {
            props.push(`role=${item.defaultRole}`);
        } else {
            pattern?.role && props.push(`role=${pattern.role.toString()}`);
        }

        if (pattern?.enums) {
            const type = this.state.channelInfo.type;
            if (type === 'dimmer' || type === 'light') {
                props.push('enum light');
            } else if (type === 'blind' || type === 'window' || type === 'windowTilt') {
                props.push('enum window');
            } else if (type === 'door') {
                props.push('enum door');
            } else {
                props.push(`enum ${this.state.channelInfo.type}`);
            }
        }

        if (isStateRequired(item)) {
            props.push('required');
        }

        const role = pattern?.defaultRole || (pattern?.role && pattern?.role.toString()) || item?.defaultRole || '';
        const titleTooltip = (
            <div>
                {isStateRequired(item) && <div>{`${I18n.t('Required')}: true`}</div>}
                <div>{`${I18n.t('Type')}: ${item.type || 'any'}`}</div>
                <div>{`${I18n.t('Writable')}: ${!!item.write}`}</div>
                {role && (
                    <div>{`${I18n.t('Role')}: ${pattern?.defaultRole || (pattern?.role && pattern?.role.toString()) || item?.defaultRole || ''}`}</div>
                )}
            </div>
        );

        ////////////// ImportExportIcon
        const alias = this.channelId.startsWith('alias.');
        const linkedDevices = this.channelId.startsWith('linkeddevices.');

        // Get icon by role
        const IconsState = DialogEditDevice.getStateIcon(name, role);

        if (typeof this.state.ids[name] === 'object') {
            // { read: string; write: string }
            return (
                <div key={`${name}_${index}`}>
                    <Box
                        sx={styles.divOidField}
                        style={{
                            ...styles.divOidFieldObj,
                            opacity: !item.id && !this.state.ids[name] ? 0.6 : undefined,
                        }}
                    >
                        <div style={styles.displayFlex}>
                            <div style={styles.displayFlexRow}>
                                <Tooltip
                                    title={titleTooltip}
                                    slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                                >
                                    <div
                                        style={{
                                            ...styles.wrapperOidName,
                                            ...(alias && this.state.ids[name] ? { cursor: 'pointer' } : undefined),
                                        }}
                                        onClick={
                                            alias && this.state.ids[name]
                                                ? () => this.openEditStateCommon(name)
                                                : undefined
                                        }
                                    >
                                        <Box sx={styles.wrapperOidNameIcon}>
                                            <IconsState
                                                style={{
                                                    ...styles.oidNameIcon,
                                                    ...(isAddedName === 'add'
                                                        ? styles.addedName
                                                        : isAddedName === 'indicators'
                                                          ? styles.indicators
                                                          : undefined),
                                                }}
                                            />
                                        </Box>
                                        <Box
                                            sx={styles.oidName}
                                            style={{
                                                ...(isAddedName === 'add' ? styles.addedName : undefined),
                                                ...(isAddedName === 'indicators' ? styles.indicators : undefined),
                                                fontWeight: isStateRequired(item) ? 'bold' : null,
                                            }}
                                        >
                                            {(isStateRequired(item) ? '*' : '') + name}
                                            <div style={styles.stateSubCategory}>{I18n.t('alias_read')}</div>
                                        </Box>
                                    </div>
                                </Tooltip>
                                <div style={styles.wrapperButtonsAndOidField}>
                                    <TextField
                                        variant="standard"
                                        key={name}
                                        fullWidth
                                        disabled={(!alias && !linkedDevices) || this.state.startTheProcess}
                                        value={this.state.ids[name].read}
                                        sx={{
                                            '& .MuiFormHelperText-root': styles.helperText,
                                            ...styles.oidField,
                                        }}
                                        style={{ paddingTop: 8 }}
                                        onChange={e => {
                                            const ids = JSON.parse(JSON.stringify(this.state.ids));
                                            ids[name].read = e.target.value;
                                            this.setState({ ids });
                                        }}
                                        helperText={`${props.join(', ')}`}
                                        margin="normal"
                                        slotProps={{
                                            input: {
                                                endAdornment: this.state.ids[name].read ? (
                                                    <IconButton
                                                        size="small"
                                                        onClick={() => {
                                                            const ids = JSON.parse(JSON.stringify(this.state.ids));
                                                            ids[name].read = '';
                                                            this.setState({ ids });
                                                        }}
                                                    >
                                                        <ClearIcon />
                                                    </IconButton>
                                                ) : null,
                                            },
                                        }}
                                    />
                                    <Box sx={styles.wrapperItemButtons}>
                                        {(alias || linkedDevices) && !this.state.startTheProcess && (
                                            <Tooltip
                                                title={I18n.t('Select ID')}
                                                slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                                            >
                                                <IconButton
                                                    size="small"
                                                    onClick={() =>
                                                        this.setState({ selectIdFor: name, selectIdPrefix: 'read' })
                                                    }
                                                    sx={styles.button}
                                                >
                                                    <IconEdit />
                                                </IconButton>
                                            </Tooltip>
                                        )}
                                    </Box>
                                </div>
                            </div>
                            <div style={styles.displayFlexRow}>
                                <Tooltip
                                    title={titleTooltip}
                                    slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                                >
                                    <div style={styles.wrapperOidName}>
                                        <Box sx={styles.wrapperOidNameIcon}>
                                            <IconsState
                                                style={{
                                                    ...styles.oidNameIcon,
                                                    ...(isAddedName === 'add'
                                                        ? styles.addedName
                                                        : isAddedName === 'indicators'
                                                          ? styles.indicators
                                                          : undefined),
                                                }}
                                            />
                                        </Box>
                                        <Box
                                            sx={styles.oidName}
                                            style={{
                                                fontWeight: isStateRequired(item) ? 'bold' : null,
                                                ...(isAddedName === 'add'
                                                    ? styles.addedName
                                                    : isAddedName === 'indicators'
                                                      ? styles.indicators
                                                      : undefined),
                                            }}
                                        >
                                            {(isStateRequired(item) ? '*' : '') + name}
                                            <div style={styles.stateSubCategory}>{I18n.t('alias_write')}</div>
                                        </Box>
                                    </div>
                                </Tooltip>
                                <div style={styles.wrapperButtonsAndOidField}>
                                    <TextField
                                        variant="standard"
                                        key={name}
                                        fullWidth
                                        disabled={(!alias && !linkedDevices) || this.state.startTheProcess}
                                        value={this.state.ids[name].write}
                                        sx={{
                                            '& .MuiFormHelperText-root': styles.helperText,
                                            ...styles.oidField,
                                        }}
                                        style={{ paddingTop: 8 }}
                                        onChange={e => {
                                            const ids = JSON.parse(JSON.stringify(this.state.ids));
                                            ids[name].write = e.target.value;
                                            this.setState({ ids });
                                        }}
                                        slotProps={{
                                            input: {
                                                endAdornment: this.state.ids[name].write ? (
                                                    <IconButton
                                                        size="small"
                                                        onClick={() => {
                                                            const ids = JSON.parse(JSON.stringify(this.state.ids));
                                                            ids[name].write = '';
                                                            this.setState({ ids });
                                                        }}
                                                    >
                                                        <ClearIcon />
                                                    </IconButton>
                                                ) : null,
                                            },
                                        }}
                                        helperText={`${props.join(', ')}`}
                                        margin="normal"
                                    />
                                    <Box sx={styles.wrapperItemButtons}>
                                        {(alias || linkedDevices) && !this.state.startTheProcess && (
                                            <Tooltip
                                                title={I18n.t('Select ID')}
                                                slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                                            >
                                                <IconButton
                                                    size="small"
                                                    onClick={() =>
                                                        this.setState({ selectIdFor: name, selectIdPrefix: 'write' })
                                                    }
                                                    sx={styles.button}
                                                >
                                                    <IconEdit />
                                                </IconButton>
                                            </Tooltip>
                                        )}
                                    </Box>
                                </div>
                            </div>
                        </div>
                        <Box sx={styles.wrapperItemButtons}>
                            {(alias || linkedDevices) && !this.state.startTheProcess && (
                                <Tooltip
                                    title={I18n.t('Use one state for read and write')}
                                    slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                                >
                                    <IconButton
                                        size="small"
                                        color="primary"
                                        onClick={() => this.onToggleTypeStates(name)}
                                        sx={styles.button}
                                    >
                                        <ImportExportIcon />
                                    </IconButton>
                                </Tooltip>
                            )}
                            {(this.state.ids[name].read || this.state.ids[name].write) &&
                            alias &&
                            this.state.ids[name] &&
                            !this.state.startTheProcess ? (
                                <Tooltip
                                    title={I18n.t('Edit convert functions')}
                                    slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                                >
                                    <IconButton
                                        size="small"
                                        color={
                                            this.state.ids[name].read || this.state.ids[name].write
                                                ? 'primary'
                                                : undefined
                                        }
                                        onClick={() => this.setState({ editFxFor: name })}
                                        sx={styles.button}
                                    >
                                        <IconFunction />
                                    </IconButton>
                                </Tooltip>
                            ) : (item as AddedState).noType ? (
                                ''
                            ) : (
                                <Box sx={styles.emptyButton} />
                            )}
                            {isAddedName === 'add' && (
                                <Tooltip
                                    title={I18n.t('Edit state')}
                                    slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                                >
                                    <IconButton
                                        size="small"
                                        sx={{ ...styles.addedName, ...styles.button }}
                                        onClick={() =>
                                            this.setState({
                                                dialogAddState: { onClose: true, editState: item.id, item, name },
                                            })
                                        }
                                    >
                                        <IconEdit />
                                    </IconButton>
                                </Tooltip>
                            )}
                            {this.state.states[name] && !this.state.startTheProcess && this.state.ids[name] && (
                                <Tooltip
                                    title={I18n.t('Edit states')}
                                    slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                                >
                                    <IconButton
                                        size="small"
                                        onClick={() => this.setState({ editStates: name })}
                                        sx={styles.button}
                                    >
                                        <IconEditStates />
                                    </IconButton>
                                </Tooltip>
                            )}
                            {(alias || linkedDevices) && (item as AddedState).noType && !this.state.startTheProcess && (
                                <Tooltip
                                    title={I18n.t('Delete state')}
                                    slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                                >
                                    <IconButton
                                        size="small"
                                        onClick={() => this.markStateForDeletion(item.id)}
                                        sx={styles.button}
                                    >
                                        <IconTrash />
                                    </IconButton>
                                </Tooltip>
                            )}
                        </Box>
                    </Box>
                </div>
            );
        }

        return (
            <Box
                key={`${name}_${index}`}
                sx={styles.divOidField}
                style={!item.id && !this.state.ids[name] ? { opacity: 0.6 } : {}}
            >
                <Tooltip
                    title={titleTooltip}
                    slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                >
                    <div
                        style={{
                            ...styles.wrapperOidName,
                            ...(alias && this.state.ids[name] && typeof this.state.ids[name] === 'string'
                                ? { cursor: 'pointer' }
                                : undefined),
                        }}
                        onClick={
                            alias && this.state.ids[name] && typeof this.state.ids[name] === 'string'
                                ? () => this.openEditStateCommon(name)
                                : undefined
                        }
                    >
                        <Box sx={styles.wrapperOidNameIcon}>
                            <IconsState
                                style={{
                                    ...styles.oidNameIcon,
                                    ...(isAddedName === 'add'
                                        ? styles.addedName
                                        : isAddedName === 'indicators'
                                          ? styles.indicators
                                          : undefined),
                                }}
                            />
                        </Box>
                        <Box
                            sx={styles.oidName}
                            style={{
                                fontWeight: isStateRequired(item) ? 'bold' : null,
                                ...(isAddedName === 'add'
                                    ? styles.addedName
                                    : isAddedName === 'indicators'
                                      ? styles.indicators
                                      : undefined),
                            }}
                        >
                            {(isStateRequired(item) ? '*' : '') + name}
                        </Box>
                    </div>
                </Tooltip>
                <div style={styles.wrapperButtonsAndOidField}>
                    <TextField
                        variant="standard"
                        fullWidth
                        disabled={(!alias && !linkedDevices) || this.state.startTheProcess}
                        value={alias || linkedDevices ? this.state.ids[name] || '' : item.id || ''}
                        sx={{
                            '& .MuiFormHelperText-root': styles.helperText,
                            ...styles.oidField,
                        }}
                        style={{ paddingTop: 8 }}
                        onChange={e => {
                            const ids = JSON.parse(JSON.stringify(this.state.ids));
                            ids[name] = e.target.value;
                            this.setState({ ids });
                        }}
                        slotProps={{
                            input: {
                                endAdornment: (alias || linkedDevices ? this.state.ids[name] : item.id) ? (
                                    <IconButton
                                        size="small"
                                        onClick={() => {
                                            const ids = JSON.parse(JSON.stringify(this.state.ids));
                                            ids[name] = '';
                                            this.setState({ ids });
                                        }}
                                    >
                                        <ClearIcon />
                                    </IconButton>
                                ) : null,
                            },
                        }}
                        helperText={props.join(', ')}
                        margin="normal"
                    />
                    <Box sx={styles.wrapperItemButtons}>
                        {(alias || linkedDevices) && !this.state.startTheProcess && (
                            <Tooltip
                                title={I18n.t('Select ID')}
                                slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                            >
                                <IconButton
                                    size="small"
                                    onClick={() => this.setState({ selectIdFor: name })}
                                    sx={styles.button}
                                >
                                    <IconEdit />
                                </IconButton>
                            </Tooltip>
                        )}

                        {(alias || linkedDevices) && !this.state.startTheProcess && (
                            <Tooltip
                                title={I18n.t('Use different states for read and write')}
                                slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                            >
                                <IconButton
                                    size="small"
                                    onClick={() => this.onToggleTypeStates(name)}
                                    sx={styles.button}
                                >
                                    <ImportExportIcon />
                                </IconButton>
                            </Tooltip>
                        )}

                        {alias && this.state.ids[name] && !this.state.startTheProcess ? (
                            <Tooltip
                                title={I18n.t('Edit convert functions')}
                                slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                            >
                                <IconButton
                                    size="small"
                                    color={this.fx[name]?.read || this.fx[name]?.write ? 'primary' : undefined}
                                    onClick={() =>
                                        this.setState({
                                            editFxFor: name,
                                            fxRead: this.fx[name]?.read || '',
                                            fxWrite: this.fx[name]?.write || '',
                                            fxReadOriginal: this.fx[name]?.read || '',
                                            fxWriteOriginal: this.fx[name]?.write || '',
                                        })
                                    }
                                    sx={styles.button}
                                >
                                    <IconFunction />
                                </IconButton>
                            </Tooltip>
                        ) : (item as AddedState).noType ? (
                            ''
                        ) : (
                            <Box sx={styles.emptyButton} />
                        )}

                        {isAddedName === 'add' && (
                            <Tooltip
                                title={I18n.t('Edit state')}
                                slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                            >
                                <IconButton
                                    size="small"
                                    sx={{ ...styles.addedName, ...styles.button }}
                                    onClick={() =>
                                        this.setState({
                                            dialogAddState: { onClose: true, editState: item.id, item, name },
                                        })
                                    }
                                >
                                    <IconEdit />
                                </IconButton>
                            </Tooltip>
                        )}

                        {this.state.states[name] && !this.state.startTheProcess && this.state.ids[name] && (
                            <Tooltip
                                title={I18n.t('Edit states')}
                                slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                            >
                                <IconButton
                                    size="small"
                                    onClick={() => this.setState({ editStates: name })}
                                    sx={styles.button}
                                >
                                    <IconEditStates />
                                </IconButton>
                            </Tooltip>
                        )}

                        {(alias || linkedDevices) && (item as AddedState).noType && !this.state.startTheProcess && (
                            <Tooltip
                                title={I18n.t('Delete state')}
                                slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                            >
                                <IconButton
                                    size="small"
                                    onClick={() => this.markStateForDeletion(item.id)}
                                    sx={styles.button}
                                >
                                    <IconTrash />
                                </IconButton>
                            </Tooltip>
                        )}
                    </Box>
                </div>
            </Box>
        );
    }

    /** Open dialog to edit type/role/min/max/unit of an alias state */
    async openEditStateCommon(stateName: string): Promise<void> {
        // Build the full state ID from the channel ID and state name
        const stateId = `${this.channelId}.${stateName}`;
        try {
            const obj = (await this.props.socket.getObject(stateId)) as ioBroker.StateObject | null;
            if (!obj?.common) {
                return;
            }
            const commonName = obj.common.name;
            const nameStr =
                typeof commonName === 'object'
                    ? commonName[I18n.getLanguage()] || commonName.en || ''
                    : commonName || '';

            this.setState({
                editStateCommon: {
                    stateId,
                    name: nameStr,
                    type: obj.common.type || 'mixed',
                    role: obj.common.role || '',
                    min: obj.common.min != null ? String(obj.common.min) : '',
                    max: obj.common.max != null ? String(obj.common.max) : '',
                    unit: obj.common.unit || '',
                    step: obj.common.step != null ? String(obj.common.step) : '',
                    originalName: nameStr,
                    originalType: obj.common.type || 'mixed',
                    originalRole: obj.common.role || '',
                    originalMin: obj.common.min != null ? String(obj.common.min) : '',
                    originalMax: obj.common.max != null ? String(obj.common.max) : '',
                    originalUnit: obj.common.unit || '',
                    originalStep: obj.common.step != null ? String(obj.common.step) : '',
                },
            });
        } catch {
            // Object doesn't exist or can't be read
        }
    }

    /** Save edited type/role/min/max/unit to the alias state object */
    async saveEditStateCommon(): Promise<void> {
        const { editStateCommon } = this.state;
        if (!editStateCommon) {
            return;
        }
        try {
            const obj = (await this.props.socket.getObject(editStateCommon.stateId)) as ioBroker.StateObject | null;
            if (!obj?.common) {
                return;
            }

            // Name, type and role
            obj.common.name = editStateCommon.name;
            obj.common.type = editStateCommon.type;
            obj.common.role = editStateCommon.role;

            // Min/Max/Unit/Step — only meaningful for number type
            if (editStateCommon.type === 'number') {
                const minVal = editStateCommon.min.trim() === '' ? undefined : parseFloat(editStateCommon.min);
                const maxVal = editStateCommon.max.trim() === '' ? undefined : parseFloat(editStateCommon.max);
                const stepVal = editStateCommon.step.trim() === '' ? undefined : parseFloat(editStateCommon.step);

                if (minVal !== undefined && !isNaN(minVal)) {
                    obj.common.min = minVal;
                } else {
                    delete obj.common.min;
                }
                if (maxVal !== undefined && !isNaN(maxVal)) {
                    obj.common.max = maxVal;
                } else {
                    delete obj.common.max;
                }
                obj.common.unit = editStateCommon.unit || '';
                if (stepVal !== undefined && !isNaN(stepVal)) {
                    obj.common.step = stepVal;
                } else {
                    delete obj.common.step;
                }
            } else {
                delete obj.common.min;
                delete obj.common.max;
                delete obj.common.unit;
                delete obj.common.step;
            }

            await this.props.socket.setObject(editStateCommon.stateId, obj);
        } catch {
            // ignore
        }
        this.setState({ editStateCommon: null });
    }

    renderEditStateCommonDialog(): React.JSX.Element | null {
        const { editStateCommon } = this.state;
        if (!editStateCommon) {
            return null;
        }

        const hasChanges =
            editStateCommon.name !== editStateCommon.originalName ||
            editStateCommon.type !== editStateCommon.originalType ||
            editStateCommon.role !== editStateCommon.originalRole ||
            editStateCommon.min !== editStateCommon.originalMin ||
            editStateCommon.max !== editStateCommon.originalMax ||
            editStateCommon.unit !== editStateCommon.originalUnit ||
            editStateCommon.step !== editStateCommon.originalStep;

        const isNumber = editStateCommon.type === 'number';

        return (
            <Dialog
                open
                onClose={() => this.setState({ editStateCommon: null })}
                maxWidth="xs"
                fullWidth
            >
                <DialogTitle>{editStateCommon.stateId.split('.').pop()}</DialogTitle>
                <DialogContent>
                    <TextField
                        label={I18n.t('Name')}
                        value={editStateCommon.name}
                        onChange={e =>
                            this.setState({
                                editStateCommon: { ...editStateCommon, name: e.target.value },
                            })
                        }
                        size="small"
                        fullWidth
                        sx={{ mt: 1 }}
                    />
                    <Box sx={{ display: 'flex', gap: 2, mt: 2 }}>
                        <TextField
                            select
                            label={I18n.t('Type')}
                            value={editStateCommon.type}
                            onChange={e =>
                                this.setState({
                                    editStateCommon: {
                                        ...editStateCommon,
                                        type: e.target.value as ioBroker.CommonType,
                                    },
                                })
                            }
                            size="small"
                            fullWidth
                            slotProps={{ select: { native: true } }}
                        >
                            <option value="number">number</option>
                            <option value="string">string</option>
                            <option value="boolean">boolean</option>
                            <option value="mixed">mixed</option>
                            <option value="array">array</option>
                            <option value="object">object</option>
                            <option value="json">json</option>
                        </TextField>
                        <TextField
                            label={I18n.t('Role')}
                            value={editStateCommon.role}
                            onChange={e =>
                                this.setState({
                                    editStateCommon: { ...editStateCommon, role: e.target.value },
                                })
                            }
                            size="small"
                            fullWidth
                            placeholder="value, state, ..."
                        />
                    </Box>
                    {isNumber ? (
                        <>
                            <Box sx={{ display: 'flex', gap: 2, mt: 2 }}>
                                <TextField
                                    label="Min"
                                    type="number"
                                    value={editStateCommon.min}
                                    onChange={e =>
                                        this.setState({
                                            editStateCommon: { ...editStateCommon, min: e.target.value },
                                        })
                                    }
                                    size="small"
                                    fullWidth
                                />
                                <TextField
                                    label="Max"
                                    type="number"
                                    value={editStateCommon.max}
                                    onChange={e =>
                                        this.setState({
                                            editStateCommon: { ...editStateCommon, max: e.target.value },
                                        })
                                    }
                                    size="small"
                                    fullWidth
                                />
                                <TextField
                                    label="Step"
                                    type="number"
                                    value={editStateCommon.step}
                                    onChange={e =>
                                        this.setState({
                                            editStateCommon: { ...editStateCommon, step: e.target.value },
                                        })
                                    }
                                    size="small"
                                    fullWidth
                                />
                            </Box>
                            <TextField
                                label={I18n.t('Unit')}
                                value={editStateCommon.unit}
                                onChange={e =>
                                    this.setState({
                                        editStateCommon: { ...editStateCommon, unit: e.target.value },
                                    })
                                }
                                size="small"
                                fullWidth
                                sx={{ mt: 2 }}
                                placeholder="°C, %, lux, ..."
                            />
                        </>
                    ) : null}
                </DialogContent>
                <DialogActions>
                    <Button
                        variant="contained"
                        disabled={!hasChanges}
                        startIcon={<IconCheck />}
                        onClick={() => this.saveEditStateCommon()}
                    >
                        {I18n.t('Save')}
                    </Button>
                    <Button
                        color="grey"
                        startIcon={<IconClose />}
                        onClick={() => this.setState({ editStateCommon: null })}
                    >
                        {I18n.t('Close')}
                    </Button>
                </DialogActions>
            </Dialog>
        );
    }

    renderVariables(): React.JSX.Element {
        const mainStates = this.state.channelInfo.states.filter(item => !item.indicator && item.defaultRole);
        const mainNames = mainStates.map(item => item.name);
        const indicatorStates = this.state.channelInfo.states.filter(
            item => item.indicator && item.defaultRole && (!mainNames.includes(item.name) || item.id),
        );

        return (
            <div
                key="vars"
                style={{
                    // Takes the space left by the header and the (optional) warning above it.
                    // A fixed `calc(100% - 52px)` only accounted for the header, so anything else
                    // in that column pushed the list out of the dialog.
                    flex: 1,
                    minHeight: 0,
                    width: 'calc(100% - 24px)',
                    overflow: 'auto',
                    paddingRight: 24,
                    paddingBottom: 12,
                }}
            >
                {mainStates.map((item, i) => this.renderVariable(item, 'def', i))}

                {this.state.extendedAvailable &&
                    this.state.addedStates
                        .filter(item => !this.state.pendingDeleteIds.includes(item.id))
                        .map((item, i) => this.renderVariable(item, 'add', i))}

                {this.state.indicatorsVisible && this.state.showIndicators && this.state.indicatorsAvailable && (
                    <div style={styles.wrapperHeaderIndicators}>
                        <div style={styles.headerIndicatorsLine} />
                        <div style={styles.headerIndicatorsName}>{I18n.t('Indicators')}</div>
                        <div style={styles.headerIndicatorsLine} />
                    </div>
                )}
                {this.state.indicatorsVisible &&
                    this.state.showIndicators &&
                    this.state.indicatorsAvailable &&
                    indicatorStates.map((item, i) => this.renderVariable(item, 'indicators', i))}
            </div>
        );
    }

    static a11yProps(index: number): { id: string; 'aria-controls': string } {
        return {
            id: `scrollable-auto-tab-${index}`,
            'aria-controls': `scrollable-auto-tabpanel-${index}`,
        };
    }

    render(): React.JSX.Element {
        const nothingChanged =
            JSON.stringify(this.state.initChangeProperties) === JSON.stringify(this.state.changeProperties) &&
            JSON.stringify(this.state.states) === this.state.statesInit &&
            JSON.stringify(this.fx) === this.state.fxInit &&
            JSON.stringify(this.state.ids) === this.state.idsInit;
        // A fresh device may be confirmed as it is (`isNew`); validation and a running save still
        // disable the button.
        const okDisabled =
            (nothingChanged && !this.props.isNew) || this.state.disabledButton || this.state.startTheProcess;

        return (
            <Dialog
                key="editDialog"
                open={!0}
                maxWidth="md"
                fullWidth
                sx={{
                    '& .MuiDialog-paper': {
                        height: '100%',
                        ...styles.mobileWidth,
                    },
                }}
                aria-labelledby="alert-dialog-title"
                aria-describedby="alert-dialog-description"
            >
                {this.renderSelectDialog()}
                {this.state.errorText ? (
                    <DialogError
                        text={this.state.errorText}
                        onClose={() => this.setState({ errorText: '' })}
                    />
                ) : null}
                {this.renderEditFxDialog()}
                <DialogTitle
                    sx={styles.titleHead}
                    id="edit-device-dialog-title"
                >
                    {I18n.t('Edit device')} <b>{this.channelId}</b>
                </DialogTitle>
                <DialogContent style={{ paddingTop: 0, overflow: 'hidden' }}>
                    <AppBar
                        style={{ top: 0 }}
                        position="sticky"
                        color="default"
                    >
                        {this.state.startTheProcess && <LinearProgress />}
                        <div style={styles.wrapperIconHead}>
                            <div style={styles.iconStyle}>{this.showDeviceIcon()}</div>
                            <Box
                                component="span"
                                sx={styles.deviceText}
                            >
                                {I18n.t(`type-${this.state.channelInfo.type}`)}
                            </Box>
                        </div>
                        <Tabs
                            value={this.state.tab}
                            onChange={(_, newTab) =>
                                this.setState({ tab: newTab }, () => localStorage.setItem('EditDevice.tab', newTab))
                            }
                            indicatorColor="primary"
                            textColor="primary"
                            variant="scrollable"
                            scrollButtons="auto"
                            aria-label="scrollable auto tabs example"
                        >
                            <Tab
                                disabled={this.state.startTheProcess}
                                label={I18n.t('General')}
                                {...DialogEditDevice.a11yProps(0)}
                            />
                            <Tab
                                disabled={this.state.startTheProcess}
                                label={I18n.t('States')}
                                {...DialogEditDevice.a11yProps(1)}
                            />
                        </Tabs>
                    </AppBar>
                    {this.state.tab === 0 ? (
                        <TabPanel
                            value={this.state.tab}
                            index={0}
                            style={{ height: 'calc(100% - 90px)', overflow: 'auto' }}
                        >
                            <DialogEditProperties
                                channelId={this.props.channelId}
                                channelInfo={this.state.channelInfo}
                                disabled={this.state.startTheProcess}
                                type={this.props.type}
                                iotInstance={this.props.iotInstance}
                                iotNoCommon={this.props.iotNoCommon}
                                objects={this.props.objects}
                                enumIDs={this.props.enumIDs}
                                socket={this.props.socket}
                                changeProperties={this.state.changeProperties}
                                onChange={(state, initState, disabledButton) => {
                                    if (initState) {
                                        // TODO unclear! why immediately after setstate the settings are reset
                                        this.setState(
                                            {
                                                initChangeProperties: initState,
                                                changeProperties: initState,
                                                disabledButton: false,
                                            },
                                            () =>
                                                this.setState({
                                                    changeProperties: state,
                                                    disabledButton: !!disabledButton,
                                                }),
                                        );
                                    } else {
                                        this.setState({ changeProperties: state, disabledButton: !!disabledButton });
                                    }
                                }}
                            />
                        </TabPanel>
                    ) : null}
                    {this.state.tab === 1 ? (
                        <TabPanel
                            value={this.state.tab}
                            index={1}
                            style={{ height: 'calc(100% - 90px)', overflow: 'hidden' }}
                            paperStyle={{
                                height: 'calc(100% - 24px)',
                                overflow: 'hidden',
                                padding: '12px 0 0 24px',
                            }}
                        >
                            <div
                                style={{
                                    ...styles.divDialogContent,
                                    display: 'flex',
                                    flexDirection: 'column',
                                    overflow: 'hidden',
                                    height: '100%',
                                }}
                            >
                                {this.renderHeader()}
                                {this.renderRequiredWarning()}
                                {this.renderVariables()}
                            </div>
                        </TabPanel>
                    ) : null}
                </DialogContent>
                <DialogActions style={{ flexWrap: 'wrap', rowGap: 8 }}>
                    {this.props.onReplace && !this.props.isNew ? (
                        <Button
                            style={{ marginRight: 'auto' }}
                            // The unsaved changes would be lost
                            disabled={!nothingChanged || this.state.startTheProcess}
                            onClick={this.props.onReplace}
                            startIcon={<IconReplace />}
                        >
                            {I18n.t('replace_title')}
                        </Button>
                    ) : null}
                    <Button
                        variant="contained"
                        disabled={okDisabled}
                        onClick={async () => await this.handleOk()}
                        startIcon={<IconCheck />}
                        color="primary"
                    >
                        {I18n.t('Save')}
                    </Button>
                    <Button
                        color="grey"
                        variant="contained"
                        disabled={this.state.startTheProcess}
                        onClick={this.handleClose}
                        startIcon={<IconClose />}
                    >
                        {/* For a fresh device this button always takes the creation back, even while an
                            invalid name keeps Save disabled - so it must not read "Close" there. */}
                        {okDisabled && !this.props.isNew ? I18n.t('Close') : I18n.t('Cancel')}
                    </Button>
                </DialogActions>
                {this.renderEditStates()}
                {this.renderDialogAddState()}
                {this.renderEditStateCommonDialog()}
                {this.renderIconPicker()}
            </Dialog>
        );
    }
}

export default DialogEditDevice;
