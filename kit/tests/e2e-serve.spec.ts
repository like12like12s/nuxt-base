// @vitest-environment node
import { type ChildProcess, spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { KIT_ROOT, tmp } from './helpers'

const SERVE = join(KIT_ROOT, 'runtime/testing/e2e-serve.mjs')
const alive = (pid: number) => { try { process.kill(pid, 0); return true } catch { return false } }
const until = async (what: string, ok: () => boolean, ms = 20_000) => {
  for (const end = Date.now() + ms; !ok();) {
    if (Date.now() > end) throw new Error(`timed out: ${what}`)
    await new Promise((r) => setTimeout(r, 50))
  }
}

const started: number[] = []
afterEach(() => { for (const pid of started.splice(0)) if (alive(pid)) process.kill(pid, 'SIGKILL') })

/** Resolves with the pid the server prints (`server <pid>`), read through `npm`-like nesting. */
const serverPid = async (p: ChildProcess) => {
  let out = ''
  p.stdout!.on('data', (d) => { out += d })
  p.stderr!.on('data', (d) => { out += d })
  await until(`server pid in: ${out}`, () => /server \d+/.test(out))
  const pid = Number(/server (\d+)/.exec(out)![1])
  started.push(pid)
  return pid
}

describe('e2e-serve', () => {
  // A real playwright run on a config like the template's; the test itself never ends, so the run is cut mid-suite.
  it.each(['SIGKILL', 'SIGTERM', 'SIGINT'] as const)('the web server ends with a playwright run stopped by %s', async (signal) => {
    const dir = tmp('e2e-serve')
    symlinkSync(join(KIT_ROOT, '..', 'node_modules'), join(dir, 'node_modules'))
    mkdirSync(join(dir, 'e2e'))
    writeFileSync(join(dir, 'server.mjs'), `import { createServer } from 'node:http'
      const s = createServer((q, r) => r.end('ok')).listen(0, '127.0.0.1', () => console.log('server ' + process.pid + ' port=' + s.address().port))`)
    writeFileSync(join(dir, 'e2e/a.spec.mjs'), `import { test } from '@playwright/test'
      test('hangs', async () => { console.log('test running'); await new Promise(() => setInterval(() => {}, 1000)) })`)
    writeFileSync(join(dir, 'playwright.config.mjs'), `export default { testDir: 'e2e', timeout: 0, reporter: 'line', webServer: {
      command: ${JSON.stringify(`node ${SERVE} sh -c "node server.mjs; true"`)}, stdout: 'pipe', wait: { stdout: /port=\\d+/ } } }`)
    const run = spawn(process.execPath, [join(dir, 'node_modules/@playwright/test/cli.js'), 'test'], { cwd: dir, detached: true })
    started.push(run.pid!)
    let out = ''
    run.stdout.on('data', (d) => { out += d })
    const pid = await serverPid(run)
    await until('the test runs', () => out.includes('test running'))
    expect(alive(pid)).toBe(true)
    process.kill(run.pid!, signal)
    await until(`server ${pid} gone after ${signal}`, () => !alive(pid))
  }, 60_000)

  it('passes the exit code of the server on', async () => {
    const p = spawn(process.execPath, [SERVE, process.execPath, '-e', 'process.exit(7)'], { detached: true })
    expect((await once(p, 'exit'))[0]).toBe(7)
  })

  it('stops only the server when a script pipes into it: the script goes on', async () => {
    const p = spawn('bash', ['-c', `cat | "$0" "$1" sh -c 'echo "server $$"; sleep 60; true'; echo "script goes on"`, process.execPath, SERVE], { detached: true })
    const exited = once(p, 'exit')
    let out = ''
    p.stdout.on('data', (d) => { out += d })
    const pid = await serverPid(p)
    p.stdin.end() // ends the pipe only now: on a timer, a slow start could miss the pid or the exit
    expect(await exited).toEqual([0, null])
    // 'exit' comes before the last output is read, and a killed server keeps its pid until init has reaped it.
    await until('the script goes on', () => out.includes('script goes on'))
    await until(`server ${pid} gone`, () => !alive(pid))
  })

  it('started by hand (stdin is not a pipe) the server keeps running', async () => {
    const p = spawn(process.execPath, [SERVE, process.execPath, '-e', 'console.log("server " + process.pid); setInterval(() => {}, 1000)'], { stdio: ['ignore', 'pipe', 'pipe'], detached: true })
    started.push(p.pid!)
    const pid = await serverPid(p)
    await new Promise((r) => setTimeout(r, 300))
    expect(alive(pid)).toBe(true)
    process.kill(pid, 'SIGTERM')
    await once(p, 'exit')
  })
})
