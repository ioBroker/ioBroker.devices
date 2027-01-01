import React, { useEffect, useMemo, useState } from 'react';
import {
    Alert,
    Box,
    Button,
    Checkbox,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    LinearProgress,
    List,
    ListItemButton,
    ListItemIcon,
    ListItemText,
    ListSubheader,
    TextField,
    Typography,
} from '@mui/material';
import { Close, Save } from '@mui/icons-material';
import { I18n } from '@iobroker/gui-components';

import {
    buildScene,
    getSceneEntries,
    getSceneId,
    getShownEntries,
    isInSceneByDefault,
    type SceneEntry,
    type SceneDevice,
} from './roomScene';
import type StateContext from './StateContext';
import { valuesToHex } from './Widgets/colorUtils';

/** The first version of the adapter "scenes" with a tile for this app */
const MIN_SCENES_VERSION = '5.0.0';

/** What `true` and `false` mean, as the tiles of these devices show it */
const SWITCH_TEXTS: Record<string, [string, string]> = {
    lock: ['wm_Locked', 'wm_Unlocked'],
    gate: ['wm_Open', 'wm_Closed'],
};

interface SceneDialogProps {
    /** Name of the room, empty for the whole home */
    roomName: string;
    devices: SceneDevice[];
    /** Whether the adapter "scenes" is there */
    available: boolean;
    stateContext: StateContext;
    onClose: () => void;
    /** Called after the scene was written */
    onSaved: (sceneId: string, name: string) => void;
}

