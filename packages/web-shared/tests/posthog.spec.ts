import { describe, expect, it } from 'vitest'
import { cleanPosthogEvent, posthogOptions, redactMessage, routeOf, type PosthogSite } from '../src/posthog'

const site: PosthogSite = { app: 'jot', segments: ['f', 'login'], events: ['$autocapture', '$exception'] }
const SECRET = 'ความลับ-secret'

function event(name: string, properties: Record<string, unknown>) {
  return { uuid: 'u', event: name, properties: { token: 't', distinct_id: 'd', ...properties }, $set_once: { $initial_current_url: SECRET } }
}

describe('posthog allowlist', () => {
  it('sends only listed events', () => {
    expect(cleanPosthogEvent(event('$pageview', {}), site)).toBeNull()
    expect(cleanPosthogEvent(event('$set', {}), site)).toBeNull()
    expect(cleanPosthogEvent(null, site)).toBeNull()
  })

  it('drops titles, texts, unknown properties, URL names, query and hash', () => {
    const out = cleanPosthogEvent(event('$autocapture', {
      title: SECRET,
      $el_text: SECRET,
      $session_entry_url: `https://a.test/${SECRET}`,
      $current_url: `https://a.test/f/my-diary?q=${SECRET}#${SECRET}`,
      $referrer: 'https://b.test/search?q=secret',
      $elements_chain: `button.x:attr__aria-label="secret; more"attr__data-testid="share-button"text="secret"nth-child="1";a:attr__href="/secret"attr__data-testid="row-12";div`,
    }), site)!
    expect(JSON.stringify(out)).not.toContain('secret')
    expect(JSON.stringify(out)).not.toContain('my-diary')
    expect(out.properties).toMatchObject({
      app: 'jot',
      $current_url: 'https://a.test/f/:x',
      $pathname: '/f/:x',
      $referrer: 'https://b.test',
      $elements_chain: 'button:attr__data-testid="share-button";a;div',
    })
  })

  it('cleans the $elements array form too', () => {
    const out = cleanPosthogEvent(event('$autocapture', { $elements: [{ tag_name: 'a', $el_text: 'secret', attr__href: '/secret' }] }), site)!
    expect(out.properties.$elements).toEqual([{ tag_name: 'a' }])
  })

  it('sends exception type and stack without message or page URL', () => {
    const list = [{
      type: 'SyntaxError',
      value: 'bad "secret"',
      stacktrace: { type: 'raw', frames: [
        { filename: 'https://a.test/_next/static/chunks/1.js', function: 'load', lineno: 1, context_line: 'secret' },
        { filename: 'https://a.test/secret-note', function: 'secret "x"' },
      ] },
    }]
    const out = cleanPosthogEvent(event('$exception', { $exception_list: list }), site)!
    expect(JSON.stringify(out)).not.toContain('secret')
    expect(out.properties.$exception_list).toEqual([{
      type: 'SyntaxError',
      value: '',
      mechanism: undefined,
      stacktrace: { type: 'raw', frames: [
        { filename: 'https://a.test/_next/static/chunks/1.js', function: 'load', lineno: 1 },
        { filename: 'page' },
      ] },
    }])
  })

  it('redacts messages when a site asks for them', () => {
    expect(redactMessage('Unexpected token in "my note" at 12345 https://a.test/x')).toBe('Unexpected token in … at # …')
    expect(redactMessage('Non-Error promise rejection captured with value: my note')).toBe('Non-Error promise rejection captured with value: …')
    expect(redactMessage('ไม่พบ สมชาย')).toBe('')
  })

  it('templates every unknown segment', () => {
    expect(routeOf('/', site.segments)).toBe('/')
    expect(routeOf('/some-note', site.segments)).toBe('/:x')
    expect(routeOf('/login/', site.segments)).toBe('/login')
  })

  it('turns off replay, flags, external scripts and page views unless listed', () => {
    const options = posthogOptions(site)
    expect(options).toMatchObject({
      disable_session_recording: true,
      advanced_disable_flags: true,
      disable_external_dependency_loading: true,
      capture_pageview: false,
      capture_pageleave: false,
      capture_exceptions: true,
    })
    expect(options.before_send(event('$pageview', {}))).toBeNull()
  })
})
