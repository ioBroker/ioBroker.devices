import React from 'react';
import { Box, IconButton, Tooltip, Typography } from '@mui/material';
import {
    KeyboardArrowDown,
    KeyboardArrowUp,
    KeyboardDoubleArrowDown,
    KeyboardDoubleArrowUp,
    Stop,
    SwapVert,
} from '@mui/icons-material';
import { I18n } from '@iobroker/gui-components';

import WidgetGeneric, {
    isNeumorphicTheme,
    type IobTileGesture,
    type WidgetGenericProps,
    type WidgetGenericState,
    type WidgetGenericSettings,
} from './Generic';
import { ICON_BLINDS, ICON_CURTAINS } from './configIcons';
import TouchSafeSlider from './TouchSafeSlider';
import { IobButtonRow } from './iobControls';
import { TOUCH_ACTION, TouchGestureGuard } from './touchGesture';
import type { ConfigItemPanel } from '@iobroker/json-config';

/** Settings for Blind widget */
export interface BlindWidgetSettings extends WidgetGenericSettings {
    blindType?: 'shutter' | 'curtain';
    /**
     * The position state counts the other way: 0 = open, 100 = closed, as Alexa does now (issue #713).
     * The widget itself always shows 100% = open; only the conversion to and from the state turns.
     */
    invertPosition?: boolean;
}

interface WidgetBlindState extends WidgetGenericState {
    position: number;
    /**
     * Position the user last asked for, held until the drive reports it has arrived.
     *
     * `position` follows ACTUAL so the window keeps animating while the blind travels; the slider
     * shows this instead, otherwise the thumb springs back to where the blind still is and the
     * commanded target is never visible (issue #655).
     */
    targetPosition: number | null;
    dragging: boolean;
    min: number;
    max: number;
    tiltPosition: number | null;
    tiltMin: number;
    tiltMax: number;
}

interface BlindSvgProps {
    position: number;
    accent?: string;
    dragging?: boolean;
}

// Shared window dimensions
const VW = 60;
const VH = 76;
const FRAME = 2.5;
const INNER_X = FRAME;
const INNER_Y = FRAME;
const INNER_W = VW - FRAME * 2;
const INNER_H = VH - FRAME * 2;

/** The fill of the tile slows down at the end, like the one of the dimmer */
const FILL_EASE_OUT = 'cubic-bezier(0.2, 0.8, 0.2, 1)';

function WindowBase(props: { accent?: string; children: React.ReactNode }): React.JSX.Element {
    return (
        <React.Fragment>
            {/* Sky / light through window */}
            <rect
                x={INNER_X}
                y={INNER_Y}
                width={INNER_W}
                height={INNER_H}
                rx={1}
                fill={props.accent || '#90caf9'}
                opacity={0.2}
            />

            {/* Window cross — always full size */}
            <line
                x1={VW / 2}
                y1={INNER_Y}
                x2={VW / 2}
                y2={INNER_Y + INNER_H}
                stroke="currentColor"
                strokeWidth={1.2}
                opacity={0.25}
            />
            <line
                x1={INNER_X}
                y1={INNER_Y + INNER_H / 2}
                x2={INNER_X + INNER_W}
                y2={INNER_Y + INNER_H / 2}
                stroke="currentColor"
                strokeWidth={1.2}
                opacity={0.25}
            />

            {props.children}

            {/* Window frame */}
            <rect
                x={FRAME / 2}
                y={FRAME / 2}
                width={VW - FRAME}
                height={VH - FRAME}
                rx={2.5}
                fill="none"
                stroke="currentColor"
                strokeWidth={FRAME}
                opacity={0.5}
            />
        </React.Fragment>
    );
}

