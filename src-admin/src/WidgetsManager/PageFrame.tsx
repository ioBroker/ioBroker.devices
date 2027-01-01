import React from 'react';
import { Box } from '@mui/material';
import { WM_CONTENT_CLASS } from './Category';

/**
 * The box around everything the widget GUI shows, in the colors of its theme.
 *
 * The outer admin/GenericApp theme leaks colours into this subtree via CSS inheritance — MUI's inner ThemeProvider
 * only re-styles styled components, not the wrapping div or things behind transparent widget backgrounds. Paint
 * the box explicitly AND force the common MUI surface colours (paper / text.secondary) on every descendant so e.g.
 * Hell theme on a dark-mode admin doesn't show through transparent tile overlays.
 *
 * @param props Properties
 * @param props.transparent The app draws the page behind a tile
 * @param props.faded The values are old, but the page can still be read and left
 * @param props.children The page
 */
export function PageFrame(props: {
    transparent: boolean;
    faded: boolean;
    children: React.ReactNode;
}): React.JSX.Element {
    const { transparent, faded, children } = props;
    return (
        <Box
            sx={theme => ({
                width: '100%',
                height: '100%',
                color: theme.palette.text.primary,
                // The app draws the page behind a tile
                backgroundColor: transparent ? 'transparent' : theme.palette.background.default,
                // Repaint paper-backed surfaces (Cards, Menus inline, etc.) so widget
                // backgrounds that use `background.paper` don't leak the outer dark
                // shade through. Limited to children of this container, so dialogs
                // rendered in a Portal at the document root are unaffected.
                '& .MuiPaper-root': {
                    backgroundColor: theme.palette.background.paper,
                    color: theme.palette.text.primary,
                },
                // CSS custom properties — picked up by MUI 5 when CssVarsProvider is
                // active and by any consumer that reads them directly.
                '--mui-palette-mode': theme.palette.mode,
                '--mui-palette-background-default': theme.palette.background.default,
                '--mui-palette-background-paper': theme.palette.background.paper,
                '--mui-palette-text-primary': theme.palette.text.primary,
                '--mui-palette-text-secondary': theme.palette.text.secondary,
                '--mui-palette-divider': theme.palette.divider,
                position: 'relative',
                // The values are old, but the page can still be read and left
                [`& .${WM_CONTENT_CLASS}`]: {
                    transition: 'opacity 0.3s ease',
                    ...(faded ? { opacity: 0.45, filter: 'grayscale(0.7)' } : {}),
                },
            })}
        >
            {children}
        </Box>
    );
}

/**
 * A message instead of the page, when there is nothing to show
 *
 * @param props Properties
 * @param props.text The message
 * @param props.icon Symbol above it
 */
export function PageNotice(props: { text: string; icon?: React.ReactNode }): React.JSX.Element {
    return (
        <div
            style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                width: '100%',
                height: '100%',
                padding: 16,
                boxSizing: 'border-box',
                textAlign: 'center',
            }}
        >
            {props.icon}
            <div style={{ opacity: 0.5 }}>{props.text}</div>
        </div>
    );
}
