import React, { useState } from 'react';

import { IconButton, ListItemIcon, ListItemText, Menu, MenuItem, Tooltip } from '@mui/material';
import {
    AccountTreeOutlined as IconFolders,
    CategoryOutlined as IconTypes,
    LightbulbOutlined as IconFunctions,
    MeetingRoomOutlined as IconRooms,
    type SvgIconComponent,
} from '@mui/icons-material';
import { I18n } from '@iobroker/gui-components';

import { GROUP_BY, type GroupBy } from './helpers/listGroups';

const ICONS: Record<GroupBy, SvgIconComponent> = {
    folder: IconFolders,
    room: IconRooms,
    func: IconFunctions,
    type: IconTypes,
};

interface ViewMenuProps {
    value: GroupBy;
    onChange: (value: GroupBy) => void;
}

/** Button in the toolbar: show the devices by folder, room, function or type */
export default function ViewMenu({ value, onChange }: ViewMenuProps): React.JSX.Element {
    const [anchor, setAnchor] = useState<HTMLElement | null>(null);
    const CurrentIcon = ICONS[value];
    const title = `${I18n.t('view_title')}: ${I18n.t(`view_${value}`)}`;

    return (
        <>
            <Tooltip
                title={title}
                slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
            >
                <IconButton
                    color={value === 'folder' ? 'inherit' : 'primary'}
                    aria-label={title}
                    aria-haspopup="menu"
                    onClick={e => setAnchor(e.currentTarget)}
                >
                    <CurrentIcon />
                </IconButton>
            </Tooltip>
            <Menu
                anchorEl={anchor}
                open={!!anchor}
                onClose={() => setAnchor(null)}
            >
                {GROUP_BY.map(item => {
                    const ItemIcon = ICONS[item];
                    return (
                        <MenuItem
                            key={item}
                            selected={item === value}
                            onClick={() => {
                                setAnchor(null);
                                onChange(item);
                            }}
                        >
                            <ListItemIcon>
                                <ItemIcon />
                            </ListItemIcon>
                            <ListItemText>{I18n.t(`view_${item}`)}</ListItemText>
                        </MenuItem>
                    );
                })}
            </Menu>
        </>
    );
}
