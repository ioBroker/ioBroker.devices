import React from 'react';
import { Box, Typography } from '@mui/material';
import type { Theme } from '@mui/material/styles';
import { VolumeUp, VolumeDown, VolumeMute, VolumeOff } from '@mui/icons-material';
import { I18n } from '@iobroker/gui-components';

import WidgetGeneric, {
    isNeumorphicTheme,
    type WidgetGenericSettings,
    type WidgetGenericProps,
    type WidgetGenericState,
} from './Generic';
import TouchSafeSlider from './TouchSafeSlider';
import { TOUCH_ACTION, TouchGestureGuard } from './touchGesture';
import type { ConfigItemPanel } from '@iobroker/json-config';

/** Settings for Slider/Dimmer/Volume widgets */
interface SliderWidgetSettings extends WidgetGenericSettings {
    sliderType?: string;
    wideSliderStyle?: string;
}

interface WidgetVolumeState extends WidgetGenericState {
    volume: number;
    dragging: boolean;
}

export class WidgetVolume extends WidgetGeneric<WidgetVolumeState, SliderWidgetSettings> {
    /** Uses the shared tile frame in the ioBroker themes (see `WidgetGeneric.usesIoBrokerFrame`) */
    static iobFrame = true;

    private readonly setId: string | null;
    private readonly actualId: string | null;
    private readonly muteSetId: string | null;
    private lastNonZeroVolume = 50;

    private arcRef = React.createRef<HTMLDivElement>();
    /** Tells a drag on the arc from a finger that scrolls the page across it */
    private readonly gesture = new TouchGestureGuard(this.arcRef);

    constructor(props: WidgetGenericProps<SliderWidgetSettings>) {
        super(props);
        const states = props.widget.control.states;
        const set = states.find(s => s.name === 'SET');
        const actual = states.find(s => s.name === 'ACTUAL');
        const mute = states.find(s => s.name === 'MUTE');

        this.setId = set?.id ?? null;
        this.actualId = actual?.id ?? set?.id ?? null;
        this.muteSetId = mute?.id ?? null;

        this.state = {
            ...this.state,
            volume: 0,
            dragging: false,
        };
    }

    static getConfigSchema(): { name: string; schema: ConfigItemPanel } {
        return {
            name: 'Volume',
            schema: {
                type: 'panel',
                items: {
                    wideSliderStyle: {
                        type: 'select',
                        label: 'wm_Wide slider style',
                        options: [
                            { value: 'horizontal', label: 'wm_slider_horizontal' },
                            { value: 'round', label: 'wm_slider_round' },
                        ],
                        default: 'horizontal',
                        format: 'radio',
                        hidden: "data.size === '1x1'",
                    },
                },
            },
        };
    }

    componentDidMount(): void {
        super.componentDidMount();
        if (this.actualId) {
            this.props.stateContext.getState(this.actualId, this.onVolumeChange);
        }
    }

    componentWillUnmount(): void {
        super.componentWillUnmount();
        if (this.actualId) {
            this.props.stateContext.removeState(this.actualId, this.onVolumeChange);
        }
    }

    private onVolumeChange = (_id: string, state: ioBroker.State): void => {
        if (this.gesture.dragging) {
            return;
        }
        const volume = Math.round(Number(state.val) || 0);
        if (volume !== this.state.volume) {
            if (volume > 0) {
                this.lastNonZeroVolume = volume;
            }
            this.setState({ volume });
        }
    };

    private toggleMute = (): void => {
        const newVol = this.state.volume > 0 ? 0 : this.lastNonZeroVolume;
        if (this.setId) {
            void this.setValue(this.setId, newVol);
        }
        if (newVol > 0) {
            this.lastNonZeroVolume = newVol;
        }
        this.setState({ volume: newVol });
    };

    // --- Arc knob pointer interaction ---

    /** Map a screen pointer position to 0..100 along the 270° arc */
    private pointerToPercent(clientX: number, clientY: number): number {
        const el = this.arcRef.current;
        if (!el) {
            return this.state.volume;
        }
        const rect = el.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const dx = clientX - cx;
        const dy = clientY - cy;

        let angle = Math.atan2(dy, dx) * (180 / Math.PI);
        if (angle < 0) {
            angle += 360;
        }

        // Shift so arc start (135° visual = bottom-left) maps to 0
        let normalized = angle - 135;
        if (normalized < 0) {
            normalized += 360;
        }

        // Arc spans 270°; anything beyond is the 90° dead zone at the bottom
        if (normalized > 270) {
            return normalized > 315 ? 0 : 100;
        }

        return Math.round((normalized / 270) * 100);
    }

    private onArcPointerDown = (e: React.PointerEvent): void => {
        if (!this.gesture.start(e)) {
            return;
        }
        e.preventDefault();
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
    };

