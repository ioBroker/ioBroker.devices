import React from 'react';
import { Box, IconButton, Typography, type Theme } from '@mui/material';
import { Garage, KeyboardArrowDown, KeyboardArrowUp, Stop } from '@mui/icons-material';
import { I18n } from '@iobroker/gui-components';

import WidgetGeneric, { isNeumorphicTheme, type WidgetGenericProps, type WidgetGenericState } from './Generic';

interface WidgetGateState extends WidgetGenericState {
    /** Gate position 0 (closed) – 100 (open) */
    position: number;
    dragging: boolean;
    /** End contacts, when the gate has them. `null` while unknown. */
    fullyOpen: boolean | null;
    fullyClosed: boolean | null;
}

export class WidgetGate extends WidgetGeneric<WidgetGateState> {
    /** Uses the shared tile frame in the ioBroker themes (see `WidgetGeneric.usesIoBrokerFrame`) */
    static iobFrame = true;

    private readonly setId: string | null;
    private readonly actualId: string | null;
    private readonly stopId: string | null;
    private readonly openedId: string | null;
    private readonly closedId: string | null;

    constructor(props: WidgetGenericProps) {
        super(props);
        const states = props.widget.control.states;
        const find = (name: string): string | null => states.find(s => s.name === name)?.id ?? null;

        this.setId = find('SET');
        this.actualId = find('ACTUAL');
        this.stopId = find('STOP');
        this.openedId = find('OPENED');
        this.closedId = find('CLOSED');

        this.state = {
            ...this.state,
            position: 0,
            dragging: false,
            fullyOpen: null,
            fullyClosed: null,
        };
    }

    componentDidMount(): void {
        super.componentDidMount();
        const listenId = this.actualId || this.setId;
        if (listenId) {
            this.props.stateContext.getState(listenId, this.onPositionChange);
        }
        if (this.openedId) {
            this.props.stateContext.getState(this.openedId, this.onOpenedChange);
        }
        if (this.closedId) {
            this.props.stateContext.getState(this.closedId, this.onClosedChange);
        }
    }

    componentWillUnmount(): void {
        super.componentWillUnmount();
        const listenId = this.actualId || this.setId;
        if (listenId) {
            this.props.stateContext.removeState(listenId, this.onPositionChange);
        }
        if (this.openedId) {
            this.props.stateContext.removeState(this.openedId, this.onOpenedChange);
        }
        if (this.closedId) {
            this.props.stateContext.removeState(this.closedId, this.onClosedChange);
        }
    }

    private onPositionChange = (_id: string, state: ioBroker.State): void => {
        if (this.state.dragging) {
            return;
        }
        const val = state.val;
        let position: number;
        if (typeof val === 'boolean') {
            position = val ? 100 : 0;
        } else {
            position = Math.max(0, Math.min(100, Math.round(Number(val) || 0)));
        }
        if (position !== this.state.position) {
            this.setState({ position });
        }
    };

    private onOpenedChange = (_id: string, state: ioBroker.State): void => {
        const fullyOpen = !!state.val;
        if (fullyOpen !== this.state.fullyOpen) {
            this.setState({ fullyOpen });
        }
    };

    private onClosedChange = (_id: string, state: ioBroker.State): void => {
        const fullyClosed = !!state.val;
        if (fullyClosed !== this.state.fullyClosed) {
            this.setState({ fullyClosed });
        }
    };

    // ── Actions ──────────────────────────────────────────────────────

    // `SET` is a boolean in the pattern (`switch.gate`); the numeric position lives on `ACTUAL`,
    // which is read-only. Every command is therefore a boolean, whether or not the gate reports one.
    private toggle = (): void => {
        if (this.setId) {
            void this.setValue(this.setId, !this.isOpen);
        }
    };

    private open = (): void => {
        if (this.setId) {
            void this.setValue(this.setId, true);
        }
    };