/** SVG window with roller shutter. position: 0 = closed, 100 = fully open */
function ShutterSvg(props: BlindSvgProps): React.JSX.Element {
    const { position, accent, dragging } = props;

    // Shutter covers (100 - position)% from the top
    const shutterH = ((100 - position) / 100) * INNER_H;

    // Slat lines every 4 units
    const slats: React.JSX.Element[] = [];
    for (let y = INNER_Y + 4; y < INNER_Y + shutterH - 1; y += 4) {
        slats.push(
            <line
                key={y}
                x1={INNER_X + 0.5}
                y1={y}
                x2={INNER_X + INNER_W - 0.5}
                y2={y}
                stroke="currentColor"
                strokeWidth={0.4}
                opacity={0.3}
            />,
        );
    }

    const transition = dragging ? 'none' : 'all 0.2s ease';

    return (
        <svg
            viewBox={`0 0 ${VW} ${VH}`}
            className="blind-svg"
            style={{ display: 'block' }}
        >
            <WindowBase accent={accent}>
                {/* Shutter body */}
                {shutterH > 0 ? (
                    <rect
                        x={INNER_X}
                        y={INNER_Y}
                        width={INNER_W}
                        height={shutterH}
                        rx={1}
                        fill="currentColor"
                        opacity={0.35}
                        style={{ transition }}
                    />
                ) : null}

                {/* Slat lines */}
                <g style={{ transition }}>{slats}</g>

                {/* Shutter bottom bar (handle) */}
                {shutterH > 2 ? (
                    <rect
                        x={INNER_X + 1}
                        y={INNER_Y + shutterH - 2.5}
                        width={INNER_W - 2}
                        height={2.5}
                        rx={1}
                        fill="currentColor"
                        opacity={0.55}
                        style={{ transition }}
                    />
                ) : null}

                {/* Roller housing at top */}
                <rect
                    x={INNER_X - 0.5}
                    y={INNER_Y - 1}
                    width={INNER_W + 1}
                    height={3.5}
                    rx={1.5}
                    fill="currentColor"
                    opacity={0.4}
                />
            </WindowBase>
        </svg>
    );
}

/** SVG window with curtains. position: 0 = closed, 100 = fully open */
function CurtainSvg(props: BlindSvgProps): React.JSX.Element {
    const { position, accent, dragging } = props;

    const transition = dragging ? 'none' : 'all 0.2s ease';

    // Each curtain panel width: at 0% each covers half, at 100% gathered to ~3 units
    const minW = 3;
    const curtainW = minW + ((100 - position) / 100) * (INNER_W / 2 - minW);

    // Curtain rod
    const rodY = INNER_Y + 1;

    // Fold lines for fabric texture
    const leftFolds: React.JSX.Element[] = [];
    const rightFolds: React.JSX.Element[] = [];
    const foldStep = 3.5;

    for (let x = INNER_X + foldStep; x < INNER_X + curtainW - 1; x += foldStep) {
        leftFolds.push(
            <line
                key={`l${x}`}
                x1={x}
                y1={rodY + 2}
                x2={x}
                y2={INNER_Y + INNER_H}
                stroke="currentColor"
                strokeWidth={0.4}
                opacity={0.2}
            />,
        );
    }
    const rightX = INNER_X + INNER_W - curtainW;
    for (let x = rightX + foldStep; x < INNER_X + INNER_W - 1; x += foldStep) {
        rightFolds.push(
            <line
                key={`r${x}`}
                x1={x}
                y1={rodY + 2}
                x2={x}
                y2={INNER_Y + INNER_H}
                stroke="currentColor"
                strokeWidth={0.4}
                opacity={0.2}
            />,
        );
    }

    return (
        <svg
            viewBox={`0 0 ${VW} ${VH}`}
            className="blind-svg"
            style={{ display: 'block' }}
        >
            <WindowBase accent={accent}>
                {/* Left curtain */}
                <rect
                    x={INNER_X}
                    y={rodY + 1.5}
                    width={curtainW}
                    height={INNER_H - rodY - 1.5 + INNER_Y}
                    fill="currentColor"
                    opacity={0.3}
                    style={{ transition }}
                />
                <g style={{ transition }}>{leftFolds}</g>

                {/* Right curtain */}
                <rect
                    x={rightX}
                    y={rodY + 1.5}
                    width={curtainW}
                    height={INNER_H - rodY - 1.5 + INNER_Y}
                    fill="currentColor"
                    opacity={0.3}
                    style={{ transition }}
                />
                <g style={{ transition }}>{rightFolds}</g>

                {/* Curtain rod */}
                <line
                    x1={INNER_X - 1}
                    y1={rodY}
                    x2={INNER_X + INNER_W + 1}
                    y2={rodY}
                    stroke="currentColor"
                    strokeWidth={1.5}
                    strokeLinecap="round"
                    opacity={0.5}
                />
                {/* Rod finials */}
                <circle
                    cx={INNER_X - 1}
                    cy={rodY}
                    r={1.5}
                    fill="currentColor"
                    opacity={0.5}
                />
                <circle
                    cx={INNER_X + INNER_W + 1}
                    cy={rodY}
                    r={1.5}
                    fill="currentColor"
                    opacity={0.5}
                />
            </WindowBase>
        </svg>
    );
}

