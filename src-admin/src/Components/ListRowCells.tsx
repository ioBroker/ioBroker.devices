import React from 'react';
import type { Types } from '@iobroker/type-detector';

import { Box, ButtonBase, IconButton, ListItemIcon, Tooltip } from '@mui/material';
import { MdModeEdit as IconEdit } from 'react-icons/md';
import { AssignmentOutlined as PassportIcon, FileCopy as CopyIcon, type SvgIconComponent } from '@mui/icons-material';
import { I18n, Icon, IconTrash, Utils } from '@iobroker/gui-components';

import type { ListItem, PatternControlEx } from '../types';
import { isGroupId, type GroupBy } from './helpers/listGroups';
import { getIconForRole } from './helpers/roleIcons';
import FolderIcon from './FolderIcon';
import TypeIcon from './TypeIcon';
import TYPE_OPTIONS, { ICONS_TYPE, type ApplicationType } from './TypeOptions';
import { styles } from '../Tabs/listDevicesStyles';

/**
 * The contents of the cells in a row of the device list, see `ListDevices.createRow`.
 *
 * The list keeps the drawn rows: whatever these components show must be in the `deps` of `ListDevices.renderRow`.
 */
type Objects = Record<string, ioBroker.Object>;

/** The names of rooms or functions with their icons */
export function EnumNames({ ids, objects }: { ids: string[]; objects: Objects }): React.JSX.Element[] {
    return ids.map(id => {
        const icon = Utils.getObjectIcon(id, objects[id]);
        return (
            <div
                style={styles.wrapperIconEnumCell}
                key={id}
            >
                {icon && (
                    <Icon
                        style={styles.enumIcon}
                        src={icon}
                        alt={id}
                    />
                )}
                <div style={styles.nameEnumCell}>{Utils.getObjectName(objects, id, I18n.getLanguage())}</div>
            </div>
        );
    });
}

/** The rooms or functions of a device as a button to change them */
export function EnumButton({
    ids,
    objects,
    onClick,
}: {
    ids: string[];
    objects: Objects;
    onClick: () => void;
}): React.JSX.Element {
    const content = (
        <EnumNames
            ids={ids}
            objects={objects}
        />
    );

    return (
        <Tooltip
            title={content}
            slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
        >
            <ButtonBase
                focusRipple
                onClick={onClick}
                sx={styles.enumsEdit}
            >
                <div style={styles.wrapperButtonEnum}>{content}</div>
            </ButtonBase>
        </Tooltip>
    );
}

/** The type of a device and the systems that support it */
export function TypeName({ type }: { type: Types }): React.JSX.Element {
    return (
        <div style={{ ...styles.wrapperIconEnumCell, ...styles.spaceBetween }}>
            <div style={styles.typeCellNameAndIcon}>
                <TypeIcon
                    style={styles.enumIcon}
                    type={type}
                />
                <div style={styles.nameEnumCell}>{I18n.t(`type-${type}`)}</div>
            </div>
            <div style={styles.iconWrapper}>
                {TYPE_OPTIONS[type]
                    ? Object.keys(TYPE_OPTIONS[type]).map(key =>
                          TYPE_OPTIONS[type][key as ApplicationType] ? (
                              <Icon
                                  key={key}
                                  style={styles.iconStyleType}
                                  src={ICONS_TYPE[key as ApplicationType]}
                                  title={I18n.t('Supported by "%s"', key)}
                              />
                          ) : (
                              <div
                                  key={key}
                                  style={styles.emptyIcon}
                              />
                          ),
                      )
                    : null}
            </div>
        </div>
    );
}

/**
 * Icon for a detected device derived from the role/unit of its primary state — the same
 * mapping the widget manager uses, so a device looks the same in both views.
 *
 * @param device Detected device
 * @param objects All objects
 * @returns Icon component, or null when no pattern matches
 */
