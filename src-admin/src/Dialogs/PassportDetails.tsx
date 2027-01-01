import React, { useEffect, useMemo, useRef, useState } from 'react';

import {
    Alert,
    Button,
    Chip,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    IconButton,
    Paper,
    TextField,
} from '@mui/material';
import {
    Add as IconAdd,
    BatteryChargingFull as IconBattery,
    Build as IconMaintenance,
    Check as IconSave,
    Close as IconClose,
    Delete as IconDelete,
    Download as IconDownload,
    LinkOff as IconUnlink,
    OpenInNew as IconOpen,
    UploadFile as IconUpload,
} from '@mui/icons-material';
import { DialogSelectID, I18n, type AdminConnection, type IobTheme } from '@iobroker/gui-components';

import { loadBatteryLibrary, proposeBatteries, type BatteryEntry } from '../Components/helpers/batteryLibrary';
import {
    MAX_FILE,
    formatDate,
    getPassportName,
    getText,
    isCount,
    isSameForm,
    isWebUrl,
    toForm,
    today,
    type Passport,
    type PassportDevice,
    type PassportForm,
    type PassportLink,
} from '../Components/helpers/passports';

const styles: Record<string, React.CSSProperties> = {
    paper: { padding: 12, display: 'flex', flexDirection: 'column', gap: 8 },
    line: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
    fields: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 12 },
    grow: { flexGrow: 1, minWidth: 180 },
    id: { fontFamily: 'monospace', fontSize: 12, opacity: 0.8, wordBreak: 'break-all' },
    small: { fontSize: 13 },
    content: { display: 'flex', flexDirection: 'column', gap: 12 },
};

export type SendPassport = <T = { id: string }>(command: string, data: object) => Promise<T | null>;

interface PassportDetailsProps {
    socket: AdminConnection;
    theme: IobTheme;
    passport: Passport;
    /** All passports, for the names of the predecessor and the successor */
    passports: Passport[];
    devices: PassportDevice[];
    busy: boolean;
    /** Sends a command to the adapter and shows the error if there is one. `null` if it failed */
    send: SendPassport;
    onOpen: (id: string) => void;
    onError: (text: string) => void;
    /** Whether there are changes that are not saved */
    onChanged: (changed: boolean) => void;
}

function readBase64(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve((reader.result as string).replace(/^[^,]*,/, ''));
        reader.onerror = () => reject(reader.error || new Error(file.name));
        reader.readAsDataURL(file);
    });
}

