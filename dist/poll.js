// Polling that costs nothing while nobody looks: every interval pauses while the page is hidden (a background tab, an
// installed app in the switcher) and runs once on the way back. Vue components use `usePoll`.
const isHidden = () => typeof document !== 'undefined' && document.hidden;
const live = new Set();
let visSkip = () => false;
/** While `fn()` is true a poll does not run by itself on return: the app catches up with `kickAllPolls` instead. */
export function setPollVisSkip(fn) { visSkip = fn; }
/** Run every started poll now and wait for the ones that return a promise. */
export async function kickAllPolls() {
    await Promise.allSettled([...live].map((p) => p.kick()));
}
/** A failing body (thrown or rejected) never stops the cadence. */
export function createPoll(body, ms, opts = {}) {
    let timer = null;
    let running = false;
    let runs = 0;
    const call = () => {
        try {
            const out = body();
            if (out instanceof Promise)
                out.catch(() => undefined);
            return out;
        }
        catch {
            return undefined;
        }
    };
    const run = () => { runs++; call(); };
    const disarm = () => { if (timer) {
        clearTimeout(timer);
        timer = null;
    } };
    const arm = () => {
        disarm();
        if (!running || isHidden())
            return;
        timer = opts.backoff ? setTimeout(step, opts.backoff(runs)) : setInterval(run, ms);
    };
    const step = () => { run(); arm(); };
    const onVis = () => {
        if (isHidden())
            return disarm();
        if (!visSkip())
            run();
        arm();
    };
    const api = {
        start() {
            if (running)
                return;
            running = true;
            runs = 0;
            live.add(api);
            if (typeof document !== 'undefined')
                document.addEventListener('visibilitychange', onVis);
            if (opts.immediate && !isHidden())
                run();
            arm();
        },
        stop() {
            running = false;
            live.delete(api);
            disarm();
            if (typeof document !== 'undefined')
                document.removeEventListener('visibilitychange', onVis);
        },
        kick() {
            if (!running || isHidden())
                return null;
            const out = call();
            arm();
            return out;
        },
    };
    return api;
}