/** Render appropriate blind SVG based on type */
function BlindSvg(props: BlindSvgProps & { blindType: 'shutter' | 'curtain' }): React.JSX.Element {
    const { blindType, ...rest } = props;
    if (blindType === 'curtain') {
        return <CurtainSvg {...rest} />;
    }
    return <ShutterSvg {...rest} />;
}

export class WidgetBlind extends WidgetGeneric<WidgetBlindState, BlindWidgetSettings> {
    /** Uses the shared tile frame in the ioBroker themes (see `WidgetGeneric.usesIoBrokerFrame`) */
    static iobFrame = true;

    private readonly setId: string | null;
    private readonly actualId: string | null;
    private readonly stopId: string | null;
    private readonly openId: string | null;
    private readonly closeId: string | null;
    private readonly tiltSetId: string | null;
    private readonly tiltActualId: string | null;
    private readonly tiltStopId: string | null;
    private readonly tiltOpenId: string | null;
    private readonly tiltCloseId: string | null;

    private tileRef = React.createRef<HTMLDivElement>();
    /** Tells a drag on the tile from a finger that scrolls the page across it */
    private readonly gesture = new TouchGestureGuard(this.tileRef);
    private dragStartPos = { x: 0, y: 0 };
    private dragStartPosition = 0;

    constructor(props: WidgetGenericProps<BlindWidgetSettings>) {
        super(props);
        const states = props.widget.control.states;
        const set = states.find(s => s.name === 'SET');
        const actual = states.find(s => s.name === 'ACTUAL');
        const stop = states.find(s => s.name === 'STOP');
        const open = states.find(s => s.name === 'OPEN');
        const close = states.find(s => s.name === 'CLOSE');
        const tiltSet = states.find(s => s.name === 'TILT_SET');
        const tiltActual = states.find(s => s.name === 'TILT_ACTUAL');

        this.setId = set?.id ?? null;
        this.actualId = actual?.id ?? set?.id ?? null;
        this.stopId = stop?.id ?? null;
        this.openId = open?.id ?? null;
        this.closeId = close?.id ?? null;
        this.tiltSetId = tiltSet?.id ?? null;
        this.tiltActualId = tiltActual?.id ?? tiltSet?.id ?? null;
        this.tiltStopId = states.find(s => s.name === 'TILT_STOP')?.id ?? null;
        this.tiltOpenId = states.find(s => s.name === 'TILT_OPEN')?.id ?? null;
        this.tiltCloseId = states.find(s => s.name === 'TILT_CLOSE')?.id ?? null;

        this.state = {
            ...this.state,
            position: 0,
            targetPosition: null,
            dragging: false,
            min: 0,
            max: 100,
            tiltPosition: null,
            tiltMin: 0,
            tiltMax: 100,
        };
    }

    static getDefaultSettings(): BlindWidgetSettings {
        return {
            ...WidgetGeneric.getDefaultSettings(),
            blindType: 'shutter',
            invertPosition: false,
        };
    }

    static getConfigSchema(): { name: string; schema: ConfigItemPanel } {
        return {
            // No name: the dialog is titled with the name of the widget
            name: '',
            schema: {
                type: 'panel',
                items: {
                    blindType: {
                        type: 'select',
                        label: 'wm_BlindType',
                        options: [
                            { value: 'shutter', label: 'wm_Shutter', icon: ICON_BLINDS },
                            { value: 'curtain', label: 'wm_Curtain', icon: ICON_CURTAINS },
                        ],
                        default: 'shutter',
                        format: 'radio',
                    },
                    invertPosition: {
                        newLine: true,
                        type: 'checkbox',
                        label: 'wm_Invert position',
                        help: 'wm_Invert position help',
                        default: false,
                    },
                },
            },
        };
    }

    componentDidMount(): void {
        super.componentDidMount();
        if (this.actualId) {
            this.props.stateContext.getState(this.actualId, this.onPositionChange);
        }
        if (this.tiltActualId) {
            this.props.stateContext.getState(this.tiltActualId, this.onTiltChange);
        }
        void this.loadBlindObject();
        void this.loadTiltRange();
    }

    componentDidUpdate(prevProps: Readonly<WidgetGenericProps<BlindWidgetSettings>>): void {
        super.componentDidUpdate(prevProps);
        // Turned in the settings: the position shown must follow at once, not with the next report
        if (!!prevProps.settings?.invertPosition !== this.inverted && this.lastRaw !== null) {
            this.setTargetPosition(null);
            this.setState({ position: this.rawToPercent(this.lastRaw) });
        }
    }