function download(name: string, base64: string): void {
    const bytes = Uint8Array.from(atob(base64), char => char.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

/** One passport: data of the user, log, assignment and invoices */
export default function PassportDetails({
    socket,
    theme,
    passport,
    passports,
    devices,
    busy,
    send,
    onOpen,
    onError,
    onChanged,
}: PassportDetailsProps): React.JSX.Element {
    const lang = I18n.getLanguage();
    const { id, status, detected, links } = passport;
    const saved = toForm(passport.manual);
    const [form, setForm] = useState<PassportForm>(saved);
    const [entry, setEntry] = useState<{ type: 'battery' | 'maintenance'; date: string; text: string } | null>(null);
    const [confirm, setConfirm] = useState<{ title: string; text: string; action: () => Promise<unknown> } | null>(
        null,
    );
    const [selecting, setSelecting] = useState(false);
    const [batteries, setBatteries] = useState<BatteryEntry[]>([]);
    const fileInput = useRef<HTMLInputElement>(null);

    useEffect(() => {
        let closed = false;
        loadBatteryLibrary()
            .then(library => !closed && setBatteries(library))
            .catch((e: unknown) => console.warn(`Cannot load the batteries: ${String(e)}`));
        return () => {
            closed = true;
        };
    }, []);

    const manufacturer = form.manufacturer.trim() || detected?.manufacturer;
    const model = form.model.trim() || detected?.model;
    const proposals = useMemo(() => proposeBatteries(batteries, manufacturer, model), [batteries, manufacturer, model]);

    const edit = (changes: Partial<PassportForm>): void => {
        const next = { ...form, ...changes };
        setForm(next);
        onChanged(!isSameForm(next, saved));
    };

    const field = (
        name: keyof PassportForm,
        options: { hint?: string; type?: string; valid?: boolean; multiline?: boolean; helper?: string } = {},
    ): React.JSX.Element => (
        <TextField
            variant="standard"
            label={I18n.t(`passport_${name}`)}
            value={form[name]}
            type={options.type}
            // the browser draws the calendar icon
            style={{ colorScheme: theme.palette.mode }}
            error={options.valid === false}
            multiline={options.multiline}
            placeholder={options.hint}
            helperText={
                options.helper ||
                (options.hint && form[name] && form[name] !== options.hint
                    ? `${I18n.t('passport_detected')}: ${options.hint}`
                    : undefined)
            }
            slotProps={{ inputLabel: options.hint || options.type === 'date' ? { shrink: true } : undefined }}
            onChange={e => edit({ [name]: e.target.value })}
        />
    );

    const nameOf = (objectId: string): string =>
        getText(devices.find(device => device.id === objectId)?.name, lang) || objectId;

    const upload = async (file: File | undefined): Promise<void> => {
        if (!file) {
            return;
        }
        if (file.size > MAX_FILE) {
            onError(I18n.t('passport_error_fileSize'));
            return;
        }
        try {
            await send('addInvoice', { id, name: file.name, data: await readBase64(file) });
        } catch (e: unknown) {
            onError(String(e));
        }
    };

    const renderStatus = (): React.JSX.Element | null => {
        if (status === 'exchange') {
            return (
                <>
                    {links
                        .filter(link => link.exchange)
                        .map(link => (
                            <Alert
                                key={link.id}
                                severity="warning"
                            >
                                <div>{I18n.t('passport_exchange_help')}</div>
                                <div style={styles.id}>
                                    {`${link.id}: ${link.exchange!.map(item => `${item.kind} ${item.value}`).join(', ')}`}
                                </div>
                                <div style={{ ...styles.line, marginTop: 8 }}>
                                    <Button
                                        variant="contained"
                                        size="small"
                                        disabled={busy}
                                        onClick={async () => {
                                            const next = await send('replace', { id, objectId: link.id });
                                            if (next) {
                                                onOpen(next.id);
                                            }
                                        }}
                                    >
                                        {I18n.t('passport_replaced')}
                                    </Button>
                                    <Button
                                        variant="outlined"
                                        size="small"
                                        disabled={busy}
                                        onClick={() => void send('confirm', { id, objectId: link.id })}
                                    >
                                        {I18n.t('passport_same')}
                                    </Button>
                                </div>
                            </Alert>
                        ))}
                </>
            );
        }
        if (status === 'noDevice') {
            return (
                <Alert severity="info">
                    <div>{I18n.t('passport_noDevice_help')}</div>
                    {passport.suggestions.map(objectId => (
                        <Button
                            key={objectId}
                            size="small"
                            startIcon={<IconAdd />}
                            disabled={busy}
                            title={objectId}
                            onClick={() => void send('link', { id, objectId })}
                        >
                            {`${nameOf(objectId)} (${objectId})`}
                        </Button>
                    ))}
                </Alert>
            );
        }
        return status === 'unverified' ? <Alert severity="info">{I18n.t('passport_unverified_help')}</Alert> : null;
    };

    const renderNeighbour = (label: string, otherId: string | undefined): React.JSX.Element | null => {
        const other = passports.find(item => item.id === otherId);
        return other ? (
            <div style={styles.line}>
                {`${I18n.t(label)}:`}
                <Button
                    size="small"
                    onClick={() => onOpen(other.id)}
                >
                    {getPassportName(other, lang)}
                </Button>
            </div>
        ) : null;
    };

    const renderLink = (link: PassportLink): React.JSX.Element => (
        <div
            key={link.id}
            style={styles.line}
        >
            <div style={styles.grow}>
                <div>{getText(link.name, lang)}</div>
                <div style={styles.id}>{link.id}</div>
            </div>
            {link.missing ? (
                <Chip
                    size="small"
                    color="warning"
                    label={I18n.t('passport_missing')}
                />
            ) : link.verified ? (
                <Chip
                    size="small"
                    color="success"
                    label={I18n.t('passport_verified')}
                />
            ) : null}
            <IconButton
                size="small"
                title={I18n.t('passport_unlink')}
                disabled={busy}
                onClick={() => void send('unlink', { id, objectId: link.id })}
            >
                <IconUnlink />
            </IconButton>
        </div>
    );

    /** What the library knows about this model. It may be wrong, so the user has to take it over */
    const renderBatteries = (): React.JSX.Element | null =>
        proposals.length && !form.batteryType.trim() ? (
            <div style={styles.line}>
                <IconBattery color="primary" />
                {`${I18n.t('passport_batteryProposal')}:`}
                {proposals.map(({ type, count }) => {
                    const name = count ? type : I18n.t(`passport_battery${type}`);
                    return (
                        <Button
                            key={`${type} ${count}`}
                            variant="outlined"
                            size="small"
                            // the names of the batteries are no words
                            style={{ textTransform: 'none' }}
                            startIcon={<IconAdd />}
                            onClick={() => edit({ batteryType: name, batteryCount: String(count ?? '') })}
                        >
                            {count ? `${count} x ${name}` : name}
                        </Button>
                    );
                })}
                <span style={{ ...styles.small, opacity: 0.7 }}>{I18n.t('passport_batteryProposal_help')}</span>
            </div>
        ) : null;

    const isFormValid = isCount(form.batteryCount) && isWebUrl(form.manualUrl);
    const warrantyOver = !!saved.warrantyEnd && saved.warrantyEnd === form.warrantyEnd && saved.warrantyEnd < today();

    return (
        <>
            {renderStatus()}
            {renderNeighbour('passport_successor', passport.replacedBy)}
            {renderNeighbour('passport_predecessor', passport.replaces)}
            <Paper
                variant="outlined"
                style={styles.paper}
            >
                <div style={styles.fields}>
                    {field('name', { hint: getText(detected?.name, lang) })}
                    {field('place', { hint: passport.rooms.map(room => getText(room, lang)).join(', ') })}
                    {field('manufacturer', { hint: detected?.manufacturer })}
                    {field('model', { hint: detected?.model })}
                    {field('serial', { hint: detected?.serial })}
                    {field('batteryType')}
                    {field('batteryCount', { valid: isCount(form.batteryCount) })}
                    {field('purchaseDate', { type: 'date' })}
                    {field('warrantyEnd', {
                        type: 'date',
                        helper: warrantyOver ? I18n.t('passport_warrantyOver') : undefined,
                    })}
                    {field('manualUrl', { valid: isWebUrl(form.manualUrl) })}
                </div>
                {renderBatteries()}
                {field('notes', { multiline: true })}
                <div style={styles.line}>
                    <Button
                        variant="contained"
                        startIcon={<IconSave />}
                        disabled={busy || !isFormValid || isSameForm(form, saved)}
                        onClick={() => void send('save', { id, data: form })}
                    >
                        {I18n.t('Save')}
                    </Button>
                    {saved.manualUrl ? (
                        <Button
                            startIcon={<IconOpen />}
                            href={saved.manualUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                        >
                            {I18n.t('passport_openManual')}
                        </Button>
                    ) : null}
                </div>
            </Paper>

            <Paper
                variant="outlined"
                style={styles.paper}
            >
                <div style={styles.line}>
                    <b style={styles.grow}>{I18n.t('passport_log')}</b>
                    <Button
                        size="small"
                        startIcon={<IconBattery />}
                        disabled={busy}
                        onClick={() => setEntry({ type: 'battery', date: today(), text: '' })}
                    >
                        {I18n.t('passport_battery')}
                    </Button>
                    <Button
                        size="small"
                        startIcon={<IconMaintenance />}
                        disabled={busy}
                        onClick={() => setEntry({ type: 'maintenance', date: today(), text: '' })}
                    >
                        {I18n.t('passport_maintenance')}
                    </Button>
                </div>
                {passport.log.length ? null : <div style={styles.small}>{I18n.t('passport_noLog')}</div>}
                {passport.log.map(item => (
                    <div
                        key={item.id}
                        style={styles.line}
                    >
                        <span>{formatDate(item.date, lang)}</span>
                        <span style={styles.grow}>
                            {item.type === 'battery' ? <b>{I18n.t('passport_battery')}</b> : null}
                            {item.type === 'battery' && item.text ? ': ' : null}
                            {item.text || (item.type === 'battery' ? '' : I18n.t('passport_maintenance'))}
                        </span>
                        <span style={{ ...styles.small, opacity: 0.7 }}>{item.user}</span>
                        <IconButton
                            size="small"
                            title={I18n.t('Delete')}
                            disabled={busy}
                            onClick={() =>
                                setConfirm({
                                    title: I18n.t('passport_deleteLog'),
                                    text: `${formatDate(item.date, lang)} ${item.text}`,
                                    action: () => send('deleteLog', { id, entry: item.id }),
                                })
                            }
                        >
                            <IconDelete />
                        </IconButton>
                    </div>
                ))}
            </Paper>

            <Paper
                variant="outlined"
                style={styles.paper}
            >
                <div style={styles.line}>
                    <b style={styles.grow}>{I18n.t('passport_assignment')}</b>
                    <Button
                        size="small"
                        startIcon={<IconAdd />}
                        disabled={busy}
                        onClick={() => setSelecting(true)}
                    >
                        {I18n.t('passport_link')}
                    </Button>
                </div>
                {links.map(renderLink)}
                {passport.identifiers.length ? <div style={styles.id}>{passport.identifiers.join(', ')}</div> : null}
                <details style={styles.small}>
                    <summary style={{ cursor: 'pointer' }}>{I18n.t('passport_history')}</summary>
                    {[...passport.history].reverse().map((event, index) => (
                        <div key={index}>
                            {[
                                new Date(event.ts).toLocaleString(lang),
                                I18n.t(`passport_event_${event.type}`) +
                                    (event.auto ? ` (${I18n.t('passport_auto')})` : ''),
                                event.from ? `${event.from} → ${event.id}` : event.id,
                            ]
                                .filter(Boolean)
                                .join(' · ')}
                        </div>
                    ))}
                </details>
            </Paper>

            <Paper
                variant="outlined"
                style={styles.paper}
            >
                <div style={styles.line}>
                    <b style={styles.grow}>{I18n.t('passport_invoices')}</b>
                    <Button
                        size="small"
                        startIcon={<IconUpload />}
                        disabled={busy}
                        onClick={() => fileInput.current?.click()}
                    >
                        {I18n.t('passport_upload')}
                    </Button>
                    <input
                        ref={fileInput}
                        type="file"
                        accept=".pdf,.jpg,.jpeg,.png,.webp"
                        style={{ display: 'none' }}
                        onChange={e => {
                            const file = e.target.files?.[0];
                            // the same file can be chosen again
                            e.target.value = '';
                            void upload(file);
                        }}
                    />
                </div>
                <div style={styles.small}>{I18n.t('passport_invoices_help')}</div>
                {passport.invoices.map(({ file, name, size }) => (
                    <div
                        key={file}
                        style={styles.line}
                    >
                        <span style={{ ...styles.grow, wordBreak: 'break-all' }}>{name}</span>
                        <span style={styles.small}>{`${Math.max(1, Math.round(size / 1024))} KB`}</span>
                        <IconButton
                            size="small"
                            title={I18n.t('passport_download')}
                            disabled={busy}
                            onClick={async () => {
                                const result = await send<{ name: string; data: string }>('getInvoice', { id, file });
                                if (result) {
                                    download(result.name, result.data);
                                }
                            }}
                        >
                            <IconDownload />
                        </IconButton>
                        <IconButton
                            size="small"
                            title={I18n.t('Delete')}
                            disabled={busy}
                            onClick={() =>
                                setConfirm({
                                    title: I18n.t('passport_deleteInvoice'),
                                    text: name,
                                    action: () => send('deleteInvoice', { id, file }),
                                })
                            }
                        >
                            <IconDelete />
                        </IconButton>
                    </div>
                ))}
            </Paper>
            <div>
                <Button
                    color="error"
                    startIcon={<IconDelete />}
                    disabled={busy}
                    onClick={() =>
                        setConfirm({
                            title: I18n.t('passport_delete'),
                            text: I18n.t('passport_delete_help'),
                            action: () => send('delete', { id }),
                        })
                    }
                >
                    {I18n.t('passport_delete')}
                </Button>
            </div>

            {entry ? (
                <Dialog
                    open
                    fullWidth
                    maxWidth="xs"
                    onClose={() => setEntry(null)}
                >
                    <DialogTitle>{I18n.t(`passport_${entry.type}`)}</DialogTitle>
                    <DialogContent style={styles.content}>
                        <TextField
                            variant="standard"
                            type="date"
                            style={{ colorScheme: theme.palette.mode }}
                            label={I18n.t('passport_date')}
                            value={entry.date}
                            slotProps={{ inputLabel: { shrink: true } }}
                            onChange={e => setEntry({ ...entry, date: e.target.value })}
                        />
                        <TextField
                            variant="standard"
                            autoFocus
                            multiline
                            label={I18n.t('passport_text')}
                            value={entry.text}
                            onChange={e => setEntry({ ...entry, text: e.target.value })}
                        />
                    </DialogContent>
                    <DialogActions>
                        <Button
                            variant="contained"
                            color="primary"
                            startIcon={<IconSave />}
                            disabled={busy || !entry.date || (entry.type === 'maintenance' && !entry.text.trim())}
                            onClick={async () => {
                                if (await send('addLog', { id, ...entry })) {
                                    setEntry(null);
                                }
                            }}
                        >
                            {I18n.t('Save')}
                        </Button>
                        <Button
                            variant="contained"
                            color="grey"
                            startIcon={<IconClose />}
                            onClick={() => setEntry(null)}
                        >
                            {I18n.t('Cancel')}
                        </Button>
                    </DialogActions>
                </Dialog>
            ) : null}
            {confirm ? (
                <Dialog
                    open
                    onClose={() => setConfirm(null)}
                >
                    <DialogTitle>{confirm.title}</DialogTitle>
                    <DialogContent>{confirm.text}</DialogContent>
                    <DialogActions>
                        <Button
                            variant="contained"
                            color="primary"
                            startIcon={<IconDelete />}
                            disabled={busy}
                            onClick={async () => {
                                await confirm.action();
                                setConfirm(null);
                            }}
                        >
                            {I18n.t('Delete')}
                        </Button>
                        <Button
                            variant="contained"
                            color="grey"
                            startIcon={<IconClose />}
                            onClick={() => setConfirm(null)}
                        >
                            {I18n.t('Cancel')}
                        </Button>
                    </DialogActions>
                </Dialog>
            ) : null}
            {selecting ? (
                <DialogSelectID
                    theme={theme}
                    imagePrefix="../.."
                    socket={socket}
                    dialogName="devicesPassport"
                    title={I18n.t('passport_link')}
                    types={['device', 'channel', 'state']}
                    // the adapter finds the whole device from its main state
                    allowDevice
                    onOk={selected => {
                        const objectId = Array.isArray(selected) ? selected[0] : selected;
                        if (objectId) {
                            void send('link', { id, objectId });
                        }
                        setSelecting(false);
                    }}
                    onClose={() => setSelecting(false)}
                />
            ) : null}
        </>
    );
}
