// @vitest-environment happy-dom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { parseSseFrames, readSse } from '../src/sse'

describe('parseSseFrames', () => {
  it('parses named events and keeps the partial tail', () => {
    const { events, rest } = parseSseFrames('event: chunk\ndata: {"a":1}\n\nevent: done\ndata: {"b"')
    expect(events).toEqual([{ event: 'chunk', data: '{"a":1}' }])
    expect(rest).toBe('event: done\ndata: {"b"')
  })
  it('joins multi-line data, skips comments, defaults to message, handles CRLF', () => {
    const { events, rest } = parseSseFrames(': ping\r\n\r\ndata: x\r\ndata: y\r\n\r\n')
    expect(events).toEqual([{ event: 'message', data: 'x\ny' }])
    expect(rest).toBe('')
  })
  it('a CRLF split across two chunks does not invent a frame boundary', () => {
    const a = parseSseFrames('event: chunk\r')
    expect(a.events).toEqual([])
    const b = parseSseFrames(a.rest + '\ndata: 1\r\n\r\n')
    expect(b.events).toEqual([{ event: 'chunk', data: '1' }])
  })
})

describe('readSse', () => {
  afterEach(() => vi.unstubAllGlobals())

  function streamOf(chunks: string[]) {
    const enc = new TextEncoder()
    return new ReadableStream({ start(c) { for (const ch of chunks) c.enqueue(enc.encode(ch)); c.close() } })
  }

  it('uses fetch and delivers events split across chunks', async () => {
    const fetchMock = vi.fn(async () => new Response(streamOf(['event: chunk\nda', 'ta: 1\n\nevent: done\ndata: 2\n\n']), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    const got: string[] = []
    const ok = await readSse('/stream', e => got.push(`${e.event}:${e.data}`), new AbortController().signal)
    expect(ok).toBe(true)
    expect(got).toEqual(['chunk:1', 'done:2'])
    expect(fetchMock).toHaveBeenCalledWith('/stream', expect.objectContaining({ headers: { accept: 'text/event-stream' } }))
  })

  it('aborted: no later event of the same chunk, and nothing to fall back from', async () => {
    const got: string[] = []
    const ac = new AbortController()
    vi.stubGlobal('fetch', vi.fn(async () => new Response(streamOf(['data: 1\n\ndata: 2\n\n']), { status: 200 })))
    expect(await readSse('/x', (e) => { got.push(e.data); ac.abort() }, ac.signal)).toBe(true)
    expect(got).toEqual(['1'])
    vi.stubGlobal('fetch', vi.fn(async () => { throw new DOMException('aborted', 'AbortError') }))
    expect(await readSse('/x', () => {}, ac.signal)).toBe(true)
  })

  it('an empty event name is `message`', () => {
    expect(parseSseFrames('event:\ndata: 1\n\n').events).toEqual([{ event: 'message', data: '1' }])
  })

  it('sends the headers it is given', async () => {
    const fetchMock = vi.fn(async () => new Response(streamOf([]), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    await readSse('/x', () => {}, new AbortController().signal, { authorization: 'Bearer t' })
    expect(fetchMock).toHaveBeenCalledWith('/x', expect.objectContaining({ headers: { accept: 'text/event-stream', authorization: 'Bearer t' } }))
  })

  it('returns false on a 401 so the caller can fall back', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"statusCode":401}', { status: 401 })))
    expect(await readSse('/x', () => {}, new AbortController().signal)).toBe(false)
  })

  it('a throwing handler cancels the stream and rejects', async () => {
    let cancelled = false
    const body = new ReadableStream({
      start(c) { c.enqueue(new TextEncoder().encode('event: chunk\ndata: x\n\n')) },
      cancel() { cancelled = true },
    })
    vi.stubGlobal('fetch', vi.fn(async () => new Response(body, { status: 200 })))
    await expect(readSse('/x', () => { throw new SyntaxError('bad json') }, new AbortController().signal)).rejects.toThrow('bad json')
    expect(cancelled).toBe(true)
  })

  it('returns false when fetch rejects', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('down') }))
    expect(await readSse('/x', () => {}, new AbortController().signal)).toBe(false)
  })
})
