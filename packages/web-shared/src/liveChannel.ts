// One server-push channel (EventSource) that survives what breaks a bare one: it lets go of the connection while the
// page is hidden (a browser allows 6 per host over HTTP/1.1, shared by all tabs), reconnects when the server answered
// an error (EventSource gives up for good on a non-200), starts over when the network returns (a socket that slept may
// still look open), and falls back to polling where the stream never works (a buffering proxy, no EventSource).
import type { SseEvent } from './sse.js'

/** `paused` = the page is hidden; `down` = no connection now, another try follows; `polling` = the fallback runs */
export type LiveState = 'stopped' | 'paused' | 'connecting' | 'up' | 'down' | 'polling'

export interface LiveChannelOptions {
  url: string | (() => string)
  onEvent: (e: SseEvent) => void
  /** named events to listen to, besides the unnamed ones (`message`) */
  events?: readonly string[]
  /** The stream counts as up only once this event arrived: a proxy that buffers opens the stream and delivers nothing.
   * It reaches `onEvent` too. */
  helloEvent?: string
  /** Up. `again` = it was up before: events were lost in between, load the data once. */
  onOpen?: (again: boolean) => void
  onState?: (state: LiveState) => void
  /** the fallback; runs at once, then `pollMs` after each run ended */
  poll?: () => unknown
  pollMs?: number
  /** failures in a row before `poll` takes over (until the page is shown again, the network returns, or `restart()`) */
  failsBeforePoll?: number
  /** wait before try number `fails + 1` after the server refused the stream */
  retryMs?: (fails: number) => number
}

export interface LiveChannel {
  start(): void
  stop(): void
  /** drop the connection and open a new one (the url changed) */
  restart(): void
  state(): LiveState
}

const CLOSED = 2 // EventSource.CLOSED, which a page without EventSource cannot read

export function createLiveChannel(opts: LiveChannelOptions): LiveChannel {
  const { pollMs = 15_000, failsBeforePoll = 3, retryMs = (n) => Math.min(2000 * 2 ** (n - 1), 16_000) } = opts
  let state: LiveState = 'stopped'
  let source: EventSource | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  let fails = 0
  let everUp = false
  let round = 0 // a poll that ends after the channel moved on must not arm the next one

  const set = (s: LiveState) => {
    if (s === state) return
    state = s
    opts.onState?.(s)
  }
  const drop = () => {
    round++
    clearTimeout(timer)
    source?.close()
    source = null
  }
  const pollLoop = async () => {
    const my = round
    try { await opts.poll?.() } catch { /* offline: the next round tries again */ }
    if (my === round) timer = setTimeout(pollLoop, pollMs)
  }
  const fallBack = () => {
    drop()
    if (!opts.poll) return set('down')
    set('polling')
    void pollLoop()
  }
  const open = () => {
    drop()
    if (typeof EventSource === 'undefined') return fallBack()
    set('connecting')
    const s = new EventSource(typeof opts.url === 'function' ? opts.url() : opts.url)
    source = s
    const up = () => {
      if (source !== s || state === 'up') return
      fails = 0
      const again = everUp
      everUp = true
      set('up')
      opts.onOpen?.(again)
    }
    const deliver = (event: string) => (e: Event) => {
      if (source !== s) return // stopped by an earlier handler of the same burst
      if (event === opts.helloEvent) up()
      opts.onEvent({ event, data: (e as MessageEvent<string>).data })
    }
    for (const name of new Set(['message', ...(opts.helloEvent ? [opts.helloEvent] : []), ...(opts.events ?? [])])) s.addEventListener(name, deliver(name))
    s.onopen = () => { if (!opts.helloEvent) up() }
    s.onerror = () => {
      if (source !== s) return
      fails++
      if (opts.poll && fails >= failsBeforePoll) return fallBack()
      set('down')
      // still CONNECTING: the browser retries by itself
      if (s.readyState !== CLOSED) return
      drop()
      timer = setTimeout(open, retryMs(fails))
    }
  }
  const fresh = () => {
    fails = 0
    if (document.hidden) { drop(); set('paused') } else open()
  }
  return {
    start() {
      if (state !== 'stopped' || typeof document === 'undefined') return
      document.addEventListener('visibilitychange', fresh)
      window.addEventListener('online', fresh)
      fresh()
    },
    stop() {
      if (state === 'stopped') return
      document.removeEventListener('visibilitychange', fresh)
      window.removeEventListener('online', fresh)
      drop()
      everUp = false
      set('stopped')
    },
    restart() { if (state !== 'stopped') fresh() },
    state: () => state,
  }
}
