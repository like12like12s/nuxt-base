---
name: nuxt-base-usage
description: How to consume, develop, test and release the nuxt-base layer
---
# nuxt-base — Usage

## Consume (any Nuxt 4 app)
```ts
// npm i -D https://github.com/like12like12s/nuxt-base/archive/refs/tags/v0.5.15.tar.gz   (a release tag >= v0.5.15)
import { nuxtBase } from '@like12like12s/nuxt-base/layer.mjs'
export default defineNuxtConfig({ extends: [nuxtBase(import.meta.url)] })
```
- Never `extends: ['github:…']` (t3800): c12 removes + re-downloads it on every config load → a 2nd nuxt process on the same node_modules breaks a running build. `nuxtBase()` throws on a stale/missing install.
- Remove from the app: `@nuxtjs/tailwindcss`, own `tailwindcss()` vite plugin, copied `Btn.vue`/`Modal.vue`/…, scrollbar css, `ssr:false` (layer sets it).
- Keep in the app: `devServer`, `runtimeConfig`, modules, app-specific head overrides, extra css (loaded after the layer's).
- Repo is public (2026-11-15) — no token needed at build time.
- Bump = tag in package.json + `npm install`.

## Develop
```bash
cd ~/projects/nuxt-base && npm install
npm run dev                 # playground :3517 (LAN)
npm run gate                # typecheck + lint + vitest (layer + kit unit tests) + templates mirror check — no build, no e2e
npm run test:smoke          # build playground + @smoke e2e (4 tests) — the T1 pair with gate (GATE.md tiers)
npm run gate:full           # gate + playground build + all e2e — T2
scripts/sync-templates.sh   # after editing components → mirror to ~/.dev-mem/templates/components
```
- e2e (playwright, built playground on a free port per run from 61000 up, `E2E_PORT` pins it; `tests/tiers.json` exclusive) enters the host-wide heavy-run queue via `scripts/lib/heavy-run-global-setup.mjs` in `globalSetup` — a bare `npx playwright test` queues too; smoke grep = light slot. Exit 75 = queue full = NOT run, retry.
- `gate:kit` self-wraps the same way (one heavy slot for the whole run, `HEAVY_RUN_HELD` keeps nested runs out).
- `gate:kit` temp dirs: `/dev/shm` when there is room, else the system temp dir. Knobs (env, read by `kit/tests/workdir.mjs`): `KIT_GATE_RAM_DIR` (`/dev/shm`; `off` = disk), `KIT_GATE_RAM_MB` (1024, room per combo), `KIT_GATE_RAM_SPARE_MB` (8192, memory left for processes).

## Kit (project generator, `kit/`)
```bash
node kit/bin/scaffold.mjs list                                          # kinds, modules, deploy presets
node kit/bin/scaffold.mjs new my-app --kind fullstack --deploy container --port 3920 --dir ~/projects/my-app --json
node kit/bin/scaffold.mjs check ~/projects/my-app                       # exit 1 = locked file / layer tag drift
npm run gate:kit                                                        # scaffold every combo -> install -> gate -> build -> run (slow, ~5 min, through heavy-run)
node kit/tests/kit-gate.mjs --only api --keep                           # one family, keep temp dirs
```
- Contract, module/kind/preset authoring: `kit/README.md` · normally called through `ai scaffold` (ai-cli), not by hand.
- Fast kit unit tests run inside `npm run gate` (`kit/tests/*.spec.ts`); `gate:kit` is the slow T2 proof (runs when a diff touches `kit/**` — fullOn in `tests/tiers.json`).
- Generated apps get the same tiers: `gate` (no e2e/build) / `test:smoke` (build + `@smoke` grep) / `gate:full`, the queue helper as a locked file (`scripts/lib/`), and `tests/tiers.json` (exclusive, map → the e2e skeleton). api kinds: `gate` / `gate:full` only.
- Every UI part ships `tests/kit/tiers-check.mjs` (locked, base module): the test-tier guard of git-hooks `GATE.md` — 3 checks inside `gate`, `--init-baseline` / `--write-map` to maintain `tests/tiers.json`.
- `npm run test:layer-app` (T1, inside `ai verify`): scaffolds one nuxt-app extending this working tree, installs it and runs its `nuxt typecheck` (~75 s) — playground/ shares the layer's node_modules, a real app has its own vue types (t2546 broke there, t3426). Skips itself when no layer file (`app/ server/ shared/ modules/ public/ nuxt.config.ts package.json package-lock.json`) changed since the latest tag; `--force` / `--keep`.
<!-- ai-verify: npm run gate && npm run test:smoke && npm run test:layer-app -->
<!-- ai-verify-full: npm run gate:full && npm run gate:kit -->

## Release
```bash
git tag v0.1.1 && git push && git push --tags
```
Then bump the tag in consumers (list in [context](../context/context.md)).

### packages/web-shared (own version, own tag)
```bash
# bump "version" in packages/web-shared/package.json, commit, push, then:
npm run release:web-shared && git push origin web-shared-v0.5.0
```
The script builds `dist/` and tags a parentless commit holding only the package; it runs the package's specs and refuses an existing tag, uncommitted
changes under `packages/web-shared` or a HEAD that is not on origin. Consumers pin `…/nuxt-base/archive/refs/tags/web-shared-v0.5.0.tar.gz`. Layer apps get source changes with the next
layer release. Modules and names: `packages/web-shared/README.md`.

## Checks
- `npm run gate` fails if `~/.dev-mem/templates/components` drifts from `app/components`.
- e2e screenshot: `test-results/playground-index.png`.
