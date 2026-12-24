/**
 * Polls `url` until it answers 2xx and returns the response with its body already read. The per-try limit covers the
 * body as well as the headers: reading it inside the try makes a slow body a retry. Handing out the live response made
 * it a failure of the caller, when headers came just under the limit on a loaded host (t5504).
 */
export async function pollOk(url, { ms = 20_000, tryMs = 2000, pauseMs = 250 } = {}) {
  const end = Date.now() + ms
  let last = 'no answer'
  while (Date.now() < end) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(tryMs) })
      const body = await res.arrayBuffer()
      if (res.ok) return new Response(body.byteLength ? body : null, { status: res.status, headers: res.headers })
      last = `HTTP ${res.status}`
    } catch (e) { last = e.message }
    await new Promise((r) => setTimeout(r, pauseMs))
  }
  throw new Error(`${url} did not answer 2xx within ${ms / 1000}s (${last})`)
}
