import React, { useCallback, useEffect, useState } from 'react';

import {
    Alert,
    Button,
    Chip,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    IconButton,
    LinearProgress,
    List,
    ListItemButton,
    ListItemText,
    TextField,
} from '@mui/material';
import { Add as IconAdd, ArrowBack as IconBack, Close as IconClose } from '@mui/icons-material';
import { I18n, type AdminConnection, type IobTheme } from '@iobroker/gui-components';

import {
    formatDate,
    getPassportName,
    getText,
    matchesPassport,
    passportsOf,
    sortPassports,
    type Passport,
    type PassportList,
    type PassportStatus,
} from '../Components/helpers/passports';
import PassportDetails, { type SendPassport } from './PassportDetails';

const ANSWER_TIMEOUT = 30_000;
const STATUS_COLORS: Record<PassportStatus, 'success' | 'warning' | 'error' | 'default'> = {
    ok: 'success',
    unverified: 'default',
    exchange: 'error',
    noDevice: 'warning',
    replaced: 'default',
};

const styles: Record<string, React.CSSProperties> = {
    content: { display: 'flex', flexDirection: 'column', gap: 12 },
    title: { display: 'flex', alignItems: 'center', gap: 8 },
    id: { fontFamily: 'monospace', fontSize: 12, opacity: 0.8, wordBreak: 'break-all' },
};

interface DialogPassportsProps {
    socket: AdminConnection;
    theme: IobTheme;
    /** Instance of this adapter, e.g. `devices.0` */
    instance: string;
    /** Only the passports of this device; left out for all */
    device?: { id: string; name: string };
    onClose: () => void;
}

/** The text of an error of the adapter; an unknown one is shown as it is */
function translateError(code: string): string {
    const key = `passport_error_${code}`;
    const text = I18n.t(key);
    return text === key ? code : text;
}

