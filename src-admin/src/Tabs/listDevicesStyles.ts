/** Styles, colors and widths of the device list, see `ListDevices.tsx` */
import type React from 'react';
import type { SxProps, Theme } from '@mui/material';

export const colorLinkedDevices = '#2cbd1c';
export const colorNativeDevices = '#F1C40F';

export const WIDTHS = [1350, 1050, 950, 1250, 600, 500, 450];

/**
 * Minimum windowWidth to show each optional column.
 *  Hide order (first hidden as screen shrinks): Function → Room → Type → States
 */
export const COL_FUNC = 1250;
export const COL_ROOM = 1100;
export const COL_TYPE = 1000;
export const COL_STATES = 900;

/** Up to this windowWidth the toolbar has no room for the filter field beside the buttons */
export const NARROW_TOOLBAR = 700;

/** Up to this windowWidth the buttons for the chosen devices have no texts */
export const COMPACT_SELECTION = 1300;

/** Room for the checkbox before every line, in pixels */
export const CHECKBOX_WIDTH = 28;

const IS_CHROME = /Chrome/.test(navigator.userAgent) && /Google Inc/.test(navigator.vendor);

export const styles = {
    tab: {
        width: '100%',
        height: '100%',
    },
    paperTable: {
        width: '100%',
        height: 'calc(100% - 57px)',
        overflowX: 'hidden',
        overflowY: 'auto',
        marginTop: 5,
    },
    tableIconImg: {
        width: 20,
        height: 20,
    },
    tableIcon: (theme: Theme) => ({
        width: 24,
        height: 24,
        display: 'flex',
        p: '2px',
        background: theme.palette.mode === 'dark' ? '#3b3b3b' : '#e0e0e0',
        borderRadius: '3px',
        alignItems: 'center',
        justifyContent: 'center',
        color: theme.palette.mode === 'dark' ? '#FFF' : '#000',
    }),
    tableNameCell: {
        whiteSpace: 'nowrap',
        width: IS_CHROME ? undefined : 150,
        textOverflow: 'ellipsis',
    },
    hiddenFilter: {
        margin: '2px 0 2px 8px',
        maxWidth: 160,
    },
    headerCell: {
        fontWeight: 'bold',
    },
    tableExpandIconCell: {
        padding: 0,
        width: 40,
    },
    tableIconCell: {
        padding: 0,
        width: 40,
    },
    buttonsCellHeader: {
        width: 124,
    },
    toggleCellHeader: {
        width: 60,
        padding: 0,
    },
    toggleCell: {
        width: 60,
        padding: '0 !important',
    },
    buttonsCell: {
        width: IS_CHROME ? undefined : 124,
        padding: '0 !important',
    },
    enumsEdit: {
        minHeight: 20,
        minWidth: 100,
        textAlign: 'left',
        justifyContent: 'left',
        p: '3px',
        whiteSpace: 'nowrap',
        '&:hover, &$focusVisible': {
            zIndex: 1,
            opacity: 0.7,
            borderRadius: '3px',
            background: 'gray',
        },
    },
    wrapperButtonEnum: {
        maxWidth: 200,
        display: 'flex',
        overflow: 'hidden',
    },
    wrapperButton: {
        display: 'flex',
        justifyContent: 'flex-end',
        width: 136,
    },
    emptyBlock: {
        width: 34,
    },
    displayFlex: {
        display: 'flex',
        alignItems: 'center',
    },
    iconCommon: {
        width: 20,
        height: 20,
        position: 'absolute',
        top: 10,
        left: 8,
        opacity: 0.8,
    },
    iconStyle: {
        position: 'relative',
        minWidth: 24,
    },
    fontStyle: {
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        fontWeight: 'bold',
        '@media screen and (max-width: 440px)': {
            fontSize: 11,
        },
    },
    wrapperTitleAndId: {
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        '@media screen and (max-width: 360px)': {
            maxWidth: 120,
        },
        '@media screen and (max-width: 440px)': {
            maxWidth: 150,
        },
        '@media screen and (max-width: 500px)': {
            maxWidth: 200,
        },
    },
    fontStyleId: {
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        fontWeight: 'bold',
        fontSize: 9,
        opacity: 0.6,
        fontStyle: 'italic',
        '@media screen and (max-width: 440px)': {
            fontSize: 7,
        },
    },
    wrapperIconEnumCell: {
        display: 'flex',
        alignItems: 'center',
        marginLeft: 3,
        marginRight: 3,
    },
    enumIcon: {
        width: 16,
        height: 16,
    },
    iconInSelect: {
        marginRight: 4,
    },
    nameEnumCell: {
        marginLeft: 3,
    },
    emptyBlockFlex: {
        flexGrow: 1,
    },
    wrapperName: {
        fontWeight: 800,
        display: 'flex',
        alignItems: 'center',
        mr: '10px',
        '@media screen and (max-width: 700px)': {
            ml: '10px',
        },
        '@media screen and (max-width: 440px)': {
            '& span': {
                display: 'none',
            },
        },
    },
    table: (theme: Theme) => ({
        '& th': {
            // Taken from the palette instead of being picked per theme name: the previous list only
            // knew "dark" and "blue", so every new theme - "modernDark" above all - fell into the
            // final branch and got a white header on a dark table.
            background: theme.palette.background.paper,
        },
    }),
    spaceBetween: {
        justifyContent: 'space-between',
    },
    iconWrapper: {
        display: 'flex',
        alignItems: 'center',
    },
    iconStyleType: {
        width: 16,
        height: 16,
        margin: '0 3px',
    },
    emptyIcon: {
        width: 16,
        height: 16,
        margin: '0 3px',
    },
    typeCellNameAndIcon: {
        display: 'flex',
        alignItems: 'center',
    },
    hoverRow: (theme: Theme) => ({
        // Safari: `transform: scale(1)` promotes every row to its own compositing layer
        // (~one GPU layer per device row), and the animated `::after` overlay forces a
        // full-width row repaint on hover — together they make the list very laggy in Safari
        // (fine in Firefox/Chrome). Plain row-background hover keeps it cheap. Also fixes the
        // dark-mode "big block" hover artifact (#464).
        '&:hover': {
            // Theme-aware hover: a fixed white overlay is nearly invisible on light themes,
            // so use the MUI action.hover token (as elsewhere in this app) which adapts to
            // the palette mode.
            background: theme.palette.action.hover,
        },
    }),
    selected: (theme: Theme) => ({
        background: theme.palette.mode === 'dark' ? theme.palette.primary.dark : theme.palette.primary.light,
    }),
    checkbox: {
        position: 'absolute',
        left: 4,
        top: '50%',
        transform: 'translateY(-50%)',
        padding: 4,
    },
    /** Takes the width of its content, but no height */
    widthOnly: {
        height: 0,
        overflow: 'hidden',
        visibility: 'hidden',
    },
    wrapperHeadButtons: {
        display: 'flex',
        overflowY: 'auto',
        marginRight: 'auto',
    },
    searchText: {
        color: 'orange',
    },
    textStyle: {
        overflow: 'hidden',
        whiteSpace: 'nowrap',
        padding: '0 16px 0 16px',
    },
    cell: {
        paddingTop: 0,
        paddingRight: 24,
        paddingBottom: 0,
    },
    cellMobile: {
        paddingTop: 6,
        paddingRight: 24,
        paddingBottom: 6,
    },
} satisfies Record<string, React.CSSProperties | SxProps<Theme>>;
