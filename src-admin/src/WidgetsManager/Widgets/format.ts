/** Resolve an ioBroker StringOrTranslated value to a plain string */
export function resolveTranslated(
    text: ioBroker.StringOrTranslated | undefined | null,
    language?: ioBroker.Languages,
): string {
    if (!text) {
        return '';
    }
    if (typeof text === 'string') {
        return text;
    }
    return (language && text[language]) || text.en || Object.values(text)[0] || '';
}

/**
 * Format a number for display, replacing '.' with ',' when isFloatComma is true.
 * Use ONLY for user-visible text — never for SVG paths, API calls, or CSS values.
 */
export function formatFloat(value: number, decimals: number, isFloatComma?: boolean): string {
    const str = value.toFixed(decimals);
    return isFloatComma ? str.replace('.', ',') : str;
}

/**
 * Width of a formatted number in em, for the bold even digits of the ioBroker frame. Lets the font
 * size follow the text in plain CSS, without measuring the rendered tile.
 */
export function getNumberWidthEm(text: string): number {
    let width = 0;
    for (const char of text) {
        if (char === '.' || char === ',' || char === ' ') {
            width += 0.3;
        } else if (char === '-' || char === '°') {
            width += 0.42;
        } else {
            width += 0.59;
        }
    }
    return Math.max(width, 0.59);
}

export function toNumberOrNull(value: ioBroker.StateValue): number | null {
    if (value === null || value === undefined || value === '') {
        return null;
    }
    const num = Number(value);
    return isNaN(num) ? null : num;
}
