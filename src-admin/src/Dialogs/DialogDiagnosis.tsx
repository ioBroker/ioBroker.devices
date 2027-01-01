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
    ListItem,
    ListItemButton,
    ListItemText,
    MenuItem,
    Select,
    Tooltip,
} from '@mui/material';
import {
    AssignmentOutlined as IconPassport,
    BatteryAlert as IconBattery,
    Close as IconClose,
    Edit as IconEdit,
    HourglassEmpty as IconSilent,
    LinkOff as IconSource,
    Refresh as IconRefresh,
    SwapHoriz as IconReplace,
    Visibility as IconShow,
    VisibilityOff as IconHide,
    WifiOff as IconUnreach,
    type SvgIconComponent,
} from '@mui/icons-material';
import { I18n, type AdminConnection } from '@iobroker/gui-components';

import {
    countBatteries,
    DIAGNOSIS_CHECKS,
    findBatteryPassport,
    type DiagnosisCheck,
    type Finding,
} from '../Components/helpers/diagnosis';
import { formatDate, type Passport, type PassportList } from '../Components/helpers/passports';
import { requestPassport } from './passportRequest';

const SILENT_DAYS = [1, 3, 7, 14, 30];

const ICONS: Record<DiagnosisCheck, SvgIconComponent> = {
    source: IconSource,
    unreach: IconUnreach,
    battery: IconBattery,
    silent: IconSilent,
};

const styles: Record<string, React.CSSProperties> = {
    title: { display: 'flex', alignItems: 'center', gap: 8 },
    grow: { flexGrow: 1 },
    content: { display: 'flex', flexDirection: 'column', gap: 16 },
    header: { display: 'flex', alignItems: 'center', gap: 8, fontWeight: 'bold' },
    id: { fontFamily: 'monospace', fontSize: 12, wordBreak: 'break-all' },
    hidden: { opacity: 0.5 },
    actions: { flexWrap: 'wrap', gap: 8 },
    /** Room for the buttons at the end of a line */
    item: { paddingRight: 118 },
};

interface DialogDiagnosisProps {
    socket: AdminConnection;
    /** Instance of this adapter, e.g. `devices.0` */
    instance: string;
    /** `null` until the first check is done */
    findings: Finding[] | null;
    /** Keys of the findings the user does not want to see */
    hidden: string[];
    onHiddenChange: (hidden: string[]) => void;
    /** Sensors without a value for more than so many days are reported */
    silentDays: number;
    onSilentDaysChange: (days: number) => void;
    /** Look again; rejected if the states cannot be read */
    onCheck: () => Promise<void>;
    getName: (id: string) => string;
    /** Room and other things that tell devices with the same name apart */
    getPlace: (id: string) => string;
    /** Show the device in the list */
    onShow: (id: string) => void;
    /** Only for devices that can be edited */
    canEdit: (id: string) => boolean;
    onEdit: (id: string) => void;
    /** Give the aliases the datapoints of another device */
    onReplace: (id: string) => void;
    onPassport: (id: string) => void;
    /** The passport is open above this dialog; the battery may have been changed there */
    passportOpen: boolean;
    onClose: () => void;
}

/** How long ago, in the language of the user, e.g. "3 days ago" */
function getAge(ts: number, lang: ioBroker.Languages): string {
    const minutes = Math.round((ts - Date.now()) / 60_000);
    const format = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' });
    if (minutes > -60) {
        return format.format(minutes, 'minute');
    }
    const hours = Math.round(minutes / 60);
    return hours > -48 ? format.format(hours, 'hour') : format.format(Math.round(hours / 24), 'day');
}

const formatDays = (days: number, lang: ioBroker.Languages): string =>
    new Intl.NumberFormat(lang, { style: 'unit', unit: 'day', unitDisplay: 'long' }).format(days);