function getRoleIcon(device: PatternControlEx, objects: Objects): SvgIconComponent | null {
    const state = device.states.find(s => s.id && s.name === 'ACTUAL') || device.states.find(s => s.id);
    const common = state?.id ? (objects[state.id] as ioBroker.StateObject | undefined)?.common : undefined;
    if (!common) {
        return null;
    }
    const icon = getIconForRole(common.role || '', common.unit || '');
    if (icon) {
        return icon;
    }
    // Aliases often carry only a generic `state` role; the meaningful one sits on the physical
    // source. That is also the role the backend hands to the GUI, so following it keeps both views in sync.
    const aliasId = common.alias?.id;
    const targetId = typeof aliasId === 'object' ? aliasId?.read : aliasId;
    const target = targetId ? (objects[targetId] as ioBroker.StateObject | undefined)?.common : undefined;
    return target ? getIconForRole(target.role || '', target.unit || '') : null;
}

/** The text with the part that was searched for marked in it */
function markFound(text: string, search: string): string | React.JSX.Element[] {
    const pos = search ? text.toLowerCase().indexOf(search) : -1;
    if (pos === -1) {
        return text;
    }
    return [
        <span key="0">{text.substring(0, pos)}</span>,
        <span
            key="1"
            style={styles.searchText}
        >
            {text.substring(pos, pos + search.length)}
        </span>,
        <span key="2">{text.substring(pos + search.length)}</span>,
    ];
}

/** A folder that the list made by itself: it has no object */
function isOwnFolder({ id }: ListItem): boolean {
    return id === 'alias.0.automatically_detected' || id === 'alias.0.linked_devices';
}

interface RowNameProps {
    item: ListItem;
    /** Not for folders */
    device: PatternControlEx | undefined;
    objects: Objects;
    /** The text that is searched for */
    search: string;
    groupBy: GroupBy;
    /** The color that the user has chosen */
    background: string | undefined | null;
    folderColor: string;
    /** Number of devices and folders below a folder */
    count: number;
    expanded: boolean;
    onToggle: () => void;
}

/** The icon, the name and the ID of a device or folder */
export function RowName(props: RowNameProps): React.JSX.Element {
    const { item, device, objects, search, groupBy, background } = props;
    const title = markFound(item.title, search);
    const searchId = markFound(item.id, search);
    const color = Utils.invertColor(background || '', true);

    const allHidden = !!item.hasVisibleChildren && !item.visible;
    const isEmpty = !props.count;
    const searchStyle: React.CSSProperties = allHidden || (isEmpty && item.type === 'folder') ? { opacity: 0.5 } : {};

    // Prefer the role/unit based symbol the GUI uses for this device (a sun for illuminance, a
    // thermometer for temperature, …). Only as a fallback: an explicitly configured object icon
    // always wins, and without a role match the device type icon is still used.
    const roleIconComp = !item.icon && device ? getRoleIcon(device, objects) : null;
    const roleIcon = roleIconComp ? { Comp: roleIconComp } : null;
    const idShown = !item.showId && !isOwnFolder(item);

    return (
        <div style={styles.displayFlex}>
            <ListItemIcon style={styles.iconStyle}>
                {item.type === 'folder' ? (
                    <FolderIcon
                        icon={item.icon}
                        color={props.folderColor}
                        open={props.expanded}
                        faded={isEmpty || allHidden}
                        group={isGroupId(item.id)}
                        canOpen={!isEmpty}
                        onClick={props.onToggle}
                    />
                ) : (
                    <Tooltip
                        title={
                            item.groupMember
                                ? I18n.t('view_member', item.groupMember)
                                : groupBy === 'type'
                                  ? ''
                                  : I18n.t('You can drag & drop device')
                        }
                        slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                    >
                        <Box
                            style={{ background: background || undefined }}
                            sx={styles.tableIcon}
                        >
                            {roleIcon ? (
                                <roleIcon.Comp style={{ ...styles.tableIconImg, color }} />
                            ) : (
                                <TypeIcon
                                    src={item.icon}
                                    style={{ ...styles.tableIconImg, color }}
                                    // DeviceTypeIcon ignores `src` as soon as `type` is set,
                                    // which silently dropped the icon the user picked for
                                    // the widget. Fall back to the type icon only.
                                    // The role can be one of a state (`button.press`), which
                                    // is no type and would be shown as the letter "B".
                                    type={item.icon ? undefined : device?.type || (item.role as Types)}
                                />
                            )}
                        </Box>
                    </Tooltip>
                )}
            </ListItemIcon>
            <Tooltip
                title={
                    <div>
                        <div>
                            <span style={{ marginRight: 8 }}>{I18n.t('Name')}:</span>
                            {title}
                        </div>
                        {idShown && <div>{`${I18n.t('Id')}: ${item.id}`}</div>}
                    </div>
                }
                slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
            >
                <Box sx={styles.wrapperTitleAndId}>
                    <Box
                        style={{ ...styles.textStyle, ...searchStyle }}
                        sx={styles.fontStyle}
                    >
                        {title}
                    </Box>
                    {idShown && (
                        <Box
                            style={{ ...styles.textStyle, ...searchStyle }}
                            sx={styles.fontStyleId}
                        >
                            {searchId}
                        </Box>
                    )}
                </Box>
            </Tooltip>
        </div>
    );
}

