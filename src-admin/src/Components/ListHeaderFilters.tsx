import React from 'react';
import type { Types } from '@iobroker/type-detector';

import { MenuItem, Select } from '@mui/material';
import { I18n, SelectWithIcon, type ThemeType } from '@iobroker/gui-components';

import type { PatternControlEx } from '../types';
import type { DeviceListFilter } from './helpers/listFilter';
import TypeIcon from './TypeIcon';
import { styles } from '../Tabs/listDevicesStyles';

/** The filters in the header of the device list; `_` stands for no filter */
const NO_FILTER = '_' as const;

function getFaded(themeType: ThemeType): string {
    return themeType === 'dark' ? '#FFFFFF40' : '#00000040';
}

interface TypeFilterProps {
    /** Only their types can be chosen */
    devices: PatternControlEx[];
    noInfo: boolean;
    value: DeviceListFilter['type'];
    themeType: ThemeType;
    onChange: (type: Types | '_') => void;
}

export function TypeFilter({ devices, noInfo, value, themeType, onChange }: TypeFilterProps): React.JSX.Element {
    const preResult: Types[] = [];
    devices.forEach(el => (!noInfo || el.type !== 'info') && !preResult.includes(el.type) && preResult.push(el.type));
    const result: { value: Types; label: string }[] = preResult.map(type => ({
        value: type,
        label: I18n.t(`type-${type}`),
    }));

    result.sort((a, b) => (a.label > b.label ? 1 : a.label < b.label ? -1 : 0));

    return (
        <Select
            variant="standard"
            value={value || NO_FILTER}
            onChange={e => onChange(e.target.value)}
        >
            <MenuItem value={NO_FILTER}>
                <span style={{ color: getFaded(themeType) }}>{I18n.t('Type')}</span>
            </MenuItem>
            {result.map(item => (
                <MenuItem
                    key={item.value}
                    value={item.value}
                >
                    <TypeIcon
                        style={{ ...styles.enumIcon, ...styles.iconInSelect }}
                        type={item.value}
                    />
                    {item.label}
                </MenuItem>
            ))}
        </Select>
    );
}

interface EnumFilterProps {
    /** Shown as long as nothing is chosen */
    title: string;
    /** The rooms or functions; `null` as long as they are not read */
    ids: string[] | null;
    objects: Record<string, ioBroker.Object>;
    value: string | undefined;
    themeType: ThemeType;
    onChange: (id: string) => void;
}

/** The filter for rooms or functions */
export function EnumFilter({
    title,
    ids,
    objects,
    value,
    themeType,
    onChange,
}: EnumFilterProps): React.JSX.Element | string {
    if (!ids) {
        return title;
    }
    const list = ids.map(id => objects[id] as ioBroker.EnumObject).filter(o => o);
    list.unshift({
        _id: NO_FILTER,
        common: {
            name: title,
            color: getFaded(themeType),
        },
        native: {},
        type: 'enum',
    });

    return (
        <SelectWithIcon
            t={I18n.t}
            dense
            style={{ width: '100%' }}
            lang={I18n.getLanguage()}
            themeType={themeType}
            value={value || NO_FILTER}
            list={list}
            onChange={onChange}
        />
    );
}
