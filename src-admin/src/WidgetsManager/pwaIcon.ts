/** The element `<link>` of a kind in the head of the page, made if it is missing */
function getLink(rel: string): HTMLLinkElement {
    let link = document.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);
    if (!link) {
        link = document.createElement('link');
        link.rel = rel;
        document.head.appendChild(link);
    }
    return link;
}

/**
 * Update the browser favicon and PWA manifest dynamically so the
 * Chrome extension / PWA uses the user-chosen icon.
 *
 * @param iconPath Path of the icon in the files of ioBroker
 * @param admin The page runs in admin
 */
export function applyPwaIcon(iconPath: string, admin: boolean): void {
    const filePrefix = admin ? '../../files/' : '../';
    const iconUrl = `${filePrefix}${iconPath.replace(/^\//, '')}`;

    getLink('shortcut icon').href = iconUrl;
    getLink('apple-touch-icon').href = iconUrl;

    // Update PWA manifest with a blob URL containing the icon. Relative URLs would be resolved against
    // the blob and ignored as invalid, so they must be absolute.
    const manifestIconUrl = new URL(iconUrl, window.location.href).href;
    const manifest = {
        short_name: document.title || 'Smart Home',
        name: document.title || 'Smart Home',
        icons: [
            { src: manifestIconUrl, sizes: '192x192', type: 'image/png' },
            { src: manifestIconUrl, sizes: '512x512', type: 'image/png' },
        ],
        start_url: new URL('.', window.location.href).href,
        display: 'standalone',
        theme_color: '#000000',
        background_color: '#121212',
    };
    const blob = new Blob([JSON.stringify(manifest)], { type: 'application/json' });
    getLink('manifest').href = URL.createObjectURL(blob);
}
