import type { CustomWidgetType } from '../../../packages/dm-widgets/src/index';
import type { ConfigItemPanel } from '@iobroker/json-config';

import { WidgetClock } from './Widgets/Clock';
import { WidgetWeather } from './Widgets/Weather';
import { WidgetIframe } from './Widgets/Iframe';
import { WidgetGauge } from './Widgets/Gauge';
import { WidgetWind } from './Widgets/Wind';
import { WidgetUniversal } from './Widgets/Universal';
import { WidgetPresence } from './Widgets/Presence';
import { WidgetPlugin } from './Widgets/WidgetPlugin';
import { WidgetWebComponent } from './Widgets/WidgetWebComponent';
import { WidgetEnergyFlow } from './Widgets/EnergyFlow';
import { WidgetMarkdown } from './Widgets/Markdown';
import { WidgetTesseract } from './Widgets/Tesseract';

// Re-export utilities from configUtils (no circular dependency)
export { getConfigDefault, SIZE_OPTIONS } from './configUtils';

// --- Aggregated configs (delegated to widget classes) ---

export const CUSTOM_WIDGET_CONFIGS: Record<CustomWidgetType, ConfigItemPanel> = {
    clock: WidgetClock.getConfigSchema(),
    weather: WidgetWeather.getConfigSchema(),
    iframe: WidgetIframe.getConfigSchema(),
    gauge: WidgetGauge.getConfigSchema(),
    wind: WidgetWind.getConfigSchema(),
    universal: WidgetUniversal.getConfigSchema(),
    plugin: WidgetPlugin.getConfigSchema(),
    webComponent: WidgetWebComponent.getConfigSchema(),
    newline: { type: 'panel', label: 'wm_New line', items: {} },
    presence: WidgetPresence.getConfigSchema(),
    energyFlow: WidgetEnergyFlow.getConfigSchema(),
    markdown: WidgetMarkdown.getConfigSchema(),
    tesseract: WidgetTesseract.getConfigSchema(),
};
