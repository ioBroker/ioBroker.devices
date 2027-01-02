import React, { type RefObject } from 'react';

import { Badge, Box, IconButton, InputAdornment, TextField, Toolbar, Tooltip } from '@mui/material';
import { MdAdd as IconAdd } from 'react-icons/md';
import { FaInfoCircle as IconInfo } from 'react-icons/fa';
import {
    ArrowBack as ArrowBackIcon,
    AssignmentOutlined as PassportIcon,
    Checklist as SelectIcon,
    CreateNewFolder as CreateNewFolderIcon,
    MeetingRoomOutlined as RoomsIcon,
    PlayArrow,
    QrCode2 as QrCodeIcon,
    SensorsOutlined as SensorsIcon,
    TroubleshootOutlined as DiagnosisIcon,
    VerticalSplit as VerticalSplitIcon,
} from '@mui/icons-material';
import { I18n, IconFilter, IconFolder, IconRefresh } from '@iobroker/gui-components';

import type { GroupBy } from './helpers/listGroups';
import SelectionBar from './SelectionBar';
import ViewMenu from './ViewMenu';
import { colorLinkedDevices, COMPACT_SELECTION, NARROW_TOOLBAR, styles } from '../Tabs/listDevicesStyles';

export type SplitScreen = 'off' | 'split' | 'gui';

interface FilterFieldProps {
    /** The text that is searched for */
    filter: string;
    inputRef: RefObject<HTMLInputElement | null>;
    onFilter: (text: string) => void;
}

interface ListToolbarProps extends FilterFieldProps {
    windowWidth: number;
    /** On a narrow list the filter takes the place of the buttons */
    filterOpen: boolean;
    onFilterOpen: (open: boolean) => void;
    groupBy: GroupBy;
    onGroupBy: (groupBy: GroupBy) => void;
    onExpandAll: (expanded: boolean) => void;
    /** While devices are being chosen: what can be done with them */
    selection: {
        count: number;
        hidden: number;
        busy: boolean;
        canShow: boolean;
        canHide: boolean;
        onRooms: () => void;
        onFunctions: () => void;
        onShowInGui: (show: boolean) => void;
        onClose: () => void;
    } | null;
    onSelect: () => void;
    /** Nothing can be created below the marked line */
    disabled: boolean;
    onAddDevice: () => void;
    /** Only if `linkeddevices` is installed */
    onAddLinkedDevice?: () => void;
    onAddFolder: () => void;
    /** The devices are being read */
    loading: boolean;
    onRefresh: () => void;
    noInfo: boolean;
    onNoInfo: (noInfo: boolean) => void;
    /** Number of findings of the diagnosis */
    findings: number | undefined;
    onDiagnosis: () => void;
    onFallbackSensors: () => void;
    /** Put the devices without a room into one */
    onAssignRooms: () => void;
    onPassports: () => void;
    onVisuApp: () => void;
    splitScreen: SplitScreen;
    onSplitScreen: (splitScreen: SplitScreen) => void;
}

function FilterField({
    filter,
    inputRef,
    onFilter,
    fullWidth,
}: FilterFieldProps & { fullWidth?: boolean }): React.JSX.Element {
    return (
        <TextField
            variant="standard"
            margin="dense"
            inputRef={inputRef}
            placeholder={I18n.t('Filter')}
            defaultValue={filter}
            autoFocus={fullWidth && !filter}
            fullWidth={fullWidth}
            onChange={e => onFilter(e.target.value)}
            slotProps={{
                inputLabel: {
                    shrink: true,
                },
                input: {
                    // Always rendered, so the cross of the funnel can jump away when the filter is cleared
                    endAdornment: (
                        <InputAdornment position="end">
                            <IconButton
                                size="small"
                                disabled={!filter}
                                onClick={() => {
                                    onFilter('');
                                    if (inputRef.current) {
                                        inputRef.current.value = '';
                                    }
                                }}
                            >
                                <IconFilter
                                    active={!!filter}
                                    fontSize="small"
                                />
                            </IconButton>
                        </InputAdornment>
                    ),
                },
            }}
        />
    );
}