    componentWillUnmount(): void {
        super.componentWillUnmount();
        if (this.actualId) {
            this.props.stateContext.removeState(this.actualId, this.onPositionChange);
        }
        if (this.tiltActualId) {
            this.props.stateContext.removeState(this.tiltActualId, this.onTiltChange);
        }
        if (this.targetTimer) {
            clearTimeout(this.targetTimer);
            this.targetTimer = null;
        }
    }

    /** `level.tilt` is often 0..90 degrees or 0..255, not percent. */
    private async loadTiltRange(): Promise<void> {
        const id = this.tiltSetId ?? this.tiltActualId;
        if (!id) {
            return;
        }
        try {
            const obj = (await this.props.stateContext.getSocket().getObject(id)) as
                | ioBroker.StateObject
                | null
                | undefined;
            const min = obj?.common?.min != null ? Number(obj.common.min) : 0;
            const max = obj?.common?.max != null ? Number(obj.common.max) : 100;
            if (!isNaN(min) && !isNaN(max) && max > min) {
                this.setState({ tiltMin: min, tiltMax: max });
            }
        } catch {
            // keep the 0..100 default
        }
    }

    private async loadBlindObject(): Promise<void> {
        const id = this.setId || this.actualId;
        if (!id) {
            return;
        }
        try {
            const obj = (await this.props.stateContext.getSocket().getObject(id)) as
                | ioBroker.StateObject
                | null
                | undefined;
            if (obj?.common) {
                const min = obj.common.min != null ? Number(obj.common.min) : 0;
                const max = obj.common.max != null ? Number(obj.common.max) : 100;
                if (!isNaN(min) && !isNaN(max) && max > min) {
                    this.setState({ min: min, max: max });
                }
            }
        } catch {
            // ignore
        }
    }

    /** The state says 0 = open, 100 = closed (issue #713) */
    private get inverted(): boolean {
        return !!this.props.settings?.invertPosition;
    }

    /** Last value of ACTUAL, to show it again when the direction is turned in the settings */
    private lastRaw: number | null = null;

    /** State value to the position shown, 100 = open */
    private rawToPercent(raw: number): number {
        const { min, max } = this.state;
        const range = max - min;
        if (range <= 0) {
            return 0;
        }
        const percent = Math.round(((raw - min) / range) * 100);
        return this.inverted ? 100 - percent : percent;
    }

    /** Position shown, 100 = open, to the state value */
    private percentToRaw(percent: number): number {
        const { min, max } = this.state;
        return min + ((this.inverted ? 100 - percent : percent) / 100) * (max - min);
    }

    /** Tolerance in percent within which the drive counts as having reached the target. */
    private static readonly ARRIVED_TOLERANCE = 2;

    /**
     * Safety net for the commanded target: a blind that never reports arrival — because it is
     * blocked, or because ACTUAL simply never lands exactly on the target — would otherwise keep
     * the slider pinned forever.
     */
    private static readonly TARGET_TIMEOUT_MS = 180_000;

    private targetTimer: ReturnType<typeof setTimeout> | null = null;

    /** True while the slider thumb is under the pointer — ACTUAL must not fight the user's drag. */
    private sliderDragging = false;

    /** Direction of the last command, so a tap after a stop reverses instead of repeating. */
    private lastCommand: 'open' | 'close' | null = null;

    /**
     * Remember what was commanded and from when.
     *
     * @param percent Target position, or null to forget the pending command
     */
    private setTargetPosition(percent: number | null): void {
        if (this.targetTimer) {
            clearTimeout(this.targetTimer);
            this.targetTimer = null;
        }
        if (percent !== null) {
            this.targetTimer = setTimeout(() => {
                this.targetTimer = null;
                this.setState({ targetPosition: null });
            }, WidgetBlind.TARGET_TIMEOUT_MS);
        }
        this.setState({ targetPosition: percent });
    }

    /** True while the drive is still on its way to the commanded target. */
    private get isMoving(): boolean {
        if (this.state.indicators?.working) {
            return true;
        }
        const { targetPosition, position } = this.state;
        return targetPosition !== null && Math.abs(position - targetPosition) > WidgetBlind.ARRIVED_TOLERANCE;
    }

    onPositionChange = (_id: string, state: ioBroker.State): void => {
        if (this.gesture.dragging) {
            return;
        }
        const raw = Number(state.val) || 0;
        this.lastRaw = raw;
        const position = this.rawToPercent(raw);
        if (position !== this.state.position) {
            this.setState({ position });
        }
        // Hand the slider back to the live value once the blind has arrived
        const { targetPosition } = this.state;
        if (
            !this.sliderDragging &&
            targetPosition !== null &&
            Math.abs(position - targetPosition) <= WidgetBlind.ARRIVED_TOLERANCE
        ) {
            this.setTargetPosition(null);
        }
    };

