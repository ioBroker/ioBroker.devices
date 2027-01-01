import React from 'react';
import { Switch as MuiSwitch, Typography } from '@mui/material';
import { PowerSettingsNew } from '@mui/icons-material';
import { I18n } from '@iobroker/gui-components';

import WidgetGeneric, { type WidgetGenericProps, type WidgetGenericState } from './Generic';
import { IobSegmented } from './iobControls';
import { shakeTile, startPulse } from '../writeFeedback';

/** How long the tile shows what the user switched to, while the device has not reported it, in ms */
const CONFIRM_TIMEOUT = 8_000;

interface WidgetSwitchState extends WidgetGenericState {
    isOn: boolean;
}

export class WidgetSwitch extends WidgetGeneric<WidgetSwitchState> {
    private readonly setId: string | null;
    private readonly listenId: string | null;
    /** The last on/off of the device */
    private reported = false;
    /** What the user switched to, until the device reports it. The tile shows it already */
    private expected: { isOn: boolean; timer: ReturnType<typeof setTimeout>; endPulse: () => void } | null = null;

    constructor(props: WidgetGenericProps) {
        super(props);
        const states = props.widget.control.states;
        const set = states.find(s => s.name === 'SET');
        // `socket` names the feedback state ACTUAL, `light` names it ON_ACTUAL
        const actual = states.find(s => s.name === 'ACTUAL') ?? states.find(s => s.name === 'ON_ACTUAL');
        this.setId = set?.id ?? null;
        this.listenId = actual?.id ?? set?.id ?? null;
        this.state = {
            ...this.state,
            isOn: false,
        };
    }

    componentDidMount(): void {
        super.componentDidMount();
        if (this.listenId) {
            this.props.stateContext.getState(this.listenId, this.onSwitchStateChange);
        }
    }

    componentWillUnmount(): void {
        super.componentWillUnmount();
        this.clearExpected();
        if (this.listenId) {
            this.props.stateContext.removeState(this.listenId, this.onSwitchStateChange);
        }
    }

    onSwitchStateChange = (_id: string, state: ioBroker.State): void => {
        const isOn = !!state.val;
        this.reported = isOn;
        if (this.expected) {
            if (isOn !== this.expected.isOn) {
                // Still the old value: the device has not reacted yet
                return;
            }
            this.clearExpected();
        }
        if (isOn !== this.state.isOn) {
            this.setState({ isOn });
        }
    };

    private clearExpected(): void {
        if (this.expected) {
            clearTimeout(this.expected.timer);
            this.expected.endPulse();
            this.expected = null;
        }
    }

    /** The device did not do what the user wanted: show again what it reports */
    private giveUpExpected(): void {
        this.clearExpected();
        if (this.state.isOn !== this.reported) {
            this.setState({ isOn: this.reported });
        }
    }

    /** The tile switches at once and pulses until the device reports the new value */
    toggle = (): void => {
        if (!this.setId || this.isReadOnly) {
            return;
        }
        const isOn = !this.state.isOn;
        this.clearExpected();
        const expected = {
            isOn,
            timer: setTimeout(() => {
                if (this.state.isOn !== this.reported) {
                    shakeTile(String(this.props.widget.id));
                }
                this.giveUpExpected();
            }, CONFIRM_TIMEOUT),
            endPulse: startPulse(String(this.props.widget.id)),
        };
        this.expected = expected;
        this.setState({ isOn });
        void this.setValue(this.setId, isOn).then(written => {
            if (!written && this.expected === expected) {
                this.giveUpExpected();
            }
        });
    };

    protected isTileActive(): boolean {
        return this.state.isOn;
    }

    // eslint-disable-next-line class-methods-use-this
    protected hasTileAction(): boolean {
        return true;
    }

    protected onTileClick(): void {
        this.toggle();
    }

    protected renderTileIcon(): React.JSX.Element {
        const baseIcon = super.renderTileIcon();
        if (baseIcon) {
            return baseIcon;
        }

        const { isOn } = this.state;
        const accent = this.getAccentColor();

        return (
            <PowerSettingsNew
                sx={theme => ({
                    color: isOn ? accent || theme.palette.primary.main : theme.palette.text.disabled,
                    transition: 'color 0.25s ease',
                })}
            />
        );
    }

    protected renderTileStatus(): React.JSX.Element {
        const { isOn } = this.state;
        const accent = this.getAccentColor();

        return (
            <Typography
                variant="caption"
                sx={theme => ({
                    fontWeight: 500,
                    color: isOn ? accent || theme.palette.primary.main : theme.palette.text.secondary,
                    transition: 'color 0.25s ease',
                })}
            >
                {isOn ? I18n.t('wm_On') : I18n.t('wm_Off')}
            </Typography>
        );
    }

    /** Off / On, the "on" half in the colour of the device kind (ioBroker themes, 2×1) */
    protected renderTileControls(): React.JSX.Element | null {
        if (!this.setId) {
            return null;
        }
        return (
            <IobSegmented
                value={this.state.isOn ? 'on' : 'off'}
                options={[
                    { value: 'off', label: I18n.t('wm_Off') },
                    { value: 'on', label: I18n.t('wm_On') },
                ]}
                accent={this.getAccentColor()}
                accentValue="on"
                disabled={this.isReadOnly}
                onChange={value => {
                    if ((value === 'on') !== this.state.isOn) {
                        this.toggle();
                    }
                }}
            />
        );
    }

    protected renderTileAction(): React.JSX.Element {
        const { isOn } = this.state;
        const accent = this.getAccentColor();

        return (
            <MuiSwitch
                checked={isOn}
                onClick={e => e.stopPropagation()}
                onChange={this.toggle}
                color="primary"
                sx={
                    accent
                        ? {
                              '& .MuiSwitch-switchBase.Mui-checked': { color: accent },
                              '& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track': {
                                  backgroundColor: accent,
                              },
                          }
                        : undefined
                }
            />
        );
    }
}

export default WidgetSwitch;
