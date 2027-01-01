import React from 'react';
import { Box, Fade } from '@mui/material';
import { I18n, IconConnectionState } from '@iobroker/gui-components';

/** Tells that the page shows old values, because the connection to ioBroker is lost */
export default function ConnectionBanner(props: { offline: boolean }): React.JSX.Element {
    return (
        <Box
            role="status"
            sx={{
                position: 'absolute',
                // On a phone at the bottom, above the place of the messages: at the top it hides the name of the room
                top: { xs: 'auto', sm: 8 },
                bottom: { xs: 72, sm: 'auto' },
                left: 0,
                right: 0,
                zIndex: 10,
                display: 'flex',
                justifyContent: 'center',
                pointerEvents: 'none',
            }}
        >
            <Fade
                in={props.offline}
                unmountOnExit
            >
                <Box
                    sx={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 1,
                        maxWidth: 'calc(100% - 32px)',
                        px: 2,
                        py: 0.75,
                        borderRadius: 5,
                        fontSize: 14,
                        color: 'warning.contrastText',
                        backgroundColor: 'warning.main',
                        boxShadow: 4,
                    }}
                >
                    <IconConnectionState
                        state="disconnected"
                        fontSize="small"
                    />
                    {I18n.t('wm_Connection lost, reconnecting...')}
                </Box>
            </Fade>
        </Box>
    );
}
