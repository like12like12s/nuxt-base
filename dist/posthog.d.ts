export interface PosthogSite {
    /** sent as `app` on every event: one PostHog project holds several sites */
    app: string;
    /** static path segments of this site's routes; any other segment (ids, names, tokens) is sent as `:x` */
    segments: readonly string[];
    /** event names that may be sent: '$pageview' | '$pageleave' | '$autocapture' | '$exception' */
    events: readonly string[];
    /** send redacted exception messages; off = error type and stack only */
    errorMessages?: boolean;
}
export interface PosthogEvent {
    event: string;
    properties: Record<string, unknown>;
    [key: string]: unknown;
}
export declare function routeOf(pathname: string, segments: readonly string[]): string;
export declare function redactMessage(message: string): string;
/** The event to send, or null to send nothing. */
export declare function cleanPosthogEvent(event: PosthogEvent | null, site: PosthogSite): PosthogEvent | null;
/**
 * `posthog.init(key, { api_host, ...posthogOptions(site) })` with the `module.no-external` build: no script is
 * loaded from PostHog, no flags request, no replay, no person profile without `identify`.
 */
export declare function posthogOptions(site: PosthogSite): {
    autocapture: boolean | {
        dom_event_allowlist: "click"[];
        capture_copied_text: boolean;
    };
    capture_pageview: boolean | "history_change";
    capture_pageleave: boolean;
    capture_exceptions: boolean;
    capture_heatmaps: boolean;
    capture_dead_clicks: boolean;
    capture_performance: boolean;
    rageclick: boolean;
    mask_all_text: boolean;
    disable_session_recording: boolean;
    disable_surveys: boolean;
    disable_web_experiments: boolean;
    disable_external_dependency_loading: boolean;
    advanced_disable_flags: boolean;
    person_profiles: "identified_only";
    save_referrer: boolean;
    save_campaign_params: boolean;
    before_send: (event: unknown) => never;
};
