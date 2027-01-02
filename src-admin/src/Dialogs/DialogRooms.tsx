import React, { memo, useCallback, useEffect, useMemo, useState } from 'react';

import {
    Alert,
    Button,
    Checkbox,
    Chip,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    LinearProgress,
    List,
    ListItem,
    ListItemButton,
    ListItemIcon,
    ListItemText,
    ListSubheader,
    Menu,
    MenuItem,
    Typography,
} from '@mui/material';
import { Check as IconCheck, Close as IconClose, ExpandMore as IconMore } from '@mui/icons-material';
import { getClassicIconTemplates, I18n, Icon, type Connection } from '@iobroker/gui-components';

import TypeIcon from '../Components/TypeIcon';
import {
    getRooms,
    saveRooms,
    suggestRooms,
    type DeviceWithoutRoom,
    type Room,
    type RoomSearchResult,
    type SavedRooms,
} from '../Components/helpers/roomSuggestions';
import { requestRooms } from './roomRequest';

const styles: Record<string, React.CSSProperties> = {
    icon: { width: 24, height: 24 },
    header: { background: 'none', lineHeight: '32px' },
    /** Narrow, as the name and the button for the room need the place */
    iconCell: { minWidth: 36 },
    id: { fontFamily: 'monospace', fontSize: 12, wordBreak: 'break-all' },
    item: { paddingRight: 190 },
    room: { maxWidth: 170, textTransform: 'none' },
    roomName: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
    chip: { marginLeft: 8, cursor: 'inherit' },
};

interface DialogRoomsProps {
    socket: Connection;
    /** Instance of this adapter, e.g. `devices.0` */
    instance: string;
    /** The devices, if they are known already */
    result?: RoomSearchResult;
    /** Called with what was saved and the number of devices, or with nothing if nothing was changed */
    onClose: (saved?: SavedRooms, count?: number) => void;
}

interface RowProps {
    device: DeviceWithoutRoom;
    room: Room | undefined;
    checked: boolean;
    onToggle: (id: string) => void;
    onChoose: (id: string, anchor: HTMLElement) => void;
}

/** There may be hundreds of them, and only the clicked one is to be drawn again */
const Row = memo(function Row({ device, room, checked, onToggle, onChoose }: RowProps): React.JSX.Element {
    return (
        <ListItem
            disablePadding
            secondaryAction={
                <Button
                    size="small"
                    color={room ? 'primary' : 'inherit'}
                    style={styles.room}
                    startIcon={
                        room?.icon ? (
                            <Icon
                                src={room.icon}
                                style={{ width: 18, height: 18 }}
                            />
                        ) : undefined
                    }
                    endIcon={<IconMore />}
                    onClick={e => onChoose(device.id, e.currentTarget)}
                >
                    <span style={styles.roomName}>{room?.name || I18n.t('rooms_choose')}</span>
                </Button>
            }
        >
            <ListItemButton
                dense
                role="checkbox"
                aria-checked={checked}
                disabled={!room}
                style={styles.item}
                onClick={() => onToggle(device.id)}
            >
                <ListItemIcon style={styles.iconCell}>
                    <Checkbox
                        edge="start"
                        size="small"
                        disableRipple
                        tabIndex={-1}
                        checked={checked}
                        aria-hidden
                        style={{ pointerEvents: 'none', padding: 4 }}
                    />
                </ListItemIcon>
                <ListItemIcon style={styles.iconCell}>
                    <TypeIcon
                        style={styles.icon}
                        type={device.type as React.ComponentProps<typeof TypeIcon>['type']}
                    />
                </ListItemIcon>
                <ListItemText
                    primary={
                        <>
                            {device.name}
                            {room?.template ? (
                                <Chip
                                    size="small"
                                    color="primary"
                                    variant="outlined"
                                    label={I18n.t('rooms_new')}
                                    style={styles.chip}
                                />
                            ) : null}
                        </>
                    }
                    secondary={device.id}
                    slotProps={{ secondary: { style: styles.id } }}
                />
            </ListItemButton>
        </ListItem>
    );
});

