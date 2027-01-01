import React, { useMemo } from 'react';
import { useDroppable } from '@dnd-kit/core';

import { TableRow, type SxProps } from '@mui/material';

import { Utils, I18n } from '@iobroker/gui-components';

import type { PatternControlEx } from '../types';
import type { DragData } from './DragWrapper';
import { getLastPart } from './helpers/utils';

export interface DropWrapperProps {
    openFolder: () => void;
    objects: Record<string, ioBroker.Object>;
    deleteDevice: (index: number, devices?: PatternControlEx[]) => Promise<PatternControlEx[]>;
    onCopyDevice: (id: string, newChannelId: string) => Promise<string[]>;
    id: string;
    /** Different for every line, also if a device has several lines */
    rowId: string;
    /** The room or function of the line, in the views by room and function */
    group?: string;
    /** Whether the line takes this one; left out in the view by folder, where the ID decides */
    canDropIn?: (dragged: DragData) => boolean;
    /** `undefined` in the view by folder, where only linked devices stay where they are */
    noDrag?: boolean;
    children: (React.JSX.Element | null)[];
    sx: SxProps;
    backgroundRow: string | null;
    onClick: (event: React.MouseEvent) => void;
}

export default function DropWrapper(props: DropWrapperProps): React.JSX.Element {
    const language = I18n.getLanguage();
    const { canDropIn } = props;

    const { setNodeRef, isOver, active } = useDroppable({
        id: `drop-folder-${props.rowId}`,
        data: { id: props.id, group: props.group, type: 'folder' },
    });

    const canDrop = useMemo(() => {
        if (!active?.data?.current) {
            return false;
        }
        const item = active.data.current as DragData;
        if (canDropIn) {
            return canDropIn(item);
        }
        let lastPart: string;
        if (props.objects[item.id]?.common?.name) {
            lastPart = Utils.getObjectName(props.objects, item.id, language)
                .replace(Utils.FORBIDDEN_CHARS, '_')
                .replace(/\s/g, '_')
                .replace(/\./g, '_');
        } else {
            lastPart = getLastPart(item.id);
        }
        return !(
            !props.id?.includes('alias.0') ||
            props.id?.includes('automatically_detected') ||
            props.id?.includes('linked_devices') ||
            props.objects[`${props.id}.${lastPart}`]
        );
    }, [active, props.id, props.objects, language, canDropIn]);

    const isActive = isOver && canDrop;
    let background = props.backgroundRow;
    if (isOver && !canDrop) {
        background = '#e73c3c75';
    } else if (isActive) {
        background = '#00640057';
    }

    return (
        <TableRow
            sx={props.sx}
            ref={setNodeRef}
            onClick={props.onClick}
            style={{ background: background || undefined, transition: 'background .3s' }}
        >
            {props.children}
        </TableRow>
    );
}
