import React from 'react';
import { Box, Dialog, IconButton, MenuItem, Select, Switch, Tooltip, Typography } from '@mui/material';
import { Close, DirectionsRun, PhotoCamera, PrivacyTip, Videocam, VideocamOff } from '@mui/icons-material';
import { I18n, IconRefresh } from '@iobroker/gui-components';
import type { ConfigItemPanel } from '@iobroker/json-config';

import { WidgetImage, type ImageWidgetSettings, type PictureDefaults, type WidgetImageState } from './Image';
import WidgetGeneric, { type WidgetGenericProps } from './Generic';
import TouchSafeSlider from './TouchSafeSlider';
import { parseCommonStates, stateKeyToValue } from './commonStates';

/** Boolean camera features, in the order they are offered in the dialog */
const SWITCH_STATES: { name: string; label: string }[] = [
    { name: 'NIGHTMODE', label: 'wm_Night mode' },
    { name: 'AUTOFOCUS', label: 'wm_Autofocus' },
    { name: 'AUTOWHITEBALANCE', label: 'wm_Auto white balance' },
    { name: 'BRIGHTNESS', label: 'wm_Brightness' },
    { name: 'PRIVACY', label: 'wm_Privacy mode' },
    { name: 'PRIVACY_RECORDING', label: 'wm_Privacy mode for recordings' },
    { name: 'HDR', label: 'wm_HDR' },
    { name: 'FLIP_HORIZONTAL', label: 'wm_Flip horizontally' },
    { name: 'FLIP_VERTICAL', label: 'wm_Flip vertically' },
    { name: 'LED', label: 'wm_Status light' },
    { name: 'SPEAKER_MUTE', label: 'wm_Mute speaker' },
    { name: 'MICROPHONE_MUTE', label: 'wm_Mute microphone' },
    { name: 'MICROPHONE_AGC', label: 'wm_Automatic microphone level' },
    { name: 'RECORDING_VIDEO', label: 'wm_Record videos on the camera' },
    { name: 'RECORDING_SNAPSHOT', label: 'wm_Record pictures on the camera' },
];

/**
 * Numeric camera features, in the order they are offered in the dialog. With `common.states` they are a
 * selection, otherwise a slider over `common.min`..`common.max` or the range given here. A feature with neither
 * (e.g. the zoom, whose maximum only the camera knows) is not offered: any range would be a guess.
 */
const LEVEL_STATES: { name: string; label: string; min?: number; max?: number }[] = [
    { name: 'PRESET', label: 'wm_Saved position' },
    { name: 'PAN', label: 'wm_Pan', min: -180, max: 180 },
    { name: 'TILT', label: 'wm_Tilt', min: -180, max: 180 },
    { name: 'ZOOM', label: 'wm_Zoom', min: 1 },
    { name: 'NIGHTVISION', label: 'wm_Night vision' },
    { name: 'NIGHTVISION_ILLUMINATION', label: 'wm_Night vision light' },
    { name: 'ROTATION', label: 'wm_Image rotation', min: 0, max: 359 },
    { name: 'LED_BRIGHTNESS', label: 'wm_Status light brightness' },
    { name: 'SPEAKER_VOLUME', label: 'wm_Speaker volume', min: 0, max: 100 },
    { name: 'MICROPHONE_VOLUME', label: 'wm_Microphone volume', min: 0, max: 100 },
];

/** How a numeric feature is offered, from its object */
interface CameraLevel {
    /** Value to label; empty if the feature is a slider */
    states: Record<string, string>;
    min: number;
    max: number;
    unit: string;
}

/**
 * A camera tile is useless without auto-refresh, so unlike a plain picture it polls by default.
 * `appendTimestamp` stays off: the refresh counter already busts the cache, and a wall-clock stamp
 * would refetch the snapshot on every unrelated re-render.
 */
const CAMERA_DEFAULTS: PictureDefaults = { refreshInterval: 10, appendTimestamp: false };

interface WidgetCameraState extends WidgetImageState {
    dialogOpen: boolean;
    /** Current value of each boolean feature, keyed by pattern state name */
    switches: Record<string, boolean>;
    ptz: number | null;
    ptzMin: number;
    ptzMax: number;
    /** The numeric features that can be offered, keyed by pattern state name */
    levels: Record<string, CameraLevel>;
    /** Current value of each numeric feature, keyed by pattern state name */
    levelValues: Record<string, number>;
    /** IDs of the motion states (camera and its zones) that report motion now */
    motionIds: string[];
    /** The hardware privacy switch of the camera is on */
    privacyHard: boolean;
}

type StateChangeHandler = (id: string, state: ioBroker.State) => void;

