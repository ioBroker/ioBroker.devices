import React from 'react';
import { Box, IconButton, Tooltip, Typography } from '@mui/material';
import { alpha } from '@mui/material/styles';
import { I18n, IconResult, IconTrash } from '@iobroker/gui-components';
import type { WidgetSize, WidgetInfo } from '../../../packages/dm-widgets/src/index';

/**
 * The tile of a device whose type has no widget
 *
 * @param props Properties
 * @param props.widget The device
 * @param props.size Size of its tile
 * @param props.onDelete Removes the device
 */
export function UnsupportedWidgetTile(props: {
    widget: WidgetInfo;
    size: WidgetSize;
    onDelete?: (widgetId: string | number) => void;
}): React.JSX.Element {
    const { widget, size, onDelete } = props;
    const typeName = widget.control?.type || '?';

    return (
        <Box
            id={String(widget.id)}
            sx={theme => ({
                position: 'relative',
                ...(size === '2x0.5'
                    ? { gridColumn: 'span 2', height: 80 }
                    : size === '1x0.5'
                      ? { height: 80 }
                      : size === '2x1'
                        ? { gridColumn: 'span 2', aspectRatio: '2' }
                        : { aspectRatio: '1' }),
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 1,
                p: 2,
                borderRadius: 3,
                border: '2px dashed',
                borderColor: 'error.main',
                backgroundColor: alpha(theme.palette.error.main, 0.08),
                textAlign: 'center',
                overflow: 'hidden',
            })}
        >
            {/* The cross draws itself and shakes once */}
            <IconResult
                type="error"
                fontSize={32}
                style={{ opacity: 0.7 }}
            />
            <Typography
                variant="caption"
                sx={{ color: 'error.main', fontWeight: 500, lineHeight: 1.3 }}
            >
                {I18n.t('wm_Widget type not supported').replace('%s', typeName)}
            </Typography>
            {onDelete ? (
                <Tooltip
                    title={I18n.t('wm_Delete')}
                    slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                >
                    <IconButton
                        size="small"
                        color="error"
                        onClick={() => onDelete(widget.id)}
                    >
                        <IconTrash fontSize="small" />
                    </IconButton>
                </Tooltip>
            ) : null}
        </Box>
    );
}