/** Puts devices without a room into one. The rooms are suggested by the names, nothing is changed before "Apply" */
export default function DialogRooms({ socket, instance, result, onClose }: DialogRoomsProps): React.JSX.Element {
    const [devices, setDevices] = useState<DeviceWithoutRoom[] | null>(null);
    const [rooms, setRooms] = useState<Room[]>([]);
    /** ID of the device -> ID of the room */
    const [chosen, setChosen] = useState<Record<string, string>>({});
    const [checked, setChecked] = useState<Record<string, boolean>>({});
    /** With a suggestion first. The order stays when the user chooses a room, or the line would jump away */
    const [suggested, setSuggested] = useState<ReadonlySet<string>>(new Set());
    const [menu, setMenu] = useState<{ id: string; anchor: HTMLElement } | null>(null);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        let closed = false;
        const load = async (): Promise<void> => {
            try {
                const [found, enums] = await Promise.all([
                    result || requestRooms(socket, instance),
                    socket.getEnums('rooms'),
                ]);
                if (closed) {
                    return;
                }
                const allRooms = getRooms(Object.values(enums), getClassicIconTemplates('rooms'), I18n.getLanguage());
                const suggestions = suggestRooms(found.devices, allRooms);
                setRooms(allRooms);
                setChosen(suggestions);
                setChecked(Object.fromEntries(Object.keys(suggestions).map(id => [id, true])));
                setSuggested(new Set(Object.keys(suggestions)));
                setDevices(
                    [...found.devices].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })),
                );
            } catch (e: unknown) {
                if (!closed) {
                    setDevices([]);
                    setError((e as Error)?.message || String(e));
                }
            }
        };
        void load();
        return () => {
            closed = true;
        };
    }, [socket, instance, result]);

    const onToggle = useCallback((id: string) => setChecked(prev => ({ ...prev, [id]: !prev[id] })), []);
    const onChoose = useCallback((id: string, anchor: HTMLElement) => setMenu({ id, anchor }), []);

    const roomsById = useMemo(() => new Map(rooms.map(room => [room.id, room])), [rooms]);
    const wanted = Object.fromEntries(Object.entries(chosen).filter(([id]) => checked[id]));
    const count = Object.keys(wanted).length;

    const save = async (): Promise<void> => {
        setSaving(true);
        setError('');
        try {
            onClose(await saveRooms(socket, wanted, rooms), count);
        } catch (e: unknown) {
            setError(I18n.t('Cannot save: %s', (e as Error)?.message || String(e)));
            setSaving(false);
        }
    };

    const renderGroup = (title: string, items: DeviceWithoutRoom[]): React.JSX.Element | null =>
        items.length ? (
            <List
                disablePadding
                subheader={
                    <ListSubheader
                        disableGutters
                        disableSticky
                        style={styles.header}
                    >
                        {`${title} (${items.length})`}
                    </ListSubheader>
                }
            >
                {items.map(device => (
                    <Row
                        key={device.id}
                        device={device}
                        room={roomsById.get(chosen[device.id])}
                        checked={!!checked[device.id]}
                        onToggle={onToggle}
                        onChoose={onChoose}
                    />
                ))}
            </List>
        ) : null;

    const renderRoom = (room: Room): React.JSX.Element => (
        <MenuItem
            key={room.id}
            dense
            selected={!!menu && chosen[menu.id] === room.id}
            onClick={() => {
                if (menu) {
                    setChosen(prev => ({ ...prev, [menu.id]: room.id }));
                    setChecked(prev => ({ ...prev, [menu.id]: true }));
                }
                setMenu(null);
            }}
        >
            <ListItemIcon>
                {room.icon ? (
                    <Icon
                        src={room.icon}
                        style={styles.icon}
                    />
                ) : null}
            </ListItemIcon>
            {room.name}
        </MenuItem>
    );

    const existing = rooms.filter(room => !room.template);
    const created = rooms.filter(room => room.template);

    return (
        <Dialog
            open
            fullWidth
            maxWidth="sm"
            onClose={() => !saving && onClose()}
        >
            <DialogTitle>
                {I18n.t('rooms_title')}
                <Typography
                    variant="body2"
                    color="text.secondary"
                >
                    {I18n.t('rooms_help')}
                </Typography>
            </DialogTitle>
            <DialogContent dividers>
                {error ? <Alert severity="error">{error}</Alert> : null}
                {devices ? null : (
                    <>
                        <Typography>{I18n.t('rooms_searching')}</Typography>
                        <LinearProgress sx={{ mt: 1 }} />
                    </>
                )}
                {devices && !devices.length && !error ? <Alert severity="success">{I18n.t('rooms_none')}</Alert> : null}
                {devices ? (
                    <>
                        {renderGroup(
                            I18n.t('rooms_suggested'),
                            devices.filter(({ id }) => suggested.has(id)),
                        )}
                        {renderGroup(
                            I18n.t('rooms_unknown'),
                            devices.filter(({ id }) => !suggested.has(id)),
                        )}
                    </>
                ) : null}
                {menu ? (
                    <Menu
                        open
                        anchorEl={menu.anchor}
                        onClose={() => setMenu(null)}
                        slotProps={{ paper: { style: { maxHeight: 400 } } }}
                    >
                        {existing.map(renderRoom)}
                        {created.length ? <ListSubheader disableSticky>{I18n.t('rooms_create')}</ListSubheader> : null}
                        {created.map(renderRoom)}
                    </Menu>
                ) : null}
            </DialogContent>
            <DialogActions>
                <Button
                    variant="contained"
                    color="primary"
                    disabled={!count || saving}
                    startIcon={<IconCheck />}
                    onClick={() => void save()}
                >
                    {count ? `${I18n.t('Apply')} (${count})` : I18n.t('Apply')}
                </Button>
                <Button
                    variant="contained"
                    color="grey"
                    disabled={saving}
                    startIcon={<IconClose />}
                    onClick={() => onClose()}
                >
                    {I18n.t(devices && !devices.length ? 'Close' : 'Cancel')}
                </Button>
            </DialogActions>
        </Dialog>
    );
}
