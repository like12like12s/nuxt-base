// Server-sent events over fetch, for a stream that needs a request header: EventSource cannot send one (Authorization).
// No header needed: use `createLiveChannel`, which reconnects by itself.
/** Split buffered SSE text into complete events; `rest` is the trailing partial frame. */
export function parseSseFrames(buffer) {
    // a trailing \r may be the first half of a CRLF split across chunks: kept for the next call
    const held = buffer.endsWith('\r') ? '\r' : '';
    const text = (held ? buffer.slice(0, -1) : buffer).replace(/\r\n?/g, '\n');
    const frames = text.split('\n\n');
    const rest = (frames.pop() ?? '') + held;
    const events = [];
    for (const frame of frames) {
        let event = 'message';
        const data = [];
        for (const line of frame.split('\n')) {
            if (!line || line.startsWith(':'))
                continue;
            const i = line.indexOf(':');
            const field = i === -1 ? line : line.slice(0, i);
            let value = i === -1 ? '' : line.slice(i + 1);
            if (value.startsWith(' '))
                value = value.slice(1);
            if (field === 'event')
                event = value || 'message';
            else if (field === 'data')
                data.push(value);
        }
        if (data.length)
            events.push({ event, data: data.join('\n') });
    }
    return { events, rest };
}
/**
 * Read an SSE stream until it ends or `signal` aborts; no event arrives after the abort. True = the server closed the
 * stream normally or the caller aborted, false = the connection failed or answered non-2xx (the caller falls back). A throwing `onEvent` cancels the stream and rejects
 * with that error. Goes through `window.fetch`, so an app that wraps it to add a token needs no `headers`.
 */
export async function readSse(url, onEvent, signal, headers = {}) {
    let res;
    try {
        res = await fetch(url, { headers: { accept: 'text/event-stream', ...headers }, signal });
    }
    catch {
        return signal.aborted;
    }
    if (!res.ok || !res.body)
        return false;
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    for (;;) {
        let chunk;
        try {
            chunk = await reader.read();
        }
        catch {
            return signal.aborted;
        }
        if (chunk.done)
            return true;
        buffer += decoder.decode(chunk.value, { stream: true });
        const { events, rest } = parseSseFrames(buffer);
        buffer = rest;
        try {
            for (const e of events) {
                if (signal.aborted)
                    return true;
                onEvent(e);
            }
        }
        catch (err) {
            reader.cancel().catch(() => { });
            throw err;
        }
    }
}