    private close = (): void => {
        if (this.setId) {
            void this.setValue(this.setId, false);
        }
    };

    private stop = (): void => {
        if (this.stopId) {
            void this.setValue(this.stopId, true);
        }
    };

    // ── Overrides ────────────────────────────────────────────────────

    protected getHistoryIds(): { id: string; color: string }[] {
        const id = this.actualId || this.setId;
        if (!id) {
            return [];
        }
        return [{ id, color: this.getAccentColor() || '#ff9800' }];
    }

    /**
     * Whether the gate is anything other than shut. An end contact is a fact; a position is what the
     * drive believes. A gate moved by its hand transmitter can leave the position stale, so the
     * contacts win wherever the device has them — including the direction the toggle commands.
     */
    private get isOpen(): boolean {
        if (this.state.fullyClosed) {
            return false;
        }
        if (this.state.fullyOpen) {
            return true;
        }
        return this.state.position > 0;
    }

    protected isTileActive(): boolean {
        return this.isOpen;
    }

    /** Position to draw. A contact overrides a stale position so the picture matches the label. */
    private get drawnPosition(): number {
        if (this.state.fullyClosed) {
            return 0;
        }
        if (this.state.fullyOpen) {
            return 100;
        }
        return this.state.position;
    }

    // eslint-disable-next-line class-methods-use-this
    protected hasTileAction(): boolean {
        return true;
    }

    protected onTileClick(): void {
        this.toggle();
    }

    protected renderTileIcon(): React.JSX.Element {
        const baseIcon = this.renderBaseIcon();
        if (baseIcon) {
            return baseIcon;
        }
        const isOpen = this.isOpen;
        const accent = this.getAccentColor();

        return (
            <Garage
                sx={theme => ({
                    color: isOpen ? accent || theme.palette.warning.main : theme.palette.text.disabled,
                    transition: 'color 0.25s ease',
                })}
            />
        );
    }

    protected renderTileStatus(): React.JSX.Element {
        const { position } = this.state;
        const accent = this.getAccentColor();
        const isOpen = this.isOpen;

        let text: string;
        if (this.state.fullyClosed) {
            text = I18n.t('wm_Closed');
        } else if (this.state.fullyOpen) {
            text = I18n.t('wm_Open');
        } else if (this.actualId) {
            // Has position feedback
            if (position === 0) {
                text = I18n.t('wm_Closed');
            } else if (position >= 100) {
                text = I18n.t('wm_Open');
            } else {
                text = `${position}%`;
            }
        } else {
            text = isOpen ? I18n.t('wm_Open') : I18n.t('wm_Closed');
        }

        return (
            <Typography
                variant="caption"
                noWrap
                sx={theme => ({
                    fontWeight: 500,
                    maxWidth: '100%',
                    color: isOpen ? accent || theme.palette.warning.main : theme.palette.text.secondary,
                    transition: 'color 0.25s ease',
                })}
            >
                {text}
            </Typography>
        );
    }

