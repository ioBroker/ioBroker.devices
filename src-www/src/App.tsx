import React from 'react';
import { ThemeProvider, StyledEngineProvider } from '@mui/material/styles';
import CssBaseline from '@mui/material/CssBaseline';
import GlobalStyles from '@mui/material/GlobalStyles';

import {
    Connection,
    Loader,
    GenericApp,
    type GenericAppProps,
    type GenericAppState,
    extendDeviceTypeTranslation,
} from '@iobroker/gui-components';

import { CategoryList, notifyTileApp, parseTileRequest } from '../../src-admin/src/WidgetsManager';

import enLang from '../../src-admin/src/i18n/en.json';
import deLang from '../../src-admin/src/i18n/de.json';
import ruLang from '../../src-admin/src/i18n/ru.json';
import ptLang from '../../src-admin/src/i18n/pt.json';
import nlLang from '../../src-admin/src/i18n/nl.json';
import frLang from '../../src-admin/src/i18n/fr.json';
import itLang from '../../src-admin/src/i18n/it.json';
import esLang from '../../src-admin/src/i18n/es.json';
import plLang from '../../src-admin/src/i18n/pl.json';
import ukLang from '../../src-admin/src/i18n/uk.json';
import zhCnLang from '../../src-admin/src/i18n/zh-cn.json';

// `tile.html` is this page with a single widget on it, for an app that draws the rest itself
const isTilePage = /\/tile\.html$/.test(window.location.pathname);
const tile = isTilePage ? parseTileRequest(window.location.hash) : null;

// Android WebView does not support `prefers-color-scheme: dark` media query,
// so the theme is always detected as "light". Allow overriding via URL parameter:
// e.g. ?theme=dark or ?theme=light
// This must run before GenericApp constructor calls createTheme().
const urlTheme = tile?.theme || new URLSearchParams(window.location.search).get('theme');
if (urlTheme && ['dark', 'light'].includes(urlTheme)) {
    window.localStorage.setItem('App.themeName', urlTheme);
}

interface AppState extends GenericAppState {
    systemConfig?: ioBroker.SystemConfigObject;
}

export default class App extends GenericApp<GenericAppProps, AppState> {
    constructor(props: GenericAppProps) {
        const extendedProps: GenericAppProps = { ...props };
        extendedProps.bottomButtons = false;
        // @ts-expect-error no idea how to fix it
        extendedProps.Connection = Connection;
        extendedProps.adapterName = 'devices';
        extendedProps.sentryDSN = window.sentryDSN;
        extendedProps.translations = {
            en: enLang,
            de: deLang,
            ru: ruLang,
            pt: ptLang,
            nl: nlLang,
            fr: frLang,
            it: itLang,
            es: esLang,
            pl: plLang,
            uk: ukLang,
            'zh-cn': zhCnLang,
        };
        if (window.location.port === '3000') {
            extendedProps.socket = {
                host: '192.168.1.129',
            };
        }
        super(props, extendedProps);

        extendDeviceTypeTranslation();

        if (isTilePage && !tile) {
            notifyTileApp({ type: 'error', message: 'no widget in the hash' });
        }

        const theme = this.createTheme();
        this.state = {
            ...this.state,
            theme,
            themeName: this.getThemeName(theme),
            themeType: this.getThemeType(theme),
        };
    }

    onConnectionReady(): void {
        super.onConnectionReady();
        const systemConfig: ioBroker.SystemConfigObject = this.socket.systemConfig!;
        this.setState({ systemConfig });
    }

    /** The app shows its own frame around the tile page and its own sign while it loads */
    private renderTilePage(): React.JSX.Element {
        const { systemConfig } = this.state;
        if (!systemConfig || !tile) {
            return <></>;
        }
        return (
            <StyledEngineProvider injectFirst>
                <ThemeProvider theme={this.state.theme}>
                    <CssBaseline />
                    <GlobalStyles
                        styles={{
                            'html, body': { background: 'transparent !important', overflow: 'hidden', margin: 0 },
                        }}
                    />
                    <CategoryList
                        socket={this.socket}
                        selectedInstance={tile.instance}
                        themeName={this.state.themeName}
                        themeType={this.state.themeType}
                        theme={this.state.theme}
                        isFloatComma={systemConfig.common.isFloatComma}
                        dateFormat={systemConfig.common.dateFormat}
                        communicationStateId
                        admin={false}
                        tile={tile}
                    />
                </ThemeProvider>
            </StyledEngineProvider>
        );
    }

    render(): React.JSX.Element {
        if (isTilePage) {
            return this.renderTilePage();
        }
        if (!this.state.systemConfig) {
            return (
                <StyledEngineProvider injectFirst>
                    <ThemeProvider theme={this.state.theme}>
                        <CssBaseline />
                        <Loader themeType={this.state.themeType} />
                    </ThemeProvider>
                </StyledEngineProvider>
            );
        }

        return (
            <StyledEngineProvider injectFirst>
                <ThemeProvider theme={this.state.theme}>
                    <CssBaseline />
                    <CategoryList
                        socket={this.socket}
                        selectedInstance={`${this.adapterName}.${this.instance}`}
                        style={{ justifyContent: 'start' }}
                        themeName={this.state.themeName}
                        themeType={this.state.themeType}
                        theme={this.state.theme}
                        isFloatComma={this.state.systemConfig.common.isFloatComma}
                        dateFormat={this.state.systemConfig.common.dateFormat}
                        communicationStateId
                        admin={false}
                        showSettingsButton
                    />
                    {this.renderError()}
                </ThemeProvider>
            </StyledEngineProvider>
        );
    }
}
