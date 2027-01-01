import React from 'react';
import {
    Box,
    Button,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    IconButton,
    TextField,
    Typography,
} from '@mui/material';
import { Backspace } from '@mui/icons-material';
import { I18n } from '@iobroker/gui-components';

// --- Standalone dialog components (usable outside WidgetGeneric hierarchy) ---

export interface PinPadDialogProps {
    open: boolean;
    pin: string;
    onSuccess: () => void;
    onClose: () => void;
}

/**
 * PinPad dialog with a numeric keypad for PIN entry.
 * Can be used standalone in any widget.
 */
export function PinPadDialog(props: PinPadDialogProps): React.JSX.Element | null {
    const { open, pin, onSuccess, onClose } = props;
    const [pinInput, setPinInput] = React.useState('');
    const [pinError, setPinError] = React.useState(false);

    // Reset state when dialog opens
    React.useEffect(() => {
        if (open) {
            setPinInput('');
            setPinError(false);
        }
    }, [open]);

    if (!open) {
        return null;
    }

    const pinLength = pin.length || 4;
    const dots = Array.from({ length: pinLength }, (_, i) => i < pinInput.length);

    const onDigit = (digit: string): void => {
        const next = pinInput + digit;
        if (next.length >= pin.length) {
            if (next === pin) {
                setPinInput('');
                setPinError(false);
                onSuccess();
            } else {
                setPinInput('');
                setPinError(true);
                setTimeout(() => setPinError(false), 600);
            }
        } else {
            setPinInput(next);
            setPinError(false);
        }
    };

    const onBackspace = (): void => {
        setPinInput(prev => prev.slice(0, -1));
        setPinError(false);
    };

    const keys = [
        ['1', '2', '3'],
        ['4', '5', '6'],
        ['7', '8', '9'],
        ['', '0', 'back'],
    ];

    return (
        <Dialog
            open
            onClose={onClose}
            onClick={(e: React.MouseEvent) => e.stopPropagation()}
            slotProps={{
                paper: {
                    sx: {
                        borderRadius: '24px',
                        p: 3,
                        minWidth: 280,
                        maxWidth: 320,
                    },
                },
            }}
        >
            <Typography
                variant="h6"
                sx={{ textAlign: 'center', mb: 3, fontWeight: 600 }}
            >
                {I18n.t('wm_Enter PIN')}
            </Typography>

            {/* PIN dots */}
            <Box
                sx={{
                    display: 'flex',
                    justifyContent: 'center',
                    gap: 1.5,
                    mb: 3,
                    animation: pinError ? 'wmShake 0.4s ease' : undefined,
                    '@keyframes wmShake': {
                        '0%, 100%': { transform: 'translateX(0)' },
                        '20%, 60%': { transform: 'translateX(-8px)' },
                        '40%, 80%': { transform: 'translateX(8px)' },
                    },
                }}
            >
                {dots.map((filled, i) => (
                    <Box
                        key={i}
                        sx={theme => ({
                            width: 16,
                            height: 16,
                            borderRadius: '50%',
                            border: `2px solid ${pinError ? theme.palette.error.main : theme.palette.primary.main}`,
                            backgroundColor: filled
                                ? pinError
                                    ? theme.palette.error.main
                                    : theme.palette.primary.main
                                : 'transparent',
                            transition: 'all 0.15s ease',
                        })}
                    />
                ))}
            </Box>

            {/* Keypad */}
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1, alignItems: 'center' }}>
                {keys.map((row, ri) => (
                    <Box
                        key={ri}
                        sx={{ display: 'flex', gap: 1 }}
                    >
                        {row.map((key, ki) => {
                            if (key === '') {
                                return (
                                    <Box
                                        key={ki}
                                        sx={{ width: 64, height: 64 }}
                                    />
                                );
                            }
                            if (key === 'back') {
                                return (
                                    <IconButton
                                        key={ki}
                                        onClick={onBackspace}
                                        disabled={pinInput.length === 0}
                                        sx={theme => ({
                                            width: 64,
                                            height: 64,
                                            color: theme.palette.text.secondary,
                                        })}
                                    >
                                        <Backspace />
                                    </IconButton>
                                );
                            }
                            return (
                                <Button
                                    key={ki}
                                    variant="text"
                                    onClick={() => onDigit(key)}
                                    sx={theme => ({
                                        width: 64,
                                        height: 64,
                                        minWidth: 0,
                                        borderRadius: '50%',
                                        fontSize: '1.5rem',
                                        fontWeight: 500,
                                        color: theme.palette.text.primary,
                                        backgroundColor: theme.palette.action.hover,
                                        '&:hover': {
                                            backgroundColor: theme.palette.action.selected,
                                        },
                                    })}
                                >
                                    {key}
                                </Button>
                            );
                        })}
                    </Box>
                ))}
            </Box>

            <Button
                variant="text"
                onClick={onClose}
                sx={{ mt: 2, alignSelf: 'center', textTransform: 'none' }}
            >
                {I18n.t('wm_Cancel')}
            </Button>
        </Dialog>
    );
}

export interface ConfirmDialogProps {
    open: boolean;
    mode: 'dialog' | 'pin';
    pin?: string;
    text?: string;
    onSuccess: () => void;
    onClose: () => void;
}

/**
 * Confirmation dialog — either a simple OK/Cancel or with PIN input.
 * Can be used standalone in any widget.
 */
export function ConfirmDialog(props: ConfirmDialogProps): React.JSX.Element | null {
    const { open, mode, pin = '', text, onSuccess, onClose } = props;
    const [pinInput, setPinInput] = React.useState('');
    const [pinError, setPinError] = React.useState(false);

    React.useEffect(() => {
        if (open) {
            setPinInput('');
            setPinError(false);
        }
    }, [open]);

    if (!open) {
        return null;
    }

    const title = text || I18n.t(mode === 'pin' ? 'wm_Enter PIN' : 'wm_Are you sure');

    const handleConfirm = (): void => {
        if (mode === 'pin') {
            if (pinInput === pin) {
                setPinInput('');
                setPinError(false);
                onSuccess();
            } else {
                setPinError(true);
            }
        } else {
            onSuccess();
        }
    };

    return (
        <Dialog
            open
            onClose={onClose}
            maxWidth="xs"
            onClick={(e: React.MouseEvent) => e.stopPropagation()}
        >
            <DialogTitle>{title}</DialogTitle>
            {mode === 'pin' ? (
                <DialogContent>
                    <TextField
                        autoFocus
                        type="password"
                        inputMode="numeric"
                        value={pinInput}
                        onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
                            setPinInput(e.target.value);
                            setPinError(false);
                        }}
                        onKeyDown={(e: React.KeyboardEvent) => {
                            if (e.key === 'Enter') {
                                handleConfirm();
                            }
                        }}
                        error={pinError}
                        helperText={pinError ? I18n.t('wm_Wrong PIN') : undefined}
                        fullWidth
                        size="small"
                        sx={{ mt: 1 }}
                    />
                </DialogContent>
            ) : null}
            <DialogActions>
                <Button
                    variant="contained"
                    onClick={handleConfirm}
                    disabled={mode === 'pin' && !pinInput}
                >
                    {I18n.t('wm_OK')}
                </Button>
                <Button onClick={onClose}>{I18n.t('wm_Cancel')}</Button>
            </DialogActions>
        </Dialog>
    );
}
