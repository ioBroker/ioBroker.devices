import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Box, Fade, Portal, Typography } from '@mui/material';
import { Warning } from '@mui/icons-material';
import { I18n } from '@iobroker/gui-components';

import { keepAwake } from './keepAwake';
import { getClockPlace, getDue, type WallTabletSettings } from './wallTabletSettings';
import type StateContext from './StateContext';

/** The screensaver comes slowly, a touch of the last moment still finds the page */
const FADE_IN = 1500;
/** While it goes, it still catches the click that follows the touch: that must not switch what is behind */
const FADE_OUT = 400;

/** A device whose alarm must not be hidden by the screensaver */
export interface WallTabletAlarm {
    stateId: string;
    name: string;
}

interface WallTabletProps {
    settings: WallTabletSettings;
    /** While the GUI is edited, the page stays as it is */
    paused: boolean;
    /** Goes up when something is to be seen at once, e.g. the phone rings */
    attention: number;
    alarms: WallTabletAlarm[];
    offline: boolean;
    stateContext: StateContext;
    /** Show the start page */
    onHome: () => void;
}

/** Keeps the display on, returns to the start page and shows the screensaver, see `wallTabletSettings.ts` */
export default function WallTablet(props: WallTabletProps): React.JSX.Element {
    const { settings, paused, attention, alarms, stateContext, onHome } = props;
    const [saver, setSaver] = useState(false);
    const [active, setActive] = useState<ReadonlySet<string>>(new Set());
    const lastTouch = useRef(0);
    const saverRef = useRef(false);
    const onHomeRef = useRef(onHome);
    /** Starts the waiting time again and takes the screensaver away */
    const wakeRef = useRef<() => void>(() => {});

    useEffect(() => {
        onHomeRef.current = onHome;
    }, [onHome]);

    useEffect(() => (settings.keepAwake ? keepAwake() : undefined), [settings.keepAwake]);

    useEffect(() => {
        if (paused) {
            return undefined;
        }
        let timer: ReturnType<typeof setTimeout> | undefined;
        let atHome = false;

        const showSaver = (show: boolean): void => {
            saverRef.current = show;
            setSaver(show);
        };

        const touched = (): void => {
            lastTouch.current = Date.now();
            atHome = false;
        };

        const check = (): void => {
            const full = document.fullscreenElement;
            if (full && full !== document.documentElement) {
                // Somebody watches a camera or a film
                touched();
            }
            const due = getDue(settings, Date.now() - lastTouch.current);
            if (due.home && !atHome) {
                atHome = true;
                onHomeRef.current();
            }
            if (due.screensaver && !saverRef.current) {
                showSaver(true);
            }
            clearTimeout(timer);
            timer = due.next === null ? undefined : setTimeout(check, due.next + 10);
        };

        const wake = (): void => {
            touched();
            if (saverRef.current) {
                showSaver(false);
            }
            check();
        };
        wakeRef.current = wake;

        const onActivity = (event: Event): void => {
            const mouseMoves =
                event.type === 'pointermove' &&
                (event as PointerEvent).pointerType === 'mouse' &&
                !!((event as PointerEvent).movementX || (event as PointerEvent).movementY);
            if (event.type === 'pointermove' && (event as PointerEvent).pointerType === 'mouse' && !mouseMoves) {
                // The browser reports it when the page changes under a mouse that rests
                return;
            }
            if (!saverRef.current) {
                touched();
                // Everything was already done: nothing is waiting for the next time
                if (timer === undefined) {
                    check();
                }
                return;
            }
            // A finger wakes when it is lifted, see `onPointerUp` of the screensaver
            if (event.type === 'keydown') {
                event.preventDefault();
                event.stopPropagation();
                wake();
            } else if (mouseMoves || event.type === 'wheel') {
                wake();
            }
        };

        const events = ['pointerdown', 'pointermove', 'pointerup', 'keydown', 'wheel', 'input'];
        events.forEach(name => window.addEventListener(name, onActivity, { capture: true }));
        wake();
        return () => {
            events.forEach(name => window.removeEventListener(name, onActivity, { capture: true }));
            clearTimeout(timer);
            wakeRef.current = () => {};
            showSaver(false);
        };
    }, [settings, paused]);

    // Not at the start, only when it changes
    const lastAttention = useRef(attention);
    useEffect(() => {
        if (lastAttention.current !== attention) {
            lastAttention.current = attention;
            wakeRef.current();
        }
    }, [attention]);

    const ids = [...new Set(alarms.map(alarm => alarm.stateId))].sort().join('\n');
    useEffect(() => {
        const last: Record<string, boolean | undefined> = {};
        const onChange = (id: string, state: ioBroker.State | null | undefined): void => {
            const alarm = !!state?.val;
            // A detector that has reported an alarm for days does not keep the screensaver away, only a new alarm does
            if (alarm && last[id] === false) {
                wakeRef.current();
            }
            if (last[id] !== alarm) {
                last[id] = alarm;
                setActive(new Set(Object.keys(last).filter(key => last[key])));
            }
        };
        const list = ids ? ids.split('\n') : [];
        list.forEach(id => stateContext.getState(id, onChange));
        return () => {
            list.forEach(id => stateContext.removeState(id, onChange));
            setActive(new Set());
        };
    }, [ids, stateContext]);

    const onTouchEnd = useCallback(() => wakeRef.current(), []);

    return (
        <Portal>
            <Fade
                in={saver}
                timeout={{ enter: FADE_IN, exit: FADE_OUT }}
                unmountOnExit
            >
                <Box
                    data-wm-screensaver
                    onPointerUp={onTouchEnd}
                    onPointerCancel={onTouchEnd}
                    onContextMenu={e => e.preventDefault()}
                    sx={theme => ({
                        position: 'fixed',
                        inset: 0,
                        // Above the dialogs
                        zIndex: theme.zIndex.tooltip + 100,
                        backgroundColor: '#000',
                        color: '#a9cdf0',
                        cursor: 'none',
                        userSelect: 'none',
                        touchAction: 'none',
                    })}
                >
                    <ScreensaverContent
                        clock={settings.screensaver === 'clock'}
                        language={stateContext.language}
                        alarms={alarms.filter(alarm => active.has(alarm.stateId)).map(alarm => alarm.name)}
                        offline={props.offline}
                    />
                </Box>
            </Fade>
        </Portal>
    );
}

