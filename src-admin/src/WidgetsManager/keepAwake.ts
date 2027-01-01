/**
 * Keep the display of this device on while the page is visible.
 *
 * The Screen Wake Lock is there only over HTTPS, and most installations are opened over HTTP. A playing video keeps the
 * display on too, so without the lock one is played that nobody sees. It is drawn here and has no file.
 *
 * @returns Lets the display go off again
 */
export function keepAwake(): () => void {
    let stopped = false;
    let lock: WakeLockSentinel | null = null;
    let stopVideo: (() => void) | null = null;

    const request = async (): Promise<void> => {
        if (stopped || document.visibilityState !== 'visible' || (lock && !lock.released)) {
            return;
        }
        if ('wakeLock' in navigator) {
            try {
                const sentinel = await navigator.wakeLock.request('screen');
                if (stopped) {
                    await sentinel.release();
                } else {
                    lock = sentinel;
                }
                return;
            } catch (e) {
                // E.g. forbidden by the page around this one
                console.warn(`No wake lock, the display is kept on with a video: ${String(e)}`);
            }
        }
        if (!stopped) {
            stopVideo ||= playVideo();
        }
    };

    // The browser takes the lock back when the page is hidden, and may ask for a touch before it plays a video
    const onVisible = (): void => void request();
    document.addEventListener('visibilitychange', onVisible);
    void request();

    return () => {
        stopped = true;
        document.removeEventListener('visibilitychange', onVisible);
        void lock?.release().catch(() => {});
        stopVideo?.();
    };
}

function playVideo(): () => void {
    const canvas = document.createElement('canvas');
    canvas.width = 2;
    canvas.height = 2;
    const context = canvas.getContext('2d');
    if (!context || !canvas.captureStream) {
        return () => {};
    }
    let frame = 0;
    // Two shades of black in turn, as an unchanged canvas gives no new frames
    const draw = (): void => {
        context.fillStyle = frame++ % 2 ? '#000000' : '#010101';
        context.fillRect(0, 0, 2, 2);
    };
    draw();

    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.setAttribute('aria-hidden', 'true');
    video.srcObject = canvas.captureStream();
    // As large as the page: Chrome ignores small videos without sound
    video.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;opacity:0;z-index:-1;pointer-events:none';
    document.body.appendChild(video);

    const play = (): void => {
        if (video.paused) {
            // If it is refused, the next touch tries again
            video.play().catch(() => {});
        }
    };
    play();
    const timer = setInterval(draw, 1000);
    window.addEventListener('pointerup', play, true);
    document.addEventListener('visibilitychange', play);

    return () => {
        clearInterval(timer);
        window.removeEventListener('pointerup', play, true);
        document.removeEventListener('visibilitychange', play);
        video.pause();
        video.srcObject = null;
        video.remove();
    };
}
