// nuxt-base kit — LOCKED FILE, DO NOT EDIT.
// `scaffold check` reports local edits and `scaffold update` overwrites them. Change it in the kit instead.
//
// Port of the e2e web server: one per playwright run, so two checkouts of one app can run e2e at once. The heavy-run
// lock cannot give that: Playwright starts `webServer` before `globalSetup`, so the port is taken before any lock is
// held. The first load of playwright.config.ts picks the port and leaves it in the env; the worker processes load the
// config again and read the same one. E2E_PORT set by the caller pins it.
// Two runs on one port is worse than a failed start: the second server exits on EADDRINUSE, Playwright finds the first
// one answering, and the run passes against the other checkout's build. Runs with nearby pids
// get different candidates (see STRIDE); two can still meet when their pids are equal mod SPREAD (or a multiple of
// STRIDE apart, with busy ports between) and both probe before either server has bound the port. Pin E2E_PORT to a port nobody else pins.
import { createServer } from 'node:net'

// 61000+ lies above Linux's ephemeral range (no outgoing connection takes a port there; macOS's range includes it) and
// above usual service ports.
const BASE = 61000
const SPREAD = 4000
const ATTEMPTS = 50
// Step past a busy port. Runs started together have pids a few apart: with a step of 1 a run that skips a busy port
// would land on its neighbour's, probed free but not bound yet.
const STRIDE = 97

/** Can a server listen on `port` right now — i.e. nothing holds it on any interface? */
export function isFree(port, host = '0.0.0.0') {
  return new Promise((resolve) => {
    const server = createServer()
    server.unref()
    server.once('error', () => resolve(false))
    server.listen({ port, host, exclusive: true }, () => server.close(() => resolve(true)))
  })
}

/** First free port from a start that differs per process; kept in `env.E2E_PORT` for the worker processes. */
export async function e2ePort(env = process.env, { pid = process.pid, probe = isFree } = {}) {
  const pinned = Number(env.E2E_PORT)
  if (pinned) return pinned
  for (let i = 0; i < ATTEMPTS; i++) {
    const port = BASE + ((pid + i * STRIDE) % SPREAD)
    if (!(await probe(port))) continue
    env.E2E_PORT = String(port)
    return port
  }
  throw new Error(`e2e: no free port in ${BASE}-${BASE + SPREAD - 1} (${ATTEMPTS} tried) — set E2E_PORT`)
}