function ScreensaverContent(props: {
    clock: boolean;
    language: string;
    alarms: string[];
    offline: boolean;
}): React.JSX.Element {
    const { clock, language, alarms, offline } = props;
    const [now, setNow] = useState(() => new Date());

    useEffect(() => {
        let timer: ReturnType<typeof setTimeout>;
        const wait = (): void => {
            timer = setTimeout(
                () => {
                    setNow(new Date());
                    wait();
                },
                60_000 - (Date.now() % 60_000) + 20,
            );
        };
        wait();
        return () => clearTimeout(timer);
    }, []);

    const { x, y } = getClockPlace(Math.floor(now.getTime() / 60_000));

    return (
        <Box
            sx={{
                position: 'absolute',
                inset: 'max(24px, 5vmin)',
                pointerEvents: 'none',
            }}
        >
            <Box
                sx={{
                    position: 'absolute',
                    left: `${x * 100}%`,
                    top: `${y * 100}%`,
                    transform: `translate(${-x * 100}%, ${-y * 100}%)`,
                    width: 'max-content',
                    maxWidth: '100%',
                    textAlign: 'center',
                }}
            >
                {clock ? (
                    <>
                        <Typography
                            component="div"
                            sx={{
                                // Narrow enough for "10:23 PM" on a phone
                                fontSize: 'clamp(48px, min(22vmin, 18vw), 220px)',
                                whiteSpace: 'nowrap',
                                fontWeight: 300,
                                lineHeight: 1.05,
                                fontVariantNumeric: 'tabular-nums',
                            }}
                        >
                            {now.toLocaleTimeString(language, { hour: '2-digit', minute: '2-digit' })}
                        </Typography>
                        <Typography
                            component="div"
                            sx={{ fontSize: 'clamp(16px, 4vmin, 36px)', opacity: 0.7 }}
                        >
                            {now.toLocaleDateString(language, { weekday: 'long', day: 'numeric', month: 'long' })}
                        </Typography>
                    </>
                ) : null}
                {alarms.map((name, i) => (
                    <Typography
                        key={i}
                        component="div"
                        role="alert"
                        sx={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 1,
                            mt: 1.5,
                            fontSize: 'clamp(20px, 5vmin, 44px)',
                            fontWeight: 600,
                            color: '#ff6b5e',
                        }}
                    >
                        <Warning fontSize="inherit" />
                        {name}
                    </Typography>
                ))}
                {offline ? (
                    <Typography
                        component="div"
                        sx={{ mt: 1.5, fontSize: 'clamp(14px, 3vmin, 24px)', color: '#e0a83a' }}
                    >
                        {I18n.t('wm_Connection lost, reconnecting...')}
                    </Typography>
                ) : null}
            </Box>
        </Box>
    );
}