/** The device passports: the list and one of them */
export default function DialogPassports({
    socket,
    theme,
    instance,
    device,
    onClose,
}: DialogPassportsProps): React.JSX.Element {
    const lang = I18n.getLanguage();
    const [list, setList] = useState<PassportList | null>(null);
    const [selected, setSelected] = useState<string | null>(null);
    const [filter, setFilter] = useState('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const [changed, setChanged] = useState(false);
    /** What to do after the user has agreed to lose the changes */
    const [leaving, setLeaving] = useState<(() => void) | null>(null);
    const objectId = device?.id;

    const request = useCallback(
        async <T,>(command: string, data: object): Promise<T> => {
            let timer: ReturnType<typeof setTimeout> | undefined;
            const noAnswer = new Promise<{ error: string; id?: string }>(resolve => {
                timer = setTimeout(() => resolve({ error: 'noAnswer', id: instance }), ANSWER_TIMEOUT);
            });
            try {
                const answer = await Promise.race([socket.sendTo(instance, `passport:${command}`, data), noAnswer]);
                if (!answer || answer.error) {
                    const text = answer?.text || translateError(String(answer?.error || 'noAnswer'));
                    throw new Error(answer?.id ? `${answer.id}: ${text}` : text);
                }
                return answer as T;
            } finally {
                clearTimeout(timer);
            }
        },
        [socket, instance],
    );

    const load = useCallback(async (): Promise<PassportList> => {
        const next = await request<PassportList>('list', { objectId });
        setList(next);
        return next;
    }, [request, objectId]);

    useEffect(() => {
        load()
            .then(next => {
                const own = objectId ? passportsOf(next) : [];
                if (own.length === 1) {
                    setSelected(own[0].id);
                }
            })
            .catch((e: unknown) => setError((e as Error).message || String(e)));
    }, [load, objectId]);

    const send: SendPassport = async <T,>(command: string, data: object): Promise<T | null> => {
        setBusy(true);
        setError('');
        try {
            const answer = await request<T>(command, data);
            if (command === 'save' || command === 'delete') {
                setChanged(false);
            }
            if (command !== 'getInvoice') {
                await load();
            }
            return answer;
        } catch (e: unknown) {
            setError((e as Error).message || String(e));
            return null;
        } finally {
            setBusy(false);
        }
    };

    const open = (id: string | null): void => {
        setError('');
        setChanged(false);
        setSelected(id);
    };

    const leave = (action: () => void): void => (changed ? setLeaving(() => action) : action());

    const create = async (forObject?: string): Promise<void> => {
        const created = await send('save', { data: {}, objectId: forObject });
        if (created) {
            open(created.id);
        }
    };

    const renderItem = (passport: Passport): React.JSX.Element => {
        const battery = passport.log.find(entry => entry.type === 'battery');
        const { manual, detected } = passport;
        return (
            <ListItemButton
                key={passport.id}
                onClick={() => open(passport.id)}
            >
                <ListItemText
                    primary={getPassportName(passport, lang)}
                    secondary={[
                        manual.place || passport.rooms.map(room => getText(room, lang)).join(', '),
                        manual.model || detected?.model,
                        manual.batteryType &&
                            (manual.batteryCount ? `${manual.batteryCount} × ` : '') + manual.batteryType,
                        battery && `${I18n.t('passport_battery')}: ${formatDate(battery.date, lang)}`,
                    ]
                        .filter(Boolean)
                        .join(' · ')}
                />
                {passport.status === 'ok' ? null : (
                    <Chip
                        size="small"
                        color={STATUS_COLORS[passport.status]}
                        label={I18n.t(`passport_status_${passport.status}`)}
                    />
                )}
            </ListItemButton>
        );
    };

    const renderList = ({ passports, devices, targets }: PassportList): React.JSX.Element => {
        const own = objectId ? passportsOf(list!) : passports;
        const shown = sortPassports(own, lang).filter(passport => matchesPassport(passport, filter, lang));
        // a device behind an alias, or the object itself if nothing is known about its device
        const withPassport = new Set(passports.flatMap(passport => passport.links.map(link => link.id)));
        const free = !objectId ? [] : (targets?.length ? targets : [objectId]).filter(id => !withPassport.has(id));
        // e.g. a lamp behind an actuator: the passport belongs to the alias, not to the actuator
        const extra = objectId && targets?.length && !targets.includes(objectId) ? [objectId] : [];
        return (
            <>
                {own.length ? null : (
                    <Alert severity="info">{I18n.t(objectId ? 'passport_none_help' : 'passport_help')}</Alert>
                )}
                {own.length > 8 ? (
                    <TextField
                        variant="standard"
                        label={I18n.t('passport_filter')}
                        value={filter}
                        onChange={e => setFilter(e.target.value)}
                    />
                ) : null}
                {shown.length ? <List disablePadding>{shown.map(renderItem)}</List> : null}
                {[...free, ...extra].map(id => (
                    <div key={id}>
                        <Button
                            variant={free.includes(id) ? 'outlined' : 'text'}
                            startIcon={<IconAdd />}
                            disabled={busy}
                            onClick={() => void create(id)}
                        >
                            {`${I18n.t('passport_createFor')}: ${
                                getText(devices.find(item => item.id === id)?.name, lang) || device?.name || id
                            }`}
                        </Button>
                        <div style={styles.id}>{id}</div>
                    </div>
                ))}
            </>
        );
    };

    const passport = selected ? list?.passports.find(item => item.id === selected) : undefined;

    return (
        <Dialog
            open
            maxWidth="md"
            fullWidth
            onClose={() => !passport && onClose()}
        >
            <DialogTitle style={styles.title}>
                {passport ? (
                    <IconButton
                        title={I18n.t('passport_back')}
                        onClick={() => leave(() => open(null))}
                    >
                        <IconBack />
                    </IconButton>
                ) : null}
                <span>
                    {passport
                        ? getPassportName(passport, lang)
                        : device
                          ? `${I18n.t('passport_title')}: ${device.name}`
                          : I18n.t('passport_title')}
                </span>
            </DialogTitle>
            <DialogContent style={styles.content}>
                {(!list && !error) || busy ? <LinearProgress /> : null}
                {error ? <Alert severity="error">{error}</Alert> : null}
                {passport ? (
                    <PassportDetails
                        // new data of the adapter: the form starts anew with it
                        key={`${passport.id} ${JSON.stringify(passport.manual)}`}
                        socket={socket}
                        theme={theme}
                        passport={passport}
                        passports={list!.passports}
                        devices={list!.devices}
                        busy={busy}
                        send={send}
                        onOpen={id => leave(() => open(id))}
                        onError={setError}
                        onChanged={setChanged}
                    />
                ) : list ? (
                    renderList(list)
                ) : null}
            </DialogContent>
            <DialogActions>
                {!passport && !device && list ? (
                    <Button
                        variant="contained"
                        color="primary"
                        startIcon={<IconAdd />}
                        disabled={busy}
                        onClick={() => void create()}
                    >
                        {I18n.t('Add')}
                    </Button>
                ) : null}
                <Button
                    variant="contained"
                    color="grey"
                    startIcon={<IconClose />}
                    onClick={() => leave(onClose)}
                >
                    {I18n.t('Close')}
                </Button>
            </DialogActions>
            {leaving ? (
                <Dialog
                    open
                    onClose={() => setLeaving(null)}
                >
                    <DialogTitle>{I18n.t('passport_discard')}</DialogTitle>
                    <DialogActions>
                        <Button
                            variant="contained"
                            color="primary"
                            onClick={() => {
                                setLeaving(null);
                                leaving();
                            }}
                        >
                            {I18n.t('passport_discardYes')}
                        </Button>
                        <Button
                            variant="contained"
                            color="grey"
                            startIcon={<IconClose />}
                            onClick={() => setLeaving(null)}
                        >
                            {I18n.t('Cancel')}
                        </Button>
                    </DialogActions>
                </Dialog>
            ) : null}
        </Dialog>
    );
}
