export interface StandaloneEnv {
    /** navigator.standalone — true in iOS home-screen apps AND macOS Dock apps */
    navStandalone?: boolean;
    /** matchMedia('(display-mode: standalone)').matches */
    displayStandalone: boolean;
    ua: string;
    platform: string;
    maxTouchPoints: number;
}
export type DeviceOs = 'ios' | 'macos' | 'other';
export type DevClass = 'ios_standalone' | 'ios_browser' | 'mac_standalone' | 'mac_browser' | 'other_standalone' | 'browser';
export declare function deviceOs(e: StandaloneEnv): DeviceOs;
/** installed (home screen / Dock / PWA window), whatever the OS */
export declare function isInstalled(e: StandaloneEnv): boolean;
export declare function isIosStandalone(e: StandaloneEnv): boolean;
export declare function devClass(e: StandaloneEnv): DevClass;
export type IosFamily = 'iphone' | 'ipad';
/** iPhone vs iPad — iPadOS desktop-mode Safari reports a Mac UA, so after
 *  deviceOs() said "ios" anything that is not an iPhone/iPod UA is an iPad. */
export declare function iosFamily(e: StandaloneEnv): IosFamily;
export declare function readStandaloneEnv(): StandaloneEnv;
