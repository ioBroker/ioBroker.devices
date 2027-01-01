/**
 * Controls of the 2×1 tile in the ioBroker themes (`WidgetGeneric.renderTileControls`): one row,
 * 44px high (the size of a finger), on the plate colour of the tile, the active part in the colour
 * of the device kind.
 */
import React from 'react';
import { Box, ButtonBase } from '@mui/material';
import { alpha, type Theme } from '@mui/material/styles';

/** Height of a control row: the minimum size of a touch target */
const ROW_HEIGHT = 44;

/**
 * Ground of a button or of the bar. In the light variant it is a white veil, not a blue one: on a
 * tile that is on (cream, pink, mint) a blue veil showed as the blue-grey surface again.
 */
function plate(theme: Theme): string {
    return theme.palette.mode === 'dark' ? alpha('#FFFFFF', 0.07) : alpha('#FFFFFF', 0.62);
}

/** Selected part of a control: the tint of the kind, or the raised surface for a neutral choice */
function selected(theme: Theme, accent: string | undefined): Record<string, unknown> {
    if (accent) {
        return { background: alpha(accent, theme.palette.mode === 'dark' ? 0.24 : 0.2), color: accent };
    }
    return {
        background: theme.palette.mode === 'dark' ? '#052E57' : '#FFFFFF',
        color: theme.palette.text.primary,
        ...(theme.palette.mode === 'dark' ? {} : { boxShadow: '0 1px 3px rgba(0,88,148,0.18)' }),
    };
}

export interface IobSegmentOption {
    value: string;
    label: React.ReactNode;
    /** For a symbol without text */
    ariaLabel?: string;
}

/**
 * Two or three buttons side by side, one of them selected: Off / On, Heat / Eco / Off.
 */
export function IobSegmented(props: {
    value: string | null;
    options: IobSegmentOption[];
    onChange: (value: string) => void;
    accent?: string;
    accentValue?: string;
    disabled?: boolean;
}): React.JSX.Element {
    return (
        <Box
            role="group"
            sx={{ display: 'flex', gap: 1, height: ROW_HEIGHT }}
        >
            {props.options.map(option => {
                const isSelected = option.value === props.value;
                const accent =
                    props.accentValue === undefined || props.accentValue === option.value ? props.accent : undefined;
                return (
                    <ButtonBase
                        key={option.value}
                        aria-label={option.ariaLabel}
                        aria-pressed={isSelected}
                        disabled={props.disabled}
                        onClick={(e: React.MouseEvent) => {
                            e.stopPropagation();
                            props.onChange(option.value);
                        }}
                        sx={theme => ({
                            flex: 1,
                            borderRadius: '12px',
                            fontSize: 14,
                            fontWeight: 500,
                            fontFamily: 'inherit',
                            background: plate(theme),
                            color: theme.palette.text.secondary,
                            transition: 'background 0.2s ease, color 0.2s ease',
                            ...(isSelected ? selected(theme, accent) : {}),
                            '&.Mui-focusVisible': { boxShadow: `0 0 0 2px ${theme.palette.primary.main}` },
                        })}
                    >
                        {option.label}
                    </ButtonBase>
                );
            })}
        </Box>
    );
}

export interface IobButton {
    key: string;
    label: React.ReactNode;
    ariaLabel: string;
    onClick: () => void;
    highlight?: boolean;
    disabled?: boolean;
    /** Fixed width instead of an equal share, e.g. for − and + around a value */
    width?: number;
}

/**
 * Buttons of equal width in a row: up / stop / down, − / + …
 */
