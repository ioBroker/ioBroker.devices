import React, { useMemo, useState } from 'react';

import {
    Alert,
    Button,
    Checkbox,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    List,
    ListItemButton,
    ListItemIcon,
    ListItemText,
    Typography,
} from '@mui/material';

import { I18n, Icon, Utils } from '@iobroker/gui-components';

import { getGroupsAfter, type SelectedDevice } from '../Components/helpers/listSelection';

const styles: Record<string, React.CSSProperties> = {
    enumIcon: {
        width: 24,
        height: 24,
    },
    names: {
        display: '-webkit-box',
        WebkitBoxOrient: 'vertical',
        WebkitLineClamp: 2,
        overflow: 'hidden',
    },
};

interface DialogSelectionEnumsProps {
    title: string;
    objects: Record<string, ioBroker.Object>;
    /** The rooms or the functions */
    enumIDs: string[];
    /** The chosen devices with their rooms or functions */
    devices: SelectedDevice[];
    /** Whether a device is in the list only because of a room or function, and would vanish if these were its last */
    needsGroup: (deviceId: string) => boolean;
    /** Called with what was changed, or with `null` if nothing is to be done */
    onClose: (wanted: Record<string, boolean> | null) => void;
}

/** The rooms or functions of several devices at once: only what is clicked is changed */
export default function DialogSelectionEnums(props: DialogSelectionEnumsProps): React.JSX.Element {
    const { devices, enumIDs, objects, needsGroup } = props;
    const [wanted, setWanted] = useState<Record<string, boolean>>({});

    const enums = useMemo(
        () =>
            enumIDs
                .map(id => ({
                    id,
                    name: Utils.getObjectName(objects, id, I18n.getLanguage()),
                    icon: Utils.getObjectIcon(id, objects[id]),
                    count: devices.filter(({ groups }) => groups.includes(id)).length,
                }))
                .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })),
        [enumIDs, objects, devices],
    );

    // Without a room before, it is in the list for another reason, e.g. the room of its channel
    const vanishing = devices.filter(
        device => device.groups.length && !getGroupsAfter(device, wanted).length && needsGroup(device.id),
    );

    const toggle = (id: string, count: number): void => {
        const before = !count ? false : count === devices.length ? true : undefined;
        // If only some of the devices are in it: all, none, and back to some
        const next = wanted[id] === undefined ? !before : wanted[id] && before === undefined ? false : undefined;
        const { [id]: _old, ...rest } = wanted;
        setWanted(next === undefined ? rest : { ...rest, [id]: next });
    };

    return (
        <Dialog
            open
            fullWidth
            maxWidth="xs"
            onClose={() => props.onClose(null)}
        >
            <DialogTitle>
                {props.title}
                <Typography
                    variant="body2"
                    color="text.secondary"
                    style={styles.names}
                >
                    {`${I18n.t('select_count', devices.length)} (${devices.map(({ name }) => name).join(', ')})`}
                </Typography>
            </DialogTitle>
            <DialogContent dividers>
                <List disablePadding>
                    {enums.map(({ id, name, icon, count }) => {
                        const checked = wanted[id] ?? count === devices.length;
                        const some = wanted[id] === undefined && !!count && count < devices.length;
                        return (
                            <ListItemButton
                                key={id}
                                dense
                                role="checkbox"
                                aria-checked={some ? 'mixed' : checked}
                                onClick={() => toggle(id, count)}
                            >
                                <ListItemIcon>
                                    {icon ? (
                                        <Icon
                                            style={styles.enumIcon}
                                            src={icon}
                                            alt={id}
                                        />
                                    ) : (
                                        <div style={styles.enumIcon} />
                                    )}
                                </ListItemIcon>
                                <ListItemText
                                    primary={name}
                                    secondary={some ? I18n.t('select_some', count, devices.length) : null}
                                />
                                <Checkbox
                                    edge="end"
                                    disableRipple
                                    tabIndex={-1}
                                    checked={checked && !some}
                                    indeterminate={some}
                                    aria-hidden
                                    style={{ pointerEvents: 'none' }}
                                />
                            </ListItemButton>
                        );
                    })}
                </List>
            </DialogContent>
            {vanishing.length ? (
                <Alert severity="warning">
                    {I18n.t('select_vanish', vanishing.map(({ name }) => name).join(', '))}
                </Alert>
            ) : null}
            <DialogActions>
                <Button
                    variant="contained"
                    color="primary"
                    disabled={!Object.keys(wanted).length}
                    onClick={() => props.onClose(wanted)}
                >
                    {I18n.t('Apply')}
                </Button>
                <Button
                    variant="contained"
                    color="grey"
                    onClick={() => props.onClose(null)}
                >
                    {I18n.t('Cancel')}
                </Button>
            </DialogActions>
        </Dialog>
    );
}