export class WidgetCamera extends WidgetImage<WidgetCameraState> {
    private readonly switchIds: Record<string, string> = {};
    private readonly levelIds: Record<string, string> = {};
    private readonly ptzId: string | null;
    private readonly snapshotId: string | null;
    private readonly privacyHardId: string | null;
    private readonly motionStateIds: string[];
    private snapshotTimer: ReturnType<typeof setTimeout> | null = null;
    private readonly cameraHandlers: { id: string; handler: StateChangeHandler }[] = [];

    constructor(props: WidgetGenericProps<ImageWidgetSettings>) {
        super(props);
        const states = props.widget.control.states;

        for (const { name } of SWITCH_STATES) {
            const id = states.find(s => s.name === name)?.id;
            if (id) {
                this.switchIds[name] = id;
            }
        }
        for (const { name } of LEVEL_STATES) {
            const id = states.find(s => s.name === name)?.id;
            if (id) {
                this.levelIds[name] = id;
            }
        }
        this.ptzId = states.find(s => s.name === 'PTZ')?.id ?? null;
        this.snapshotId = states.find(s => s.name === 'SNAPSHOT')?.id ?? null;
        this.privacyHardId = states.find(s => s.name === 'PRIVACY_HARD')?.id ?? null;
        // A camera has one ZONE state per motion zone
        this.motionStateIds = states.filter(s => s.id && (s.name === 'MOTION' || s.name === 'ZONE')).map(s => s.id);

        this.state = {
            ...this.state,
            dialogOpen: false,
            switches: {},
            ptz: null,
            ptzMin: 0,
            ptzMax: 100,
            levels: {},
            levelValues: {},
            motionIds: [],
            privacyHard: false,
        };
    }

    static getConfigSchema(): { name: string; schema: ConfigItemPanel } {
        return {
            name: 'Camera',
            schema: {
                type: 'panel',
                items: {
                    refreshInterval: {
                        type: 'number',
                        label: 'wm_Refresh interval',
                        default: 10,
                        min: 0,
                        help: 'wm_Refresh interval help',
                    },
                    appendTimestamp: {
                        type: 'checkbox',
                        label: 'wm_Append timestamp',
                        default: false,
                    },
                },
            },
        };
    }

    static getDefaultSettings(): ImageWidgetSettings {
        return {
            ...WidgetGeneric.getDefaultSettings(),
            ...CAMERA_DEFAULTS,
        };
    }

    // eslint-disable-next-line class-methods-use-this
    protected getPictureDefaults(): PictureDefaults {
        return CAMERA_DEFAULTS;
    }

    componentDidMount(): void {
        super.componentDidMount();
        for (const [name, id] of Object.entries(this.switchIds)) {
            const handler: StateChangeHandler = (_id, state) => {
                const value = !!state.val;
                if (this.state.switches[name] !== value) {
                    this.setState(prev => ({ switches: { ...prev.switches, [name]: value } }));
                }
            };
            this.subscribeCamera(id, handler);
        }
        for (const [name, id] of Object.entries(this.levelIds)) {
            this.subscribeCamera(id, (_id, state) => {
                const value = Number(state.val);
                if (state.val != null && !isNaN(value) && this.state.levelValues[name] !== value) {
                    this.setState(prev => ({ levelValues: { ...prev.levelValues, [name]: value } }));
                }
            });
        }
        if (this.ptzId) {
            this.subscribeCamera(this.ptzId, this.onPtz);
            void this.loadPtzRange();
        }
        if (this.privacyHardId) {
            this.subscribeCamera(this.privacyHardId, (_id, state) => {
                if (this.state.privacyHard !== !!state.val) {
                    this.setState({ privacyHard: !!state.val });
                }
            });
        }
        for (const id of this.motionStateIds) {
            this.subscribeCamera(id, (_id, state) =>
                this.setState(prev =>
                    prev.motionIds.includes(id) === !!state.val
                        ? null
                        : { motionIds: state.val ? [...prev.motionIds, id] : prev.motionIds.filter(i => i !== id) },
                ),
            );
        }
        void this.loadLevels();
    }

    private subscribeCamera(id: string, handler: StateChangeHandler): void {
        this.cameraHandlers.push({ id, handler });
        this.props.stateContext.getState(id, handler);
    }