/** Devices that need attention. It only shows them, nothing is changed */
export default function DialogDiagnosis(props: DialogDiagnosisProps): React.JSX.Element {
    const { socket, instance, findings, hidden, silentDays, onCheck, getName, getPlace, passportOpen } = props;
    const lang = I18n.getLanguage();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [showHidden, setShowHidden] = useState(false);
    const [passports, setPassports] = useState<Passport[]>([]);

    const check = useCallback(async (): Promise<void> => {
        setBusy(true);
        setError('');
        try {
            await onCheck();
        } catch (e: unknown) {
            setError(`${I18n.t('diagnosis_error')}: ${(e as Error)?.message || String(e)}`);
        }
        setBusy(false);
    }, [onCheck]);

    useEffect(() => void check(), [check]);

    const hasBatteries = !!findings?.some(finding => finding.check === 'battery');
    useEffect(() => {
        if (!hasBatteries || passportOpen) {
            return undefined;
        }
        // The passports only add the type of the battery. Without them, e.g. because the user is no administrator
        // or the instance does not run, everything else is still shown
        let closed = false;
        requestPassport<PassportList>(socket, instance, 'list', {})
            .then(answer => !closed && setPassports(answer.passports))
            .catch((e: unknown) => console.warn(`Cannot read the passports: ${String(e)}`));
        return () => {
            closed = true;
        };
    }, [socket, instance, hasBatteries, passportOpen]);

    const isHidden = (finding: Finding): boolean => hidden.includes(finding.key);
    const active = (findings || []).filter(finding => !isHidden(finding));
    const hiddenCount = (findings || []).length - active.length;
    const shown = showHidden ? findings || [] : active;
    const batteries = countBatteries(active, passports);

    const renderDetails = (finding: Finding): React.ReactNode => {
        const since = finding.since ? getAge(finding.since, lang) : '';
        switch (finding.check) {
            case 'source':
                return finding.states!.map(({ id, missing }) => (
                    <span
                        key={id}
                        style={{ display: 'block' }}
                    >
                        {`${id.substring(finding.deviceId.length + 1) || id}: `}
                        {missing.length ? (
                            <>
                                {I18n.t('diagnosis_missing')} <span style={styles.id}>{missing.join(', ')}</span>
                            </>
                        ) : (
                            I18n.t('diagnosis_noSource')
                        )}
                    </span>
                ));
            case 'unreach':
                return since && I18n.t('diagnosis_since', since);
            case 'silent':
                return since ? I18n.t('diagnosis_last', since) : I18n.t('diagnosis_never');
            default: {
                const passport = findBatteryPassport(finding, passports);
                const { batteryType, batteryCount } = passport?.manual || {};
                const replaced = passport?.log.find(entry => entry.type === 'battery');
                return [
                    finding.level === undefined ? '' : `${Math.round(finding.level)} %`,
                    batteryType && `${batteryCount || 1} × ${batteryType}`,
                    replaced && `${I18n.t('passport_battery')}: ${formatDate(replaced.date, lang)}`,
                ]
                    .filter(Boolean)
                    .join(' · ');
            }
        }
    };

    const renderFinding = (finding: Finding): React.JSX.Element => {
        const place = getPlace(finding.deviceId);
        const names = [finding.deviceId, ...finding.also].map(getName);
        const buttons: { title: string; icon: React.JSX.Element; onClick: () => void }[] = [];
        if (
            (finding.check === 'source' || finding.check === 'unreach') &&
            finding.deviceId.startsWith('alias.') &&
            finding.sourceIds.length
        ) {
            buttons.push({
                title: I18n.t('replace_title'),
                icon: <IconReplace />,
                onClick: () => props.onReplace(finding.deviceId),
            });
        }
        if (finding.check === 'source' && props.canEdit(finding.deviceId)) {
            buttons.push({
                title: I18n.t('Edit device'),
                icon: <IconEdit />,
                onClick: () => props.onEdit(finding.deviceId),
            });
        }
        if (finding.check === 'battery') {
            buttons.push({
                title: I18n.t('passport_open'),
                icon: <IconPassport />,
                onClick: () => props.onPassport(finding.deviceId),
            });
        }
        buttons.push({
            title: I18n.t(isHidden(finding) ? 'diagnosis_unhide' : 'diagnosis_hide'),
            icon: isHidden(finding) ? <IconShow /> : <IconHide />,
            onClick: () =>
                props.onHiddenChange(
                    isHidden(finding) ? hidden.filter(key => key !== finding.key) : [...hidden, finding.key],
                ),
        });
        return (
            <ListItem
                key={finding.key}
                disablePadding
                style={isHidden(finding) ? styles.hidden : undefined}
                secondaryAction={buttons.map(button => (
                    <Tooltip
                        key={button.title}
                        title={button.title}
                        slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                    >
                        <IconButton
                            size="small"
                            aria-label={button.title}
                            onClick={button.onClick}
                        >
                            {button.icon}
                        </IconButton>
                    </Tooltip>
                ))}
            >
                <ListItemButton
                    style={styles.item}
                    onClick={() => props.onShow(finding.deviceId)}
                >
                    <ListItemText
                        primary={[...new Set(names)].join(', ') + (place ? ` (${place})` : '')}
                        secondary={
                            <>
                                {renderDetails(finding)}
                                <span style={{ ...styles.id, display: 'block', opacity: 0.7 }}>{finding.deviceId}</span>
                            </>
                        }
                    />
                </ListItemButton>
            </ListItem>
        );
    };

    const renderCheck = (name: DiagnosisCheck): React.JSX.Element | null => {
        const own = shown.filter(finding => finding.check === name);
        if (!own.length) {
            return null;
        }
        const CheckIcon = ICONS[name];
        return (
            <section key={name}>
                <div style={styles.header}>
                    <CheckIcon />
                    {I18n.t(`diagnosis_${name}`)}
                    <Chip
                        size="small"
                        label={own.length}
                    />
                </div>
                {name === 'battery' && batteries.length ? (
                    <Alert severity="info">
                        {`${I18n.t('diagnosis_needed')}: ${batteries.map(item => `${item.count} × ${item.type}`).join(', ')}`}
                    </Alert>
                ) : null}
                <List
                    dense
                    disablePadding
                >
                    {own.map(renderFinding)}
                </List>
            </section>
        );
    };

    return (
        <Dialog
            open
            fullWidth
            maxWidth="md"
            onClose={props.onClose}
        >
            <DialogTitle style={styles.title}>
                <span style={styles.grow}>{I18n.t('diagnosis_title')}</span>
                <Tooltip
                    title={I18n.t('Refresh')}
                    slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                >
                    <span>
                        <IconButton
                            disabled={busy}
                            aria-label={I18n.t('Refresh')}
                            onClick={() => void check()}
                        >
                            <IconRefresh />
                        </IconButton>
                    </span>
                </Tooltip>
            </DialogTitle>
            {busy ? <LinearProgress /> : null}
            <DialogContent
                dividers
                style={styles.content}
            >
                {error ? <Alert severity="error">{error}</Alert> : null}
                {findings && !active.length && !error ? (
                    <Alert severity="success">{I18n.t('diagnosis_ok')}</Alert>
                ) : null}
                {DIAGNOSIS_CHECKS.map(renderCheck)}
                {hiddenCount ? (
                    <div>
                        <Button
                            size="small"
                            color="inherit"
                            startIcon={showHidden ? <IconHide /> : <IconShow />}
                            onClick={() => setShowHidden(!showHidden)}
                        >
                            {`${I18n.t('diagnosis_hidden')}: ${hiddenCount}`}
                        </Button>
                    </div>
                ) : null}
            </DialogContent>
            <DialogActions style={styles.actions}>
                <span>{I18n.t('diagnosis_silentAfter')}</span>
                <Select
                    variant="standard"
                    value={silentDays}
                    onChange={e => props.onSilentDaysChange(Number(e.target.value))}
                >
                    {SILENT_DAYS.map(days => (
                        <MenuItem
                            key={days}
                            value={days}
                        >
                            {formatDays(days, lang)}
                        </MenuItem>
                    ))}
                </Select>
                <span style={styles.grow} />
                <Button
                    variant="contained"
                    color="grey"
                    startIcon={<IconClose />}
                    onClick={props.onClose}
                >
                    {I18n.t('Close')}
                </Button>
            </DialogActions>
        </Dialog>
    );
}
