import React, { useEffect, useState } from 'react';
import { Box, Button, LinearProgress, Typography } from '@mui/material';
import {
    DevicesOther as IconDevices,
    MeetingRoomOutlined as IconRoom,
    Visibility as IconShow,
} from '@mui/icons-material';
import { I18n, type Connection } from '@iobroker/gui-components';

import type { RoomSearchResult } from '../Components/helpers/roomSuggestions';
import { requestRooms } from '../Dialogs/roomRequest';

interface StartHintProps {
    socket: Connection;
    /** Instance of this adapter, e.g. `devices.0` */
    instance: string;
    /** Show all devices that nobody has decided about */
    onShowAll: () => void;
    /** Open the dialog that puts these devices into rooms */
    onRooms: (result: RoomSearchResult) => void;
}

/** On a start page without any device, for those who may configure: what there is and how to get it here */
export default function StartHint({ socket, instance, onShowAll, onRooms }: StartHintProps): React.JSX.Element {
    const [result, setResult] = useState<RoomSearchResult | null>(null);
    const [error, setError] = useState('');

    useEffect(() => {
        let closed = false;
        requestRooms(socket, instance)
            .then(answer => !closed && setResult(answer))
            .catch((e: unknown) => !closed && setError((e as Error)?.message || String(e)));
        return () => {
            closed = true;
        };
    }, [socket, instance]);

    /** Nothing shows these, whatever is set: without a room the widgets do not know them */
    const withoutRoom = result?.devices.filter(device => !device.known).length || 0;
    const hidden = result?.hidden || 0;
    const found = hidden + withoutRoom;

    return (
        <Box
            sx={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 1.5,
                maxWidth: 440,
                // In the middle of an empty page, below the rooms of another one
                m: 'auto',
                px: 2,
                py: 4,
                textAlign: 'center',
            }}
        >
            <IconDevices sx={{ fontSize: 56, color: 'primary.main', opacity: 0.8 }} />
            {result ? (
                <>
                    <Typography variant="h6">
                        {found === 1
                            ? I18n.t('wm_start_found_one')
                            : I18n.t(found ? 'wm_start_found' : 'wm_start_none', found)}
                    </Typography>
                    <Typography
                        variant="body2"
                        sx={{ color: 'text.secondary' }}
                    >
                        {withoutRoom
                            ? I18n.t('wm_start_withoutRoom', withoutRoom)
                            : I18n.t(hidden ? 'wm_start_hide' : 'wm_start_none_help')}
                    </Typography>
                    <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 1, mt: 1 }}>
                        {hidden ? (
                            <Button
                                variant="contained"
                                startIcon={<IconShow />}
                                onClick={() => {
                                    onShowAll();
                                    if (withoutRoom) {
                                        onRooms(result);
                                    }
                                }}
                            >
                                {I18n.t('wm_start_showAll')}
                            </Button>
                        ) : null}
                        {withoutRoom ? (
                            <Button
                                variant={hidden ? 'outlined' : 'contained'}
                                startIcon={<IconRoom />}
                                onClick={() => onRooms(result)}
                            >
                                {I18n.t('rooms_title')}
                            </Button>
                        ) : null}
                    </Box>
                </>
            ) : (
                <>
                    <Typography sx={{ color: 'text.secondary' }}>{error || I18n.t('rooms_searching')}</Typography>
                    {error ? null : <LinearProgress sx={{ width: 200 }} />}
                </>
            )}
        </Box>
    );
}
