# Upgrading a project to a newer kit

`scaffold update` re-copies the locked files and bumps the layer tag. It never rewrites a file the app owns — what
has to change there is listed here, one section per version step, and `scaffold update` prints the sections a project
crosses (`notes[]` with `--json`). Do them, then run the project's `npm run gate`.

Format (parsed by `kit/lib/upgrading.mjs`): `## <from> -> <to>`, `<to>` = the next released version, or `next` while
it is not released. A `-> next` heading's `<from>` is always the current released version (package.json): at each
release rename it to `-> <the new version>`, else every project past `<from>` never sees its notes (the repo gate checks it).
One top-level bullet per change; start it with the file. Newest step first.

The current form of any app-owned file — as this kit generates it for YOUR project (its kind, modules and answers) —
is one command away, so no note needs a second, freshly scaffolded project to copy from:

```bash
scaffold update --show api/src/app.ts                       # print it
scaffold update --show api/src/app.ts | diff - api/src/app.ts   # what differs from yours
scaffold update --show ui/tests/unit/auth-bridge.spec.ts > ui/tests/unit/auth-bridge.spec.ts   # a file you do not have yet
```

## 0.5.34 -> 0.5.35

- `app/app.vue` of a UI app (`ui/app/app.vue` in a fullstack project) (t7001): write `<Toast :message="toast.message" :action="toast.action" />`,
  else a toast with an Undo button shows without the button. Keep it mounted (no `v-if`, no `:key`), and remove your own hidden
  `role="status"` copy of the message if you have one, or it is read out twice.
- Components that use `Modal` / `ConfirmModal` (t7001): they now focus their first control on open, keep Tab inside and return the focus. Remove
  your own code for that. To start on another control, give it `autofocus`.

## 0.5.30 -> 0.5.31

- `package.json` of the UI (`ui/package.json` in a fullstack app) (t6546): in `overrides`, change `js-beautify`'s `glob`
  to `^15.0.14` and add `"@vercel/nft": { "glob": "^15.0.14" }`, then `npm update glob` — two moderate glob advisories
  (GHSA-ph72-6qx5-m2gq, GHSA-w4g8-mp59-hhc3) cover everything below 15.0.14, and `@vercel/nft` (through `nuxt` >
  `nitropack`) still asks for `^14`.
- The deployed `.env` of an app with the auth module (t6199): check `AUTH_TRUSTED_PROXIES` and `AUTH_BRIDGE_TRUSTED_PROXIES` for an entry with
  nothing, or anything but digits, after the slash (`192.0.2.10/`, `192.0.2.0/24/16`). An empty prefix was read as `/0` and trusted every address.
  Now the API refuses to start on such an entry and the UI's auth bridge stays off (it says so in the log). Write `192.0.2.10` or `192.0.2.0/24`.
