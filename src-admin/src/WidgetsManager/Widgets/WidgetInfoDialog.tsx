import React from 'react';
import { Box, Dialog, DialogContent, DialogTitle, IconButton, TextField, Typography } from '@mui/material';
import { Close } from '@mui/icons-material';
import { alpha } from '@mui/material/styles';
import { I18n } from '@iobroker/gui-components';
import { formatExtraInfoValue } from './indicatorValues';
import type { ExtraInfoEntry } from './widgetTypes';

/**
 * Field for the seconds after which the device switches itself off. It is written when the field is
 * left, see `commitOnTime` of the widget.
 *
 * @param props Properties
 * @param props.value What the field shows
 * @param props.disabled The user may not change it
 * @param props.onChange Called with every key
 * @param props.onCommit Called when the user is done
 */
export function OnTimeRow(props: {
    value: string | number;
    disabled: boolean;
    onChange: (value: string) => void;
    onCommit: () => void;
}): React.JSX.Element {
    return (
        <Box
            sx={theme => ({
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                py: 0.75,
                px: 1,
                mx: -1,
                borderBottom: '1px solid',
                borderColor: theme.palette.divider,
            })}
        >
            <Typography variant="body2">{I18n.t('wm_Switch off after')}</Typography>
            <TextField
                variant="standard"
                type="number"
                size="small"
                disabled={props.disabled}
                value={props.value}
                onChange={e => props.onChange(e.target.value)}
                onBlur={() => props.onCommit()}
                onKeyDown={e => {
                    if (e.key === 'Enter') {
                        props.onCommit();
                    }
                }}
                slotProps={{ htmlInput: { min: 0, style: { textAlign: 'right', width: 80 } } }}
                helperText={I18n.t('wm_seconds, 0 = off')}
            />
        </Box>
    );
}

/**
 * The "i" dialog of a device: its further values, each with its chart, and its indicators in words
 *
 * @param props Properties
 * @param props.title Name of the device
 * @param props.extraInfo Further values
 * @param props.isFloatComma Decimal separator is a comma
 * @param props.onOpenChart Show the chart of a value
 * @param props.onClose Close the dialog
 * @param props.children The indicators and the field for switching off
 */
export function WidgetInfoDialog(props: {
    title: string;
    extraInfo: ExtraInfoEntry[];
    isFloatComma: boolean;
    onOpenChart: (entry: ExtraInfoEntry) => void;
    onClose: () => void;
    children: React.ReactNode;
}): React.JSX.Element {
    return (
        <Dialog
            open
            onClose={() => props.onClose()}
            maxWidth="xs"
            fullWidth
        >
            <DialogTitle sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', pr: 1 }}>
                {props.title}
                <IconButton
                    size="small"
                    onClick={() => props.onClose()}
                >
                    <Close />
                </IconButton>
            </DialogTitle>
            <DialogContent>
                {props.extraInfo.map(entry => {
                    const hasHistory = !!entry.historyId;
                    return (
                        <Box
                            key={entry.id}
                            data-state-id={entry.id}
                            onClick={hasHistory ? () => props.onOpenChart(entry) : undefined}
                            sx={theme => ({
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                py: 0.75,
                                px: 1,
                                mx: -1,
                                borderBottom: '1px solid',
                                borderColor: 'divider',
                                ...(hasHistory
                                    ? {
                                          cursor: 'pointer',
                                          borderRadius: '8px',
                                          transition: 'background-color 0.15s',
                                          '&:hover': {
                                              backgroundColor: alpha(theme.palette.primary.main, 0.08),
                                          },
                                      }
                                    : {}),
                            })}
                        >
                            <Box>
                                <Typography
                                    variant="body2"
                                    sx={theme => ({
                                        color: hasHistory ? theme.palette.primary.main : 'text.secondary',
                                        fontWeight: hasHistory ? 600 : 400,
                                    })}
                                >
                                    {entry.label}
                                    {hasHistory ? ' ›' : ''}
                                </Typography>
                                <Typography
                                    variant="caption"
                                    sx={{
                                        color: 'text.disabled',
                                        fontSize: '0.6rem',
                                        lineHeight: 1,
                                        display: 'block',
                                    }}
                                >
                                    {entry.id}
                                </Typography>
                            </Box>
                            <Typography
                                variant="body2"
                                sx={{ fontWeight: 600 }}
                            >
                                {formatExtraInfoValue(entry, props.isFloatComma)}
                            </Typography>
                        </Box>
                    );
                })}
                {props.children}
            </DialogContent>
        </Dialog>
    );
}