/** Save the current state of the devices of a room as a scene */
export default function SceneDialog(props: SceneDialogProps): React.JSX.Element {
    const { devices, available, stateContext } = props;
    const [name, setName] = useState('');
    const [entries, setEntries] = useState<Record<string, SceneEntry[]> | null>(null);
    const [checked, setChecked] = useState<ReadonlySet<string>>(new Set());
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    /** The ID that was found to be in use: a second click overwrites it */
    const [existingId, setExistingId] = useState('');

    // The state at the moment the dialog was opened. A lamp that goes off meanwhile does not change the scene.
    useEffect(() => {
        if (!available) {
            return undefined;
        }
        let cancelled = false;
        const ids = [...new Set(devices.flatMap(device => device.states.map(state => state.id)).filter(Boolean))];
        (ids.length ? stateContext.getSocket().getStates(ids) : Promise.resolve({}))
            .then(values => {
                if (!cancelled) {
                    const read = Object.fromEntries(
                        devices.map(device => [device.id, getSceneEntries(device.type, device.states, values)]),
                    );
                    setEntries(read);
                    setChecked(
                        new Set(devices.filter(d => read[d.id].length && isInSceneByDefault(d.type)).map(d => d.id)),
                    );
                }
            })
            .catch((e: unknown) => !cancelled && setError(String(e)));
        return () => {
            cancelled = true;
        };
        // Only once: the list of devices is a new one with every change of the page behind
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const rooms = useMemo(() => {
        const result = new Map<string, SceneDevice[]>();
        devices.forEach(device => result.set(device.room, [...(result.get(device.room) || []), device]));
        return [...result];
    }, [devices]);

    const possible = devices.filter(device => entries?.[device.id]?.length);
    const sceneId = getSceneId(props.roomName, name);
    const overwrite = !!sceneId && existingId === sceneId;
    const canSave = !!sceneId && !saving && possible.some(device => checked.has(device.id));

    const describe = (device: SceneDevice): string => {
        const shown = getShownEntries(entries?.[device.id] || []);
        return shown.length
            ? shown
                  .map(({ value, unit }) => {
                      if (typeof value === 'boolean') {
                          const [on, off] = SWITCH_TEXTS[device.type] || ['wm_On', 'wm_Off'];
                          return I18n.t(value ? on : off);
                      }
                      if (typeof value === 'number') {
                          const text = String(Math.round(value * 10) / 10);
                          return `${stateContext.isFloatComma ? text.replace('.', ',') : text}${unit ? ` ${unit}` : ''}`;
                      }
                      return value;
                  })
                  .join(', ')
            : I18n.t('wm_scene_no_value');
    };

    /** The color of a lamp says more as a dot than as a number */
    const renderColor = (device: SceneDevice): React.JSX.Element | null => {
        const states = entries?.[device.id] || [];
        const color = valuesToHex(Object.fromEntries(states.map(entry => [entry.name, entry.value])));
        return color ? (
            <Box
                component="span"
                role="img"
                aria-label={`${I18n.t('wm_Color')} ${color}`}
                sx={{
                    display: 'inline-block',
                    width: 12,
                    height: 12,
                    mr: 0.75,
                    verticalAlign: '-1px',
                    borderRadius: '50%',
                    border: '1px solid',
                    borderColor: 'divider',
                    backgroundColor: color,
                }}
            />
        ) : null;
    };

    const toggle = (ids: string[], on: boolean): void => {
        const next = new Set(checked);
        ids.forEach(id => (on ? next.add(id) : next.delete(id)));
        setChecked(next);
    };

    const save = async (): Promise<void> => {
        setSaving(true);
        setError('');
        try {
            const socket = stateContext.getSocket();
            const existing = (await socket.getObject(sceneId)) as ioBroker.StateObject | null | undefined;
            if (existing && !overwrite) {
                setExistingId(sceneId);
                setSaving(false);
                return;
            }
            const members = possible.filter(({ id }) => checked.has(id)).flatMap(({ id }) => entries![id]);
            const scene = buildScene(
                sceneId,
                name.trim(),
                members,
                existing as unknown as Parameters<typeof buildScene>[3],
            );
            await socket.setObject(sceneId, scene as unknown as ioBroker.SettableObject);
            props.onSaved(sceneId, name.trim());
        } catch (e) {
            setError(I18n.t('wm_scene_error', String(e)));
            setSaving(false);
        }
    };

    const renderDevice = (device: SceneDevice): React.JSX.Element => {
        const disabled = !entries?.[device.id]?.length;
        return (
            <ListItemButton
                key={device.id}
                dense
                disabled={disabled}
                role="checkbox"
                aria-checked={checked.has(device.id)}
                onClick={() => toggle([device.id], !checked.has(device.id))}
            >
                <ListItemIcon sx={{ minWidth: 36 }}>
                    <Checkbox
                        edge="start"
                        size="small"
                        checked={checked.has(device.id)}
                        tabIndex={-1}
                        disableRipple
                        slotProps={{ input: { 'aria-hidden': true } }}
                    />
                </ListItemIcon>
                <ListItemText
                    primary={device.name}
                    secondary={
                        <>
                            {renderColor(device)}
                            {describe(device)}
                        </>
                    }
                    slotProps={{ primary: { noWrap: true }, secondary: { noWrap: true } }}
                />
            </ListItemButton>
        );
    };

    let content: React.JSX.Element;
    if (!available) {
        content = <Alert severity="info">{I18n.t('wm_scene_no_adapter', MIN_SCENES_VERSION)}</Alert>;
    } else if (!entries) {
        content = error ? <Alert severity="error">{error}</Alert> : <LinearProgress />;
    } else if (!possible.length) {
        content = <Alert severity="info">{I18n.t('wm_scene_empty')}</Alert>;
    } else {
        const count = possible.filter(device => checked.has(device.id)).length;
        content = (
            <>
                <Typography
                    variant="body2"
                    color="text.secondary"
                >
                    {I18n.t('wm_scene_hint')}
                </Typography>
                <TextField
                    autoFocus
                    fullWidth
                    margin="normal"
                    label={I18n.t('wm_scene_name')}
                    value={name}
                    onChange={e => setName(e.target.value)}
                    onKeyDown={e => {
                        if (e.key === 'Enter' && canSave) {
                            void save();
                        }
                    }}
                />
                {overwrite ? <Alert severity="warning">{I18n.t('wm_scene_exists')}</Alert> : null}
                {error ? <Alert severity="error">{error}</Alert> : null}
                <List disablePadding>
                    <ListItemButton
                        dense
                        divider
                        role="checkbox"
                        aria-checked={count === possible.length ? true : count ? 'mixed' : false}
                        onClick={() =>
                            toggle(
                                possible.map(device => device.id),
                                count < possible.length,
                            )
                        }
                    >
                        <ListItemIcon sx={{ minWidth: 36 }}>
                            <Checkbox
                                edge="start"
                                size="small"
                                checked={count === possible.length}
                                indeterminate={!!count && count < possible.length}
                                tabIndex={-1}
                                disableRipple
                                slotProps={{ input: { 'aria-hidden': true } }}
                            />
                        </ListItemIcon>
                        <ListItemText primary={I18n.t('wm_scene_devices', count, possible.length)} />
                    </ListItemButton>
                    {rooms.map(([room, roomDevices]) => (
                        <React.Fragment key={room}>
                            {rooms.length > 1 ? (
                                <ListSubheader
                                    disableSticky
                                    disableGutters
                                    sx={{ background: 'none', lineHeight: '36px' }}
                                >
                                    {room}
                                </ListSubheader>
                            ) : null}
                            {roomDevices.map(renderDevice)}
                        </React.Fragment>
                    ))}
                </List>
            </>
        );
    }

    return (
        <Dialog
            open
            fullWidth
            maxWidth="xs"
            onClose={props.onClose}
        >
            <DialogTitle>{I18n.t('wm_scene_save')}</DialogTitle>
            <DialogContent>{content}</DialogContent>
            <DialogActions>
                {available && possible.length ? (
                    <Button
                        variant="contained"
                        color={overwrite ? 'warning' : 'primary'}
                        disabled={!canSave}
                        startIcon={<Save />}
                        onClick={() => void save()}
                    >
                        {I18n.t(overwrite ? 'wm_scene_overwrite' : 'wm_Save')}
                    </Button>
                ) : null}
                <Button
                    color="grey"
                    startIcon={<Close />}
                    onClick={props.onClose}
                >
                    {I18n.t(available && possible.length ? 'wm_Cancel' : 'wm_Close')}
                </Button>
            </DialogActions>
        </Dialog>
    );
}
