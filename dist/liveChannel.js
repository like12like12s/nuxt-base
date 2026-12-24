const CLOSED = 2; // EventSource.CLOSED, which a page without EventSource cannot read
export function createLiveChannel(opts) {
    const { pollMs = 15000, failsBeforePoll = 3, helloMs = 10000, retryMs = (n) => Math.min(2000 * 2 ** (n - 1), 16000) } = opts;
    let state = 'stopped';
    let source = null;
    let timer;
    let fails = 0;
    let missed = false;
    // Every callback may call stop() or restart(). drop() starts a new round: code that goes on after a callback (or an
    // await) checks that its round is still the current one.
    let round = 0;
    const set = (s) => {
        if (s === state)
            return;
        state = s;
        opts.onState?.(s);
    };
    const drop = () => {
        round++;
        clearTimeout(timer);
        source?.close();
        source = null;
    };
    const pollLoop = async () => {
        const my = round;
        try {
            await opts.poll?.();
        }
        catch { /* offline: the next round tries again */ }
        if (my === round)
            timer = setTimeout(pollLoop, pollMs);
    };
    const fallBack = () => {
        drop();
        if (!opts.poll)
            return set('down');
        const my = round;
        set('polling');
        if (my === round)
            void pollLoop();
    };
    const open = () => {
        drop();
        if (typeof EventSource === 'undefined')
            return fallBack();
        const my = round;
        set('connecting');
        if (my !== round)
            return;
        const url = typeof opts.url === 'function' ? opts.url() : opts.url;
        if (my !== round)
            return;
        const s = new EventSource(url);
        source = s;
        const up = () => {
            if (source !== s || state === 'up')
                return;
            clearTimeout(timer);
            fails = 0;
            const again = missed;
            missed = true;
            set('up');
            if (source === s)
                opts.onOpen?.(again);
        };
        const failed = (gone) => {
            if (source !== s)
                return;
            clearTimeout(timer);
            fails++;
            missed = true;
            if (opts.poll && fails >= failsBeforePoll)
                return fallBack();
            if (gone) {
                drop();
                timer = setTimeout(open, retryMs(fails));
            }
            else if (opts.helloEvent)
                awaitHello(); // the browser's own retry can hang as well, with no event at all
            set('down'); // last: the callback may stop the channel, which clears the timer above
        };
        const awaitHello = () => {
            clearTimeout(timer);
            timer = setTimeout(() => failed(true), helloMs);
        };
        const deliver = (event) => (e) => {
            if (source !== s)
                return; // stopped by an earlier handler of the same burst
            if (event === opts.helloEvent)
                up();
            if (source === s)
                opts.onEvent({ event, data: e.data });
        };
        for (const name of new Set(['message', ...(opts.helloEvent ? [opts.helloEvent] : []), ...(opts.events ?? [])]))
            s.addEventListener(name, deliver(name));
        s.onopen = () => {
            if (source !== s)
                return;
            if (opts.helloEvent)
                awaitHello();
            else
                up();
        };
        // not CLOSED = still CONNECTING: the browser retries by itself
        s.onerror = () => failed(s.readyState === CLOSED);
        if (opts.helloEvent)
            awaitHello();
    };
    const fresh = () => {
        fails = 0;
        if (!document.hidden)
            return open();
        missed = true;
        drop();
        set('paused');
    };
    const again = () => {
        missed = true;
        fresh();
    };
    return {
        start() {
            if (state !== 'stopped' || typeof document === 'undefined')
                return;
            document.addEventListener('visibilitychange', again);
            window.addEventListener('online', again);
            missed = false;
            fresh();
        },
        stop() {
            if (state === 'stopped')
                return;
            document.removeEventListener('visibilitychange', again);
            window.removeEventListener('online', again);
            drop();
            set('stopped');
        },
        restart() { if (state !== 'stopped')
            again(); },
        state: () => state,
    };
}
