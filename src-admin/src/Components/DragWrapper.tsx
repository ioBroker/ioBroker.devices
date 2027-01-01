import React, { useCallback, useMemo } from 'react';
import { useDraggable, useDroppable } from '@dnd-kit/core';

import { type SxProps, TableRow } from '@mui/material';

import { Utils, I18n } from '@iobroker/gui-components';
import type { PatternControlEx } from '../types';
import { getLastPart, getParentId } from './helpers/utils';

/** What is dragged */
export interface DragData {
    id: string;
    group?: string;
}

export interface DragWrapperProps {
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

export default function DragWrapper(props: DragWrapperProps): React.JSX.Element {
    const language = I18n.getLanguage();
    const { canDropIn } = props;

    const {
        attributes,
        listeners,
        setNodeRef: setDragRef,
        isDragging,
    } = useDraggable({
        id: `drag-${props.rowId}`,
        data: { id: props.id, group: props.group },
        disabled: props.noDrag ?? !!(props.id?.includes('linked_devices') || props.id?.includes('linkeddevices.0')),
    });

    const {
        setNodeRef: setDropRef,
        isOver,
        active,
    } = useDroppable({
        id: `drop-${props.rowId}`,
        data: { id: props.id, group: props.group, type: 'device' },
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
        const parentId = getParentId(props.id);
        return !(
            !props.id?.includes('alias.0') ||
            props.id?.includes('automatically_detected') ||
            props.id?.includes('linked_devices') ||
            props.objects[`${parentId}.${lastPart}`]
        );
    }, [active, props.id, props.objects, language, canDropIn]);

    const setNodeRef = useCallback(
        (node: HTMLElement | null) => {
            setDragRef(node);
            setDropRef(node);
        },
        [setDragRef, setDropRef],
    );

    const isActive = isOver && canDrop;
    let background = props.backgroundRow || undefined;
    if (isOver && !canDrop) {
        background = '#e73c3c75';
    } else if (isActive) {
        background = '#00640057';
    }

    const opacity = isDragging ? 0.5 : 1;

    return (
        <TableRow
            sx={props.sx}
            onClick={isDragging ? undefined : props.onClick}
            // Shift chooses a range of lines and not their texts
            onMouseDown={e => e.shiftKey && e.preventDefault()}
            ref={setNodeRef}
            style={{ opacity, background }}
            {...attributes}
            {...listeners}
        >
            {props.children}
        </TableRow>
    );
}
