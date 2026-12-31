// What a site lets PostHog send. Allowlist, not masking: the SDK puts page URLs, titles, element text and error
// messages in many properties (and adds new ones between releases), so anything not named here never leaves the
// browser. No posthog-js import: each app installs the SDK and passes these options to `init`.

export interface PosthogSite {
  /** sent as `app` on every event: one PostHog project holds several sites */
  app: string
  /** static path segments of this site's routes; any other segment (ids, names, tokens) is sent as `:x` */
  segments: readonly string[]
  /** event names that may be sent: '$pageview' | '$pageleave' | '$autocapture' | '$exception' */
  events: readonly string[]
  /** send redacted exception messages; off = error type and stack only */
  errorMessages?: boolean
}

export interface PosthogEvent {
  event: string
  properties: Record<string, unknown>
  [key: string]: unknown
}

const KEEP = [
  'token', 'distinct_id', '$device_id', '$session_id', '$window_id', '$pageview_id', '$insert_id', '$time',
  '$user_id', '$is_identified', '$process_person_profile', '$lib', '$lib_version',
  '$browser', '$browser_version', '$browser_language', '$os', '$os_version', '$device', '$device_type',
  '$screen_width', '$screen_height', '$viewport_width', '$viewport_height', '$host',
  '$event_type', '$ce_version', '$exception_level',
  '$prev_pageview_id', '$prev_pageview_duration',
  '$prev_pageview_max_scroll_percentage', '$prev_pageview_max_content_percentage',
]

const BUILD_ASSET = /^\/(_next|_nuxt)\//
const IDENTIFIER = /^[A-Za-z_$<][\w$.<> ]{0,80}$/
/** developer-written names only: no digits, so a record id put in a test id is not sent */
const TEST_ID = /attr__data-testid="([a-z]+(?:-[a-z]+){0,6})"/

export function routeOf(pathname: string, segments: readonly string[]): string {
  return '/' + pathname.split('/').filter(Boolean).map(s => (segments.includes(s) ? s : ':x')).join('/')
}

function parseUrl(value: unknown): URL | null {
  if (typeof value !== 'string') return null
  try { return new URL(value) } catch { return null }
}

/** `tag.class:attr__x="…"text="…";parent…` → tags and test ids only */
function cleanChain(chain: string): string {
  const elements = chain.match(/(?:[^;"]|"(?:\\.|[^"\\])*")+/g) ?? []
  return elements.map((el) => {
    const tag = el.match(/^[a-z][a-z0-9-]*/)?.[0] ?? 'el'
    const id = el.match(TEST_ID)?.[1]
    return id ? `${tag}:attr__data-testid="${id}"` : tag
  }).join(';')
}

function cleanElements(elements: unknown[]): Record<string, unknown>[] {
  return elements.map((el) => {
    const e = el as Record<string, unknown>
    const id = String(e['attr__data-testid'] ?? '')
    return {
      tag_name: e.tag_name,
      ...(TEST_ID.test(`attr__data-testid="${id}"`) ? { 'attr__data-testid': id } : {}),
    }
  })
}

export function redactMessage(message: string): string {
  // non-ASCII text here is content (note text, names), not a browser's error wording
  if (/[^\x20-\x7e\n]/.test(message)) return ''
  return message
    .replace(/(value|keys):.*$/s, '$1: …')
    .replace(/"[^"]*"|'[^']*'|`[^`]*`/g, '…')
    .replace(/\S+@\S+|[a-z]+:\/\/\S+|\/\S+/gi, '…')
    .replace(/\d{3,}/g, '#')
    .slice(0, 150)
}

function cleanFrame(frame: Record<string, unknown>): Record<string, unknown> {
  const url = parseUrl(frame.filename)
  const out: Record<string, unknown> = {
    filename: url && BUILD_ASSET.test(url.pathname) ? url.origin + url.pathname : 'page',
  }
  if (typeof frame.function === 'string' && IDENTIFIER.test(frame.function)) out.function = frame.function
  for (const key of ['platform', 'lineno', 'colno', 'in_app', 'chunk_id']) {
    if (frame[key] !== undefined) out[key] = frame[key]
  }
  return out
}

function cleanException(item: Record<string, unknown>, messages: boolean): Record<string, unknown> {
  const stack = item.stacktrace as { type?: unknown, frames?: Record<string, unknown>[] } | undefined
  const type = typeof item.type === 'string' && IDENTIFIER.test(item.type) ? item.type : 'Error'
  return {
    type,
    value: messages && typeof item.value === 'string' ? redactMessage(item.value) : '',
    mechanism: item.mechanism,
    ...(stack?.frames ? { stacktrace: { type: stack.type, frames: stack.frames.map(cleanFrame) } } : {}),
  }
}

/** The event to send, or null to send nothing. */
export function cleanPosthogEvent(event: PosthogEvent | null, site: PosthogSite): PosthogEvent | null {
  if (!event || !site.events.includes(event.event)) return null
  const from = event.properties
  const properties: Record<string, unknown> = { app: site.app }
  for (const key of KEEP) if (from[key] !== undefined) properties[key] = from[key]

  const url = parseUrl(from.$current_url)
  if (url) {
    properties.$pathname = routeOf(url.pathname, site.segments)
    properties.$current_url = url.origin + properties.$pathname
  }
  if (typeof from.$prev_pageview_pathname === 'string') {
    properties.$prev_pageview_pathname = routeOf(from.$prev_pageview_pathname, site.segments)
  }
  const referrer = parseUrl(from.$referrer)
  if (referrer) {
    properties.$referrer = referrer.origin
    properties.$referring_domain = referrer.host
  }
  if (typeof from.$elements_chain === 'string') properties.$elements_chain = cleanChain(from.$elements_chain)
  if (Array.isArray(from.$elements)) properties.$elements = cleanElements(from.$elements)
  if (Array.isArray(from.$exception_list)) {
    properties.$exception_list = from.$exception_list.map(i => cleanException(i as Record<string, unknown>, !!site.errorMessages))
  }
  return { uuid: event.uuid, timestamp: event.timestamp, event: event.event, properties }
}

/**
 * `posthog.init(key, { api_host, ...posthogOptions(site) })` with the `module.no-external` build: no script is
 * loaded from PostHog, no flags request, no replay, no person profile without `identify`.
 */
export function posthogOptions(site: PosthogSite) {
  const views = site.events.includes('$pageview')
  return {
    autocapture: site.events.includes('$autocapture')
      ? { dom_event_allowlist: ['click' as const], capture_copied_text: false }
      : false,
    capture_pageview: views ? ('history_change' as const) : false,
    capture_pageleave: site.events.includes('$pageleave'),
    capture_exceptions: site.events.includes('$exception'),
    capture_heatmaps: false,
    capture_dead_clicks: false,
    capture_performance: false,
    rageclick: false,
    mask_all_text: true,
    disable_session_recording: true,
    disable_surveys: true,
    disable_web_experiments: true,
    disable_external_dependency_loading: true,
    advanced_disable_flags: true,
    person_profiles: 'identified_only' as const,
    save_referrer: false,
    save_campaign_params: false,
    before_send: (event: unknown) => cleanPosthogEvent(event as PosthogEvent | null, site) as never,
  }
}
