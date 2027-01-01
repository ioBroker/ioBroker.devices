import React from 'react';

import { Box } from '@mui/material';
import { KeyboardArrowRight as IconArrow } from '@mui/icons-material';
import { Icon, IconFolder, Utils } from '@iobroker/gui-components';

import type { ListItem } from '../types';

const styles: Record<string, React.CSSProperties> = {
    root: {
        position: 'relative',
        width: 36,
        height: 36,
        cursor: 'pointer',
    },
    folder: {
        width: 36,
        height: 36,
    },
    onFolder: {
        width: 18,
        height: 18,
        position: 'absolute',
        top: 11,
        left: 8,
        pointerEvents: 'none',
    },
    inFolder: {
        display: 'block',
        width: 18,
        height: 18,
    },
    tile: {
        width: 32,
        height: 32,
        margin: 2,
        borderRadius: 6,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
    },
    inTile: {
        width: 26,
        height: 26,
    },
    // One or two characters (e.g. an emoji) instead of a picture
    text: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        lineHeight: 1,
        // `Icon` moves texts up by 8 pixels
        marginTop: 0,
    },
    arrow: {
        position: 'absolute',
        top: 9,
        left: -17,
        width: 18,
        height: 18,
    },
};

/**
 * The symbol lies on the front flap of the folder and folds down with it: the flap of the open `IconFolder` leans by
 * 30 degrees and is 10 pixels high. The times are those of the flap.
 */
const ON_FLAP = {
    open: {
        transform: 'translate(2px, 3.4px) skewX(-30deg) scale(1.1, 0.58)',
        transition: 'transform 0.32s cubic-bezier(0.3, 1.35, 0.5, 1)',
    },
    closed: { transform: 'none', transition: 'transform 0.22s cubic-bezier(0.4, 0, 0.2, 1)' },
} as const;

/** Size of a symbol in the tile of a group, for symbols that are components and not pictures */
export const GROUP_ICON_STYLE = styles.inTile;

interface FolderIconProps {
    icon?: ListItem['icon'];
    /** Color of the folder or tile */
    color: string;
    open: boolean;
    /** Nothing in it, or only shown because of its content */
    faded?: boolean;
    /** A room, function or type: a tile with a big symbol instead of a folder with a small one */
    group?: boolean;
    /** Whether the group has something to open */
    canOpen?: boolean;
    onClick: () => void;
}

/** The symbol of a folder, or of a room, function or type in the device list */
export default function FolderIcon({
    icon,
    color,
    open,
    faded,
    group,
    canOpen,
    onClick,
}: FolderIconProps): React.JSX.Element {
    // Symbols take over the text color, and that of the list is a gray that nobody can see on a blue folder
    const contrast = Utils.invertColor(color, true);
    const opacity = faded ? 0.5 : 1;

    if (!group) {
        return (
            <div
                style={{ ...styles.root, opacity }}
                onClick={onClick}
            >
                <IconFolder
                    open={open}
                    style={{ ...styles.folder, color }}
                />
                {icon ? (
                    <Box
                        style={styles.onFolder}
                        sx={{
                            ...(open ? ON_FLAP.open : ON_FLAP.closed),
                            '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
                        }}
                    >
                        <Icon
                            style={{ ...styles.inFolder, color: contrast }}
                            styleUTF8={{ ...styles.inFolder, ...styles.text, color: contrast, fontSize: 14 }}
                            src={icon}
                        />
                    </Box>
                ) : null}
            </div>
        );
    }

    return (
        <div
            style={styles.root}
            onClick={onClick}
        >
            {canOpen ? (
                <Box
                    component={IconArrow}
                    style={{ ...styles.arrow, transform: open ? 'rotate(90deg)' : undefined }}
                    sx={{
                        color: 'text.primary',
                        opacity: 0.7,
                        transition: 'transform 0.2s ease-out',
                        '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
                    }}
                />
            ) : null}
            <div style={{ ...styles.tile, background: color, color: contrast, opacity }}>
                {icon ? (
                    <Icon
                        style={styles.inTile}
                        styleUTF8={{ ...styles.inTile, ...styles.text, fontSize: 20 }}
                        src={icon}
                    />
                ) : (
                    <IconFolder
                        open={open}
                        style={styles.inTile}
                    />
                )}
            </div>
        </div>
    );
}
