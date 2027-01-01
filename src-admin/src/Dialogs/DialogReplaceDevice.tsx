import React, { useEffect, useMemo, useState } from 'react';

import {
    Alert,
    Autocomplete,
    Button,
    Checkbox,
    Chip,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    FormControl,
    FormControlLabel,
    IconButton,
    InputLabel,
    LinearProgress,
    MenuItem,
    Select,
    TextField,
    Tooltip,
} from '@mui/material';
import {
    AccountTree as IconTree,
    ArrowForward as IconArrow,
    Check as IconCheck,
    Close as IconClose,
} from '@mui/icons-material';
import { DialogSelectID, I18n, Utils, type AdminConnection, type IobTheme } from '@iobroker/gui-components';

import { getPassportName, type PassportList } from '../Components/helpers/passports';
import {
    getCandidates,
    getDeviceOf,
    getOldDevices,
    getOtherUses,
    getSourceRows,
    getStatesOf,
    getWarnings,
    mapSources,
    replaceSources,
    type Candidate,
    type ChangedSource,
    type SourceRow,
} from '../Components/helpers/replaceDevice';
import { requestPassport } from './passportRequest';

const styles: Record<string, React.CSSProperties> = {
    content: { display: 'flex', flexDirection: 'column', gap: 16 },
    line: { display: 'flex', alignItems: 'center', gap: 8 },
    grow: { flexGrow: 1, minWidth: 0 },
    id: { fontFamily: 'monospace', fontSize: 12, opacity: 0.7, wordBreak: 'break-all' },
    row: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
    side: { flex: '1 1 240px', minWidth: 0 },
    chips: { display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 4 },
};

interface DialogReplaceDeviceProps {
    socket: AdminConnection;
    theme: IobTheme;
    /** Instance of this adapter, e.g. `devices.0` */
    instance: string;
    objects: Record<string, ioBroker.Object>;
    /** The states of the alias whose device is to be replaced */
    stateIds: string[];
    /** Called after the aliases were changed; `error` tells what did not work */
    onDone: (name: string, changed: ChangedSource[], error: string) => void;
    onClose: () => void;
}