    /**
     * Slider drag: show the value locally only.
     *
     * Writing SET on every change event would fire a command per pixel of travel and, because the
     * thumb was bound to ACTUAL, leave the bar standing still while the blind ran off (issue #655).
     */
    setPosition = (_e: Event, value: number | number[]): void => {
        this.sliderDragging = true;
        this.setState({ targetPosition: value as number });
    };

    /** Slider released — now the command goes out. */
    private commitPosition = (_e: React.SyntheticEvent | Event, value: number | number[]): void => {
        this.sliderDragging = false;
        const percent = value as number;
        this.lastCommand = percent > this.state.position ? 'open' : 'close';
        this.setTargetPosition(percent);
        if (this.setId) {
            void this.setValue(this.setId, this.percentToRaw(percent));
        }
    };

    private onTiltChange = (_id: string, state: ioBroker.State): void => {
        const val = state.val != null ? Number(state.val) : null;
        const tiltPosition = val != null && !isNaN(val) ? Math.round(val) : null;
        if (tiltPosition !== this.state.tiltPosition) {
            this.setState({ tiltPosition });
        }
    };

    stop = (e?: React.MouseEvent): void => {
        if (e) {
            e.stopPropagation();
        }
        if (this.stopId) {
            void this.setValue(this.stopId, true);
            // Stopped where it stands — no target is outstanding any more
            this.setTargetPosition(null);
        }
    };

    private open = (e: React.MouseEvent): void => {
        e.stopPropagation();
        this.lastCommand = 'open';
        this.setTargetPosition(100);
        if (this.openId) {
            void this.setValue(this.openId, true);
        } else if (this.setId) {
            void this.setValue(this.setId, this.percentToRaw(100));
        }
    };

    private close = (e: React.MouseEvent): void => {
        e.stopPropagation();
        this.lastCommand = 'close';
        this.setTargetPosition(0);
        if (this.closeId) {
            void this.setValue(this.closeId, true);
        } else if (this.setId) {
            void this.setValue(this.setId, this.percentToRaw(0));
        }
    };

    private onTiltSliderChange = (_e: Event | React.SyntheticEvent, value: number | number[]): void => {
        if (this.tiltSetId) {
            void this.setValue(this.tiltSetId, value as number);
        }
        this.setState({ tiltPosition: value as number });
    };

    /**
     * The range is only known after `common.min`/`max` have been read, and a value can arrive before
     * that — an unclamped one pushes the slider thumb off its track.
     */
    private clampTilt(value: number): number {
        return Math.min(this.state.tiltMax, Math.max(this.state.tiltMin, value));
    }

    private sendTilt = (id: string | null) => (e: React.MouseEvent) => {
        e.stopPropagation();
        if (id) {
            void this.setValue(id, true);
        }
    };

    // --- Vertical drag interaction ---

    private onPointerDown = (e: React.PointerEvent): void => {
        // A curtain follows horizontal drags, a shutter vertical ones
        if (!this.gesture.start(e, this.props.settings?.blindType === 'curtain' ? 'x' : 'y')) {
            return;
        }
        e.preventDefault();
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
        this.dragStartPos = { x: e.clientX, y: e.clientY };
        this.dragStartPosition = this.state.position;
    };

    private onPointerMove = (e: React.PointerEvent): void => {
        if (this.gesture.move(e)) {
            this.setState({ dragging: true, position: this.dragPercent(e) });
        }
    };

    private onPointerUp = (e: React.PointerEvent): void => {
        const gesture = this.gesture.end(e);
        if (gesture === 'drag') {
            this.commitDrag(this.dragPercent(e));
        } else if (gesture === 'tap') {
            this.onTap();
        }
        this.setState({ dragging: this.gesture.dragging });
    };

    /** The browser took the touch over, mostly to scroll; a drag already under way keeps the position it reached */
    private onPointerCancel = (e: React.PointerEvent): void => {
        if (this.gesture.cancel(e) === 'drag') {
            this.commitDrag(this.state.position);
        }
        this.setState({ dragging: this.gesture.dragging });
    };

    /** Position the running drag points to */
    private dragPercent(e: React.PointerEvent): number {
        const isCurtain = this.props.settings?.blindType === 'curtain';
        const rect = this.tileRef.current?.getBoundingClientRect();
        const span = isCurtain ? rect?.width || 150 : rect?.height || 150;
        const d = isCurtain ? e.clientX - this.dragStartPos.x : e.clientY - this.dragStartPos.y;
        // Curtain: drag right = open; Shutter: drag up = open
        const delta = ((isCurtain ? d : -d) / span) * 100;
        return Math.max(0, Math.min(100, Math.round(this.dragStartPosition + delta)));
    }