interface DeviceButtonsProps {
    /** Only the devices of this adapter can be deleted */
    canDelete: boolean;
    /** The dialog to delete it is open */
    deleting: boolean;
    onPassport: () => void;
    onCopy: (e: React.MouseEvent<HTMLButtonElement>) => void;
    onEdit: (e: React.MouseEvent<HTMLButtonElement>) => void;
    onDelete: () => void;
}

/** The buttons in the row of a device */
export function DeviceButtons(props: DeviceButtonsProps): React.JSX.Element {
    return (
        <div style={styles.wrapperButton}>
            <Tooltip
                title={I18n.t('passport_open')}
                slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
            >
                <IconButton
                    size="small"
                    style={styles.emptyBlock}
                    onClick={props.onPassport}
                >
                    <PassportIcon />
                </IconButton>
            </Tooltip>
            <Tooltip
                title={I18n.t('Copy device')}
                slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
            >
                <IconButton
                    size="small"
                    style={styles.emptyBlock}
                    onClick={props.onCopy}
                >
                    <CopyIcon />
                </IconButton>
            </Tooltip>
            <Tooltip
                title={I18n.t('Edit states')}
                slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
            >
                <IconButton
                    size="small"
                    style={styles.emptyBlock}
                    onClick={props.onEdit}
                >
                    <IconEdit />
                </IconButton>
            </Tooltip>
            {props.canDelete ? (
                <Tooltip
                    title={I18n.t('Delete device with all states')}
                    slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                >
                    <IconButton
                        style={styles.emptyBlock}
                        size="small"
                        onClick={props.onDelete}
                    >
                        <IconTrash
                            fontSize="inherit"
                            open={props.deleting}
                        />
                    </IconButton>
                </Tooltip>
            ) : (
                <div style={styles.emptyBlock} />
            )}
        </div>
    );
}

interface FolderButtonsProps {
    item: ListItem;
    isEmpty: boolean;
    /** The dialog to delete it is open */
    deleting: boolean;
    onImport: () => void;
    onEdit: () => void;
    onDelete: () => void;
}

/** The buttons in the row of a folder */
export function FolderButtons(props: FolderButtonsProps): React.JSX.Element {
    const { item } = props;
    return (
        <>
            {item.importer && (
                <div style={styles.wrapperButton}>
                    <Tooltip
                        title={I18n.t('Importer')}
                        slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                    >
                        <IconButton
                            style={styles.emptyBlock}
                            size="small"
                            onClick={props.onImport}
                        >
                            <CopyIcon />
                        </IconButton>
                    </Tooltip>
                    <div style={styles.emptyBlock} />
                    <div style={styles.emptyBlock} />
                </div>
            )}
            {!item.noEdit && !isOwnFolder(item) && (
                <div style={styles.wrapperButton}>
                    <Tooltip
                        title={I18n.t('Edit folder')}
                        slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                    >
                        <IconButton
                            style={styles.emptyBlock}
                            size="small"
                            onClick={props.onEdit}
                        >
                            <IconEdit />
                        </IconButton>
                    </Tooltip>
                    {props.isEmpty ? (
                        <Tooltip
                            title={I18n.t('Delete folder')}
                            slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                        >
                            <IconButton
                                style={styles.emptyBlock}
                                size="small"
                                onClick={props.onDelete}
                            >
                                <IconTrash
                                    fontSize="inherit"
                                    open={props.deleting}
                                />
                            </IconButton>
                        </Tooltip>
                    ) : (
                        <div style={styles.emptyBlock} />
                    )}
                </div>
            )}
        </>
    );
}
