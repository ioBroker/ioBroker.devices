declare module '*.png' {
    const src: string;
    export default src;
}

import type React from 'react';
import type { PatternControl } from '@iobroker/type-detector';

export interface PatternControlEx extends PatternControl {
    channelId: string;
    functions: string[];
    functionsNames: string; // functions joined by comma
    rooms: string[];
    roomsNames: string; // rooms joined by comma
    name: string;
    icon: string | null;
    color: string | null;
}

export interface ListItem {
    id: string;
    title: string;
    icon?: string | React.JSX.Element | null;
    color?: string | null;
    depth: number;
    type?: ioBroker.ObjectType;
    role?: string | null;
    obj?: ioBroker.Object;
    noEdit: boolean;
    showId: boolean;
    importer: boolean;
    originalId: string | null;
    parent: string | null;
    // instance?: number | null;
    index?: number;

    parentIndex?: number;
    visible?: boolean;
    /** Number of direct children that are shown with the current filter */
    hasVisibleChildren?: number;
    /** A hit of the text search lies below */
    opensForSearch?: boolean;
    /** In the views by room, function and type: the group this line of a device is in, see `listGroups.ts` */
    groupId?: string;
    /** Names of the group and of those above it, for the text search */
    groupText?: string;
    /** The device is in this group only because of this other object, e.g. the channel it is in */
    groupMember?: string;
}
