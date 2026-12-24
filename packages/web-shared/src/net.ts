// One counter for "the connection may be usable again": a view that failed while the network was out watches it and
// loads again, instead of waiting for a tap on Retry. Two signals bump it: the browser's `online`, and the page coming
// back to the foreground (iOS suspends a hidden page, so the `online` of a Wi-Fi switched on in Settings may never come).
import { readonly, ref, type Ref } from 'vue'

export interface BackSignal {
  readonly backCount: Readonly<Ref<number>>
  /** the browser reported `online`; the app calls it when `listenOnline` is off */
  noteOnline(): void
  /** a person asked to try again: counts even right after another signal */
  manualRetry(): void
  stop(): void
}

/**
 * Create one per app. Two signals within `dedupeMs` (online + visible on the same return) count once, unless the
 * browser was offline in between: a try made offline can only fail, so the `online` after it is a new chance.
 */
export function createBackSignal(opts: { dedupeMs?: number; listenOnline?: boolean } = {}): BackSignal {
  const { dedupeMs = 1500, listenOnline = true } = opts
  const back = ref(0)
  let last = 0
  const bump = () => {
    const now = Date.now()
    if (now - last < dedupeMs) return
    last = navigator.onLine === false ? 0 : now
    back.value++
  }
  const onVisible = () => { if (!document.hidden) bump() }
  const onOffline = () => { last = 0 }
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('offline', onOffline)
    if (listenOnline) window.addEventListener('online', bump)
  }
  return {
    backCount: readonly(back),
    noteOnline: bump,
    manualRetry() { last = 0; bump() },
    stop() {
      if (typeof document === 'undefined') return
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('offline', onOffline)
      window.removeEventListener('online', bump)
    },
  }
}
