import React, { useCallback, useEffect, useState } from 'react';

import {
    Alert,
    Button,
    Checkbox,
    Chip,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    FormControlLabel,
    IconButton,
    LinearProgress,
    Paper,
    TextField,
} from '@mui/material';
import {
    Add as IconAdd,
    ArrowDownward as IconDown,
    ArrowUpward as IconUp,
    Check as IconSave,
    Close as IconClose,
    Delete as IconDelete,
    Edit as IconEdit,
    MoreHoriz as IconSelect,
} from '@mui/icons-material';
import { DialogSelectID, I18n, Utils, type AdminConnection, type IobTheme } from '@iobroker/gui-components';

import {
    DEFAULT_RECOVERY,
    isNumber,
    isTime,
    isValidRow,
    parseReason,
    parseSwitch,
    toConfig,
    toRow,
    type FallbackConfig,
    type SourceRow,
} from '../Components/helpers/fallbackSensors';

const ANSWER_TIMEOUT = 10_000;
const MAX_SOURCES = 10;
const STATUS_COLORS: Record<string, 'success' | 'warning' | 'error'> = {
    ok: 'success',
    fallback: 'warning',
    unavailable: 'error',
    error: 'error',
};

const styles: Record<string, React.CSSProperties> = {
    content: { display: 'flex', flexDirection: 'column', gap: 12 },
    paper: { padding: 12, display: 'flex', flexDirection: 'column', gap: 8 },
    line: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
    grow: { flexGrow: 1, minWidth: 220 },
    number: { width: 130 },
    id: { fontFamily: 'monospace', fontSize: 12, opacity: 0.8, wordBreak: 'break-all' },
    small: { fontSize: 13 },
};

interface DialogFallbackSensorsProps {
    socket: AdminConnection;
    theme: IobTheme;
    /** Instance of this adapter, e.g. `devices.0` */
    instance: string;
    onClose: () => void;
}

interface Editing {
    /** Left out for a new sensor */
    id?: string;
    name: string;
    recovery: string;
    rows: SourceRow[];
}

/** The text of a code of the adapter; an unknown one is shown as it is */
function translateCode(prefix: 'reason' | 'error' | 'status', code: string): string {
    const key = `fallback_${prefix}_${code}`;
    const text = I18n.t(key);
    return text === key ? code : text;
}