- `package-lock.json` of each part (t6468, t6570): new advisories cover `tar` up to 8.2.0 and `ws` 8.0.0 to 8.23.3. If `npm audit` lists them, run
  `npm update tar ws` (their parents' ranges already allow the fixed versions), not `npm audit fix --force`.

## 0.5.28 -> 0.5.29

- `playwright.config.ts` of a UI app (`ui/playwright.config.ts` in a fullstack project) (t5559): the e2e web server stayed up when
  the playwright run was killed (time limit, `kill`). Put `node scripts/lib/e2e-serve.mjs` (new locked file) in front of
  `webServer.command`: `command: 'node scripts/lib/e2e-serve.mjs npm run serve'`.

## 0.5.27 -> 0.5.28

- `playwright.config.ts` of a UI app (`ui/playwright.config.ts` in a fullstack project) (t5516): the e2e port was fixed per project, so of
  two checkouts verified at once one could fail, or pass against the other one's build. Add
  `import { e2ePort } from './scripts/lib/e2e-port.mjs'` (new locked file) and replace the
  `const port = Number(process.env.E2E_PORT) || <number>` line with `const port = await e2ePort()`. `E2E_PORT` still pins the port.
- Any spec or script of the app that has the old number written in it: read `baseURL` (or `process.env.E2E_PORT` inside a spec) instead.

## 0.5.25 -> 0.5.26

- `docker/env.example`, `api/.env.example` and the deployed `.env` of an app on SQLite (t5487): optional `DB_BACKUPS_KEEP=<n>` keeps the
  newest n pre-migration backups and deletes older ones after a successful `migrate up` or `predeploy`. Unset = every backup is kept, as before.
- `src/db/cli.ts` of an app that prunes these backups in its own code (t5487): pass `backupsKeep: () => <number>` to `runDbCli` and remove that code.
  Only backups named after the current database file count: delete the ones of a file that was renamed by hand.

## 0.5.24 -> 0.5.25

- The layer's `text-danger` is red-400 instead of red-700 (t5490): 3.10:1 on zinc-950 was below WCAG 1.4.3 (4.5:1). It reads its own
  variable, `--text-color-danger`; `bg-danger` and `border-danger` keep `--color-danger` (red-700).
- `app/` css of a UI app that redefines `--color-danger`, or that has a light theme: set `--text-color-danger` too (red-400 on white is
  below 4.5:1; red-700 fits there).

## 0.5.23 -> 0.5.24

- The layer's `--color-faint` (`text-faint`) is zinc-400 instead of zinc-500 (t5347): 4.12:1 on zinc-950 was below WCAG 1.4.3 (4.5:1).
  It now has the same colour as `text-muted`. Text written directly as `text-zinc-500` is not changed.
- `app/` css of a UI app with a light theme: if it redefines the background tokens but not `--color-faint`, set it (zinc-400 on white is 2.56:1).

## 0.5.22 -> 0.5.23

- `tests/kit/` of a UI app with the testkit module (t5089) gets three new locked files: `layout-shift.ts`, `layout-lint.ts`, `layout-sweep.ts`
  (each file's header says what it checks and how to call it). Nothing calls them until a spec does.
- `<Markdown>` (t5089) now renders through `@like12like12s/web-shared/markdown`. A link whose address is not http, https, mailto, `/path`
  or `#` shows as plain text; before, `[x](javascript:…)` became a live link. Tables, nested lists, task items and quotes render too.
- New auto-imports (t5089): `copyText`, `useCopyFeedback`, `createPoll`, `usePoll`, `createLiveChannel`. An app's own composable of the same name wins;
  remove it when it does the same.

## 0.5.21 -> 0.5.22

- Nothing to change for the kit. `EmptyState` draws its `hint` in zinc-400 instead of zinc-500 (t5109): 4.12:1 on zinc-950 was below
  WCAG 1.4.3 (4.5:1). The error page's status code goes from zinc-700 to zinc-500. App-side small text in `text-zinc-500` / `text-faint` keeps 4.12:1.
- Own code that calls the auto-imported `createDraftUploader` (t5088, web-shared 0.2.0): it now needs `get` next to `put`.

## 0.5.20 -> 0.5.21

- `nuxt.config.ts` of a UI app (t5159) — the layer now sets `nitro.compressPublicAssets` (gzip + brotli), so the node server
  sends compressed JS/CSS: remove the app's own line if it has one. A deploy script that edits files in `.output/public`
  after the build must do it before, or set `compressPublicAssets: false`: the `.br`/`.gz` copies are made during the build.

## 0.5.19 -> 0.5.20

- Nothing to do by hand. UI apps on the layer get new auto-imports (t5088: `installKeyboardInset`, `startLiveSafeArea`,
  `installZoomLock`, `useComposerBox`, `composerKeys`, `createDrafts`, …) and the import name `@like12like12s/web-shared`.

## 0.5.18 -> 0.5.19

- `DATABASE_URL` with `?ssl=true` (t4970) — the locked `db/mysql.ts` now also checks that the server certificate was issued
  for the host in the URL; before, any certificate from a trusted CA was accepted. A URL whose host is an IP address or
  another alias of the server stops connecting (`HANDSHAKE_SSL_ERROR`, or a `DATABASE_URL:` error at start for an IP): use the
  name on the certificate. Private CA: `NODE_EXTRA_CA_CERTS`, as before. Without `?ssl=true` nothing changes.
- `vitest.config.ts` of the UI (t4970) — unit tests in a clean checkout whose node_modules holds one symlink per package failed
  with `Cannot find module '/@fs/…/entry.mjs'`: take the `testUtils` + `nodeModules` lines (and the `node:path` import)
  from `scaffold update --show <path of vitest.config.ts>`.

## 0.5.17 -> 0.5.18

- `ui/server/routes/api/[...path].ts` of a `fullstack` app (t4868) — an API redirect (OAuth consent, a signed download URL)
  now reaches the browser; h3's `proxyRequest` followed it on the UI server and returned the target's HTML under the app's
  URL. Take the new `ui/server/utils/api-proxy.ts` and `ui/tests/unit/api-proxy.spec.ts` with `scaffold update --show <file> > <file>`,
  then in the route call `proxyToApi(event, …)` (import from `../../utils/api-proxy`) instead of `proxyRequest(event, …)`.
  An API that redirects to its own internal address was hidden by the old behaviour: make its `Location` a path.

## 0.5.16 -> 0.5.17

- `package.json` with the `db` module (`api/package.json` in a fullstack app): `"mysql2": "^3.26.1"`, then `npm install` (t4898)
  — mysql2 <= 3.24.6 allows SQL injection on a server with the `NO_BACKSLASH_ESCAPES` SQL mode (GHSA-f763-mv98-7rv9).
  The locked `db/mysql.ts` and `testing/test-db.ts` of this version need >= 3.26 (`tsc` fails in `test-db.ts` on an older
  one). mysql2 >= 3.26 with an OLDER kit version and a mysql:// DATABASE_URL without `?ssl=true`: logins fail with
  PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED after a MySQL restart — an app that cannot take this kit version yet pins `~3.25.0`
  (patched, no such check). Without TLS the server's key is not verified: use `?ssl=true` off a trusted network.

## 0.5.14 -> 0.5.15

- `nuxt.config.ts` + `package.json` of the UI (t3800) — extend the INSTALLED layer instead of `github:`: c12 deletes and
  re-downloads a `github:` layer on every config load, so a second nuxt process on the same node_modules (a worktree
  with symlinked node_modules, parallel gate steps) removes it under a running build (UNRESOLVED_IMPORT). `update`
  keeps bumping the old form; to switch: add the devDependency
  `"@like12like12s/nuxt-base": "https://github.com/like12like12s/nuxt-base/archive/refs/tags/v0.5.15.tar.gz"`, put
  `import { nuxtBase } from '@like12like12s/nuxt-base/layer.mjs'` at the top of `nuxt.config.ts`, replace the extends
  entry with `nuxtBase(import.meta.url)` (the current form: `scaffold update --show ui/nuxt.config.ts` in a fullstack app), `npm install`.
  From then on `update` bumps the tag in package.json.

## 0.5.13 -> 0.5.14

- Nothing to change. Input, Select and QuickChat's input draw `border-zinc-500` instead of `border-zinc-700` (t3798): a field
  boundary >= 3:1 on zinc-950/900/800 (WCAG 1.4.11, lens BORDER-004). App-side fields copied from the old classes keep 1.9:1.

## 0.5.12 -> 0.5.13

- Nothing to change. New: `<Skeleton :loading>` + `skeletonItems(sample, n)` + `<AsyncState placeholder>` (t3729) - the
  first load renders the real component with placeholder rows, masked, so nothing moves when the data lands.

## 0.5.11 -> 0.5.12

- `docker/docker-compose.yml` and `.env` of a `fullstack` app with `auth` (t2951) — the locked auth bridge now also
  requires the forward-auth proxy's own hop secret: the proxy's address (AUTH_BRIDGE_TRUSTED_PROXIES) names a whole
  host, so any other process there could forge identity headers. Until it is set, signed-in users get 401 (service
  tokens still work). Steps: add `AUTH_BRIDGE_HOP_SECRET: ${AUTH_BRIDGE_HOP_SECRET:-}` and
  `AUTH_BRIDGE_HOP_HEADER: ${AUTH_BRIDGE_HOP_HEADER:-}` to the `ui` service's `environment` (take the current form
  with `scaffold update --show docker/docker-compose.yml`), and the two keys to `docker/env.example` and
  `ui/.env.example`; generate a value (`openssl rand -hex 32`, not the AUTH_PROXY_SECRET value) into `/srv/<app>/.env`
  and give the same value to the proxy, which strips any client copy and adds it on the hop — IntZone: an env var in
  the proxy's env file, then `int upstream-header <app> X-Intzone-Proxy-Secret <ENV>`; another header name = set
  `AUTH_BRIDGE_HOP_HEADER`. An app that already did this by hand (an app-owned guard in front of the bridge): drop
  it and rename its env key to `AUTH_BRIDGE_HOP_SECRET`. Take `ui/tests/unit/auth-bridge.spec.ts` again with
  `scaffold update --show`. Check: from the proxy's host, straight to the UI port with a forged identity header = 401.

## 0.5.10 -> 0.5.11

- `package.json` of the UI (`ui/package.json` in a fullstack app): add `"@mapbox/node-pre-gyp": { "tar": "^8.0.5" }`
  to `overrides` (merge it with the entries you already have, if any), then `npm install` — the node-tar advisories
  cover every `tar` 7.x, and `@mapbox/node-pre-gyp` has no release on 8 yet, so `npm audit` (the project's `gate:ci`
  at high) fails on a fresh install until then. The entry is for the audit: under tar 8 `node-pre-gyp install` /
  `package` do not run (tar 8 is a promise / web-stream API) — a Nuxt build never calls them.
- `package.json` of a `nuxt-app` project with the `cf-pages` preset: also add `"miniflare": { "ws": "^8.23.0" }` to
  `overrides`, then `npm install` — the `ws` advisory (high) covers everything below 8.23.0 and `miniflare`, which
  `wrangler` brings in, pins 8.21.0.

## 0.5.5 -> 0.5.6

- `vitest.config.ts` (UI part; `ui/vitest.config.ts` in a fullstack app) — allow the real node_modules dir in Vite's
  `server.fs.allow`, else a run whose node_modules is a symlink to another checkout (ai verify's clean-checkout run)
  fails every nuxt spec with `Cannot find module /@fs/.../@nuxt/test-utils/dist/runtime/entry.mjs` (t1841). Take the
  current form with `scaffold update --show ui/vitest.config.ts` (two imports, the `nodeModules` const and
  `server: { fs: { allow: nodeModules } }`).
- Architecture guards (t1450) — two new locked files per part (`tests/kit/size-check.mjs`,
  `tests/kit/dependency-cruiser.config.cjs`, copied by `scaffold update`) plus two app-owned baselines you do not
  have yet; take those from the kit (`scaffold update --show ui/tests/kit/size-baseline.json` etc.) or write
  `[]` / `{"version":1,"limit":500,"files":{}}`. Then, by hand, in each part's `package.json`:
  - devDependency `"dependency-cruiser": "^18.8.0"` (kind `api` also `"@swc/core": "^1.16.22"` — its typescript 7.0
    has no transpiler API dependency-cruiser can use), then `npm install`.
  - prepend the arch stages to `gate`: `node tests/kit/size-check.mjs && depcruise . --config
    tests/kit/dependency-cruiser.config.cjs --ignore-known tests/kit/depcruise-baseline.json --output-type err-long
    && ` (UI parts keep `node tests/kit/tiers-check.mjs && ` first). If depcruise finds existing violations, record
    them once — same cruise with `--baseline tests/kit/depcruise-baseline.json` instead of `--ignore-known …`
    (writes the file, exit 0); for the size side run `node tests/kit/size-check.mjs --write-baseline` — existing
    debt passes, only new violations fail. See the kit README, "Architecture guards".
  - kind `nuxt-app`: create the pure-logic zone dir `shared/utils/` (a `.gitkeep` is enough — the kit scaffolds one).
- Test tiers (GATE.md, t1444) — `package.json` scripts are app-owned, so add them by hand:
  - kind `nuxt-app` (and the `ui/` part of fullstack): `"test:smoke": "npm run build && playwright test --grep @smoke"`
    and `"gate:full": "npm run gate && npm run test:e2e"`; tag your main-flow e2e tests `@smoke` (the generated
    skeleton in `tests/e2e/app.spec.ts` already carries the tags — take it over with
    `scaffold update --show ui/tests/e2e/app.spec.ts > ui/tests/e2e/app.spec.ts` if you never edited it).
  - kind `api`: `"gate:full": "npm run gate && npm run build"`.
  - fullstack root: `"test:smoke": "npm run test:smoke --prefix ui"` and
    `"gate:full": "npm run gate:full --prefix api && npm run gate:full --prefix ui"`.
- `ui/tests/tiers.json` (new, app-owned — a file you do not have yet): take it from
  `scaffold update --show ui/tests/tiers.json > ui/tests/tiers.json` (single-part kinds: without the `ui/` prefix),
  then extend `map` with your own pages/components as you add e2e specs.
- `ui/scripts/lib/heavy-run-global-setup.mjs` (locked, copied by `scaffold update`) and
  `ui/playwright.config.ts` (app-owned): wire the queue helper into the config — a bare import of the helper (its
  side effect sets the tier worker caps) plus the string
  `globalSetup: './scripts/lib/heavy-run-global-setup.mjs'` (Playwright >= 1.45 accepts a path only),
  `reporter: [...heavyRunReporters(), ['list']]` (SINGULAR — a plural `reporters:` key is silently ignored and the
  queue then logs no counts) and `workers: Number(process.env.HEAVY_RUN_WORKERS) || undefined`
  (see `scaffold update --show ui/playwright.config.ts`). Every full playwright run then holds a slot in the
  host-wide heavy-run queue; exit 75 = queue full = not run.
- `tests/kit/tiers-check.mjs` (every UI part, new locked file): the tier-contract guard. `scaffold update` copies
  it; wire it into your gate yourself — make `ui/package.json` (or the root, kind `nuxt-app`) run
  `node tests/kit/tiers-check.mjs && ` ahead of the existing `gate` chain, and run
  `node tests/kit/tiers-check.mjs --init-baseline` once so the spec files that already exist are exempt from the
  naming rule. It no-ops (exit 0) in a project without a `tests/tiers.json`.
## 0.4.0 -> 0.5.0

- `api/tests/app.spec.ts` (kind `api` and fullstack): the query-string marker in the request-log test is now
  `zz-secret-zz` instead of `abc`. The assertion `expect(...).not.toContain(...)` runs on a log line that also
  carries the random hex trace id — an `abc` marker matched a trace id containing `abc` (~0.7% of ids) and made the
  test flaky. Take the file over with
  `scaffold update --show api/tests/app.spec.ts > api/tests/app.spec.ts` unless you changed it (a manual edit of the
  marker in the `token=` request and the `not.toContain` line is enough if you did).

## 0.3.0 -> 0.4.0

- `api/openapi.json` and `ui/app/api/schema.d.ts` (after every `scaffold update`, this one included): run
  `npm run contract` in the API directory, then `npm run client` in `ui/` (fullstack), and commit both files. This
  step: the `Error` schema gained the code `COMMIT_OUTCOME_UNKNOWN` — `tests/contract.spec.ts` is red until the
  contract is regenerated. A client that retries failed writes by itself must not retry on a 503 with this code: the
  write may have been applied (read the record back first).
- `ui/server/routes/api/[...path].ts` of a fullstack project with auth: pass the raw header list to the bridge —
  `bridge(event.node.req.headers, event.node.req.socket.remoteAddress, event.node.req.rawHeaders)` — so that an
  identity header the proxy sent twice is seen as such. Without the third argument a user name / uid / email with a
  comma is still refused; a repeated groups or display-name header is only caught with it.
- Identity provider (auth): a user name, uid or email that contains a comma is now refused (401, logged as
  `ambiguous-identity`) — it is what a repeated header looks like. If your provider's user names can contain commas,
  point `AUTH_HEADER_USERNAME` / `AUTH_HEADER_UID` at an attribute that cannot.
- `ui/tests/unit/auth-bridge.spec.ts` of a fullstack project with auth: one new case ("one identity per request") —
  take the file over with `scaffold update --show ui/tests/unit/auth-bridge.spec.ts > ui/tests/unit/auth-bridge.spec.ts`
  unless you changed it.
- `ui/server/og.ts` (`RECORDS`): nothing to do — entries that are there stay. Only new `add resource` runs changed:
  they list their detail page for link previews with `--og` alone.
- `.gitleaksignore` / uncommitted work: `npm run gate:ci` on a developer machine now also scans what is not committed
  yet (`gitleaks protect`), with the same rules and ignore file as the history scan — a finding there is fixed in the
  working tree before the commit, not ignored.

## 0.2.0 -> 0.3.0

- `api/src/app.ts` (auth): mount the auth middleware on every path — `api.use('*', auth.middleware)` instead of
  `/api/v1/*` — and keep each route's `publicRoute()` / `requireAuth()` / `requireRole()` as its FIRST middleware; a
  route outside `/api/v1` without a declaration is now refused (500).
- UI environment (og): set `NUXT_PUBLIC_SITE_URL` to the public origin on every deployed instance — `og:url`,
  canonical and site-relative images are only built from it; the request's host is no longer believed.
- `api/src/resources/*` written by hand or generated by kit 0.2.0: uniqueness among live rows must be a database
  index, not check-then-insert — port the `liveName` generated column + unique index + 409 mapping of the current
  `items` example (`liveValue` in `src/kit/db/schema.ts`) in a NEW migration.
- `docker/docker-compose.yml`: remove every `container_name:` line (compose names containers
  `<project>-<service>-1`; a second stage on the same host is `COMPOSE_PROJECT_NAME` in its `.env`). Scripts that
  addressed a container by name use `docker compose exec <service>` instead. A fullstack project MUST change the
  UI service's API address in the same edit: `API_URL: http://<name>-api:3000` (the old container name, which no
  longer resolves) becomes `API_URL: http://api:3000` — the compose SERVICE name. Check with
  `docker compose exec ui wget -qO- http://api:3000/health/live` after the deploy.
- Job locks are now `<JOB_LOCK_DIR>/<name>.lock.<n>`: delete leftover `<name>.lock` files once after the update.
- `api/src/app.ts` + `api/src/config.ts` (`/version` in an image): pass
  `build: buildInfo({ commit: config.APP_COMMIT, builtAt: config.APP_BUILT_AT, imageTag: config.APP_IMAGE_TAG })`
  (import `buildInfo` from `./kit/api/build-info.js`) and add `APP_IMAGE_TAG: z.string().optional()` to the env
  schema; in `docker/docker-compose.yml` give the `api` service `environment: { APP_IMAGE_TAG: ${API_TAG:-} }`.
- `docker/docker-compose.yml` of a fullstack project: remove the `ports:` block of the `api` service (the UI reaches
  it as `http://api:3000`; publish it on `127.0.0.1` only if something outside compose must call it) and drop
  `API_PORT` from the deploy host's `.env`. Unregister any route or health probe that pointed at the API's host port.
- `ui/playwright.config.ts`: replace the fixed e2e port `3999` with the project's own (`<UI port> + 10000`) so two
  projects can run e2e at the same time.
- `ui/package.json`: add `"overrides": { "editorconfig": { "minimatch": "^11.0.8" }, "readdir-glob": { "minimatch":
  "^11.0.8" }, "js-beautify": { "glob": "^14.0.6" } }`, then `npm install` — removes the moderate `npm audit`
  findings in transitive dev dependencies.
- Pages generated by `add page` / `add resource` of kit 0.2.0: change `@retry="load"` on `<AsyncState>` to
  `:retry="load"` (the retry button never showed) and the class `divide-border` to `divide-line`.
- `api/src/config.ts` + `api/src/auth/index.ts` (identity header names): add `AUTH_HEADER_PRESET`,
  `AUTH_HEADER_USERNAME`, `_UID`, `_EMAIL`, `_NAME`, `_GROUPS` and `AUTH_HEADER_GROUPS_SEPARATOR` (all
  `z.string().optional()`) to the env schema, and pass `headers: identityHeaders({ preset: config.AUTH_HEADER_PRESET,
  username: config.AUTH_HEADER_USERNAME, uid: …, email: …, name: …, groups: … })` and `groupsSeparator:
  config.AUTH_HEADER_GROUPS_SEPARATOR` in the `proxy` option of `createAuth` (import `identityHeaders` from
  `../kit/auth/proxy.js`). Without this the API keeps reading `X-Authentik-*` only.
- `ui/server/routes/api/[...path].ts` of a fullstack project with auth: carry the auth bridge —
  `import { authBridgeFromEnv } from '../../kit/auth-bridge'`, `const bridge = authBridgeFromEnv()` at module level
  and `bridge(event.node.req.headers, event.node.req.socket.remoteAddress)` before `proxyRequest(...)`. Then give the
  UI server `AUTH_PROXY_SECRET` (the API's value), `AUTH_BRIDGE_TRUSTED_PROXIES` (the forward-auth proxy's address as
  the UI sees it) and `AUTH_HEADER_PRESET`; in `docker/docker-compose.yml` add them to `environment:` of the `ui`
  service (`KEY: ${KEY:-}`). Remove a hand-written header translation in that route if you had one, and clear
  `AUTH_TRUSTED_PROXIES` of the API if it named the proxy (its peer is the UI server).
- `ui/server/og.ts` of a fullstack project (link previews of record pages): to use the new lookup, create the helper
  and its test (`scaffold update --show ui/server/utils/server-api.ts > ui/server/utils/server-api.ts`, the same for
  `ui/tests/unit/server-api.spec.ts`), take the `RECORDS` / `recordPreview` block and the
  `import { serverApi } from './utils/server-api'` line from `scaffold update --show ui/server/og.ts`, call
  `await recordPreview(path)` in `resolveOg` (make it `async`), and set `API_SERVICE_TOKEN` for the UI server (a
  service token created WITHOUT roles: `npm run auth:token -- create --name og-preview --days 365`; in compose
  `API_SERVICE_TOKEN: ${API_SERVICE_TOKEN:-}` under `environment:` of the `ui` service). Without this nothing
  changes; `add resource --og` then skips its og entry and says so.
- `ui/server/plugins/og.ts`: add `trustHost: import.meta.dev` to the options —
  `ogPlugin(resolveOg, { siteUrl: siteUrl || undefined, trustHost: import.meta.dev })(nitro)`. The request's Host is
  no longer believed by default, so without it `og:url` / canonical are missing in local development (a deployed
  instance gets them from `NUXT_PUBLIC_SITE_URL`); never pass `trustHost: true` on a deployed instance. In
  `ui/server/og.ts` remove any title derived from the URL path (unlisted URLs return the site preview).
- A resource page generated by kit 0.2.0 (`ui/app/pages/<name>.vue`, read-only list): it keeps working. To add
  pages below it (`scaffold add page <name>/[id]`), first `git mv ui/app/pages/<name>.vue
  ui/app/pages/<name>/index.vue`; new `add resource` runs write `<name>/index.vue` + `<name>/[id].vue` with forms.
- `.gitleaksignore`: KEEP the entries for `.scaffold.json` when the repository has commits made before this update.
  New commits no longer need one (hashes are written as `sha256:<hex>`), but `npm run gate:ci` scans the whole git
  history and the old commits still hold the bare hashes — removing the file makes gate:ci fail on them. The
  supported form is one line per finding exactly as `gitleaks detect -v` prints its `Fingerprint:`
  (`<commit>:.scaffold.json:generic-api-key:<line>`; the commit-less form `.scaffold.json:generic-api-key:<line>`
  also works, for the hook and for the history). Only a repository whose history starts after the update (or was
  rewritten) can drop the file. A history scan from a baseline commit (`gitleaks detect --log-opts=<commit>..HEAD`)
  is possible by hand but is not what gate:ci runs — the ignore file is the path the kit supports.
- `api/src/config.ts` + `api/src/app.ts` (trace ids): a caller no longer chooses the trace id. Add
  `TRUST_TRACEPARENT: z.enum(['0', '1']).default('0')` to the env schema; in `createApp` build the auth once
  (`const auth = appAuth(config, deps.database, logger)`), define
  `const trustTraceparent = (c: Context) => config.TRUST_TRACEPARENT === '1' || auth.viaProxy(c)` (`import type {
  Context } from 'hono'`; without the auth module: `() => config.TRUST_TRACEPARENT === '1'`), pass `trustTraceparent`
  to `createApi({ … })` and, with the trace module, `before: [traceMiddleware({ trustParent: trustTraceparent })]`.
- `api/tests/app.spec.ts` and `api/tests/trace.spec.ts` (the two tests that send a `traceparent` header —
  "continues the trace of an incoming traceparent header" and "continues the trace of the caller (traceparent)"):
  they fail after the update. Build the app with the setting where the trace must be continued —
  `t.build({}, { TRUST_TRACEPARENT: '1' })` — and assert that without it the response carries a NEW trace id. The
  current tests: `scaffold update --show api/tests/app.spec.ts` / `api/tests/trace.spec.ts`.
- `api/tests/*.spec.ts` and any route of yours outside `/api/v1`: every route now needs its declaration as the
  first middleware, test routes too — `app.get('/_test/500', publicRoute(), () => { … })` (import `publicRoute` from
  `../src/kit/auth/guard.js`). Without it the route answers 500 "undeclared" instead of what the test expects.
- `api/src/app.ts` + `api/src/config.ts` (rate limit): the budget is per client only when the proxy is trusted —
  give the `rateLimit` option `trust: { secret: config.AUTH_PROXY_SECRET, trustedProxies: config.AUTH_TRUSTED_PROXIES }`
  and `onSharedPeer: (peer) => logger.warn('rate limit: requests arrive through a proxy that is not trusted', {
  peer })`. In a fullstack project the API's only peer is the UI server, so all users would share one budget: change
  the default to off — `RATE_LIMIT_MAX: z.coerce.number().int().min(0).default(0)` in the env schema and
  `RATE_LIMIT_MAX=0` in `api/.env.example`, `docker/env.example` and the deploy host's `.env` (rate-limit at the
  reverse proxy instead).
