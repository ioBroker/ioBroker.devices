import React, { useState } from 'react';
import {
    Button,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    FormControlLabel,
    FormHelperText,
    MenuItem,
    Switch,
    TextField,
    Typography,
} from '@mui/material';
import { Close, Save } from '@mui/icons-material';
import { I18n } from '@iobroker/gui-components';

import { WALL_TABLET_MINUTES, type Screensaver, type WallTabletSettings } from './wallTabletSettings';

interface WallTabletDialogProps {
    settings: WallTabletSettings;
    onClose: () => void;
    onSave: (settings: WallTabletSettings) => void;
}

/** Make this device a tablet on the wall */
export default function WallTabletDialog(props: WallTabletDialogProps): React.JSX.Element {
    const [local, setLocal] = useState(props.settings);
    const change = (part: Partial<WallTabletSettings>): void => setLocal({ ...local, ...part });
    const changed = JSON.stringify(local) !== JSON.stringify(props.settings);

    const renderMinutes = (
        label: string,
        value: number,
        onChange: (minutes: number) => void,
        never?: boolean,
    ): React.JSX.Element => {
        // A time that was set in another way stays selectable
        const minutes = [...new Set([...WALL_TABLET_MINUTES, ...(value ? [value] : [])])].sort((a, b) => a - b);
        return (
            <TextField
                select
                fullWidth
                margin="dense"
                variant="standard"
                label={I18n.t(label)}
                disabled={!local.enabled}
                value={value}
                onChange={e => onChange(Number(e.target.value))}
            >
                {never ? <MenuItem value={0}>{I18n.t('wm_tablet_never')}</MenuItem> : null}
                {minutes.map(minute => (
                    <MenuItem
                        key={minute}
                        value={minute}
                    >
                        {I18n.t('wm_tablet_after', minute)}
                    </MenuItem>
                ))}
            </TextField>
        );
    };

    return (
        <Dialog
            open
            fullWidth
            maxWidth="xs"
            onClose={props.onClose}
        >
            <DialogTitle>{I18n.t('wm_tablet_title')}</DialogTitle>
            <DialogContent>
                <Typography
                    variant="body2"
                    color="text.secondary"
                    sx={{ mb: 1 }}
                >
                    {I18n.t('wm_tablet_hint')}
                </Typography>
                <FormControlLabel
                    sx={{ display: 'flex' }}
                    control={
                        <Switch
                            checked={local.enabled}
                            onChange={e => change({ enabled: e.target.checked })}
                        />
                    }
                    label={I18n.t('wm_tablet_enabled')}
                />
                <FormControlLabel
                    sx={{ display: 'flex' }}
                    disabled={!local.enabled}
                    control={
                        <Switch
                            checked={local.keepAwake}
                            onChange={e => change({ keepAwake: e.target.checked })}
                        />
                    }
                    label={I18n.t('wm_tablet_awake')}
                />
                {local.enabled && local.keepAwake && !('wakeLock' in navigator) ? (
                    <FormHelperText sx={{ mt: 0, mb: 1 }}>{I18n.t('wm_tablet_awake_http')}</FormHelperText>
                ) : null}
                {renderMinutes('wm_tablet_home', local.homeAfter, homeAfter => change({ homeAfter }), true)}
                <TextField
                    select
                    fullWidth
                    margin="dense"
                    variant="standard"
                    label={I18n.t('wm_tablet_saver')}
                    disabled={!local.enabled}
                    value={local.screensaver}
                    onChange={e => change({ screensaver: e.target.value as Screensaver })}
                >
                    <MenuItem value="off">{I18n.t('wm_Off')}</MenuItem>
                    <MenuItem value="clock">{I18n.t('wm_Clock')}</MenuItem>
                    <MenuItem value="black">{I18n.t('wm_tablet_black')}</MenuItem>
                </TextField>
                {local.screensaver !== 'off'
                    ? renderMinutes('wm_tablet_saver_start', local.screensaverAfter, screensaverAfter =>
                          change({ screensaverAfter }),
                      )
                    : null}
            </DialogContent>
            <DialogActions>
                <Button
                    variant="contained"
                    disabled={!changed}
                    startIcon={<Save />}
                    onClick={() => props.onSave(local)}
                >
                    {I18n.t('wm_Save')}
                </Button>
                <Button
                    color="grey"
                    startIcon={<Close />}
                    onClick={props.onClose}
                >
                    {I18n.t('wm_Cancel')}
                </Button>
            </DialogActions>
        </Dialog>
    );
}