    private commitDrag(percent: number): void {
        if (this.setId) {
            this.lastCommand = percent > this.state.position ? 'open' : 'close';
            this.setTargetPosition(percent);
            void this.setValue(this.setId, this.percentToRaw(percent));
        }
    }

    /**
     * Tap on the tile.
     *
     * A blind in motion takes a stop; otherwise the drive reverses relative to the previous
     * command, giving the down → stop → up → stop cycle a physical wall switch has. Deriving the
     * direction from the current position instead would send it the same way again after a stop
     * past the midpoint (issue #655).
     *
     * Without a STOP state the tile can only toggle between the end positions, as before.
     */
    private onTap(): void {
        if (this.isMoving && this.stopId) {
            void this.setValue(this.stopId, true);
            // The blind holds wherever it stopped, so nothing is outstanding any more
            this.setTargetPosition(null);
            return;
        }
        if (!this.setId) {
            return;
        }
        const goOpen = this.lastCommand ? this.lastCommand === 'close' : this.state.position <= 50;
        this.lastCommand = goOpen ? 'open' : 'close';
        this.setTargetPosition(goOpen ? 100 : 0);
        void this.setValue(this.setId, this.percentToRaw(goOpen ? 100 : 0));
    }

    // --- Overrides ---

    protected getHistoryIds(): { id: string; color: string }[] {
        const ids: { id: string; color: string }[] = [];
        if (this.actualId) {
            ids.push({ id: this.actualId, color: '#78909c' });
        }
        return ids;
    }

    protected isTileActive(): boolean {
        return this.state.position > 0;
    }

    /** Big value of the ioBroker frame: the position */
    protected renderTileValue(): React.ReactNode {
        return `${Math.round(this.state.targetPosition ?? this.state.position)} %`;
    }

    /** Row of the ioBroker frame (2×1): up, stop, down; the direction it moves in is lit */
    protected renderTileControls(): React.JSX.Element | null {
        if (!this.openId && !this.closeId && !this.setId) {
            return null;
        }
        const moving = this.isMoving ? this.lastCommand : null;
        const noEvent = { stopPropagation: () => undefined } as React.MouseEvent;
        const buttons = [
            {
                key: 'open',
                label: <KeyboardArrowUp />,
                ariaLabel: I18n.t('wm_Open'),
                onClick: () => this.open(noEvent),
                highlight: moving === 'open',
                disabled: this.isReadOnly,
            },
        ];
        if (this.stopId) {
            buttons.push({
                key: 'stop',
                label: <Stop />,
                ariaLabel: I18n.t('wm_Stop'),
                onClick: () => this.stop(),
                highlight: false,
                disabled: this.isReadOnly,
            });
        }
        buttons.push({
            key: 'close',
            label: <KeyboardArrowDown />,
            ariaLabel: I18n.t('wm_Close'),
            onClick: () => this.close(noEvent),
            highlight: moving === 'close',
            disabled: this.isReadOnly,
        });
        return (
            <IobButtonRow
                buttons={buttons}
                accent={this.getAccentColor()}
            />
        );
    }

    /**
     * In the ioBroker frame the 1×1 and 1×½ tiles have no buttons: as in the other themes, a drag
     * over the tile sets the position (up/down for a shutter, sideways for a curtain) and a tap
     * runs it (open, stop, close).
     */
    protected getIobTileGesture(): IobTileGesture | null {
        if (this.isReadOnly) {
            return null;
        }
        return {
            ref: this.gesture.ref,
            onPointerDown: this.onPointerDown,
            onPointerMove: this.onPointerMove,
            onPointerUp: this.onPointerUp,
            onPointerCancel: this.onPointerCancel,
            cursor: this.props.settings?.blindType === 'curtain' ? 'ew-resize' : 'ns-resize',
            touchAction: TOUCH_ACTION,
        };
    }

