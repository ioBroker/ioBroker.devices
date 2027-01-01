import React from 'react';
import { Box, IconButton, Typography } from '@mui/material';
import { Close } from '@mui/icons-material';
import { Types } from '@iobroker/type-detector';
import { I18n } from '@iobroker/gui-components';
import {
    WidgetClock,
    WidgetWeather,
    WidgetIframe,
    WidgetWind,
    WidgetGauge,
    WidgetUniversal,
    WidgetPresence,
    WidgetEnergyFlow,
    WidgetTesseract,
    WidgetMarkdown,
    WidgetPlugin,
    WidgetWebComponent,
} from './Widgets';
import type StateContext from './StateContext';
import type { AclLevel } from './acl';
import type {
    WidgetSettingsBase,
    CustomWidgetBase,
    CategoryInfo,
    WidgetInfo,
    CustomWidgetPlugin,
    CustomWidgetWebComponent,
} from '../../../packages/dm-widgets/src/index';
import { getTileStyleCompact } from './Widgets/tileStyles';

/** Build a minimal WidgetInfo for a custom widget so it can use WidgetGeneric's lifecycle */
function buildCustomWidgetInfo(def: CustomWidgetBase): WidgetInfo {
    return {
        type: 'widget',
        id: def.id,
        name: def.name || '',
        control: {
            states: [],
            type: Types.info,
            storeId: '',
            parentId: '',
            deviceId: '',
            channelId: '',
        },
    };
}

/**
 * A line break in the grid, only to be seen while the page is configured
 *
 * @param props Properties
 * @param props.onRemove Removes the line break
 */
function NewLineTile(props: { onRemove: () => void }): React.JSX.Element {
    return (
        <Box sx={theme => getTileStyleCompact(theme)}>
            <Box
                sx={theme => ({
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    boxSizing: 'border-box',
                    width: '100%',
                    aspectRatio: '1',
                    border: '2px dashed',
                    borderColor: theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.2)' : 'rgba(0,0,0,0.15)',
                    borderRadius: 'inherit',
                    gap: 0.5,
                })}
            >
                <Typography sx={{ fontSize: 'max(36px, 20cqi)', lineHeight: 1, opacity: 0.4 }}>⏎</Typography>
                <Typography
                    variant="caption"
                    sx={{ opacity: 0.3, userSelect: 'none', fontSize: 'max(0.6rem, 3cqi)' }}
                >
                    {I18n.t('wm_New line')}
                </Typography>
            </Box>
            <IconButton
                size="small"
                onClick={() => props.onRemove()}
                sx={{
                    position: 'absolute',
                    top: 6,
                    right: 6,
                    p: '3px',
                    opacity: 0,
                    '&:hover': { opacity: 1 },
                    '.MuiBox-root:hover > &': { opacity: 0.7 },
                }}
            >
                <Close sx={{ fontSize: 16 }} />
            </IconButton>
        </Box>
    );
}

interface CustomWidgetTileProps {
    def: CustomWidgetBase;
    /** What the user may do with it */
    aclLevel: AclLevel;
    /** The widget has asked to be hidden */
    hidden: boolean;
    stateContext: StateContext;
    /** The page on which the widget is, and what the 3D view of the home needs */
    categoryId: string;
    categories: CategoryInfo[];
    widgets: WidgetInfo[];
    widgetSettings: Record<string, WidgetSettingsBase>;
    onNavigate: (category: CategoryInfo) => void;
    onHide: (id: string, hide: boolean) => void;
    onOpenSettings?: () => void;
    onRemove?: () => void;
    openDialogId?: string | null;
    onOpenWidgetDialog?: (dialogId: string) => void;
    onCloseWidgetDialog?: () => void;
}

/** The widget of the type that the user has chosen, `null` for a type that this version does not know */
function getContent(props: CustomWidgetTileProps): React.JSX.Element | null {
    const { def, aclLevel, onRemove } = props;
    // What every widget gets
    const common = {
        widget: buildCustomWidgetInfo(def),
        settings: def,
        stateContext: props.stateContext,
        onOpenSettings: props.onOpenSettings,
        onHide: props.onHide,
    };
    // For the widgets with a dialog that can be opened by a link
    const dialog = {
        openDialogId: props.openDialogId,
        onOpenWidgetDialog: props.onOpenWidgetDialog,
        onCloseWidgetDialog: props.onCloseWidgetDialog,
    };

    switch (def.type) {
        case 'clock':
            return <WidgetClock {...common} />;
        case 'weather':
            return <WidgetWeather {...common} />;
        case 'iframe':
            return (
                <WidgetIframe
                    {...common}
                    {...dialog}
                />
            );
        case 'wind':
            return <WidgetWind {...common} />;
        case 'gauge':
            return <WidgetGauge {...common} />;
        case 'universal':
            return (
                <WidgetUniversal
                    {...common}
                    aclLevel={aclLevel}
                />
            );
        case 'presence':
            return <WidgetPresence {...common} />;
        case 'markdown':
            return (
                <WidgetMarkdown
                    {...common}
                    {...dialog}
                />
            );
        case 'energyFlow':
            return <WidgetEnergyFlow {...common} />;
        case 'tesseract':
            return (
                <WidgetTesseract
                    {...common}
                    categoryId={props.categoryId}
                    categories={props.categories}
                    widgets={props.widgets}
                    widgetSettings={props.widgetSettings}
                    onNavigate={props.onNavigate}
                />
            );
        case 'plugin':
            return (
                <WidgetPlugin
                    {...common}
                    {...dialog}
                    settings={def as CustomWidgetPlugin}
                    onRemove={onRemove}
                />
            );
        case 'webComponent':
            return (
                <WidgetWebComponent
                    {...common}
                    settings={def as CustomWidgetWebComponent}
                    aclLevel={aclLevel}
                    onRemove={onRemove}
                />
            );
        case 'newline':
            return onRemove ? <NewLineTile onRemove={onRemove} /> : <Box />;
        default:
            return null;
    }
}

/**
 * The tile of a widget that the user has added to the page
 *
 * @param props Properties
 */
export function CustomWidgetTile(props: CustomWidgetTileProps): React.JSX.Element | null {
    const content = getContent(props);
    // The class "widget-custom" is what the GroupedContent CSS :has([class^="widget-"]) looks for
    // (otherwise the group is hidden in play mode)
    return content ? (
        <div
            className="widget-custom"
            style={props.hidden ? { display: 'none' } : undefined}
        >
            {content}
        </div>
    ) : null;
}