    /** Which numeric features can be offered and how, see `LEVEL_STATES` */
    private async loadLevels(): Promise<void> {
        const levels: Record<string, CameraLevel> = {};
        await Promise.all(
            LEVEL_STATES.filter(({ name }) => this.levelIds[name]).map(async item => {
                try {
                    const obj = (await this.props.stateContext.getSocket().getObject(this.levelIds[item.name])) as
                        | ioBroker.StateObject
                        | null
                        | undefined;
                    const states = parseCommonStates(obj?.common?.states);
                    const min = Number(obj?.common?.min ?? item.min ?? NaN);
                    const max = Number(obj?.common?.max ?? item.max ?? NaN);
                    if (Object.keys(states).length || max > min) {
                        levels[item.name] = { states, min, max, unit: obj?.common?.unit || '' };
                    }
                } catch {
                    // without its object it is unknown how to offer the feature
                }
            }),
        );
        if (Object.keys(levels).length) {
            this.setState({ levels });
        }
    }

    /** `level.camera.position` has no declared range — pan is often 0..360 or a preset index. */
    private async loadPtzRange(): Promise<void> {
        if (!this.ptzId) {
            return;
        }
        try {
            const obj = (await this.props.stateContext.getSocket().getObject(this.ptzId)) as
                | ioBroker.StateObject
                | null
                | undefined;
            const min = obj?.common?.min != null ? Number(obj.common.min) : 0;
            const max = obj?.common?.max != null ? Number(obj.common.max) : 100;
            if (!isNaN(min) && !isNaN(max) && max > min) {
                this.setState({ ptzMin: min, ptzMax: max });
            }
        } catch {
            // keep the 0..100 default
        }
    }

    componentWillUnmount(): void {
        super.componentWillUnmount();
        for (const { id, handler } of this.cameraHandlers) {
            this.props.stateContext.removeState(id, handler);
        }
        if (this.snapshotTimer) {
            clearTimeout(this.snapshotTimer);
            this.snapshotTimer = null;
        }
    }

    private onPtz = (_id: string, state: ioBroker.State): void => {
        const val = Number(state.val);
        const ptz = state.val != null && !isNaN(val) ? Math.round(val) : null;
        if (ptz !== this.state.ptz) {
            this.setState({ ptz });
        }
    };

    private toggleSwitch = (name: string): void => {
        const id = this.switchIds[name];
        if (!id) {
            return;
        }
        const value = !this.state.switches[name];
        void this.setValue(id, value);
        this.setState(prev => ({ switches: { ...prev.switches, [name]: value } }));
    };

    private onPtzChange = (_e: Event | React.SyntheticEvent, value: number | number[]): void => {
        if (this.ptzId) {
            void this.setValue(this.ptzId, value as number);
        }
        this.setState({ ptz: value as number });
    };

    private setLevel(name: string, value: number): void {
        void this.setValue(this.levelIds[name], value);
        this.setState(prev => ({ levelValues: { ...prev.levelValues, [name]: value } }));
    }

    private refreshSnapshot = (): void => this.bumpTick();

    /** Let the camera take a picture and show it, once it had a moment to store it */
    private takeSnapshot = (): void => {
        if (!this.snapshotId) {
            return;
        }
        void this.setValue(this.snapshotId, true);
        if (this.snapshotTimer) {
            clearTimeout(this.snapshotTimer);
        }
        this.snapshotTimer = setTimeout(() => {
            this.snapshotTimer = null;
            this.refreshSnapshot();
        }, 2_000);
    };

    // --- Overrides ---

    // eslint-disable-next-line class-methods-use-this
    protected hasTileAction(): boolean {
        return true;
    }

    protected onTileClick(): void {
        this.setState({ dialogOpen: true });
    }

    protected renderTileIcon(): React.JSX.Element {
        const baseIcon = this.renderBaseIcon();
        if (baseIcon) {
            return baseIcon;
        }
        const accent = this.getAccentColor();

        return this.state.url ? (
            <Videocam sx={theme => ({ color: accent || theme.palette.primary.main })} />
        ) : (
            <VideocamOff sx={{ color: 'text.disabled' }} />
        );
    }

