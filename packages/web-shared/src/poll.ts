// Polling that costs nothing while nobody looks: every interval pauses while the page is hidden (a background tab, an
// installed app in the switcher) and runs once on the way back. Vue components use `usePoll`.

export interface Poll {
  start(): void
  stop(): void
  /** Run now and keep the cadence (e.g. an event said the data changed). Answers what the body returned; null when
   * the poll is stopped or the page is hidden. */
  kick(): unknown
}
export interface PollOptions {
  /** also run at `start()` */
  immediate?: boolean
  /** gap before the next run, from the number of runs so far, instead of the fixed interval */
  backoff?: (runs: number) => number
}

const isHidden = () => typeof document !== 'undefined' && document.hidden

const live = new Set<Poll>()
let visSkip: () => boolean = () => false
/** While `fn()` is true a poll does not run by itself on return: the app catches up with `kickAllPolls` instead. */
export function setPollVisSkip(fn: () => boolean): void { visSkip = fn }

/** Run every started poll now and wait for the ones that return a promise. */
export async function kickAllPolls(): Promise<void> {
  await Promise.allSettled([...live].map((p) => p.kick()))
}

/** A failing body (thrown or rejected) never stops the cadence. */
export function createPoll(body: () => unknown, ms: number, opts: PollOptions = {}): Poll {
  let timer: ReturnType<typeof setTimeout> | null = null
  let running = false
  let runs = 0
  const call = (): unknown => {
    try {
      const out = body()
      if (out instanceof Promise) out.catch(() => undefined)
      return out
    } catch { return undefined }
  }
  const run = () => { runs++; call() }
  const disarm = () => { if (timer) { clearTimeout(timer); timer = null } }
  const arm = () => {
    disarm()
    if (!running || isHidden()) return
    timer = opts.backoff ? setTimeout(step, opts.backoff(runs)) : setInterval(run, ms)
  }
  const step = () => { run(); arm() }
  const onVis = () => {
    if (isHidden()) return disarm()
    if (!visSkip()) run()
    arm()
  }
  const api: Poll = {
    start() {
      if (running) return
      running = true
      runs = 0
      live.add(api)
      if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVis)
      if (opts.immediate && !isHidden()) run()
      arm()
    },
    stop() {
      running = false
      live.delete(api)
      disarm()
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVis)
    },
    kick() {
      if (!running || isHidden()) return null
      const out = call()
      arm()
      return out
    },
  }
  return api
}
