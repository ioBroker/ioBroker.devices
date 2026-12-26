import React from 'react';
import { SensorOccupied, Tv } from '@mui/icons-material';
import { Types } from '@iobroker/type-detector';
import { DeviceTypeIcon } from '@iobroker/gui-components';

/** Types gui-components has no icon for yet */
const OWN_ICONS: Partial<Record<string, typeof Tv>> = {
    [Types.tv]: Tv,
    [Types.presence]: SensorOccupied,
};

/** `DeviceTypeIcon` plus the types gui-components has no icon for yet */
export default function TypeIcon(props: React.ComponentProps<typeof DeviceTypeIcon>): React.JSX.Element | null {
    const OwnIcon = OWN_ICONS[props.type || (typeof props.src === 'string' ? props.src : '')];
    if (OwnIcon) {
        return (
            <OwnIcon
                style={{ width: 32, height: 32, ...props.style }}
                className={props.className}
                sx={props.sx}
                onClick={props.onClick}
            />
        );
    }
    return <DeviceTypeIcon {...props} />;
}