/** Sensor values with several sources: the list with the active source and the settings of each */
export default function DialogFallbackSensors({
    socket,
    theme,
    instance,
    onClose,
}: DialogFallbackSensorsProps): React.JSX.Element {
    const [sensors, setSensors] = useState<Record<string, ioBroker.Object> | null>(null);
    const [states, setStates] = useState<Record<string, ioBroker.State | null | undefined>>({});
    const [editing, setEditing] = useState<Editing | null>(null);
    const [deleting, setDeleting] = useState<string | null>(null);
    const [selectFor, setSelectFor] = useState<{ key: number; field: 'id' | 'connectionId' } | null>(null);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);

    const root = `${instance}.fallback.`;

    const load = useCallback(async (): Promise<void> => {
        try {
            setSensors(await socket.getObjectViewSystem('channel', root, `${root}\u9999`));
        } catch (e: unknown) {
            setSensors({});
            setError(String(e));
        }
    }, [socket, root]);

    useEffect(() => {
        const onState = (id: string, state: ioBroker.State | null | undefined): void =>
            setStates(old => ({ ...old, [id]: state }));
        void load();
        socket.subscribeState(`${root}*`, onState).catch((e: unknown) => setError(String(e)));
        return () => socket.unsubscribeState(`${root}*`, onState);
    }, [socket, root, load]);

    const send = async (command: string, data: object): Promise<boolean> => {
        setBusy(true);
        setError('');
        let timer: ReturnType<typeof setTimeout> | undefined;
        const noAnswer = new Promise<{ error: string; id?: string }>(resolve => {
            timer = setTimeout(() => resolve({ error: 'noAnswer', id: instance }), ANSWER_TIMEOUT);
        });
        let answer: { error?: string; id?: string; text?: string } | undefined;
        try {
            answer = await Promise.race([socket.sendTo(instance, command, data), noAnswer]);
        } catch (e: unknown) {
            answer = { error: String(e) };
        }
        clearTimeout(timer);
        setBusy(false);
        if (answer?.error) {
            const text = answer.text || translateCode('error', answer.error);
            setError(answer.id ? `${answer.id}: ${text}` : text);
            return false;
        }
        await load();
        return true;
    };

    const save = async (): Promise<void> => {
        const { id, name, rows, recovery } = editing!;
        if (await send('fallback:save', { id, name, config: toConfig(rows, recovery) })) {
            setEditing(null);
        }
    };

    const remove = async (): Promise<void> => {
        if (await send('fallback:delete', { id: deleting })) {
            setDeleting(null);
        }
    };

    const edit = (id: string): void => {
        const config = sensors![id].native as FallbackConfig;
        setError('');
        setEditing({
            id,
            name: Utils.getObjectName(sensors!, id, I18n.getLanguage()),
            recovery: String((config.recoveryMs || 0) / 60_000),
            rows: (config.sources || []).map(toRow),
        });
    };

    const renderSensor = (id: string): React.JSX.Element => {
        const val = (name: string): ioBroker.StateValue | undefined => states[`${id}.${name}`]?.val;
        const status = String(val('status') ?? '');
        const value = val('value');
        const sourceTs = val('sourceTs');
        const last = parseSwitch(val('lastSwitch'));
        const unit = (sensors![id].native as FallbackConfig).unit || '';
        return (
            <Paper
                key={id}
                variant="outlined"
                style={styles.paper}
            >
                <div style={styles.line}>
                    <b style={styles.grow}>{Utils.getObjectName(sensors!, id, I18n.getLanguage())}</b>
                    <span>
                        {value === null || value === undefined
                            ? I18n.t('fallback_noValue')
                            : `${String(value)}${unit ? ` ${unit}` : ''}`}
                    </span>
                    {status ? (
                        <Chip
                            size="small"
                            color={STATUS_COLORS[status]}
                            label={translateCode('status', status)}
                        />
                    ) : null}
                    <IconButton
                        size="small"
                        title={I18n.t('Edit')}
                        onClick={() => edit(id)}
                    >
                        <IconEdit />
                    </IconButton>
                    <IconButton
                        size="small"
                        title={I18n.t('Delete')}
                        onClick={() => {
                            setError('');
                            setDeleting(id);
                        }}
                    >
                        <IconDelete />
                    </IconButton>
                </div>
                <div style={styles.id}>{`${id}.value`}</div>
                {val('sourceId') ? (
                    <div style={styles.small}>
                        {I18n.t('fallback_source')}: {String(val('sourceId'))}
                        {sourceTs ? ` (${new Date(Number(sourceTs)).toLocaleString()})` : ''}
                    </div>
                ) : null}
                {parseReason(val('reason')).map(({ id: sourceId, code }) => (
                    <div
                        key={sourceId}
                        style={styles.small}
                    >
                        {`${sourceId}: ${status === 'error' ? translateCode('error', code) : translateCode('reason', code)}`}
                    </div>
                ))}
                {last ? (
                    <div style={{ ...styles.small, opacity: 0.8 }}>
                        {`${I18n.t('fallback_lastSwitch')}: ${new Date(last.ts).toLocaleString()}, ${
                            last.from || '–'
                        } → ${last.to || '–'} (${translateCode('reason', last.reason)})`}
                    </div>
                ) : null}
            </Paper>
        );
    };

    const renderRow = (row: SourceRow, index: number): React.JSX.Element => {
        const rows = editing!.rows;
        const setRows = (next: SourceRow[]): void => setEditing({ ...editing!, rows: next });
        const update = (change: Partial<SourceRow>): void =>
            setRows(rows.map(item => (item.key === row.key ? { ...item, ...change } : item)));
        const move = (to: number): void => {
            const next = rows.filter(item => item !== row);
            next.splice(to, 0, row);
            setRows(next);
        };
        const field = (label: string, name: 'maxAge' | 'min' | 'max', valid: boolean): React.JSX.Element => (
            <TextField
                variant="standard"
                label={label}
                value={row[name]}
                error={!valid}
                onChange={e => update({ [name]: e.target.value })}
                style={styles.number}
            />
        );
        const idField = (label: string, name: 'id' | 'connectionId'): React.JSX.Element => (
            <>
                <TextField
                    variant="standard"
                    label={label}
                    value={row[name]}
                    onChange={e => update({ [name]: e.target.value })}
                    style={styles.grow}
                />
                <IconButton
                    size="small"
                    title={I18n.t('fallback_select')}
                    onClick={() => setSelectFor({ key: row.key, field: name })}
                >
                    <IconSelect />
                </IconButton>
            </>
        );
        return (
            <Paper
                key={row.key}
                variant="outlined"
                style={styles.paper}
            >
                <div style={styles.line}>
                    <b>{index + 1}.</b>
                    {idField(I18n.t('fallback_sourceId'), 'id')}
                    <IconButton
                        size="small"
                        title={I18n.t('fallback_up')}
                        disabled={!index}
                        onClick={() => move(index - 1)}
                    >
                        <IconUp />
                    </IconButton>
                    <IconButton
                        size="small"
                        title={I18n.t('fallback_down')}
                        disabled={index === rows.length - 1}
                        onClick={() => move(index + 1)}
                    >
                        <IconDown />
                    </IconButton>
                    <IconButton
                        size="small"
                        title={I18n.t('Delete')}
                        disabled={rows.length <= 2}
                        onClick={() => setRows(rows.filter(item => item !== row))}
                    >
                        <IconDelete />
                    </IconButton>
                </div>
                <div style={styles.line}>
                    {field(I18n.t('fallback_maxAge'), 'maxAge', isTime(row.maxAge))}
                    {field(I18n.t('fallback_min'), 'min', isNumber(row.min))}
                    {field(I18n.t('fallback_max'), 'max', isNumber(row.max))}
                </div>
                <div style={styles.line}>
                    {idField(I18n.t('fallback_connectionId'), 'connectionId')}
                    {row.connectionId ? (
                        <FormControlLabel
                            control={
                                <Checkbox
                                    size="small"
                                    checked={row.connectionInverted}
                                    onChange={e => update({ connectionInverted: e.target.checked })}
                                />
                            }
                            label={I18n.t('fallback_inverted')}
                        />
                    ) : null}
                </div>
            </Paper>
        );
    };

    const renderEditor = (): React.JSX.Element => (
        <>
            <TextField
                variant="standard"
                label={I18n.t('Name')}
                value={editing!.name}
                autoFocus={!editing!.id}
                onChange={e => setEditing({ ...editing!, name: e.target.value })}
            />
            <div style={styles.small}>{I18n.t('fallback_order')}</div>
            {editing!.rows.map(renderRow)}
            <div>
                <Button
                    variant="outlined"
                    startIcon={<IconAdd />}
                    disabled={editing!.rows.length >= MAX_SOURCES}
                    onClick={() => setEditing({ ...editing!, rows: [...editing!.rows, toRow()] })}
                >
                    {I18n.t('fallback_addSource')}
                </Button>
            </div>
            <TextField
                variant="standard"
                label={I18n.t('fallback_recovery')}
                helperText={I18n.t('fallback_recovery_help')}
                value={editing!.recovery}
                error={!isTime(editing!.recovery)}
                onChange={e => setEditing({ ...editing!, recovery: e.target.value })}
            />
        </>
    );

    const ids = Object.keys(sensors || {});
    const selectRow = selectFor && editing?.rows.find(row => row.key === selectFor.key);

    return (
        <>
            <Dialog
                open
                maxWidth="md"
                fullWidth
                onClose={() => !editing && onClose()}
            >
                <DialogTitle>{I18n.t('fallback_title')}</DialogTitle>
                <DialogContent style={styles.content}>
                    {!sensors || busy ? <LinearProgress /> : null}
                    {editing ? (
                        renderEditor()
                    ) : (
                        <>
                            <Alert severity="info">{I18n.t('fallback_help')}</Alert>
                            {ids.map(renderSensor)}
                        </>
                    )}
                    {error && !deleting ? <Alert severity="error">{error}</Alert> : null}
                </DialogContent>
                <DialogActions>
                    {editing ? (
                        <Button
                            variant="contained"
                            color="primary"
                            startIcon={<IconSave />}
                            disabled={
                                busy ||
                                !editing.name.trim() ||
                                !isTime(editing.recovery) ||
                                !editing.rows.every(isValidRow)
                            }
                            onClick={() => void save()}
                        >
                            {I18n.t('Save')}
                        </Button>
                    ) : (
                        <Button
                            variant="contained"
                            color="primary"
                            startIcon={<IconAdd />}
                            onClick={() => {
                                setError('');
                                setEditing({ name: '', recovery: DEFAULT_RECOVERY, rows: [toRow(), toRow()] });
                            }}
                        >
                            {I18n.t('Add')}
                        </Button>
                    )}
                    <Button
                        variant="contained"
                        color="grey"
                        startIcon={<IconClose />}
                        onClick={() => {
                            setError('');
                            if (editing) {
                                setEditing(null);
                            } else {
                                onClose();
                            }
                        }}
                    >
                        {I18n.t(editing ? 'Cancel' : 'Close')}
                    </Button>
                </DialogActions>
            </Dialog>
            {deleting ? (
                <Dialog
                    open
                    onClose={() => setDeleting(null)}
                >
                    <DialogTitle>{I18n.t('fallback_delete')}</DialogTitle>
                    <DialogContent style={styles.content}>
                        <div>{I18n.t('fallback_delete_help')}</div>
                        <div style={styles.id}>{deleting}</div>
                        {error ? <Alert severity="error">{error}</Alert> : null}
                    </DialogContent>
                    <DialogActions>
                        <Button
                            variant="contained"
                            color="primary"
                            startIcon={<IconDelete />}
                            disabled={busy}
                            onClick={() => void remove()}
                        >
                            {I18n.t('Delete')}
                        </Button>
                        <Button
                            variant="contained"
                            color="grey"
                            startIcon={<IconClose />}
                            onClick={() => setDeleting(null)}
                        >
                            {I18n.t('Cancel')}
                        </Button>
                    </DialogActions>
                </Dialog>
            ) : null}
            {selectFor && selectRow ? (
                <DialogSelectID
                    theme={theme}
                    imagePrefix="../.."
                    socket={socket}
                    dialogName="devicesFallback"
                    title={I18n.t('fallback_select')}
                    selected={selectRow[selectFor.field]}
                    types={['state']}
                    onOk={selected => {
                        const id = Array.isArray(selected) ? selected[0] : selected;
                        if (id) {
                            setEditing({
                                ...editing!,
                                rows: editing!.rows.map(row =>
                                    row.key === selectFor.key ? { ...row, [selectFor.field]: id } : row,
                                ),
                            });
                        }
                        setSelectFor(null);
                    }}
                    onClose={() => setSelectFor(null)}
                />
            ) : null}
        </>
    );
}
