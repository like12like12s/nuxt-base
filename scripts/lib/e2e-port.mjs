// Port of the e2e web server: one per playwright run, so two checkouts can run e2e at once. The heavy-run lock cannot
// give that: Playwright starts `webServer` before `globalSetup`, so the port is taken before any lock is held (t5504).
// The first load of the config picks the port and leaves it in the env; the worker processes load the config again
// and read the same one. NB_E2E_PORT set by the caller pins it.
import { isFree, portBlocks } from '../../kit/tests/ports.mjs'

/** First free port from a start that differs per process. 61000+ lies above Linux's ephemeral range and every service. */
export async function e2ePort(env = process.env, { pid = process.pid, probe = isFree } = {}) {
  const pinned = Number(env.NB_E2E_PORT)
  if (pinned) return pinned
  const port = await portBlocks({ base: 61000 + (pid % 4000), size: 1, probe }).next()
    .catch((e) => { throw new Error('e2e: no free port found from 61000 up — set NB_E2E_PORT', { cause: e }) })
  env.NB_E2E_PORT = String(port)
  return port
}