/** Gives the aliases of a device the datapoints of another one. Nothing is changed before the user confirms it */
export default function DialogReplaceDevice(props: DialogReplaceDeviceProps): React.JSX.Element {
    const { socket, theme, instance, objects, stateIds, onDone, onClose } = props;
    const lang = I18n.getLanguage();
    // The objects are always the same instance, so all this is found out only once for a device
    const [oldDevices] = useState(() => getOldDevices(objects, stateIds));
    const [oldDevice, setOldDevice] = useState(oldDevices[0] || '');
    const [newDevice, setNewDevice] = useState('');
    const [rows, setRows] = useState<SourceRow[]>(() => getSourceRows(objects, oldDevice));
    const candidates = useMemo(
        () => getCandidates(objects, getSourceRows(objects, oldDevice), oldDevice),
        [objects, oldDevice],
    );
    const newStates = useMemo(() => (newDevice ? getStatesOf(objects, newDevice) : []), [objects, newDevice]);
    const otherUses = useMemo(() => getOtherUses(objects, oldDevice, instance), [objects, oldDevice, instance]);
    const [showTree, setShowTree] = useState(false);
    const [busy, setBusy] = useState(false);
    const [passports, setPassports] = useState<PassportList | null>(null);
    const [withPassport, setWithPassport] = useState(true);

    useEffect(() => {
        let closed = false;
        // Without the passports, e.g. because the user is no administrator, only the aliases are changed
        requestPassport<PassportList>(socket, instance, 'list', {})
            .then(list => !closed && setPassports(list))
            .catch((e: unknown) => console.warn(`Cannot read the passports: ${String(e)}`));
        return () => {
            closed = true;
        };
    }, [socket, instance]);

    const getName = (id: string): string => (objects[id] ? Utils.getObjectName(objects, id, lang) : id);
    /** With the device, because all aliases have states with the same names */
    const getAliasName = (id: string): string => {
        const pos = id.lastIndexOf('.');
        return `${getName(id.substring(0, pos))}: ${id.substring(pos + 1)}`;
    };

    // Only a passport of the device itself: one of the alias alone belongs to what the device controls, e.g. to a lamp
    const passport = passports?.passports.find(item => item.links.some(link => link.id === oldDevice));
    const nextPassport =
        newDevice &&
        passports?.passports.find(item =>
            item.links.some(link => newDevice === link.id || newDevice.startsWith(`${link.id}.`)),
        );
    const canMovePassport = !!passport && !nextPassport;

    /** Somebody who picks a datapoint means its device, and with an alias the device behind it */
    const toPhysicalDevice = (id: string): string | undefined => {
        const isState = objects[id]?.type === 'state';
        if (id.startsWith('alias.')) {
            return getOldDevices(objects, isState ? [id] : getStatesOf(objects, id))[0];
        }
        return isState ? getDeviceOf(objects, id) : id;
    };

    const selectOld = (id: string): void => {
        setOldDevice(id);
        setNewDevice('');
        setRows(getSourceRows(objects, id));
    };

    const selectNew = (id: string): void => {
        setNewDevice(id);
        setRows(mapSources(objects, getSourceRows(objects, oldDevice), oldDevice, id));
    };

    const onReplace = async (): Promise<void> => {
        setBusy(true);
        const { changed, failed } = await replaceSources(socket, rows);
        const errors = failed.length ? [I18n.t('Cannot save: %s', failed.join(', '))] : [];
        if (changed.length && canMovePassport && withPassport) {
            try {
                await requestPassport(socket, instance, 'replace', {
                    id: passport.id,
                    objectId: oldDevice,
                    nextId: newDevice,
                });
            } catch (e: unknown) {
                errors.push(`${I18n.t('replace_passportFailed')}: ${(e as Error)?.message || String(e)}`);
            }
        }
        onDone(getName(newDevice), changed, errors.join('\n'));
    };

    const count = rows.filter(row => row.newId).length;

    const renderCandidate = (candidate: Candidate): React.JSX.Element => (
        <div style={styles.grow}>
            <div>{getName(candidate.id)}</div>
            <div style={styles.id}>{candidate.id}</div>
            <div style={styles.chips}>
                <Chip
                    size="small"
                    color={candidate.fits === rows.length ? 'success' : 'default'}
                    label={I18n.t('replace_fits', String(candidate.fits), String(rows.length))}
                />
                {candidate.usedBy.length ? (
                    <Chip
                        size="small"
                        color="warning"
                        label={I18n.t('replace_usedBy', candidate.usedBy.map(getName).join(', '))}
                    />
                ) : null}
            </div>
        </div>
    );

    const renderDevices = (): React.JSX.Element => (
        <>
            <FormControl variant="standard">
                <InputLabel>{I18n.t('replace_old')}</InputLabel>
                <Select
                    value={oldDevice}
                    disabled={busy}
                    onChange={e => selectOld(e.target.value)}
                >
                    {oldDevices.map(id => (
                        <MenuItem
                            key={id}
                            value={id}
                        >
                            {objects[id] ? `${getName(id)} (${id})` : `${id} (${I18n.t('replace_gone')})`}
                        </MenuItem>
                    ))}
                </Select>
            </FormControl>
            <div style={styles.line}>
                <Autocomplete
                    style={styles.grow}
                    disabled={busy}
                    // A device from the object tree may be missing in the list
                    options={
                        !newDevice || candidates.some(({ id }) => id === newDevice)
                            ? candidates
                            : [{ id: newDevice, fits: count, usedBy: [] }, ...candidates]
                    }
                    value={
                        newDevice
                            ? candidates.find(({ id }) => id === newDevice) || {
                                  id: newDevice,
                                  fits: count,
                                  usedBy: [],
                              }
                            : null
                    }
                    isOptionEqualToValue={(a, b) => a.id === b.id}
                    getOptionKey={({ id }) => id}
                    getOptionLabel={({ id }) => (getName(id) === id ? id : `${getName(id)} (${id})`)}
                    onChange={(_e, candidate) => (candidate ? selectNew(candidate.id) : selectOld(oldDevice))}
                    renderOption={({ key, ...optionProps }, candidate) => (
                        <li
                            key={key}
                            {...optionProps}
                        >
                            {renderCandidate(candidate)}
                        </li>
                    )}
                    renderInput={params => (
                        <TextField
                            {...params}
                            variant="standard"
                            label={I18n.t('replace_new')}
                        />
                    )}
                />
                <Tooltip
                    title={I18n.t('replace_tree')}
                    slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                >
                    <span>
                        <IconButton
                            disabled={busy}
                            aria-label={I18n.t('replace_tree')}
                            onClick={() => setShowTree(true)}
                        >
                            <IconTree />
                        </IconButton>
                    </span>
                </Tooltip>
            </div>
        </>
    );

    const renderRow = (row: SourceRow, index: number): React.JSX.Element => (
        <div
            key={row.oldId}
            style={styles.row}
        >
            <div style={styles.side}>
                {row.uses.map(({ id }) => (
                    <div key={id}>{getAliasName(id)}</div>
                ))}
                <div style={styles.id}>{row.oldId}</div>
            </div>
            <IconArrow
                fontSize="small"
                style={{ opacity: row.newId ? 1 : 0.3 }}
            />
            <div style={styles.side}>
                <Select
                    variant="standard"
                    fullWidth
                    displayEmpty
                    disabled={busy}
                    value={row.newId}
                    inputProps={{ 'aria-label': row.oldId }}
                    renderValue={id => (id ? id.substring(newDevice.length + 1) : I18n.t('replace_keep'))}
                    onChange={e =>
                        setRows(
                            rows.map((item, i) =>
                                i === index ? { ...item, newId: e.target.value, guess: false } : item,
                            ),
                        )
                    }
                >
                    <MenuItem value="">{I18n.t('replace_keep')}</MenuItem>
                    {newStates.map(id => (
                        <MenuItem
                            key={id}
                            value={id}
                        >
                            <div>
                                <div>{id.substring(newDevice.length + 1)}</div>
                                <div style={styles.id}>
                                    {[getName(id), objects[id].common.role, objects[id].common.unit]
                                        .filter(Boolean)
                                        .join(' · ')}
                                </div>
                            </div>
                        </MenuItem>
                    ))}
                </Select>
                <div style={styles.chips}>
                    {row.guess ? (
                        <Chip
                            size="small"
                            color="info"
                            label={I18n.t('replace_guess')}
                        />
                    ) : null}
                    {getWarnings(objects, row).map(warning => (
                        <Chip
                            key={warning}
                            size="small"
                            color="warning"
                            label={I18n.t(`replace_warn_${warning}`)}
                        />
                    ))}
                </div>
            </div>
        </div>
    );

    return (
        <Dialog
            open
            fullWidth
            maxWidth="md"
            onClose={() => !busy && onClose()}
        >
            <DialogTitle>{I18n.t('replace_title')}</DialogTitle>
            {busy ? <LinearProgress /> : null}
            <DialogContent
                dividers
                style={styles.content}
            >
                {oldDevice ? (
                    <>
                        <Alert severity="info">{I18n.t('replace_help')}</Alert>
                        {renderDevices()}
                        {newDevice ? rows.map(renderRow) : null}
                        {newDevice && canMovePassport ? (
                            <FormControlLabel
                                disabled={busy}
                                control={
                                    <Checkbox
                                        checked={withPassport}
                                        onChange={e => setWithPassport(e.target.checked)}
                                    />
                                }
                                label={I18n.t('replace_passport', getPassportName(passport, lang))}
                            />
                        ) : null}
                        {passport && nextPassport && nextPassport !== passport ? (
                            <Alert severity="info">
                                {I18n.t('replace_hasPassport', getPassportName(nextPassport, lang))}
                            </Alert>
                        ) : null}
                        {newDevice && otherUses.length ? (
                            <Alert severity="warning">
                                {`${I18n.t('replace_otherUses')}: ${otherUses.map(getName).join(', ')}`}
                            </Alert>
                        ) : null}
                    </>
                ) : (
                    <Alert severity="warning">{I18n.t('replace_noSource')}</Alert>
                )}
            </DialogContent>
            <DialogActions>
                <Button
                    variant="contained"
                    color="primary"
                    disabled={busy || !count}
                    startIcon={<IconCheck />}
                    onClick={() => void onReplace()}
                >
                    {newDevice ? I18n.t('replace_apply', String(count), String(rows.length)) : I18n.t('replace_title')}
                </Button>
                <Button
                    variant="contained"
                    color="grey"
                    disabled={busy}
                    startIcon={<IconClose />}
                    onClick={onClose}
                >
                    {I18n.t('Cancel')}
                </Button>
            </DialogActions>
            {showTree ? (
                <DialogSelectID
                    theme={theme}
                    imagePrefix="../.."
                    socket={socket}
                    dialogName="devicesReplace"
                    title={I18n.t('replace_new')}
                    selected={newDevice || oldDevice}
                    types={['device', 'channel', 'folder', 'state']}
                    // A new device is in no room yet
                    defaultView="objects"
                    allowDevice
                    onOk={selected => {
                        const id = Array.isArray(selected) ? selected[0] : selected;
                        setShowTree(false);
                        const device = id && toPhysicalDevice(id);
                        if (device && device !== oldDevice) {
                            selectNew(device);
                        }
                    }}
                    onClose={() => setShowTree(false)}
                />
            ) : null}
        </Dialog>
    );
}
