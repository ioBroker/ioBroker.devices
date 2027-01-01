import React, { useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'react-qr-code';

import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, LinearProgress } from '@mui/material';
import { Close as IconClose, QrCode2 as IconQrCode } from '@mui/icons-material';
import { I18n, type AdminConnection } from '@iobroker/gui-components';

import { buildVisuAppCode, VISU_APP_CODE_SECONDS, type VisuAppCode } from '../Components/helpers/visuApp';

const styles: Record<string, React.CSSProperties> = {
    content: { display: 'flex', flexDirection: 'column', gap: 16 },
    // white frame: scanners need the light border around the code, also in the dark theme
    code: {
        alignSelf: 'center',
        background: '#fff',
        padding: 16,
        borderRadius: 4,
        lineHeight: 0,
        maxWidth: '100%',
        boxSizing: 'border-box',
    },
    small: { fontSize: 13, opacity: 0.8, wordBreak: 'break-word' },
};

interface DialogVisuAppProps {
    socket: AdminConnection;
    /** Number of this instance of devices */
    instance: number;
    onClose: () => void;
}

/** Shows the QR code from which the app "ioBroker Visu" reads its connection and that it has to open the devices */
export default function DialogVisuApp({ socket, instance, onClose }: DialogVisuAppProps): React.JSX.Element {
    const [code, setCode] = useState<VisuAppCode | null>(null);
    const [secondsLeft, setSecondsLeft] = useState(0);
    const [working, setWorking] = useState(true);
    const [error, setError] = useState('');
    const closed = useRef(false);

    const show = useCallback(async (): Promise<void> => {
        setWorking(true);
        setError('');
        try {
            const [instances, adminInstance] = await Promise.all([
                socket.getAdapterInstances(''),
                socket.getCurrentInstance().catch(() => ''),
            ]);
            const result = await buildVisuAppCode(socket, {
                instances,
                devicesInstance: instance,
                adminInstance,
                hostname: window.location.hostname,
            });
            if (closed.current) {
                return;
            }
            setCode(result);
            setSecondsLeft(VISU_APP_CODE_SECONDS);
        } catch (e) {
            setError((e as Error)?.message || String(e));
        }
        setWorking(false);
    }, [socket, instance]);

    useEffect(() => {
        closed.current = false;
        void show();
        return () => {
            closed.current = true;
        };
    }, [show]);

    // A code with the password of iobroker.pro disappears by itself. By the clock, because browsers slow down the timers
    // of hidden tabs.
    useEffect(() => {
        if (!code?.account) {
            return undefined;
        }
        const end = Date.now() + VISU_APP_CODE_SECONDS * 1_000;
        const interval = setInterval(() => {
            const left = Math.ceil((end - Date.now()) / 1_000);
            if (left > 0) {
                setSecondsLeft(left);
            } else {
                setCode(null);
            }
        }, 250);
        return () => clearInterval(interval);
    }, [code]);

    const renderCode = (result: VisuAppCode): React.JSX.Element => (
        <>
            <div>{I18n.t('visu_app_scan')}</div>
            <div style={styles.code}>
                <QRCode
                    value={result.code}
                    size={280}
                    level="M"
                    style={{ maxWidth: '100%', height: 'auto' }}
                />
            </div>
            {result.account ? (
                <div>
                    <LinearProgress
                        variant="determinate"
                        value={(secondsLeft / VISU_APP_CODE_SECONDS) * 100}
                    />
                    <div style={styles.small}>{I18n.t('visu_app_hides_in', secondsLeft)}</div>
                </div>
            ) : null}
            <div style={styles.small}>
                {I18n.t('visu_app_local')}: {result.localUrls.join(', ') || '-'}
                <br />
                {I18n.t('visu_app_remote')}:{' '}
                {result.account ? `${result.account.login} (${result.account.source})` : '-'}
            </div>
            {!result.localUrls.length ? <Alert severity="info">{I18n.t('visu_app_no_local')}</Alert> : null}
            {result.loginFor ? <Alert severity="info">{I18n.t('visu_app_login', result.loginFor)}</Alert> : null}
            {!result.account ? (
                <Alert severity="info">
                    {result.unreadable.length
                        ? I18n.t('visu_app_unreadable', result.unreadable.join(', '))
                        : I18n.t('visu_app_no_account')}
                </Alert>
            ) : null}
        </>
    );

    return (
        <Dialog
            open
            onClose={onClose}
            maxWidth="xs"
            fullWidth
        >
            <DialogTitle>{I18n.t('visu_app_title')}</DialogTitle>
            <DialogContent style={styles.content}>
                {working ? <LinearProgress /> : null}
                {error ? <Alert severity="error">{error}</Alert> : null}
                {code ? renderCode(code) : null}
            </DialogContent>
            <DialogActions>
                {!code ? (
                    <Button
                        variant="contained"
                        color="primary"
                        disabled={working}
                        startIcon={<IconQrCode />}
                        onClick={() => void show()}
                    >
                        {I18n.t('visu_app_show')}
                    </Button>
                ) : null}
                <Button
                    variant="contained"
                    color="grey"
                    startIcon={<IconClose />}
                    onClick={onClose}
                >
                    {I18n.t('Close')}
                </Button>
            </DialogActions>
        </Dialog>
    );
}