    /**
     * The position as a fill of the 1×1 and 1×½ tiles in the ioBroker frame, as the dimmer shows
     * its brightness, but upright and like the blind itself: the fill comes down from the top as
     * far as the blind is closed, a closed blind fills the whole tile, an open one none. A curtain
     * closes from both sides, so its fill grows from the sides to the middle.
     */
    protected renderTileFill(): React.ReactNode {
        const { position, dragging } = this.state;
        // The share that is closed: position counts 100 = open
        const percent = 100 - Math.min(100, Math.max(0, position));
        const curtain = this.props.settings?.blindType === 'curtain';
        // One panel for a shutter (from the top), two for a curtain (from the left and the right edge)
        const panels: { place: React.CSSProperties; mask: string }[] = curtain
            ? [
                  {
                      place: { top: 0, bottom: 0, left: 0, width: `${percent / 2}%` },
                      mask: 'linear-gradient(to right, rgba(0, 0, 0, 0.5), rgba(0, 0, 0, 0.18))',
                  },
                  {
                      place: { top: 0, bottom: 0, right: 0, width: `${percent / 2}%` },
                      mask: 'linear-gradient(to left, rgba(0, 0, 0, 0.5), rgba(0, 0, 0, 0.18))',
                  },
              ]
            : [
                  {
                      place: { left: 0, right: 0, top: 0, height: `${percent}%` },
                      mask: 'linear-gradient(to bottom, rgba(0, 0, 0, 0.5), rgba(0, 0, 0, 0.18))',
                  },
              ];
        return panels.map(({ place, mask }, i) => (
            <Box
                key={i}
                aria-hidden
                sx={theme => ({
                    position: 'absolute',
                    pointerEvents: 'none',
                    ...place,
                    backgroundColor: this.getAccentColor() || theme.palette.primary.main,
                    maskImage: mask,
                    WebkitMaskImage: mask,
                    // While dragging the fill follows the finger; otherwise it glides like the dimmer's
                    transition: dragging
                        ? 'none'
                        : `height 0.4s ${FILL_EASE_OUT}, width 0.4s ${FILL_EASE_OUT}, background-color 0.3s ease`,
                    '@media (prefers-reduced-motion: reduce)': { transition: 'none !important' },
                })}
            />
        ));
    }

    protected renderTileIcon(): React.JSX.Element {
        const baseIcon = super.renderTileIcon();
        if (baseIcon) {
            return baseIcon;
        }

        const { position, dragging } = this.state;
        const accent = this.getAccentColor();

        const blindType = this.props.settings?.blindType || 'shutter';
        return (
            // In the ioBroker themes the drawing sits on the round plate like every other symbol,
            // so it takes the size of a symbol (1em of the plate) instead of a fixed 40 px, which
            // made the plate bigger than on the other tiles and pushed the value onto the name
            <Box
                sx={
                    this.iobLook
                        ? // A square box of 1em, so the plate around it stays round; the drawing is centred in it
                          { display: 'flex', '& .blind-svg': { height: '1em', width: '1em' } }
                        : { '& .blind-svg': { height: 40 } }
                }
            >
                <BlindSvg
                    position={position}
                    accent={accent}
                    dragging={dragging}
                    blindType={blindType}
                />
            </Box>
        );
    }

    protected renderTileStatus(): React.JSX.Element {
        const { position, tiltPosition } = this.state;
        const isActive = position > 0;
        const accent = this.getAccentColor();

        const posText = position === 100 ? I18n.t('wm_Open') : position === 0 ? I18n.t('wm_Closed') : `${position}%`;
        const tiltUnit = this.state.tiltMin === 0 && this.state.tiltMax === 100 ? '%' : '';
        const tiltText = tiltPosition != null ? ` ↕${this.clampTilt(tiltPosition)}${tiltUnit}` : '';

        return (
            <Typography
                variant="caption"
                sx={theme => ({
                    fontWeight: 500,
                    color: isActive ? accent || theme.palette.primary.main : theme.palette.text.secondary,
                    transition: 'color 0.25s ease',
                })}
            >
                {posText}
                {tiltText}
            </Typography>
        );
    }