    private renderLevel(item: (typeof LEVEL_STATES)[number]): React.JSX.Element | null {
        const level = this.state.levels[item.name];
        if (!level) {
            return null;
        }
        const value = this.state.levelValues[item.name];
        const options = Object.entries(level.states);

        return (
            <Box
                key={item.name}
                sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2 }}
            >
                <Typography
                    variant="body2"
                    sx={{ minWidth: 120 }}
                >
                    {I18n.t(item.label)}
                </Typography>
                {options.length ? (
                    <Select
                        variant="standard"
                        size="small"
                        displayEmpty
                        value={value !== undefined && String(value) in level.states ? String(value) : ''}
                        disabled={this.isReadOnly}
                        onChange={e => this.setLevel(item.name, stateKeyToValue(e.target.value) as number)}
                        sx={{ minWidth: 120 }}
                    >
                        {options.map(([key, label]) => (
                            <MenuItem
                                key={key}
                                value={key}
                            >
                                {label}
                            </MenuItem>
                        ))}
                    </Select>
                ) : (
                    <>
                        <TouchSafeSlider
                            value={value ?? level.min}
                            min={level.min}
                            max={level.max}
                            size="small"
                            disabled={this.isReadOnly}
                            onChangeCommitted={(_e, val) => this.setLevel(item.name, val)}
                        />
                        <Typography
                            variant="body2"
                            sx={{ minWidth: 48, textAlign: 'right', color: 'text.secondary' }}
                        >
                            {value === undefined ? '—' : `${Math.round(value * 10) / 10}${level.unit}`}
                        </Typography>
                    </>
                )}
            </Box>
        );
    }

    private renderCameraDialog(): React.JSX.Element | null {
        if (!this.state.dialogOpen) {
            return null;
        }

        const displayUrl = this.getDisplayUrl();
        const switches = SWITCH_STATES.filter(s => this.switchIds[s.name]);
        const levels = LEVEL_STATES.filter(s => this.state.levels[s.name]);

        return (
            <Dialog
                open
                onClose={() => this.setState({ dialogOpen: false })}
                fullWidth
                maxWidth="md"
                slotProps={{ paper: { sx: { borderRadius: '16px' } } }}
            >
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 2, py: 1 }}>
                    <Typography
                        variant="subtitle1"
                        noWrap
                        sx={{ fontWeight: 600, flex: 1 }}
                    >
                        {this.props.settings?.name || this.state.name || I18n.t('wm_Camera')}
                    </Typography>
                    {this.state.motionIds.length ? (
                        <Tooltip title={I18n.t('wm_Motion')}>
                            <DirectionsRun sx={{ color: 'warning.main' }} />
                        </Tooltip>
                    ) : null}
                    {this.state.privacyHard ? (
                        <Tooltip title={I18n.t('wm_The privacy switch of the camera is on')}>
                            <PrivacyTip sx={{ color: 'info.main' }} />
                        </Tooltip>
                    ) : null}
                    {this.snapshotId ? (
                        <IconButton
                            size="small"
                            onClick={this.takeSnapshot}
                            disabled={this.isReadOnly}
                            title={I18n.t('wm_Take a picture')}
                        >
                            <PhotoCamera />
                        </IconButton>
                    ) : null}
                    <IconButton
                        size="small"
                        onClick={this.refreshSnapshot}
                        title={I18n.t('wm_Refresh')}
                    >
                        <IconRefresh />
                    </IconButton>
                    <IconButton
                        size="small"
                        onClick={() => this.setState({ dialogOpen: false })}
                    >
                        <Close />
                    </IconButton>
                </Box>

                <Box
                    sx={theme => ({
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        minHeight: 240,
                        backgroundColor: theme.palette.mode === 'dark' ? '#000' : '#111',
                    })}
                >
                    {displayUrl ? (
                        <Box
                            component="img"
                            src={displayUrl}
                            alt=""
                            sx={{ maxWidth: '100%', maxHeight: '65vh', objectFit: 'contain', display: 'block' }}
                        />
                    ) : (
                        <VideocamOff sx={{ fontSize: 64, color: 'text.disabled' }} />
                    )}
                </Box>

                {switches.length || levels.length || this.ptzId ? (
                    <Box sx={{ p: 2, display: 'flex', flexDirection: 'column', gap: 1 }}>
                        {switches.map(s => (
                            <Box
                                key={s.name}
                                sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}
                            >
                                <Typography variant="body2">{I18n.t(s.label)}</Typography>
                                <Switch
                                    checked={!!this.state.switches[s.name]}
                                    disabled={this.isReadOnly}
                                    onChange={() => this.toggleSwitch(s.name)}
                                    size="small"
                                />
                            </Box>
                        ))}
                        {this.ptzId ? (
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                                <Typography
                                    variant="body2"
                                    sx={{ minWidth: 40 }}
                                >
                                    {I18n.t('wm_PTZ')}
                                </Typography>
                                <TouchSafeSlider
                                    value={this.state.ptz ?? this.state.ptzMin}
                                    min={this.state.ptzMin}
                                    max={this.state.ptzMax}
                                    size="small"
                                    disabled={this.isReadOnly}
                                    onChangeCommitted={this.onPtzChange}
                                />
                            </Box>
                        ) : null}
                        {levels.map(item => this.renderLevel(item))}
                    </Box>
                ) : null}
            </Dialog>
        );
    }

    render(): React.JSX.Element {
        return (
            <>
                {super.render()}
                {this.renderCameraDialog()}
            </>
        );
    }
}

export default WidgetCamera;
