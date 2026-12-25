/**
 * What the sensors with fallback sources report to the system health of admin (message `getHealth`,
 * `common.supportedMessages.health`). A finding is a condition, not an event: it is reported as long as it is true.
 */
type Texts = Record<ioBroker.Languages, string>;

/** One finding, as admin wants it */
export interface HealthFinding {
    check: string;
    severity: 'error' | 'warning' | 'info';
    lens?: 'running' | 'config' | 'devices' | 'security' | 'recovery' | 'tidy';
    subject?: string;
    title: Texts;
    message: Texts;
    link?: string;
}

export interface FallbackHealthInput {
    id: string;
    name: ioBroker.StringOrTranslated;
    status: 'ok' | 'fallback' | 'unavailable' | 'error' | null;
    /** How long it has this status */
    sinceMs: number;
    reason: string;
    /** How often the source changed in the last 24 hours */
    switches: number;
}

const HOUR = 3_600_000;
/** A short failure of all sources, e.g. while the host starts, is no finding */
export const UNAVAILABLE_AFTER = HOUR;
export const FALLBACK_AFTER = 24 * HOUR;
export const MANY_SWITCHES = 10;
/** Admin takes no more of one instance */
const MAX_FINDINGS = 20;
const MAX_REASON = 200;

const TITLE: Texts = {
    en: 'Sensors with fallback sources',
    de: 'Sensoren mit Ersatzquellen',
    ru: 'Датчики с резервными источниками',
    pt: 'Sensores com fontes alternativas',
    nl: 'Sensoren met reservebronnen',
    fr: 'Capteurs avec sources de secours',
    it: 'Sensori con fonti di riserva',
    es: 'Sensores con fuentes de respaldo',
    pl: 'Czujniki ze źródłami zapasowymi',
    uk: 'Датчики з резервними джерелами',
    'zh-cn': '带备用来源的传感器',
};

/** `%s` is the name, `%h` the hours, `%n` the number of switches and `%r` the reason */
const MESSAGES: Record<'error' | 'unavailable' | 'fallback' | 'switching', Texts> = {
    error: {
        en: '"%s" does not work because of its settings: %r',
        de: '"%s" funktioniert wegen der Einstellungen nicht: %r',
        ru: '"%s" не работает из-за настроек: %r',
        pt: '"%s" não funciona por causa das definições: %r',
        nl: '"%s" werkt niet vanwege de instellingen: %r',
        fr: '"%s" ne fonctionne pas à cause de ses paramètres : %r',
        it: '"%s" non funziona a causa delle impostazioni: %r',
        es: '"%s" no funciona debido a su configuración: %r',
        pl: '"%s" nie działa z powodu ustawień: %r',
        uk: '"%s" не працює через налаштування: %r',
        'zh-cn': '"%s" 因其设置而无法工作：%r',
    },
    unavailable: {
        en: '"%s" has had no value for %h h, all sources have failed: %r',
        de: '"%s" hat seit %h h keinen Wert, alle Quellen sind ausgefallen: %r',
        ru: '"%s" не имеет значения уже %h ч, все источники отказали: %r',
        pt: '"%s" está sem valor há %h h, todas as fontes falharam: %r',
        nl: '"%s" heeft al %h u geen waarde, alle bronnen zijn uitgevallen: %r',
        fr: '"%s" n\'a pas de valeur depuis %h h, toutes les sources sont en panne : %r',
        it: '"%s" non ha un valore da %h h, tutte le fonti sono guaste: %r',
        es: '"%s" no tiene valor desde hace %h h, todas las fuentes han fallado: %r',
        pl: '"%s" nie ma wartości od %h h, wszystkie źródła zawiodły: %r',
        uk: '"%s" не має значення вже %h год, усі джерела відмовили: %r',
        'zh-cn': '"%s" 已有 %h 小时没有值，所有来源均已失效：%r',
    },
    fallback: {
        en: '"%s" has used a fallback source for %h h: %r',
        de: '"%s" nutzt seit %h h eine Ersatzquelle: %r',
        ru: '"%s" использует резервный источник уже %h ч: %r',
        pt: '"%s" usa uma fonte alternativa há %h h: %r',
        nl: '"%s" gebruikt al %h u een reservebron: %r',
        fr: '"%s" utilise une source de secours depuis %h h : %r',
        it: '"%s" usa una fonte di riserva da %h h: %r',
        es: '"%s" usa una fuente de respaldo desde hace %h h: %r',
        pl: '"%s" używa źródła zapasowego od %h h: %r',
        uk: '"%s" використовує резервне джерело вже %h год: %r',
        'zh-cn': '"%s" 已使用备用来源 %h 小时：%r',
    },
    switching: {
        en: '"%s" has changed its source %n times in 24 hours: the maximum age or the recovery time may be too short',
        de: '"%s" hat die Quelle in 24 Stunden %n-mal gewechselt: Das maximale Alter oder die Erholungszeit ist vielleicht zu kurz',
        ru: '"%s" сменил источник %n раз за 24 часа: возможно, максимальный возраст или время восстановления слишком малы',
        pt: '"%s" mudou de fonte %n vezes em 24 horas: a idade máxima ou o tempo de recuperação podem ser demasiado curtos',
        nl: '"%s" is in 24 uur %n keer van bron gewisseld: de maximale leeftijd of de hersteltijd is misschien te kort',
        fr: '"%s" a changé de source %n fois en 24 heures : l\'âge maximal ou le temps de rétablissement est peut-être trop court',
        it: '"%s" ha cambiato fonte %n volte in 24 ore: l\'età massima o il tempo di ripristino potrebbero essere troppo brevi',
        es: '"%s" ha cambiado de fuente %n veces en 24 horas: la antigüedad máxima o el tiempo de recuperación pueden ser demasiado cortos',
        pl: '"%s" zmienił źródło %n razy w ciągu 24 godzin: maksymalny wiek lub czas powrotu mogą być za krótkie',
        uk: '"%s" змінив джерело %n разів за 24 години: можливо, максимальний вік або час відновлення замалі',
        'zh-cn': '"%s" 在 24 小时内切换了 %n 次来源：最大时长或恢复时间可能太短',
    },
};