export function IobButtonRow(props: {
    buttons: IobButton[];
    accent?: string;
    /** Text between the buttons, e.g. the setpoint between − and + */
    middle?: { index: number; content: React.ReactNode };
}): React.JSX.Element {
    const items: React.ReactNode[] = props.buttons.map(button => (
        <ButtonBase
            key={button.key}
            aria-label={button.ariaLabel}
            disabled={button.disabled}
            onClick={(e: React.MouseEvent) => {
                e.stopPropagation();
                button.onClick();
            }}
            sx={theme => ({
                flex: button.width ? `0 0 ${button.width}px` : 1,
                height: ROW_HEIGHT,
                borderRadius: '12px',
                background: plate(theme),
                color: theme.palette.text.secondary,
                opacity: button.disabled ? 0.45 : 1,
                transition: 'background 0.2s ease, color 0.2s ease',
                ...(button.highlight ? selected(theme, props.accent) : {}),
                '& .MuiSvgIcon-root': { fontSize: 22 },
                '&.Mui-focusVisible': { boxShadow: `0 0 0 2px ${theme.palette.primary.main}` },
            })}
        >
            {button.label}
        </ButtonBase>
    ));
    const middle = props.middle ? (
        <Box
            key="middle"
            sx={{
                flex: 1,
                minWidth: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 0.75,
                fontSize: 13,
                color: 'text.secondary',
                whiteSpace: 'nowrap',
            }}
        >
            {props.middle.content}
        </Box>
    ) : null;
    const row =
        props.middle && middle
            ? [...items.slice(0, props.middle.index), middle, ...items.slice(props.middle.index)]
            : items;
    return <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>{row}</Box>;
}

/**
 * A bar that is filled up to the value and is itself the slider: drag or tap anywhere on it. The
 * value shows at once while dragging and is sent when the bar is let go, so a drag does not fire a
 * command per pixel.
 */
export function IobBar(props: {
    percent: number;
    onCommit: (percent: number) => void;
    accent: string;
    ariaLabel: string;
    disabled?: boolean;
    /** Step of the keyboard and the slider */
    step?: number;
}): React.JSX.Element {
    const [preview, setPreview] = React.useState<number | null>(null);
    const shown = Math.max(0, Math.min(100, preview ?? props.percent));

    const commit = (): void => {
        if (preview !== null) {
            props.onCommit(preview);
            setPreview(null);
        }
    };

    return (
        <Box
            onClick={(e: React.MouseEvent) => e.stopPropagation()}
            sx={theme => ({
                position: 'relative',
                height: ROW_HEIGHT,
                borderRadius: '12px',
                overflow: 'hidden',
                background: plate(theme),
                opacity: props.disabled ? 0.5 : 1,
                '&:focus-within': { boxShadow: `0 0 0 2px ${theme.palette.primary.main}` },
            })}
        >
            <Box
                sx={theme => ({
                    position: 'absolute',
                    left: 0,
                    top: 0,
                    bottom: 0,
                    width: `${shown}%`,
                    background: alpha(props.accent, theme.palette.mode === 'dark' ? 0.32 : 0.36),
                    transition: preview === null ? 'width 0.2s ease' : 'none',
                })}
            />
            <Box
                sx={theme => ({
                    position: 'absolute',
                    top: 10,
                    width: 4,
                    height: 24,
                    borderRadius: '2px',
                    left: `max(12px, calc(${shown}% - 14px))`,
                    background: shown > 0 ? theme.palette.text.primary : theme.palette.text.disabled,
                    transition: preview === null ? 'left 0.2s ease' : 'none',
                })}
            />
            <input
                type="range"
                min={0}
                max={100}
                step={props.step || 1}
                value={Math.round(shown)}
                disabled={props.disabled}
                aria-label={props.ariaLabel}
                onChange={e => setPreview(Number(e.target.value))}
                onPointerUp={commit}
                onTouchEnd={commit}
                onKeyUp={commit}
                onBlur={commit}
                style={{
                    position: 'absolute',
                    inset: 0,
                    width: '100%',
                    height: '100%',
                    margin: 0,
                    opacity: 0,
                    cursor: props.disabled ? 'default' : 'pointer',
                    touchAction: 'pan-y',
                }}
            />
        </Box>
    );
}
