import { defineConfig } from '@playwright/test'
// The bare import is load-bearing: it runs at import time — before the config object below is built — and sets
// HEAVY_RUN_WORKERS / HEAVY_RUN_JSON (tier caps + the queue's JSON report path). The string globalSetup (Playwright
// >= 1.45 requires a path, whose default export is the setup) then takes the slot; release rides process exit.
import { heavyRunReporters } from './scripts/lib/heavy-run-global-setup.mjs'
import { e2ePort } from './scripts/lib/e2e-port.mjs'

// Runs against the BUILT app (npm run test:e2e / test:smoke build first) — the same artefact a deploy ships.
// Every run serves it on a free port of its own, so two checkouts can run e2e at once; E2E_PORT pins the port.
// The whole run holds a slot in the host-wide heavy-run queue (globalSetup): a smoke grep takes a light slot, the
// full suite a heavy one, and off the queue host (no heavy-run on PATH) it is a no-op.
const port = await e2ePort()
export default defineConfig({
  globalSetup: './scripts/lib/heavy-run-global-setup.mjs',
  reporter: [...heavyRunReporters(), ['list']], // reporter SINGULAR — a plural key is silently ignored
  workers: Number(process.env.HEAVY_RUN_WORKERS) || undefined,
  testDir: 'tests/e2e',
  timeout: 30_000,
  retries: 0,
  use: { testIdAttribute: 'data-test', baseURL: `http://127.0.0.1:${port}`, viewport: { width: 1280, height: 800 } },
  webServer: {
    command: 'node scripts/lib/e2e-serve.mjs npm run serve', // ends with this run, also when the run is killed
    env: { PORT: String(port), HOST: '127.0.0.1', NITRO_PORT: String(port), NITRO_HOST: '127.0.0.1' },
    url: `http://127.0.0.1:${port}/`,
    reuseExistingServer: false,
    timeout: 60_000,
  },
})