function ExpandButtons({ onExpandAll }: Pick<ListToolbarProps, 'onExpandAll'>): React.JSX.Element {
    return (
        <>
            <Tooltip
                title={I18n.t('Expand all nodes')}
                slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
            >
                <IconButton
                    color="primary"
                    onClick={() => onExpandAll(true)}
                >
                    <IconFolder open />
                </IconButton>
            </Tooltip>
            <Tooltip
                title={I18n.t('Collapse all nodes')}
                slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
            >
                <IconButton
                    color="primary"
                    onClick={() => onExpandAll(false)}
                >
                    <IconFolder open={false} />
                </IconButton>
            </Tooltip>
        </>
    );
}

/** The right side of the toolbar: the filter and the name */
function ToolbarFilter(props: ListToolbarProps): React.JSX.Element {
    const { filter, windowWidth } = props;
    return (
        <>
            {windowWidth <= NARROW_TOOLBAR ? (
                <Tooltip
                    title={I18n.t('Filter')}
                    slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                >
                    <IconButton
                        color={filter ? 'primary' : 'inherit'}
                        onClick={() => props.onFilterOpen(true)}
                    >
                        <IconFilter active={!!filter} />
                    </IconButton>
                </Tooltip>
            ) : (
                <FilterField
                    filter={filter}
                    inputRef={props.inputRef}
                    onFilter={props.onFilter}
                />
            )}
            <div style={styles.emptyBlockFlex} />
            {props.selection && windowWidth <= COMPACT_SELECTION ? null : (
                <Box sx={styles.wrapperName}>
                    <img
                        src="./devices.svg"
                        color="primary"
                        alt="logo"
                        style={{ marginRight: 5, width: 32, height: 32 }}
                    />
                    <span>{I18n.t('Devices')}</span>
                </Box>
            )}
        </>
    );
}