    private onArcPointerMove = (e: React.PointerEvent): void => {
        if (this.gesture.move(e)) {
            this.setState({ dragging: true, volume: this.pointerToPercent(e.clientX, e.clientY) });
        }
    };

    private onArcPointerUp = (e: React.PointerEvent): void => {
        const gesture = this.gesture.end(e);
        if (gesture === 'drag') {
            this.sendVolume(this.pointerToPercent(e.clientX, e.clientY));
        } else if (gesture === 'tap') {
            // Tap — toggle mute
            this.toggleMute();
        }
        this.setState({ dragging: this.gesture.dragging });
    };

    /** The browser took the touch over, mostly to scroll; a drag already under way keeps the value it reached */
    private onArcPointerCancel = (e: React.PointerEvent): void => {
        if (this.gesture.cancel(e) === 'drag') {
            this.sendVolume(this.state.volume);
        }
        this.setState({ dragging: this.gesture.dragging });
    };

    private sendVolume(volume: number): void {
        if (this.setId) {
            void this.setValue(this.setId, volume);
        }
        if (volume > 0) {
            this.lastNonZeroVolume = volume;
        }
    }

    // --- Slider handlers for wide modes ---

    private onSliderDrag = (_e: Event, value: number | number[]): void => {
        this.setState({ volume: value as number, dragging: true });
    };

    private onSliderCommit = (_e: Event | React.SyntheticEvent, value: number | number[]): void => {
        const volume = value as number;
        this.sendVolume(volume);
        this.setState({ volume, dragging: false });
    };

    // --- Overrides ---

    protected isTileActive(): boolean {
        return this.state.volume > 0;
    }

    // eslint-disable-next-line class-methods-use-this
    protected hasTileAction(): boolean {
        return true;
    }

    protected onTileClick(): void {
        this.toggleMute();
    }

    protected renderTileIcon(): React.JSX.Element {
        const baseIcon = this.renderBaseIcon();
        if (baseIcon) {
            return baseIcon;
        }

        const { volume } = this.state;
        const isActive = this.isTileActive();
        const accent = this.getAccentColor();

        const iconSx = (theme: Theme): React.CSSProperties => ({
            color: isActive ? accent || theme.palette.primary.main : theme.palette.text.disabled,
            transition: 'color 0.25s ease',
        });

        if (volume === 0) {
            return <VolumeOff sx={iconSx} />;
        }
        if (volume < 33) {
            return <VolumeMute sx={iconSx} />;
        }
        if (volume < 67) {
            return <VolumeDown sx={iconSx} />;
        }
        return <VolumeUp sx={iconSx} />;
    }

    protected renderTileStatus(): React.JSX.Element {
        const { volume } = this.state;
        const isActive = this.isTileActive();
        const accent = this.getAccentColor();

        return (
            <Typography
                variant="caption"
                sx={theme => ({
                    fontWeight: 500,
                    color: isActive ? accent || theme.palette.primary.main : theme.palette.text.secondary,
                    transition: 'color 0.25s ease',
                })}
            >
                {isActive ? `${volume}%` : I18n.t('wm_Off')}
            </Typography>
        );
    }

    private renderArcKnob(): React.JSX.Element {
        const { volume, dragging } = this.state;
        const isActive = this.isTileActive();
        const accent = this.getAccentColor();
        const vb = 100;
        const sw = 10;
        const r = (vb - sw) / 2;
        const circumference = 2 * Math.PI * r;
        const arcLength = circumference * 0.75;
        const progress = (volume / 100) * arcLength;

        return (
            <Box
                ref={this.gesture.ref}
                onPointerDown={this.onArcPointerDown}
                onPointerMove={this.onArcPointerMove}
                onPointerUp={this.onArcPointerUp}
                onPointerCancel={this.onArcPointerCancel}
                onClick={e => e.stopPropagation()}
                sx={{
                    width: 48,
                    height: 48,
                    flexShrink: 0,
                    touchAction: TOUCH_ACTION,
                    userSelect: 'none',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    position: 'relative',
                }}
            >
                <svg
                    viewBox={`0 0 ${vb} ${vb}`}
                    style={{ width: '100%', height: '100%', transform: 'rotate(135deg)' }}
                >
                    <circle
                        cx={vb / 2}
                        cy={vb / 2}
                        r={r}
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={sw}
                        strokeDasharray={`${arcLength} ${circumference}`}
                        strokeLinecap="round"
                        opacity={0.15}
                    />
                    <circle
                        cx={vb / 2}
                        cy={vb / 2}
                        r={r}
                        fill="none"
                        stroke={isActive ? accent || 'var(--mui-palette-primary-main, #1976d2)' : 'transparent'}
                        strokeWidth={sw}
                        strokeDasharray={`${progress} ${circumference}`}
                        strokeLinecap="round"
                        style={dragging ? undefined : { transition: 'stroke-dasharray 0.3s ease' }}
                    />
                </svg>
                <Typography
                    sx={{
                        position: 'absolute',
                        fontSize: '0.6rem',
                        fontWeight: 700,
                        lineHeight: 1,
                        color: isActive ? accent || 'primary.main' : 'text.secondary',
                    }}
                >
                    {volume}%
                </Typography>
            </Box>
        );
    }

