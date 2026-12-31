const isMacUa = (e) => /Macintosh|Mac OS X/.test(e.ua) || e.platform === 'MacIntel';
export function deviceOs(e) {
    // "like Mac OS X" sits in every iPhone UA — check the iOS tokens first
    if (/iPad|iPhone|iPod/.test(e.ua))
        return 'ios';
    if (isMacUa(e))
        return e.maxTouchPoints > 1 ? 'ios' : 'macos';
    return 'other';
}
/** installed (home screen / Dock / PWA window), whatever the OS */
export function isInstalled(e) {
    return e.navStandalone === true || e.displayStandalone;
}
export function isIosStandalone(e) {
    return deviceOs(e) === 'ios' && isInstalled(e);
}
export function devClass(e) {
    const os = deviceOs(e);
    const inst = isInstalled(e);
    if (os === 'ios')
        return inst ? 'ios_standalone' : 'ios_browser';
    if (os === 'macos')
        return inst ? 'mac_standalone' : 'mac_browser';
    return inst ? 'other_standalone' : 'browser';
}
/** iPhone vs iPad — iPadOS desktop-mode Safari reports a Mac UA, so after
 *  deviceOs() said "ios" anything that is not an iPhone/iPod UA is an iPad. */
export function iosFamily(e) {
    return /iPhone|iPod/.test(e.ua) ? 'iphone' : 'ipad';
}
export function readStandaloneEnv() {
    return {
        navStandalone: navigator.standalone,
        displayStandalone: Boolean(window.matchMedia?.('(display-mode: standalone)').matches),
        ua: navigator.userAgent,
        platform: navigator.platform ?? '',
        maxTouchPoints: navigator.maxTouchPoints ?? 0,
    };
}