/** The buttons above the device list. While devices are being chosen they make place for what can be done with them */
export default function ListToolbar(props: ListToolbarProps): React.JSX.Element {
    const { disabled, filter, groupBy, noInfo, selection, splitScreen, windowWidth } = props;

    if (windowWidth <= NARROW_TOOLBAR && props.filterOpen) {
        return (
            <Toolbar variant="dense">
                <Tooltip
                    title={I18n.t('Close')}
                    slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                >
                    <IconButton
                        edge="start"
                        onClick={() => props.onFilterOpen(false)}
                    >
                        <ArrowBackIcon />
                    </IconButton>
                </Tooltip>
                <FilterField
                    filter={filter}
                    inputRef={props.inputRef}
                    onFilter={props.onFilter}
                    fullWidth
                />
            </Toolbar>
        );
    }

    if (selection) {
        return (
            <Toolbar variant="dense">
                <div style={styles.wrapperHeadButtons}>
                    <SelectionBar
                        {...selection}
                        compact={windowWidth <= COMPACT_SELECTION}
                    />
                    <ViewMenu
                        value={groupBy}
                        onChange={props.onGroupBy}
                    />
                    <ExpandButtons onExpandAll={props.onExpandAll} />
                </div>
                <ToolbarFilter {...props} />
            </Toolbar>
        );
    }

    return (
        <Toolbar variant="dense">
            <div style={styles.wrapperHeadButtons}>
                <Tooltip
                    title={I18n.t('Create new device with Aliases')}
                    slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                >
                    <span>
                        <IconButton
                            disabled={disabled}
                            onClick={props.onAddDevice}
                        >
                            <IconAdd />
                        </IconButton>
                    </span>
                </Tooltip>
                {props.onAddLinkedDevice && (
                    <Tooltip
                        title={I18n.t('Create new device with LinkedDevices')}
                        slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                    >
                        <IconButton onClick={props.onAddLinkedDevice}>
                            <IconAdd style={{ color: colorLinkedDevices }} />
                        </IconButton>
                    </Tooltip>
                )}
                <Tooltip
                    title={I18n.t('Refresh')}
                    slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                >
                    <IconButton
                        onClick={props.onRefresh}
                        disabled={props.loading}
                    >
                        <IconRefresh
                            fontSize="inherit"
                            loading={props.loading}
                        />
                    </IconButton>
                </Tooltip>
                <Tooltip
                    title={I18n.t(noInfo ? 'Show info devices' : 'Hide info devices')}
                    slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                >
                    {/* Highlighted while the filter is active, i.e. while info devices are hidden.
                        The colour is set via `sx` (not the `color` prop) so it also reaches the
                        react-icons SVG, which does not pick up the IconButton colour variant. */}
                    <IconButton
                        sx={theme => ({
                            color: noInfo ? theme.palette.primary.main : 'inherit',
                        })}
                        onClick={() => props.onNoInfo(!noInfo)}
                    >
                        <IconInfo />
                    </IconButton>
                </Tooltip>
                <ViewMenu
                    value={groupBy}
                    onChange={props.onGroupBy}
                />
                <Tooltip
                    title={disabled ? I18n.t('Create new folder in root') : I18n.t('Create new folder')}
                    slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                >
                    <span>
                        <IconButton
                            color={disabled ? 'secondary' : 'primary'}
                            // Nobody would see the new folder in the other views
                            disabled={groupBy !== 'folder'}
                            onClick={props.onAddFolder}
                        >
                            <CreateNewFolderIcon />
                        </IconButton>
                    </span>
                </Tooltip>
                <ExpandButtons onExpandAll={props.onExpandAll} />
                <Tooltip
                    title={I18n.t('select_title')}
                    slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                >
                    <IconButton
                        aria-label={I18n.t('select_title')}
                        onClick={props.onSelect}
                    >
                        <SelectIcon />
                    </IconButton>
                </Tooltip>
                <Tooltip
                    title={I18n.t('rooms_title')}
                    slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                >
                    <IconButton
                        aria-label={I18n.t('rooms_title')}
                        onClick={props.onAssignRooms}
                    >
                        <RoomsIcon />
                    </IconButton>
                </Tooltip>
                <Tooltip
                    title={I18n.t('diagnosis_title')}
                    slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                >
                    <IconButton onClick={props.onDiagnosis}>
                        <Badge
                            color="warning"
                            badgeContent={props.findings}
                        >
                            <DiagnosisIcon />
                        </Badge>
                    </IconButton>
                </Tooltip>
                <Tooltip
                    title={I18n.t('fallback_title')}
                    slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                >
                    <IconButton onClick={props.onFallbackSensors}>
                        <SensorsIcon />
                    </IconButton>
                </Tooltip>
                <Tooltip
                    title={I18n.t('passport_title')}
                    slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                >
                    <IconButton onClick={props.onPassports}>
                        <PassportIcon />
                    </IconButton>
                </Tooltip>
                <Tooltip
                    title={I18n.t('visu_app_title')}
                    slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                >
                    <IconButton onClick={props.onVisuApp}>
                        <QrCodeIcon />
                    </IconButton>
                </Tooltip>
                <Tooltip
                    title={I18n.t(
                        splitScreen === 'off'
                            ? 'Toggle split screen'
                            : splitScreen === 'split'
                              ? 'GUI only'
                              : 'Close preview',
                    )}
                    slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                >
                    <IconButton
                        color={splitScreen !== 'off' ? 'primary' : 'inherit'}
                        onClick={() => {
                            // Cycle: off → split → gui → off
                            props.onSplitScreen(
                                splitScreen === 'off' ? 'split' : splitScreen === 'split' ? 'gui' : 'off',
                            );
                        }}
                    >
                        {splitScreen === 'gui' ? <PlayArrow sx={{ color: '#4caf50' }} /> : <VerticalSplitIcon />}
                    </IconButton>
                </Tooltip>
            </div>
            <ToolbarFilter {...props} />
        </Toolbar>
    );
}