    protected renderTileAction(): React.JSX.Element {
        const { position, targetPosition, tiltPosition } = this.state;
        const accent = this.getAccentColor();
        const hasButtons = this.openId || this.closeId || this.stopId;

        return (
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                {/* Position slider */}
                <TouchSafeSlider
                    disabled={this.isReadOnly}
                    value={targetPosition ?? position}
                    min={0}
                    max={100}
                    size="small"
                    onClick={e => e.stopPropagation()}
                    onChange={this.setPosition}
                    onChangeCommitted={this.commitPosition}
                    sx={theme => ({
                        width: 70,
                        color: accent || theme.palette.primary.main,
                        '& .MuiSlider-thumb': { width: 14, height: 14 },
                    })}
                />
                {/* Tilt slider */}
                {this.tiltSetId && tiltPosition != null ? (
                    <Tooltip
                        title={I18n.t('wm_Tilted')}
                        slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                    >
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.25 }}>
                            <SwapVert sx={{ fontSize: 14, color: 'text.secondary' }} />
                            <TouchSafeSlider
                                disabled={this.isReadOnly}
                                value={this.clampTilt(tiltPosition)}
                                min={this.state.tiltMin}
                                max={this.state.tiltMax}
                                size="small"
                                onClick={e => e.stopPropagation()}
                                onChangeCommitted={this.onTiltSliderChange}
                                sx={theme => ({
                                    width: 40,
                                    color: accent || theme.palette.text.secondary,
                                    '& .MuiSlider-thumb': { width: 10, height: 10 },
                                })}
                            />
                        </Box>
                    </Tooltip>
                ) : null}
                {/* Tilt open/close are the ends of the tilt slider, so they only appear without one. */}
                {this.tiltStopId || (!this.tiltSetId && (this.tiltOpenId || this.tiltCloseId)) ? (
                    <Box sx={{ display: 'flex', gap: 0 }}>
                        {!this.tiltSetId && this.tiltOpenId ? (
                            <IconButton
                                size="small"
                                onClick={this.sendTilt(this.tiltOpenId)}
                                title={I18n.t('wm_Tilt open')}
                                sx={{ color: 'text.secondary', p: 0.25 }}
                            >
                                <KeyboardDoubleArrowUp fontSize="small" />
                            </IconButton>
                        ) : null}
                        {this.tiltStopId ? (
                            <IconButton
                                size="small"
                                onClick={this.sendTilt(this.tiltStopId)}
                                title={I18n.t('wm_Tilt stop')}
                                sx={{ color: 'text.secondary', p: 0.25 }}
                            >
                                <Stop fontSize="small" />
                            </IconButton>
                        ) : null}
                        {!this.tiltSetId && this.tiltCloseId ? (
                            <IconButton
                                size="small"
                                onClick={this.sendTilt(this.tiltCloseId)}
                                title={I18n.t('wm_Tilt close')}
                                sx={{ color: 'text.secondary', p: 0.25 }}
                            >
                                <KeyboardDoubleArrowDown fontSize="small" />
                            </IconButton>
                        ) : null}
                    </Box>
                ) : null}
                {/* Control buttons */}
                {hasButtons ? (
                    <Box sx={{ display: 'flex', gap: 0 }}>
                        {this.openId ? (
                            <IconButton
                                size="small"
                                onClick={this.open}
                                sx={{ color: 'text.secondary', p: 0.25 }}
                            >
                                <KeyboardArrowUp fontSize="small" />
                            </IconButton>
                        ) : null}
                        {this.stopId ? (
                            <IconButton
                                size="small"
                                onClick={this.stop}
                                sx={{ color: 'text.secondary', p: 0.25 }}
                            >
                                <Stop fontSize="small" />
                            </IconButton>
                        ) : null}
                        {this.closeId ? (
                            <IconButton
                                size="small"
                                onClick={this.close}
                                sx={{ color: 'text.secondary', p: 0.25 }}
                            >
                                <KeyboardArrowDown fontSize="small" />
                            </IconButton>
                        ) : null}
                    </Box>
                ) : null}
            </Box>
        );
    }

    renderCompact(): React.JSX.Element {
        const { name, position, dragging } = this.state;
        const isActive = this.isTileActive();
        const accent = this.getAccentColor();
        const settingsButton = this.renderSettingsButton();
        const indicators = this.renderIndicators(settingsButton);

        return (
            <Box
                id={String(this.props.widget.id)}
                className={this.getWidgetClass()}
                sx={theme => WidgetGeneric.getStyleCompact(theme)}
            >
                <Box
                    ref={this.gesture.ref}
                    onPointerDown={this.onPointerDown}
                    onPointerMove={this.onPointerMove}
                    onPointerUp={this.onPointerUp}
                    onPointerCancel={this.onPointerCancel}
                    sx={theme => ({
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'space-between',
                        alignItems: 'stretch',
                        width: '100%',
                        aspectRatio: '1',
                        textAlign: 'left',
                        overflow: 'hidden',
                        cursor: this.props.settings?.blindType === 'curtain' ? 'ew-resize' : 'ns-resize',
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
                            flex: 1,
                            minHeight: 0,
                            '& .blind-svg': { height: '85%' },
                        }}
                    >
                        <BlindSvg
                            position={position}
                            accent={accent}
                            dragging={dragging}
                            blindType={this.props.settings?.blindType || 'shutter'}
                        />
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
                </Box>
            </Box>
        );
    }
}

export default WidgetBlind;