/**
 * The findings of the sensors now, the worst first
 *
 * @param sensors all sensors of the instance
 */
export function fallbackHealth(sensors: FallbackHealthInput[]): HealthFinding[] {
    const findings: HealthFinding[] = [];
    const add = (
        sensor: FallbackHealthInput,
        kind: keyof typeof MESSAGES,
        check: string,
        severity: HealthFinding['severity'],
    ): void => {
        const message = {} as Texts;
        for (const [lang, text] of Object.entries(MESSAGES[kind]) as [ioBroker.Languages, string][]) {
            const name = typeof sensor.name === 'object' ? sensor.name[lang] || sensor.name.en : sensor.name;
            const values: Record<string, string> = {
                '%s': name || sensor.id,
                '%h': String(Math.floor(sensor.sinceMs / HOUR)),
                '%n': String(sensor.switches),
                '%r': sensor.reason.slice(0, MAX_REASON),
            };
            message[lang] = text.replace(/%[shnr]/g, key => values[key]);
        }
        findings.push({
            check,
            severity,
            lens: kind === 'error' ? 'config' : 'devices',
            subject: sensor.id,
            title: TITLE,
            message,
            link: '#tab-devices',
        });
    };

    for (const sensor of sensors) {
        if (sensor.status === 'error') {
            add(sensor, 'error', 'fallbackConfig', 'error');
        } else if (sensor.status === 'unavailable' && sensor.sinceMs >= UNAVAILABLE_AFTER) {
            add(sensor, 'unavailable', 'fallbackUnavailable', 'error');
        } else if (sensor.status === 'fallback' && sensor.sinceMs >= FALLBACK_AFTER) {
            add(sensor, 'fallback', 'fallbackActive', 'warning');
        }
        if (sensor.switches >= MANY_SWITCHES) {
            add(sensor, 'switching', 'fallbackSwitching', 'warning');
        }
    }
    return findings
        .sort((a, b) => Number(b.severity === 'error') - Number(a.severity === 'error'))
        .slice(0, MAX_FINDINGS);
}