    protected renderTileAction(): React.JSX.Element {
        const { volume } = this.state;
        const accent = this.getAccentColor();

        if ((this.props.settings?.wideSliderStyle || 'horizontal') === 'round') {
            return this.renderArcKnob();
        }

        return (
            <TouchSafeSlider
                disabled={this.isReadOnly}
                value={volume}
                min={0}
                max={100}
                size="small"
                onClick={e => e.stopPropagation()}
                onChange={this.onSliderDrag}
                onChangeCommitted={this.onSliderCommit}
                sx={theme => ({
                    width: 80,
                    color: accent || theme.palette.primary.main,
                    '& .MuiSlider-thumb': { width: 14, height: 14 },
                })}
            />
        );
    }

    // 1x1 — arc knob
    renderCompact(): React.JSX.Element {
        const { name, volume, dragging } = this.state;
        const isActive = this.isTileActive();
        const accent = this.getAccentColor();
        const settingsButton = this.renderSettingsButton();
        const indicators = this.renderIndicators(settingsButton);

        const vb = 100;
        const sw = 8;
        const r = (vb - sw) / 2;
        const circumference = 2 * Math.PI * r;
        const arcLength = circumference * 0.75; // 270°
        const progress = (volume / 100) * arcLength;

        return (
            <Box
                id={String(this.props.widget.id)}
                className={this.getWidgetClass()}
                sx={theme => WidgetGeneric.getStyleCompact(theme)}
            >
                <Box
                    ref={this.gesture.ref}
                    onPointerDown={this.onArcPointerDown}
                    onPointerMove={this.onArcPointerMove}
                    onPointerUp={this.onArcPointerUp}
                    onPointerCancel={this.onArcPointerCancel}
                    sx={theme => ({
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'space-between',
                        alignItems: 'stretch',
                        width: '100%',
                        aspectRatio: '1',
                        textAlign: 'left',
                        overflow: 'hidden',
                        cursor: 'pointer',
                        touchAction: TOUCH_ACTION,
                        userSelect: 'none',
                        ...this.applyTileStyles(theme, isActive),
                        ...(isNeumorphicTheme(theme) ? { padding: 'max(12px, 8cqi)' } : {}),
                    })}
                >
                    {indicators}

                    <Box
                        sx={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            position: 'relative',
                            flex: 1,
                        }}
                    >
                        <svg
                            viewBox={`0 0 ${vb} ${vb}`}
                            style={{ width: '60%', height: '60%', transform: 'rotate(135deg)' }}
                        >
                            {/* Background arc */}
                            <circle
                                cx={vb / 2}
                                cy={vb / 2}
                                r={r}
                                fill="none"
                                stroke="currentColor"
                                strokeWidth={sw}
                                strokeDasharray={`${arcLength} ${circumference}`}
                                strokeLinecap="round"
                                opacity={0.15}
                            />
                            {/* Progress arc */}
                            <circle
                                cx={vb / 2}
                                cy={vb / 2}
                                r={r}
                                fill="none"
                                stroke={isActive ? accent || 'var(--mui-palette-primary-main, #1976d2)' : 'transparent'}
                                strokeWidth={sw}
                                strokeDasharray={`${progress} ${circumference}`}
                                strokeLinecap="round"
                                style={dragging ? undefined : { transition: 'stroke-dasharray 0.3s ease' }}
                            />
                        </svg>
                        <Box
                            sx={{
                                position: 'absolute',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                            }}
                        >
                            {this.renderTileIconPlate()}
                        </Box>
                    </Box>

                    <Box>
                        <Typography
                            ref={this.nameRef}
                            variant="body2"
                            sx={theme => ({
                                fontWeight: 600,
                                lineHeight: 1.3,
                                overflow: 'hidden',
                                whiteSpace: 'nowrap',
                                ...(isNeumorphicTheme(theme)
                                    ? {
                                          textTransform: 'uppercase' as const,
                                          letterSpacing: '0.08em',
                                          fontSize: 'max(0.6rem, 6cqi)',
                                      }
                                    : {}),
                            })}
                        >
                            {this.props.settings?.name || name || '...'}
                        </Typography>
                        {this.renderTileStatus()}
                        {this.renderMinMax()}
                    </Box>
                    {this.renderChart()}
                </Box>
            </Box>
        );
    }
}

export default WidgetVolume;