- `ui/nuxt.config.ts`: security headers on everything the UI server sends — add
  `routeRules: { '/**': { headers: { 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY',
  'referrer-policy': 'strict-origin-when-cross-origin', 'content-security-policy': "frame-ancestors 'none'" } } },`
  to `defineNuxtConfig` (merge it into an existing `routeRules`).
- `package.json` at the root of a fullstack project: make `postinstall` follow the command that started it, so that
  `npm ci` in CI installs both parts from their lockfiles —
  `"postinstall": "c=install; [ \"$npm_command\" = ci ] && c=ci; npm $c --prefix api && npm $c --prefix ui"`.
- New generated tests a 0.2.0 project does not have — create each with `scaffold update --show <path> > <path>`,
  then run the gate: `ui/tests/unit/auth-bridge.spec.ts` (fullstack + auth), `ui/tests/unit/server-api.spec.ts`
  (fullstack + og), `ui/tests/unit/api-error.spec.ts` (fullstack + api). Tests that exist in both versions were
  extended (`api/tests/auth.spec.ts`: undeclared routes outside `/api/v1`, the header preset; `api/tests/security.spec.ts`;
  `ui/tests/unit/og.spec.ts` and `ui/tests/e2e/og.spec.ts`: no title from the path, the site URL): compare with `scaffold update --show <path> | diff - <path>` and take over the new cases.
- `api/openapi.json` and `ui/app/api/schema.d.ts`: after the update and the notes above, run `npm run contract` in
  the API directory and `npm run client` in `ui/`, commit the result, then `npm run gate` at the root.
- `brief.md` at the project root: new projects keep the brief only at `.memory/docs/brief/brief.md`; move yours
  there (add the `name` / `description` front matter) and point the README link at it.
