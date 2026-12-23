// Every CSS variable, class, window event, storage key and window channel the package publishes starts with one prefix, so two apps on
// one origin (or an app moving to this package with names of its own) never clash.
export const DEFAULT_PREFIX = 'app'

export interface PrefixOptions {
  /** lower-case, no trailing dash: 'app' gives `--app-kb`, `.app-kb-open`, the `app-kb` event */
  prefix?: string
}
