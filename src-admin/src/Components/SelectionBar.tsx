import React from 'react';

import { Button, CircularProgress, IconButton, Tooltip } from '@mui/material';
import {
    Close as IconClose,
    LightbulbOutlined as IconFunctions,
    MeetingRoomOutlined as IconRooms,
    VisibilityOffOutlined as IconHide,
    VisibilityOutlined as IconShow,
    type SvgIconComponent,
} from '@mui/icons-material';
import { I18n } from '@iobroker/gui-components';

const styles: Record<string, React.CSSProperties> = {
    count: {
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        whiteSpace: 'nowrap',
        lineHeight: 1.2,
        margin: '0 16px 0 4px',
    },
    hidden: {
        fontSize: 11,
        opacity: 0.7,
    },
    button: {
        whiteSpace: 'nowrap',
        flexShrink: 0,
        marginRight: 4,
    },
    busy: {
        flexShrink: 0,
        alignSelf: 'center',
        marginLeft: 8,
    },
};

interface SelectionBarProps {
    count: number;
    /** How many of them the filter hides now */
    hidden: number;
    /** Only icons, if there is no room for texts */
    compact: boolean;
    /** Something is being written */
    busy: boolean;
    /** Whether some of the devices are not in the GUI yet */
    canShow: boolean;
    /** Whether some of the devices are in the GUI */
    canHide: boolean;
    onRooms: () => void;
    onFunctions: () => void;
    onShowInGui: (show: boolean) => void;
    onClose: () => void;
}

/** What can be done with the chosen devices. Takes the place of the buttons in the toolbar */
export default function SelectionBar(props: SelectionBarProps): React.JSX.Element {
    const { count, hidden, compact, busy } = props;

    const renderButton = (
        text: string,
        ButtonIcon: SvgIconComponent,
        onClick: () => void,
        disabled = false,
    ): React.JSX.Element =>
        compact ? (
            <Tooltip
                title={text}
                slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
            >
                <span>
                    <IconButton
                        color="primary"
                        aria-label={text}
                        disabled={!count || busy || disabled}
                        onClick={onClick}
                    >
                        <ButtonIcon />
                    </IconButton>
                </span>
            </Tooltip>
        ) : (
            <Button
                style={styles.button}
                startIcon={<ButtonIcon />}
                disabled={!count || busy || disabled}
                onClick={onClick}
            >
                {text}
            </Button>
        );

    return (
        <>
            <Tooltip
                title={I18n.t('select_end')}
                slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
            >
                <IconButton
                    edge="start"
                    aria-label={I18n.t('select_end')}
                    onClick={props.onClose}
                >
                    <IconClose />
                </IconButton>
            </Tooltip>
            <div
                style={styles.count}
                aria-live="polite"
            >
                <b>{I18n.t('select_count', count)}</b>
                {hidden ? <span style={styles.hidden}>{I18n.t('select_hidden', hidden)}</span> : null}
            </div>
            {renderButton(I18n.t('Rooms'), IconRooms, props.onRooms)}
            {renderButton(I18n.t('Functions'), IconFunctions, props.onFunctions)}
            {renderButton(I18n.t('select_showGui'), IconShow, () => props.onShowInGui(true), !props.canShow)}
            {renderButton(I18n.t('select_hideGui'), IconHide, () => props.onShowInGui(false), !props.canHide)}
            {busy ? (
                <CircularProgress
                    size={20}
                    style={styles.busy}
                />
            ) : null}
        </>
    );
}
