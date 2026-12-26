import { type PrefixOptions } from './names.js';
export interface SafeInputs {
    ih: number;
    iw: number;
    sw: number;
    sh: number;
    envTop: number;
    envBottom: number;
    /** largest innerHeight seen in THIS orientation (seed with fullH) */
    maxSeen: number;
}
export interface SafeOverrides {
    /** 0 = the viewport already excludes the top inset (pad must be zero) */
    topZero: boolean;
    bottomZero: boolean;
}
export declare function computeSafeOverrides(i: SafeInputs): SafeOverrides;
/** env() can only be read through a probe element */
export declare function measureEnvInsets(): {
    top: number;
    bottom: number;
};
/**
 * Install the live resolution: re-measure on resize / orientationchange /
 * visualViewport resize, and on every pokeSafeArea() (call it after each navigation: the
 * flip tracks the route). Dormant unless env() reports a real inset.
 */
export declare function startLiveSafeArea({ prefix }?: PrefixOptions): void;
/** re-measure now — call it after every navigation (router.afterEach) */
export declare function pokeSafeArea(): void;