    protected renderTileAction(): React.JSX.Element {
        const accent = this.getAccentColor();
        const btnSx = (theme: Theme): Record<string, unknown> => ({
            color: this.isTileActive() ? accent || theme.palette.warning.main : theme.palette.text.secondary,
            p: 0.5,
        });

        return (
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.25 }}>
                <IconButton
                    size="small"
                    onClick={e => {
                        e.stopPropagation();
                        this.open();
                    }}
                    sx={btnSx}
                >
                    <KeyboardArrowUp fontSize="small" />
                </IconButton>
                {this.stopId ? (
                    <IconButton
                        size="small"
                        onClick={e => {
                            e.stopPropagation();
                            this.stop();
                        }}
                        sx={btnSx}
                    >
                        <Stop fontSize="small" />
                    </IconButton>
                ) : null}
                <IconButton
                    size="small"
                    onClick={e => {
                        e.stopPropagation();
                        this.close();
                    }}
                    sx={btnSx}
                >
                    <KeyboardArrowDown fontSize="small" />
                </IconButton>
            </Box>
        );
    }

    // ── Compact 1x1 ──────────────────────────────────────────────────

    renderCompact(): React.JSX.Element {
        const { name } = this.state;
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
                    onClick={() => this.toggle()}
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
                        userSelect: 'none',
                        position: 'relative',
                        ...this.applyTileStyles(theme, isActive),
                    })}
                >
                    {indicators}

                    {/* Gate visualization */}
                    <Box
                        sx={{
                            flex: 1,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            position: 'relative',
                        }}
                    >
                        {WidgetGate.renderGateSvg(this.drawnPosition, accent)}
                    </Box>

                    {/* Controls */}
                    <Box
                        sx={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 0.5,
                        }}
                    >
                        <IconButton
                            size="small"
                            onClick={e => {
                                e.stopPropagation();
                                this.open();
                            }}
                            sx={theme => ({ color: theme.palette.text.primary, p: 0.25 })}
                        >
                            <KeyboardArrowUp sx={{ fontSize: 'max(1rem, 10cqi)' }} />
                        </IconButton>
                        {this.stopId ? (
                            <IconButton
                                size="small"
                                onClick={e => {
                                    e.stopPropagation();
                                    this.stop();
                                }}
                                sx={theme => ({ color: theme.palette.text.primary, p: 0.25 })}
                            >
                                <Stop sx={{ fontSize: 'max(1rem, 10cqi)' }} />
                            </IconButton>
                        ) : null}
                        <IconButton
                            size="small"
                            onClick={e => {
                                e.stopPropagation();
                                this.close();
                            }}
                            sx={theme => ({ color: theme.palette.text.primary, p: 0.25 })}
                        >
                            <KeyboardArrowDown sx={{ fontSize: 'max(1rem, 10cqi)' }} />
                        </IconButton>
                    </Box>

                    {/* Name & status */}
                    <Box>
                        <Typography
                            ref={this.nameRef}
                            variant="body2"
                            noWrap
                            sx={theme => ({
                                fontWeight: 600,
                                lineHeight: 1.3,
                                overflow: 'hidden',
                                whiteSpace: 'nowrap',
                                fontSize: 'max(0.875rem, 9cqi)',
                                ...(isNeumorphicTheme(theme)
                                    ? {
                                          textTransform: 'uppercase' as const,
                                          letterSpacing: '0.08em',
                                          fontSize: 'max(0.7rem, 7cqi)',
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

    // ── Gate SVG visualization ────────────────────────────────────────

    static renderGateSvg(position: number, accent?: string): React.JSX.Element {
        const vw = 60;
        const vh = 50;
        const doorH = vh * 0.8;
        const openH = (position / 100) * doorH;
        const closedH = doorH - openH;
        const slats = 5;

        return (
            <svg
                viewBox={`0 0 ${vw} ${vh}`}
                style={{ width: '60%', maxWidth: 80, height: 'auto' }}
            >
                {/* Frame */}
                <rect
                    x={2}
                    y={2}
                    width={vw - 4}
                    height={vh - 4}
                    rx={2}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2}
                    opacity={0.2}
                />
                {/* Opening (light) */}
                <rect
                    x={4}
                    y={4}
                    width={vw - 8}
                    height={openH}
                    fill={accent || '#ff9800'}
                    opacity={0.15}
                />
                {/* Gate door (slats) */}
                {Array.from({ length: slats }, (_, i) => {
                    const slatH = closedH / slats;
                    const y = 4 + openH + i * slatH;
                    return (
                        <rect
                            key={i}
                            x={5}
                            y={y + 1}
                            width={vw - 10}
                            height={slatH - 2}
                            rx={1}
                            fill="currentColor"
                            opacity={0.35 + i * 0.05}
                        />
                    );
                })}
            </svg>
        );
    }
}

export default WidgetGate;
