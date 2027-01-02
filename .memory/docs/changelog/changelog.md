---
name: nuxt-base-changelog
description: Change history of nuxt-base (newest first)
---
# nuxt-base — Changelog

### t7001 — release v0.5.35: dialogs take, keep and return focus; Toast is read out and can carry a button
- New `FocusTrap.vue`, the box of `Modal` (so `ConfirmModal`) and `Drawer`: focuses the `[autofocus]` or first control, keeps Tab inside, gives the focus back to the opener (menu item: the menu button; a dialog that closed meanwhile: what opened that one). One key listener for all open dialogs: Esc and Tab belong to the newest. Before, one Esc reached every open dialog.
- Both focus moves wait for the current event to end: done inside a keydown, the Enter that opens a question also pressed its first button.
- `Toast`: the live region is always mounted. `toast.show(msg, { action: { label, run } })` adds a button; 8 s, held while pointed at or focused. `show(msg, ms)` as before. One timer for the shared message: with one per `useToast()` call, an older toast cleared a newer one of another component early.
- `Tooltip`: focus shows it only when the keyboard was the last input, else the bubble stayed on after a clicked icon button got the focus back. `Dropdown`: closing with the focus on an item hands it to the trigger.
- Found by a blind review in the browser (7 findings, and one of its second pass: never past a dialog that is still open); `tests/e2e/dialogs.spec.ts` replays them on the playground page `/dialogs`.
- Existing apps: two notes in kit/UPGRADING.md. Plain Vite copies of `Modal` / `Drawer` need `FocusTrap.vue` next to them.

### t7120 — heavy-run helper: four drawing threads per WebKit, not one per core
- the heavy-run helper (own copy and the kit's locked copy) sets `LP_NUM_THREADS=4` unless the caller did. WebKit drew with one thread per core (26), and several workers could reach the thread limit of their session: "Page crashed" in any test.
- Not released here; apps get it with the next kit release and `scaffold update`.

### t7092 — parity-shots reports colour shifts; what the earlier migrations really changed
- Root cause: `diff` gave only pixelmatch at threshold 0.1, which lets a whole palette redraw through (amber-400 251,191,36 > 255,185,0 = 0%). It now also gives `exactPx` / `exactPct` (any channel differs), `maxDelta` and the commonest colour pairs, and its PNG marks every differing pixel. Parity proof = `same: true`: no pixel differs and the size is equal (fresh review: a page that only got wider passed). A page shot on the after side only is listed too. Comparison moved to `scripts/lib/parity-diff.mjs`; unit tests replay the amber and emerald shifts.
- Replayed on the saved shots: dock 1.0-22.8% exact where it had said 0.6-3.4%; barndroid device pages 1.2% and 1.7% where it had said 0% (blue-600 37,99,235 > 21,93,252).
- Sweep by source (shades used, Tailwind 3 value against Tailwind 4 in sRGB): every app moved from Tailwind 3 without a pinned palette has the shift: agent-monitor, barndroid, codelore, dcasim, defect-clear, dock, gitrev, health-dash, keeper, lens, md-converter, metool, mymeals, notifer, orbit, pagewatch, pulse. Zinc moved by at most 2 of 255, so surfaces and text look the same; accents moved by 10 to 69 (green-400 69, sky-400 56, emerald-400 52, amber-400 36, red-400 13). home-panel pins the v3 values.

### t6943 — release v0.5.34: an off Toggle has a visible edge
- Its fill (zinc-700) was 1.8:1 against the page; WCAG 1.4.11 asks 3:1 for the edge of a control. Off now has an inset zinc-500 ring: 4.1:1 on the page background, just over 3:1 on zinc-800. An inset ring, not a border: the size, the knob and an app's own `::after` hit area stay as they were, and it combines with a focus ring.
- Test: 1 e2e smoke, on all three surfaces. Existing apps: no by-hand step. Copies of the mirror in Tailwind 3 apps need the edge by hand (`inset-ring` is v4 only): noted in the mirror's README.

### t6938 — release v0.5.33: no tooltip after a tap, Select keeps a passed aria-label
- Tooltip: a tap sends mouseenter and focus like a mouse and a keyboard do, and nothing ends them until the next tap elsewhere, so the label stayed on screen. It now follows the last kind of input: touch shows no bubble and ends an open one; mouse hover and keyboard focus show it as before, also on a device that has both.
- Select: `:aria-label="label"` came after the passed attributes, so an unset `label` removed an `aria-label` from the consumer. Sweep: IconButton and Slider always have a label of their own, so the order does not matter there.
- Tests: 2 unit, 1 e2e smoke (touch context). Existing apps: no by-hand step.

### t6830 — release v0.5.32: generator input and version guards
- Kit: t6793 (reserved table names, `kit_older`, `overwritten[]`, port pair, layer-only bump, `singular()`), so `ai scaffold` uses them. Gate only: t6595. No layer change.
- Existing apps: no by-hand step, so no kit/UPGRADING.md section; `scaffold update` replaces one locked file, `kit-version.ts`. Not bumped here.

### t6830 — e2e-serve.spec: 'stops only the server' no longer fails by chance
- The test read `alive(pid)` and the script's output right at the `exit` event. A killed server keeps its pid until init has reaped it, and `exit` can come before the last output is read.
- Measured at host load ~32, 150 runs: pid still there 3 times (gone within 149 ms), output missing once. The server was always stopped: a test race, not an `e2e-serve.mjs` bug. Both checks now wait with `until()`.
- Third race (fresh review): the pipe ended on a fixed `sleep 1`, so on a slow start `exit` could fire before the test listened (missed 3 of 3 with the event loop blocked for 1.5 s). The test now listens from the start and ends the pipe itself once it has the pid.
- Sweep: no other spec in the repo checks a process that way.

### t6793 — kit generator: input and version guards (t6784 review, findings 1-7, all confirmed)
- `add resource users | audit | service-tokens` is refused (`reserved_name`): the kit's 0001_base owns those tables. A test holds the list to the migration.
- `check` and `add` stop with `kit_older` (exit 4) on a project at a newer kit, as `update` did. `check` used to call the newer files `outdated`. `add` in a project at an older kit goes on; the first `next` line says to run `update`. The text of `check` names the project's kit when it differs.
- `update` lists local edits it replaced in `overwritten[]` and a warning (it said only `updated`).
- `new`: UI and API on one port, or a derived UI port above 65535, is exit 2. Stored answers of existing projects are not refused.
- The layer bump edits only the layer's own spec; another dependency at the same version was bumped too.
- `singular()`: caches, houses, sizes, movies and their like. A directory at a locked path is drift, not a crash (exit 70); `update` stops on it before writing.
- Sweep: the same version and path guards checked in new / add / check / update; `update --show` was already guarded.

### t6595 — kit gate: temp dirs in RAM (`/dev/shm`) while there is room
- Each run wrote 20 throwaway apps to the SSD. New `kit/tests/workdir.mjs` picks the place per combo, right before it starts: tmpfs when it has room (1 GB per open combo) and 8 GB of memory stays available, else the system temp dir with a `NOTICE`. `--keep` = always disk. Knobs: `KIT_GATE_RAM_*` (usage.md).
- Dirs carry the run's pid namespace + pid; the next run removes those of a SIGKILLed one, which would otherwise hold memory until a reboot.
- Measured on a second dev PC (sectors written on the disk during the run, two runs each, `--no-e2e`, no docker): 1.42 / 1.38 GB before, 0.15 / 0.14 GB after. Peak 1.4 GB of tmpfs at concurrency 4, largest combo 0.6 GB. Same 11 combos pass either way; the other 9 fail there on sandbox limits (no Unix sockets, no git tag), also before the change. The full 21 still have to run on the main dev host.
- Leak paths closed, since a leak now holds memory: SIGHUP, an error outside a combo's own `try`, one failing `rmSync` stopping the rest.
- Not covered: npm's cache, docker layers, `scripts/layer-app-typecheck.mjs`.

### t6604 — release v0.5.31: glob override, `update` path guard, trusted-proxy prefix
- Kit: t6546 (glob >= 15.0.14), t6456 (`update` stops on an app file at a newly locked path), t6199 (empty proxy prefix is a config error). Layer: web-shared 0.5.0 source (t6588).
- The lockfile fixes since v0.5.30 (tar, terser, hono, ws, node-forge) protect this repo only: an app resolves its own lockfile.
- Existing apps: `scaffold update` + the notes in kit/UPGRADING.md; not bumped here.

### t6546 — kit templates: glob >= 15.0.14 under `@vercel/nft` and `js-beautify` (nightly T2 red on 5aa1bf31)
- `gate:kit` runs `npm audit --audit-level=moderate` in each generated app; GHSA-ph72-6qx5-m2gq (10.4.0-15.0.4) and GHSA-w4g8-mp59-hhc3 (9.2.0-15.0.13) failed every nuxt-app / fullstack combo (9/21 passed). No commit caused it.
- Override in `kit/kinds/nuxt-app/kind.json`, because `@vercel/nft` 1.11.23 (latest) still asks `^14.0.7` (js-beautify 2.1.0 asks `^15.0.8`, its override only sets the floor), and there is no backport below 15.0.14. Audit threshold and nuxt version unchanged. Existing apps: `UPGRADING.md`.
- Sweep: `nuxt-app/kind.json` is the only kit file that pins `glob`; the two parents above are the paths in the audit report. This repo's own lockfile keeps its glob moderates (below `gate:ci`'s high).

### t6570 — ws 8.23.0 -> 8.23.4 (CI red on e1018df: `gate:ci` npm audit)
- New high advisories for ws 8.0.0-8.23.3 (GHSA-rx28-c24h-x234, GHSA-w7p6-25gg-jppr, GHSA-8862-65x6-997w, GHSA-25qv-j4h4-x525), all memory / DoS. Not caused by e1018df.
- Lockfile only, one entry; dev-only paths `happy-dom` and `nuxt > @nuxt/devtools`, whose ranges already allow it, so no override. 8.23.4 is the first version outside the range, 13 days old, same publisher, no new dependency or install script.
- `npm update ws --package-lock-only`, not `npm audit fix`: the latter changed 288 lockfile entries here (nuxt 4.6.4 -> 4.7.1, vite, rolldown).
- Left below the `gate:ci` threshold (high): the glob / minimatch moderates and one low on tar 8.2.1 (fixed in 8.2.2).

### t6588 — web-shared 0.5.0: posthog allowlist module
- New `packages/web-shared/src/posthog.ts`: init options + `before_send` that rebuilds every event from an allowlist (no titles, element text, query, record names in paths, error messages unless asked), replay/flags/external scripts off. Used by jot and thaiscam for the PostHog trial.

### t6468 — tar 8.0.5 -> 8.2.1, terser 5.51.2 -> 5.51.4, hono 4.13.18 -> 4.13.28 (CI red: `gate:ci` npm audit)
- CI went red on 566ca4a with every test passing: new node-tar advisories (high: GHSA-q6pp-gp3x-fc7h, GHSA-qxp6-2fh7-hvwj) cover tar up to 8.1.4, the last low one up to 8.2.0. Not caused by that commit.
- Lockfile only, three entries. The existing override (`tar ^8.0.5` under `@mapbox/node-pre-gyp`) already allows 8.2.1, so no new override and no `npm audit fix --force` (it would downgrade nuxt to 4.6.3).
- tar 8.2.1, not 8.2.3: the first version outside every advisory range; 8.2.3 was two days old. Same publisher, no dependencies or install scripts in either version.
- 13 left (12 moderate, 1 low: minimatch / glob and their parents), below the `gate:ci` threshold (high).

### t6456 — kit: `update` no longer overwrites an app file at a path the kit newly locks
- `update` wrote every `new-in-kit` path without looking at what was there: an app's own file at that path was lost, with exit 0. Cause: a path missing from the
  manifest was read as "the project does not have this file".
- Now `update` stops before the first write (exit 3, `locked_path_taken`) and names every such path; `check` marks them `taken: true`. A file that already has the kit's
  content is recorded as locked. Refused as a whole, not skipped: the kit's other locked files may import the new one.
- Sweep of the kit's writers: `new` needs an empty dir and `add` refuses existing files; `update` was the only one without a check.
- Not caught earlier: `new-in-kit` was only tested through `check`. Now through `update` too: free path, app file, same content, symlink, directory, blocked parent folder, unreleased kit. Released in **v0.5.31**.

### t6199 — kit auth: a trusted-proxy entry with an empty prefix is a config error
- `192.0.2.10/` was read as `/0` (`Number('')` is 0), so every address counted as the trusted proxy. Three parsers had it: `runtime/auth/proxy.ts` (API),
  `runtime/auth/bridge.ts` (UI server), `runtime/security/security.ts` (rate limit). The prefix must now be digits only and be all there is after the
  first slash: `/abc` was already refused, `/1e1`, `/0x8` and `/8/16` were not. A written-out `/0` still works.
- Sweep: `node:net` `BlockList` is used in these three files only (`isIP` also in `db/connect.ts`, which has no list of addresses). They stay separate copies: each is copied into projects on its own (security without auth, bridge into the UI).
- Not caught earlier: the tests tried a bad address and `/33`, never an empty prefix. All three specs now run the same list of bad entries.
- Existing apps: kit/UPGRADING.md (a deployed `.env` with such an entry stops the API at boot). Released in **v0.5.31**.

### t6082 — node-forge 1.4.3 -> 1.5.0 (high: GHSA-9qhm-wq3j-j774, GHSA-q5xr-2c22-5qfr and six more; 1.4.6 is still affected)
- Lockfile only, one entry; dev-only path `nuxt > @nuxt/nitro-server > nitropack > listhen` (self-signed certificate of the HTTPS dev server). listhen's own range `^1.4.0` allows it, so no override.
- 1.5.0, not 1.6.0: it is the first version outside the advisory range, published two days before; 1.6.0 was hours old. Read before installing: the 1.4.3 -> 1.5.0 source diff has no new dependency or install script, same publisher.
- Not a plain `npm audit fix`: it re-resolves the toolchain (t2290). The moderates stay as they are (`gate:ci` gates on high).

### t5621 — web-shared 0.4.0: SSO identity (server) and sign-in notice (browser)
- Released as web-shared **0.4.0** and layer **v0.5.30**. `ssoIdentity`: `Remote-User` counts only with the hop secret the proxy adds; no node import, so any server can use it. `signInNotice`: the floating "session expired" bar that replaces the token prompt.
- Why: Pilot, pagewatch, ux-tracker and agent-monitor each had their own token box in the browser; the four move to SSO with one shared check instead of four copies.
- Not the kit's `runtime/auth/proxy.ts`: that file is copied into kit-made projects and brings roles, presets and a source allowlist; none of these four servers was made by the kit.

### t5559 — kit: the e2e web server ends when its playwright run is killed
- Released in **v0.5.29**. Playwright stops `webServer` from its own exit handler. SIGKILL and SIGTERM (what `timeout` sends) end it before that, and the server is
  in its own process group, so it stayed up. Seen after a cut-off verify run; since the port is free per run (t5516) no later run failed on it.
- New locked file `scripts/lib/e2e-serve.mjs` in front of `webServer.command`: Playwright holds a pipe on the server's stdin, and its end
  means the runner is gone, however it ended. This repo's own config uses it too. Existing apps: one config line (kit/UPGRADING.md).
- Test: `kit/tests/e2e-serve.spec.ts` kills real playwright runs (SIGKILL, SIGTERM, SIGINT).
- Blind review (1 yellow, 1 nit, fixed): the first version killed its process group, which is the caller's when a script pipes into it. It now stops only its own descendants.

### t5516 — kit: every e2e run of a scaffolded app picks its own free port
- Released in **v0.5.28**. The port was fixed per project (UI port + 10000), so two checkouts of one app verified at once collided: Playwright starts `webServer` before
  `globalSetup`, where the heavy-run lock is taken. Same cause as t5504 in this repo.
- Measured with two copies of one built app on one port: the second server exits on EADDRINUSE, Playwright finds the first one answering, and
  both runs pass — the second one tested the other checkout's build. So the old port could give a false green, not only a false red.
- New locked file `scripts/lib/e2e-port.mjs` (kit `runtime/testing/e2e-port.mjs`); the `playwright.config.ts` template calls it. `E2E_PORT` still pins a port.
  This repo uses the same file now (its own copy is gone, `NB_E2E_PORT` is now `E2E_PORT`), and the kit gate takes `isFree` from it.
- Existing apps: `scaffold update` brings the file; the config line is app-owned (kit/UPGRADING.md).
- The kit gate no longer pins `E2E_PORT`, so its combos run the generated default. Not caught earlier because every combo passed a port of its own.

### t5526 — kit db: pruning counts only backups that verify, and clears up after a killed backup
- Released in **v0.5.27**. `pruneBackups` verifies backups newest first until it has `DB_BACKUPS_KEEP` good ones and deletes only what is older. Before, a broken non-empty `.bak` of an older kit
  counted as one of the newest and pushed out a good one. Fewer good ones than the limit = nothing deleted; a broken one is named in the output and goes once enough good ones are newer.
- `.bak.partial` (and its `-journal`) of this database untouched for over a day is deleted, with any valid limit or none: a backup killed by SIGKILL/OOM never reaches the clean-up in `backupSqlite`
  (measured: `kill -9` during `VACUUM INTO` leaves both files).
- `verifySqliteFile` opens the copy `immutable`: checking a file copy of a WAL database (kits before the `VACUUM INTO` backup) left `-wal` and `-shm` files next to it.
- Cost: nothing is verified while there are no more backups than the limit, so a deploy without a new backup does not read them.
- Blind review (1 important, 4 nits, all fixed): a copy without any table passes `integrity_check` (the file copy of v0.2.0 made one when a reader held the WAL), so a counted
  backup must also hold `kysely_migration`; `-journal`/`-wal`/`-shm` next to a deleted backup go with it.
- UPGRADING 0.5.25 -> 0.5.26: the advice to delete broken `.bak` files by hand is gone.

### t5504 — two checkouts can be verified at the same time
- `spa-generate.spec` builds in a buildDir named after its own temp output and removes it; its two generates now run at once, so a shared buildDir turns it red (it did: "Another Nuxt build is already running").
- e2e: each playwright run picks a free port from 61000 up (`scripts/lib/e2e-port.mjs`, `NB_E2E_PORT` pins one). The per-project heavy-run lock never protected the fixed 3518: Playwright starts `webServer` before `globalSetup`, where the lock is taken.
- The plain `nuxt build` had the same defect one level down: `ai verify` linked `node_modules/.cache/*` of its clone to the source checkout. Fixed in ai-cli (`link-node-modules.py`, same task).
- kit gate: `waitFor` reads the body inside its retry (`kit/tests/wait-for.mjs`); a page whose headers took 1.8 s of the 2 s limit failed the cf-pages combo while its body was read.
- `runtime-jobs.spec` lock races: no upper bound on the number of holders. On a loaded host late children take the released lock one after the other (4 holders, 0 overlaps); overlap is the assertion.
- No release: tests, playground and docs only.

### t5487 — kit db: a limit for the pre-migration SQLite backups (`DB_BACKUPS_KEEP`)
- Released in **v0.5.26**. `backupSqlite` wrote one `.bak` per migration and nothing removed any. `runDbCli` now keeps the newest n after a successful `migrate up`
  or `predeploy` (not after `down`); unset or 0 = keep all (default unchanged, the owner chooses). A value that is not a whole number deletes nothing.
- `backupsKeep: () => number` on `runDbCli` is for an app that holds the number in its own settings (remind, which pruned in app code since t5393).
- Blind review (2 findings, fixed): a failed backup left a `.bak` that counted as one of the newest and pushed out a good one; the copy is now
  written as `.bak.partial`, verified, then renamed, and empty old leftovers are not counted. `down` no longer prunes.
- Only names the kit gave to this database file count, so two databases may share a folder.

### t5490 — `text-danger` is readable (red-700 -> red-400), `bg-danger` unchanged
- Released in **v0.5.25**. One token served as fill and as text: red-700 is right behind text and 3.10:1 as text on zinc-950. `text-danger` now has its own variable `--text-color-danger` (Tailwind reads `--text-color-*` before `--color-*`), so no app has to change a class.
- red-400 is the error-text colour the layer's own components already use (Field, IconButton danger, DropdownItem danger).
- Tests: `layer.spec.ts` (@smoke) measures `text-danger` on bg, surface and surface-2 (red before: 3.10) and that `bg-danger` still matches the Danger button; `theme-override.spec.ts` pins which variable each utility reads. Not caught earlier: the playground showed the token only as a swatch.
- Sweep: of the apps on the layer, remind (and the archived card-shop-poc) use `text-danger`; none redefines `--color-danger`. Apps get the colour when they bump the layer.

### t5347 — `text-faint` is readable (zinc-500 -> zinc-400)
- Released in **v0.5.24**. User choice (ask qb04c0945) over an in-between shade or keeping the colour for icons only; `text-faint` now looks like `text-muted` and differs by size only.
- zinc-500 is 4.12:1 on zinc-950 and apps use the token for small text. Each app gets the colour when it bumps the layer tag; an app that redefines `--color-faint` (story-video, already zinc-400) keeps its own.
- Test: `layer.spec.ts` (@smoke) measures a `text-faint` heading (red before: 4.12).

### t5089 — web-shared 0.3.1: second blind review (consumers + fixes), 7 findings
- `liveChannel` with `helloEvent`: after a drop, the browser's own retry can hang without any event (a proxy that holds the headers back); the hello limit now covers that wait too, so it reaches the fallback. Unit test replays it. Only jot uses `helloEvent`.
- `layout-shift.ts`: an anchor the caller named that is not on screen fails the check (a typo used to pass unmeasured); `optional: [names]` allows it. A consumer that lists anchors which are only sometimes shown must add `optional` when it upgrades (agent-remote: `header`, `composer`).

### t5089 — web-shared 0.3.0 (batch 2): live channel, poll, net, SSE reader, clipboard, markdown; layout helpers in the testkit
- Released as **web-shared-v0.3.0** and, for the layer side (auto-imports, `Markdown.vue`, testkit), **v0.5.23**.
- New modules in `packages/web-shared`, moved from agent-remote (poll, net, clipboard, markdown) and pilot (`sse`), plus `liveChannel` (one EventSource wrapper for what jot, lens, roomfit and pulse each wrote by hand) and `useCopyFeedback`. `vue` is now an optional peer so a React app can take the plain modules.
- **Security**: `Markdown.vue` renders through the shared renderer. Its link rule took any scheme, so `[x](javascript:…)` was a live link in every layer app that shows markdown somebody else wrote. Covered by the playground e2e and the package's hostile-input specs. Not caught earlier: the component had no hostile-input test.
- Fixed while moving (all from agent-remote's renderer): a task item `- [ ]` drew as checked, every top-level list item got its own list, a one-dash table separator was not read as a header row, `2 * 3 * 4` became italic.
- testkit: `layout-shift.ts`, `layout-lint.ts`, `layout-sweep.ts` (from agent-remote e2e, its selectors turned into options) → `tests/kit/` of a UI app; the web-shared release also ships them compiled under `testing/`.
- Blind review before the release (12 findings, all fixed with specs): a long run of `)` after a URL froze the markdown renderer; `stop()` inside a channel callback was undone; `helloEvent` had no time limit, so a buffering proxy never reached the fallback; a copy behind a modal dialog said "copied" with nothing copied; a late first connection did not ask for a reload.
- Playground page `/live` + e2e: a refused stream comes back, a hidden page lets go, copy without a clipboard API, a pushing notice is caught.

### t5109 — `EmptyState`: the hint line is readable (zinc-500 -> zinc-400)
- Released in **v0.5.22**, together with the layer side of web-shared 0.2.0 (t5088).
- 12px text in zinc-500 on zinc-950 is 4.12:1, below WCAG 1.4.3 (4.5:1); found on remind (t4990).
- Test: `layer.spec.ts` (@smoke) measures title, description and hint on the built playground (red before: 4.12). Not caught earlier because the playground never rendered a `hint` and nothing measured text contrast.
- Sweep of every `.vue` and kit template: the error page's big status code was zinc-700 (about 1.9:1, large text needs 3:1), now zinc-500 and measured in the same spec. The other `text-zinc-500/600` are icons.
- Left alone: the `text-faint` token is the same zinc-500 and apps use it for small text (t5347: changing it recolours every app).

### t5088 — web-shared 0.2.0: drafts between windows, a send that overtakes an upload, `joinDrafts`
- Brought over from agent-remote (t4938, t4974, t4976, t5081), where the moved modules had changed since 0.1.0.
- `draftSync`: `openDraftWindows(onMsg, { prefix })` lets the windows and tabs of one browser tell each other about a draft (channel `<prefix>-draft`); the uploader empties a sent text that a late upload left on the server, and reports `settled` / `stored`; new `edits()` and `superseded()`.
- **Breaking**: `createDraftUploader` needs `get` next to `put` (reads the server's copy, so another device's newer text is never emptied).
- `composer`: `joinDrafts(first, second)`.
- Specs for each in `packages/web-shared/tests`.

### t5159 — the layer ships compressed JS/CSS (`nitro.compressPublicAssets`, gzip + brotli)
- Released in **v0.5.21**.
- Nitro's node server sends `/_nuxt/*` raw unless the build made `.br`/`.gz` copies; only lens had set it, so other apps sent about 3x the bytes. Playground entry chunk: 199 KB -> 65 KB br / 73 KB gzip.
- Test: `layer.spec.ts` (@smoke) asks the built server for every shell asset with br and with gzip: encoding, Vary, smaller, same content once decompressed (red without the setting).
- Checked on a scratch build of mymeals (`@vite-pwa/nuxt` writes `sw.js` after nitro compressed): no copy is stale, `sw.js` simply has none.
- Static builds (`nuxt generate`, Cloudflare presets) upload the copies too (up to 3x the text files, counted in the host's file limit) although the host compresses by itself; opt out with `false` if that matters.

### t5088 — `packages/web-shared`: browser code shared by Nuxt and plain Vite apps (batch 1)
- Released as **web-shared-v0.1.0** (package) and in the layer **v0.5.20**.
- New package `@like12like12s/web-shared` 0.1.0, moved from agent-remote `web/src/lib` with its unit specs: keyboardInset, safeArea, zoomLock, standalone, composer rules, useComposer (autosize, keys), drafts, draftSync, attachments (paste rules, downscale), storage. Only peer: `vue`.
- What the modules put on the page (CSS variables, classes, events, storage key) follows a `prefix` option, default `app`; agent-remote passes `ar`, so its CSS did not change.
- Own git tag `web-shared-vX.Y.Z` whose tree is the package root with a built `dist/` (`npm run release:web-shared`): npm cannot install a subfolder of a tag tarball, the whole layer would pull nuxt into a Vite app through its peers, and plain Node (a Playwright spec importing a constant) refuses `.ts` under node_modules.
- The layer auto-imports the entry points from the same source (`app/composables/webShared.ts`); helpers with everyday names stay out of the auto-import namespace and are imported by the package name, which the layer aliases to the same source (a tarball installed next to the layer would be a second copy with its own state).
- Tests: `packages/web-shared/tests` in `gate` (incl. `prefix.spec.ts`: nothing leaks out under the default prefix), playground `/composer` + `tests/e2e/web-shared.spec.ts` on the built app. The public-repo guard now also covers `packages/`; layer-paths counts the package source as a layer file.
- Parity: agent-remote's own unit specs passed unmodified on the package (2457/2457) before the moved ones were trimmed there.
- Not moved: composer insert, drop zones, the attachment tray and upload (wired to that app's API and texts).

### t4970 — kit db: `?ssl=true` checks that the MySQL certificate was issued for the host
- Released in **v0.5.19**: gate:full + gate:kit (real MySQL) green on a clean checkout.
- mysql2 skips the host-name check unless `ssl.verifyIdentity` is set, and the kit passed `ssl: {}`: any certificate from a trusted CA was accepted for any host, and the login followed. `kit/runtime/db/mysql.ts` now sets it (pool + KILL side connection share the setting).
- IP hosts: mysql2 3.27 passes node no name for them, so node checks the certificate against `localhost` (a valid IP certificate is refused, a `localhost` one accepted). `parseDatabaseUrl` refuses `?ssl=true` with an IP address and says why. Private CA: `NODE_EXTRA_CA_CERTS`, unchanged (now in the db usage doc).
- `?ssl=false&ssl=true` is refused too: the first value won, which silently meant no TLS (blind review).
- Tests: `kit/tests/runtime-db-tls.spec.ts`, a stand-in server that presents a chosen certificate and counts logins (wrong host: 1 login before the fix, 0 after). Not caught earlier because no test ever opened a TLS connection; this one runs in `gate`, no MySQL needed.
- `ai verify` was red on any commit: since ai-cli t4872 (2026-12-22) its clean checkout has a real node_modules with one symlink per package, so `vitest.config.ts` allowed the wrong directory and every nuxt-environment spec failed on `/@fs/…/entry.mjs`. The config (repo + nuxt-app template) now also allows the node_modules the real `@nuxt/test-utils` sits in; `clean-checkout.spec.ts` replays both layouts. Same config, not fixed here: card-shop-poc, wallpaper-picker, remind, kit-ref, reminders-ui (UPGRADING step).
- Sweep: the only TLS setting for mysql2 in the repo. Generated projects (remind, kit-ref, reminders-ui) are set up for SQLite.

### t4868 — fullstack kind: the UI's /api proxy hands API redirects to the browser
- Released in **v0.5.18**.
- h3's `proxyRequest` fetches with `redirect: 'follow'`, so an API 3xx (OAuth consent, signed download URL) was followed on the UI server and the browser got the target's HTML under our URL (found on remind, t4771).
- New app-owned `ui/server/utils/api-proxy.ts` (`proxyToApi`, `redirect: 'manual'`) + `ui/tests/unit/api-proxy.spec.ts` (real HTTP: external redirect, internal redirect not followed, plain answer); the /api route uses it with and without `auth`. UPGRADING has the by-hand step.
- Sweep of every `proxyRequest` in ~/projects: same option set in gitrev, defect-clear, codelore, lens, pilot, notifer, td, ux-tracker, roomfit, printq, health-dash (only health-dash's API redirects today; its service is closed) and kit-ref. Left alone: prompt-optimizer + poke (archived), imgen (ComfyUI image fetch, not an API proxy), open-design (third-party); pulse + recall proxy through nitro `routeRules` (same default; neither API sends redirects).

### t4898 — mysql2 past GHSA-f763-mv98-7rv9 (SQL injection under NO_BACKSLASH_ESCAPES), non-TLS login kept working
- Released in **v0.5.17**.
- mysql2 `^3.24.6` -> `^3.26.1` in the repo (lock 3.27.0) and in the kit's `db` module.
- A bare bump breaks logins: mysql2 >= 3.26 refuses to fetch the server's RSA key without TLS, which caching_sha2_password needs for every user missing from the server's auth cache (= after a MySQL restart). The old range already let fresh scaffolds resolve 3.27.0 into that. `kit/runtime/db/mysql.ts` (pool + KILL side connection), `testing/test-db.ts` and the kit gate now pass `allowPublicKeyRetrieval` when there is no TLS — same behaviour and same MITM exposure as before; `?ssl=true` avoids it.
- Tests (real MySQL 8.4): an injection value under NO_BACKSLASH_ESCAPES (red on 3.24.6), login of a user the server never saw (red on 3.27 with the old runtime). The kit gate prints why its MySQL container was not ready.
- Sweep: these four files are the only mysql2 connections in the repo. Consumers kit-ref, remind, reminders-ui run SQLite; UPGRADING has the by-hand step.

### t4813 — release v0.5.16 (kit writeAudit fix + kit-gate browser install + nuxt layer peer)
- Released in **v0.5.16**: gate 726 pass, test:smoke 6/6, test:layer-app PASS.
- Why: pulse kit-drift flagged remind + kit-ref with a modified locked `api/src/kit/db/repo.ts` under kit 0.5.15 — both carry the t4528 `writeAudit<DB>` fix (identical to kit HEAD 81caef2) that was never tagged. Without a release, `scaffold update` would put the old file back and break `tsc` under kysely 0.29.10.
- Carries: t4528 (repo.ts, kit-gate playwright install), t3805 (nuxt peer + migrate-consumer script).

### t4528 — kit gate installs the Playwright browser its scaffolds pin
- pulse `kit-gate-weekly` failed 2026-12-17 (2 runs): 11/21 combos red at `browserType.launch`, `chromium_headless_shell-1259` missing. The generated projects' playwright range resolves at `npm install`, so a fresh scaffold pulled a newer playwright than any browser the machine had downloaded; the gate never ran `playwright install`.
- Fix: `kit/tests/kit-gate.mjs` runs `npx playwright install chromium` in the ui dir before the e2e step of each e2e combo (no-op when present; playwright's cache lock covers the parallel combos; no `--with-deps`, no sudo).
- Sweep: the only other `playwright install` in the kit is the generated CI workflow (`--with-deps`, already there).
- Behind it, a second break: kysely 0.29.10 (2026-12-17) no longer lets `Transaction<DB>` pass as `Kysely<any>`, so every api/fullstack scaffold failed `tsc` at `audited()` -> `writeAudit(trx, …)` (9 combos). Fix: `writeAudit<DB>(db: Kysely<DB>)` widens inside. The other `Kysely<any>` params in kit/runtime are never handed a Transaction. Not caught by nuxt-base's own typecheck (passes even on 0.29.10; only the scaffold's strict NodeNext tsc trips) — the weekly kit gate is the layer that catches it, and did.
- Proof: nuxt-base gate 726 pass; full `kit-gate-weekly.sh` 21/21 in 246 s (was 10/21, then 12/21 with only the browser fix).

### t3805 — the other 21 consumers moved to the installed layer; nuxt is a layer peer (unreleased)
- Moved off `github:` extends to the v0.5.15 tarball + `nuxtBase()` (each: its tests + build + deploy by its own path + live asset-hash check): agent-monitor, furnifit, roomfit, pagewatch, story-video, affiliate-video (hand-written inline form -> nuxtBase()), gitrev, drill, metool, md-converter, mymeals, defect-clear, keeper, notifer, dock, kit-ref + card-shop-poc (scaffold update 0.5.12/0.5.10 -> 0.5.15, check clean), dcasim. Built + pushed, not deployed: codelore (on-demand, stopped), orbit + health-dash (services closed). Not redeployed: metool's secondary CF Pages copy.
- Fallout fixed app-side: tailwind ^4.3.5 (drill, roomfit), lucide-vue-next ^1 (pagewatch), roomfit e2e selectors -> `select[data-testid]` (Select testid now on the native select), affiliate-video layer.spec pinned the old form.
- Cause found on furnifit (npm workspace): its lockfile kept `nuxt` in web/node_modules while the layer installs at the root, so the layer's `modules/spa-generate.ts` could not resolve `nuxt/kit` (`nuxt prepare` failed). The layer never declared nuxt as a peer. Fix: `nuxt` in peerDependencies (same range as devDependencies) + unit test that every bare import in modules/ is a peer (fails without the fix); README note. Rides the next tag; furnifit was fixed by a clean reinstall.
- gate 726 pass, test:smoke 6/6, test:layer-app PASS.

### t3800 — consumers install the layer (tarball devDependency) instead of `extends: ['github:…']`
- Released in **v0.5.15**: gate 719 pass, test:smoke 6/6, test:layer-app PASS; a freshly generated nuxt-app against a local tarball of HEAD: its gate (typecheck/lint/test) + build pass, a package.json bumped without npm install stops the config load.
- Why: c12 3.3.4 `resolveConfig` removes `node_modules/.c12/<layer>` and re-downloads a `github:` layer on every config load, so a second nuxt process on the same node_modules (worktree with symlinked node_modules, parallel gate steps) deletes the layer under a running build — affiliate-video deploy-web UNRESOLVED_IMPORT 2026-12-10 (t3770, fixed there by hand in 7cdb9cb).
- What: `layer.mjs` `nuxtBase(import.meta.url)` -> the installed dir; throws when the declaring package.json pins another tag than the installed one, or it is declared but not installed. `layer.d.mts` + package.json `types` (Nuxt adds a `types` reference to the package when the layer's module lives in node_modules; it must not resolve to nuxt.config.ts). Kit: a release ref >= 0.5.15 generates the tarball devDependency + `nuxtBase()` extends (older tag / path: the ref as before); `check` reads the tag from the UI package.json first (`layer.installed: true`), `update` bumps it there and warns to npm install. UPGRADING 0.5.14 -> 0.5.15 has the by-hand switch.
- Consumers moved (each: tests + build + deploy + live check): barndroid (pm2, :8001), lens (Pilot Deploy DEV), reminders-ui (scaffold update + container deploy), pulse (build on its prod host + Pilot restart; its kit-drift now reads the installed form), price-compare (dev deploy; tailwind ^4.3.5 because npm now enforces the layer's peers; prod goes with its next release). `scripts/migrate-consumer.mjs` does the file edits. The other 20 consumers (+ affiliate-video's hand-written form): t3805.
- gate:kit after the tag: 21/21. CI on the release commit: first run red at `playwright install --with-deps` (apt on the runner), rerun green.
- Found on the way: an empty `~/.bash_profile` on the dev host (2026-12-09) hid `~/.profile`, so Pilot's ssh gate lost `heavy-run` (exit 127) — moved to _trash, t3804.

### t3798 — field borders zinc-700 -> zinc-500 (a >= 3:1 field boundary)
- Released in **v0.5.14**: gate 707 pass, test:smoke 6/6, test:layer-app PASS.
- Why: lens BORDER-004 (standard 1.17.0, t3598) flagged 26/26 lens UI fields at 1.3-1.8:1. The layer's `Input`/`Select` drew `border-zinc-700` = 1.9/1.7/1.4:1 on zinc-950/900/800, under the 3:1 field boundary of WCAG 1.4.11 (ui-rules-always borders-dividers.md says `border-zinc-500`).
- What: `Input.vue`, `Select.vue`, `QuickChat.vue` input -> `border-zinc-500` (4.1/3.7/3.1:1); QuickChat focus `zinc-600` -> `zinc-400` (the old focus colour would be darker than rest). Unit test pins the class. Templates mirror re-synced.
- Sweep: the other `border-zinc-700` in app/components are menus/toasts/panels/segmented (not fields — BORDER-003 wants those faint). Not changed: `SearchSpotlight` input (borderless inside the palette panel, a different pattern). Consumers get it on their next tag bump; app-side fields that copied the old classes stay 1.9:1.
- Calibration data: ~/archive/research/t3798/. The meejaa + printq demo items of t3798 moved to t3799.

### t3729 — Skeleton from the real component (nothing moves when data lands)
- Released in **v0.5.13**: gate 706 pass, layer e2e 6/6 (incl. the new skeleton -> loaded box check, 0px move), test:layer-app PASS, gate:kit 21/21 before the bump.
- Why: the user keeps seeing UIs move while loading / when loading finishes, and skeletons that do not look like the real UI (hand-drawn grey rows, `LoadingState`).
- What: `app/components/Skeleton.vue` - `<Skeleton :loading>` wraps the real markup (display:contents, inert, aria-hidden, one role=status); text runs painted per line through the CSS Custom Highlight API (fallback: `data-skeleton-text` on the parent, attributes only), controls/media become grey boxes of their own size; masking CSS lives in the component so the templates mirror works in plain Vue. `app/utils/skeleton.ts` `skeletonItems(sample, n)` (auto-imported). `AsyncState` `placeholder` prop renders the default slot masked on first load instead of grey rows. Playground demo + e2e + unit tests. Rules: ~/.agent-memory/skills/ui-rules-always/references/loading-and-stability.md; lens checks LAYOUT-010/011.

### t2951 — auth bridge requires the proxy's hop secret (a trusted address is a whole host)
- Released in **v0.5.12** (with t3424, t3426): gate 702, test:smoke 6/6, test:layer-app PASS, gate:kit 21/21 before the tag. Consumers moved: kit-ref + reminders-ui (both fullstack+auth) to 0.5.12 and deployed; forged `Remote-User` straight to their UI ports from the proxy host = 401, the request as the proxy sends it (hop secret + identity) = 200. Note for layer consumers: Select now puts `data-testid` on the native `<select>` (t2546) — `getByTestId(x).locator('select')` breaks.
- Cause: the locked UI auth bridge (`kit/runtime/auth/bridge.ts`) vouched for identity headers on the TCP peer alone (AUTH_BRIDGE_TRUSTED_PROXIES). In the house that address is the whole proxy host (Caddy plus other services): any process there could call a fullstack UI port directly with forged `Remote-User` (kit-ref :3003). reminders-ui had patched it app-side (`ui/server/utils/proxy-guard.ts`, t2792).
- Fix: the bridge now also requires `AUTH_BRIDGE_HOP_SECRET` in `AUTH_BRIDGE_HOP_HEADER` (default `x-intzone-proxy-secret` = IntZone `upstream-header`), compared in constant time, exactly one value; the hop header (configured + default name) is removed from every request so it never reaches the API; all three settings required (fail closed, boot message names what is set); hop secret >= 16 chars and != AUTH_PROXY_SECRET. module.json (UI env, hop secret `generated`), compose fullstack(.db), env.fullstack.db.example, usage.md (proxy step 3 + Caddy example + direct-port 401 check), README, UPGRADING `0.5.11 -> next`, generated + source specs, kit-gate combos (forged identity from the trusted address without/with wrong hop secret = 401).
- Fresh review (fable, blind) 0🔴 3🟡 7⚪, taken: the off-bridge (config error) still strips the configured hop/identity names (a refused name like `X_Proxy_Hop` leaked the hop secret to the API); HTTP headers (content-length, connection, …) refused as hop header; the bad value is never echoed; identity header = hop header refused; docs: every route that adds the hop secret must strip identity headers. IntZone adds the hop header on non-SSO routes without stripping identity -> t3525.
- Why not caught earlier: the kit tests modelled the proxy as one dedicated address.

### t1705 — remaining Nuxt 4 apps split into one task each
- Already on the layer (done elsewhere): mymeals/ui (v0.5.10), roomfit/web (v0.5.11). poke = archived → skipped.
- New tasks: t3520 gitrev/ui, t3521 home-panel, t3522 orbit (all TW3 via @nuxtjs/tailwindcss), t3523 price-compare (TW4, ssr:true public — must override layer ssr:false/color-scheme dark).
- phone-dashboard = tether (registry path ~/projects/phone-dashboard, Nuxt 3) → waits on t2428 (user decides the Nuxt 4 major). wellness = external project → skipped.
- shipper/ui, tutor, firsthep-web: unregistered, no git → asked the user (ask qeb5331c8, provisional: skip). firsthep-web writes data/blog.db today but has no services.json entry.

### t3426 — `test:layer-app`: the layer typechecks inside a scaffolded nuxt-app before release (T1, ai verify)
- Cause of the gap: `npm run typecheck` checks the layer through playground/, which resolves the layer's own node_modules — one copy of vue's types. A scaffolded app extending the local layer has its own copy, so t2546's Select (`$attrs.style` on an element) failed `nuxt typecheck` there with TS2345 and only gate:kit (T2, `kit/**` changes) saw it.
- `scripts/layer-app-typecheck.mjs` (`npm run test:layer-app`): scaffold nuxt-app with layerRef = this working tree -> `npm install --prefer-offline` -> `npm run typecheck`; prints the TS errors on failure. Self-skips when no layer path (`scripts/lib/layer-paths.mjs`: app/ server/ shared/ modules/ public/ nuxt.config.ts package.json) changed since the latest tag (commits + working tree + untracked); `--force`, `--keep`. Wired into the usage.md `ai-verify:` (T1) line — about 35-75 s while unreleased layer changes exist, 0 s otherwise. Chosen over fullOn `app/**` (would run all of gate:kit on every component edit).
- Proof: replayed on a worktree of 09a3b11 (t2546 before its fix) -> FAIL with the original TS2345 in Select.vue; current tree -> PASS (install 23 s, typecheck 8 s); a clone at v0.5.11 -> SKIPPED. gate 699 passed / 6 skipped (MySQL-only), test:smoke 6 passed. Unit spec tests/unit/layer-paths.spec.ts.
- fresh-review r1 (6 findings, all taken): baseline = latest `v*` tag (a `backup/*` tag on HEAD hid changes) · git diff/ls-files failing now runs the check instead of SKIPPED · `-z` + `core.quotePath=false` (non-ASCII names were C-quoted, never matched) · `package-lock.json` counts as a layer path (the layer's imports resolve from its own node_modules) · failure output keeps the indented TS chain under each `error TS` · stale `nuxt-base-layer-app-*` temp dirs (> 2 h, left by a killed run) swept at start. Replay on 09a3b11 again FAIL with the full StyleValue chain; suite green.

### t3424 — Dropdown/HelpPopover/UiHint teleport to body; Slider attrs reach the range input (unreleased, rides the next tag)
- Cause: same as t2546's Tooltip — Dropdown menu, HelpPopover panel and UiHint bubble were `absolute` inside the trigger, so an overflow:hidden/auto ancestor (scroll panes, table rows) clipped them. HelpPopover added a document click listener in onMounted that was never removed (one leak per mount) and its click-away test `closest('div.relative.inline-block')` treated a click on ANY such div as inside. Dropdown/UiHint kept document listeners per instance at rest. Slider root div took fallthrough attrs, so `:disabled`/name/data-* missed the native range input.
- Fix: all three popups `<Teleport to="body">`, `position: fixed` in viewport coords, z-[250] (above Modal/Drawer z-50, below Tooltip z-[300]); click-away (checks trigger AND teleported popup), Esc, capture-scroll + resize (one rAF per frame) attach on open and detach on close/unmount. Dropdown: aligned to the trigger's left/right edge, clamped, flips above when no room below. HelpPopover: right-aligned below, flips above; gains Esc, aria-expanded, role=dialog + aria-label=title. UiHint: above, flips below near the top (arrow flips too). Slider: inheritAttrs false, class/style on the wrapper, rest on `<input type=range>`; disabled also hides the reset button. Explicit vue imports in all four (plain-Vite mirror, t2511).
- Tests: 6 new unit tests (escape a clipping pane, listener counts at rest/open/close/unmount, inside-popup click keeps it open, the old foreign-div click-away bug, Dropdown/UiHint geometry, Slider attrs) — all 6 fail on the old components; e2e @smoke 'Dropdown menu, HelpPopover panel and UiHint bubble escape an overflow:hidden pane; a disabled Slider is really disabled' on the playground clip-pane. gate 696 unit green, test:smoke 6/6. Mirror synced (~/.dev-mem 1265757).
- Sweep: no other component in app/components puts an absolute popup inside its trigger (Modal/Drawer/SearchSpotlight/Toast are already fixed overlays).

### t3418 — kit gate: one-off 404 smoke failure (not reproducible, no drift) + Select typecheck break under a local layer
- 404 smoke ('unknown routes show the layer error page', nuxt-app combo, hub ai verify of t2290 2026-12-09 00:03): one failure against many passes. Same deps as now (Nuxt 4.7.1 / Nitro 2.14.0 / Vite 8.4.2 / Vue 3.5.47) -> not dependency drift. Repro on a fresh scaffold: 60/60, 300/300 (6 workers), 10/10 under CDP CPU throttle x6/x20 (worst 1.3s vs the 5s timeout) -> not plain slowness either; cause undeterminable because the gate deleted the temp dir with Playwright's error-context.md.
- Gap closed: kit-gate.mjs now appends every test-results/**/error-context.md (page aria snapshot, up to the "Test source" section, 80 lines) to a failed combo's output. Proven by a deliberately broken template (expect '405'): the snapshot showed the real page ("404", heading "ไม่พบหน้านี้").
- New break found on the rerun: t2546's Select.vue (`:class="$attrs.class" :style="$attrs.style"` on the native wrapper div) failed `nuxt typecheck` in every nuxt-app/fullstack combo on the local layer (TS2345: StyleValue from the app's @vue/runtime-dom vs the layer checkout's own copy). Fix: wrapper class/style computed in script as Record<string, any>, bound with v-bind. Released tag consumers were not affected (v0.5.11 predates t2546; giget layers have no nested node_modules). Sweep: only IconButton uses $attrs.style, on a component (Tooltip) — not affected.
- Why not caught: tests/tiers.json maps app/** only to layer.spec.ts; gate:kit (the only place a layer change is typechecked inside a scaffolded app) runs only for kit/** diffs -> follow-up task.
- gate:kit run 1 at 02:18 (Bangkok): 12 combos failed npm install with a registry 404 on @babel/helper-create-class-features-plugin@7.29.18 (published 02:17, tarball not yet on the CDN); rerun after it served 200: 21/21. gate 690 unit green, test:smoke 5/5, layer.spec 5/5.

### t2546 — Tooltip teleports to body; Select attrs reach the native <select> (unreleased, rides the next tag)
- Cause (Tooltip): the bubble was `absolute` inside the trigger span, so any overflow:hidden/auto ancestor (video-agent MediaBin, scroll panes, table cells) clipped it; and every mounted instance kept a document capture-scroll + window resize listener that called getBoundingClientRect/offsetWidth — N forced layout reads per scroll for a page of N row actions, even with no tooltip open.
- Fix: bubble is `<Teleport to="body">`, `position: fixed` in viewport coords, rendered only while hovered/focused (v-if); scroll/resize listeners + the aria-expanded MutationObserver attach on show and detach on hide; repositioning coalesced to one rAF per frame; z-[300] (above SearchSpotlight z-[200]). Same clamp/flip rules as t1307/t1325/t1329. Show/hide now via mouseenter/leave + focusin/out (group-hover cannot reach a teleported node).
- Cause (Select): root `<div>` received fallthrough attrs, so `:disabled` (video-agent AutoEditPanel.vue:86), name, data-* landed on the div and the native select stayed usable. Fix: inheritAttrs false, class/style on the wrapper, the rest on `<select>`; `disabled:opacity-50 cursor-not-allowed`.
- Tests: unit Tooltip block rewritten for body-level bubble (nothing at rest, hover + focus, escapes an overflow-hidden parent, scroll listener count 0 for 3 idle instances, clamp/flip geometry, rAF reposition, aria-expanded hide) + Select attrs test; e2e @smoke 'Tooltip escapes an overflow:hidden pane; a disabled Select is really disabled' on a new playground clip-pane section — replayed on the old components: fails (bubble clipped: hit-test at its centre is not the bubble). gate 690 unit green, test:smoke 5/5. Mirror synced (scripts/sync-templates.sh).
- Sweep: Dropdown menu, HelpPopover, UiHint have the same absolute-inside-trigger clipping; HelpPopover leaks a document click listener per mount; Slider root div has the Select attr bug -> t3424.
- Consumers with local copies (video-agent, bench-llm, agent-monitor, dcasim) pick this up via kit-drift; layer consumers on the next release.

### t2527 — release v0.5.11 (t2110 merge + t2166/t2290/t2347/t2511); roomfit on v0.5.11
- Merged branch t2110-tabs-a11y (b6694ec; changelog conflict only), `scripts/sync-templates.sh` synced Input/Select/Tabs into the mirror (26 in sync).
- Release per kit/README "Releasing": gate:kit 21/21 before (heavy-run queue 75 twice, then ran), UPGRADING `0.5.10 -> next` -> `0.5.10 -> 0.5.11`, package.json + KIT_VERSION 0.5.11, tag v0.5.11 pushed (606f69b).
- The bump turned the t2290 test 'an app-owned package.json fix is in a section every live project crosses' red: it used the current kit version as a project version, true only while that version was the unreleased `-> next` step. Pinned it to 0.5.10 (last release before the fix) in 6b0689d. Sweep: no other source.spec case uses the kit version as a project version (unit 686 green after the bump).
- Consumer: roomfit web extends v0.5.11 (ec715bf): build pulled the 0.5.11 layer (tablist in bundle), Pilot restart roomfit-web, `npm test` green incl. smoke e2e on :3086. Other consumers stay on v0.5.10 until their own kit-drift/bump.
- `npm run gate` 686 unit · `test:smoke` 4/4.

### t2110 — Tabs tablist a11y, Input/Select focus-visible ring, Select md h-9 (merged by t2527, rides v0.5.11)
- 2026-12-04 Ported back from roomfit (t2110, kit-drift): Tabs = WAI-ARIA tablist (role tablist/tab, aria-selected, roving tabindex, Left/Right arrows move selection + focus) + overflow-y-hidden (no 1px vertical scrollbar from border-b-2 -mb-px); Input/Select draw their own focus-visible ring (their focus:outline-none also suppressed base.css :focus-visible, so keyboard focus was only a border shade); Select md fixed h-9 to line up with Input/Btn in mixed form rows. Unit tests added. On release: scripts/sync-templates.sh (mirror drift), then bump consumers (roomfit waits on it).

### t2347 — UPGRADING.md: stale `0.4.0 -> next` split per release; guard against a `-> next` left behind (rides v0.5.11)
- Cause: the `## 0.4.0 -> next` heading was never renamed at v0.5.0..v0.5.10, so `upgradeNotes` (applies when project <= from) printed its 7 notes only to projects at <= 0.4.0 — kit-ref/card-shop-poc-style projects at 0.4.1..0.5.10 never saw the arch-guard, test-tier, tiers-check, heavy-run and fs.allow notes.
- Fix: release of each note taken from `git log -S` on UPGRADING.md + `git tag --contains`: 6 notes first shipped in v0.5.6 -> `## 0.5.5 -> 0.5.6`; the `zz-secret-zz` marker note shipped in v0.5.0 -> `## 0.4.0 -> 0.5.0`. Format paragraph + README "Releasing" step 2 state the rule.
- Guard: `source.spec.ts` — at most one `-> next` step and its <from> == package.json version (a release bump without the rename fails `gate`), released steps ordered newest-first with from < to <= kit version; second test pins 0.4.1/0.5.0/0.5.3/0.5.5 -> get `0.5.5 -> 0.5.6`. Both fail on the old file (replayed).
- Sweep: only this one stale `-> next` heading in the file. `npm run gate` green (682 unit) · `test:smoke` 4/4.

### t2511 — explicit imports in Tooltip, Dropdown, Drawer, ConfirmModal (template mirror runs in plain Vite)
- Why: video-agent (Vite SPA, no auto-imports) held 9 copies that differed from the layer only because the layer files relied on Nuxt auto-imports (vue APIs, sibling components). Same fix as t2109 (Btn) / t2510 (Modal): `import { ... } from 'vue'` in Tooltip, Dropdown, Drawer; `import Tooltip from './Tooltip.vue'` in Dropdown; `import Modal/Btn` in ConfirmModal. No behaviour change in Nuxt.
- Mirror synced (`scripts/sync-templates.sh`, 26 in sync). `npm run gate` green (680 unit) · `test:smoke` 4/4.

### t2290 — [t2red] nightly T2 @ c273375: kit gate audit red on the 2026-12-01 node-tar + ws advisories (rides v0.5.11)
- Cause (not a code change in this repo): the kit gate's `npm audit --audit-level=moderate` step went red on 9 of 21 combos — new node-tar advisories (GHSA-25mm-r35j-6hgm batch, published 2026-12-01T19:27Z, high, `tar <=8.0.1`, i.e. every 7.x) reach the generated UI through `nuxt > nitropack > @vercel/nft > @mapbox/node-pre-gyp` (latest 2.0.3 pins `tar ^7.4.0`, no fixed 7.x exists), and on the two cf-pages combos the `ws` advisory (GHSA-37g9-w4hg-h9qr, high, `ws < 8.23.0`) through `wrangler > miniflare` (every release pins `ws 8.21.0`). `gate:full` itself was green at that SHA (unit 679, e2e 4); reproduced twice on a clean clone before touching anything.
- Fix = the kit's existing narrow-override pattern (t1092 #12), two entries: nuxt-app kind `overrides["@mapbox/node-pre-gyp"] = { tar: "^8.0.5" }` (tar 8 needs node >=22, the UI already requires >=24; node-pre-gyp only calls `tar.extract` / `tar.create`) and the cf-pages preset `overrides.miniflare = { ws: "^8.23.0" }` (preset only — fullstack cannot take cf-pages). `kit/README.md` override list + `kit/UPGRADING.md` 0.4.0 -> next by-hand steps for existing projects (package.json is app-owned, so `scaffold update` does not bring it). compose.spec.ts expectations extended (the UI's override map; cf-pages adds exactly `miniflare`).
- Proof on fresh scaffolds before the edit: nuxt-app and nuxt-app+cf-pages with the entries added by hand → `npm audit` 0, build ok, `npm run gate` ok. After the edit: `npm run gate` green (679 unit, templates 26 in sync) · T2 `gate:full` + `gate:kit` 21/21.
- Cost of the `tar` entry, measured before the root commit (`/tmp/nuxt-base-t2290-tarprobe.mjs` / `-tarprobe2.mjs`, node-pre-gyp's exact call shapes on 7.5.23 vs 8.0.5): tar 8 is a promise / web-stream API — `tar.create(opts, files, cb)` writes the archive but never calls the callback (`lib/package.js`), and `tar.extract({ cwd, strip, onentry })` no longer returns a stream (`lib/install.js`). So node-pre-gyp's own `install` / `package` commands do not run under the override. Nothing in a Nuxt build calls them: `@vercel/nft` only `require`s the module and calls `find()` (no `tar`), which is why every build in the gates is green. Stated in `kit/README.md` + `kit/UPGRADING.md`; drop the entry when node-pre-gyp ships a tar-8 range.
- Drop both entries when the parent's own range reaches the fixed version (`@mapbox/node-pre-gyp` on tar 8, `miniflare` on ws >= 8.23.0).
- Same advisories in the repo's own dev deps turned the GitHub `gate` workflow red on 439e908 (`gate:ci → npm audit (.)`: `cross-spawn` critical, `tar` high) — fixed in a second commit, minimal on purpose: root `overrides["@mapbox/node-pre-gyp"] = { tar: "^8.0.5" }` + `npm update cross-spawn` (7.0.6 → 7.1.2); the lockfile diff is tar, cross-spawn and four packages tar 7 pulled in (plus the lock's stale root version 0.5.6 → 0.5.10). A plain `npm audit fix` was tried and discarded: it re-resolved 128 packages in range (nuxt 4.6.4 → 4.7.1, vite, rolldown, vue, nitropack …) — a toolchain refresh nobody asked for, while `gate:ci` only gates on high. `npm run gate` green (679 unit) · `test:smoke` 4/4 · `npm run gate:ci` OK. The 13 moderates stay as they are.
- Left: pulse's `err_note` hides the real error whenever the echoed gate command matches `err(or)?\b` (`--output-type err-long`) and the 300-char cap cuts the rest — the t2290 task note held only the command line; reported to pulse.
- fresh-review (blind via `ai fresh-review --base c273375`, round 1: 1🔴 2🟡) — fixed 2: **🔴 the by-hand notes were in `## 0.4.0 -> next`, which `scaffold update` never prints to a project past 0.4.0** (`upgradeNotes` keeps only sections whose `from` is at or above the project's version) → moved to a new `## 0.5.10 -> next` section every live project crosses, + a unit test that reads the shipped file (`kit/tests/source.spec.ts`, projects at 0.1.0 / 0.4.0 / 0.4.1 / current); 🟡 the cf-pages assertion now checks the whole override map (kind entries + `miniflare`), since `mergePackage` unions `overrides` one level deep. Contested 1: `.claude/worktrees/t1449-tiers-check/` is pre-existing and was already ruled owner housekeeping in t2151 / t2163. `npm run gate` green (680 unit). The review also confirmed on the registry that both overrides are necessary (node-pre-gyp latest still `tar ^7.4.0`, miniflare pins `ws 8.21.0`) and that no kit module/preset pulls a package that runs node-pre-gyp `install` / `package`.

### t2166 — Dropdown: custom #trigger keeps its visible text as the accessible name (rides v0.5.11)
- Dropdown (layer + template mirror): `label` lost its `'More actions'` prop default — the default now applies only to the icon-only trigger (`triggerLabel = label ?? 'More actions'`, tooltip + aria-label). A custom `#trigger` binds `aria-label` only when the consumer passed `label` explicitly; with none passed the attribute is omitted entirely, so the visible slot text becomes the accessible name instead of fighting a default "More actions" next to it (WCAG 2.5.3 Label-in-Name — filed by t2163 fresh-review, ships as-is in v0.5.10). Behavior is otherwise unchanged: default trigger keeps tooltip + aria-label "More actions", explicit label still wins on both forms. Unit +3 (no aria-label without an explicit label on a custom trigger; explicit label honored; icon-only default preserved). Sweep: Dropdown was the only component applying a defaulted label over consumer slot text (Modal/Segmented/Select have no label default → undefined → omitted; Drawer/IconButton require label and render no visible text) — registry copy-holders: mymeals + video-agent carry Dropdown copies already drifted pre-t2151 (video-agent's also still has the t2163 `:title` and this bug's pattern; mymeals' predates aria entirely) → both pick the fix up on their next kit-drift resync, recorded here for that job. `npm run gate` green (678 unit, templates 26 in sync) · `test:smoke` 4/4.
- fresh-review (blind via in-session subagent — ai profiles down: api no key, z 429 until 04:52, jz full; 0🔴 2🟡): fixed 2 — README icon-only section now says a custom `#trigger` owns its accessible name (visible text needs nothing, icon-only slot content must pass `label`) so the upgrade doesn't silently turn an icon-only custom trigger into an unnamed "button" (WCAG 4.1.2), and a non-default-label test locks the icon-only aria-label/tooltip single source (default≡explicit had left a t1308 divergence untested); contested the dev-warn half — a warn would fire on every visible-text custom trigger (the correct common case) and t2163 already pre-ruled the silent-strip convention. `npm run gate` green (679 unit) · `test:smoke` 4/4 after the review fixes.

### t2163 — IconButton: no native :title next to the Tooltip · v0.5.10 (ships t2151)
- IconButton (canonical, layer + template mirror): the native `:title="label"` is gone — the component always wraps its control in `Tooltip`, so the title double-bubbled on top of it on hover (t2163, the pre-existing convention fresh-review contested in t2151). `label` remains the single source for the accessible name (`aria-label`) and the visible bubble; a consumer-passed `title` attr is stripped in `controlAttrs` for the same reason (fallthrough would reintroduce the native bubble). Unit +1 (no title on button/a forms, stray consumer title not forwarded, bubble still carries the label). Sweep: IconButton was the only Tooltip-wrapped control still rendering a title (Toggle/SearchSpotlight/QuickChat use native title with no Tooltip wrapper — single bubble, different concern); no copy-holder holds an IconButton copy. `npm run gate` green (675 unit, templates 26 in sync) · `test:smoke` 4/4.
- **v0.5.10 released** (package.json + `kit/runtime/api/kit-version.ts`, tag v0.5.10) — carries the t2151 changes that had been sitting unreleased (Tooltip wraps long labels t1325; Dropdown default icon-only trigger wrapped in Tooltip, t1308) plus this IconButton fix. Consumers on a pinned tag: bump the tag to get all three; `aria-label` coverage is unchanged, only the duplicate native bubble disappears. `gate:kit` 21/21 against the tag once it was on GitHub.
- fresh-review (blind, 0🔴 4🟡): fixed 2 — README still promised `aria-label + title + tooltip` for IconButton (now says no native title, a passed `title` is dropped; committed after the tag, so the tagged README keeps the old sentence until the next release) and the title-strip test lacked the `to`/NuxtLink form; contested 2 — `.claude/worktrees/t1449-tiers-check` is owner housekeeping (pre-ruled in t2151), and the silent `title` strip matches how a stray consumer `aria-label` is already overridden (no dev warn). Filed t2166: a Dropdown custom `#trigger` with visible slot text still gets the default `aria-label="More actions"` (WCAG 2.5.3 Label-in-Name) — ships in v0.5.10, fix rides v0.5.11.

### t2151 — Tooltip: wrap long labels · Dropdown: tooltip-wrapped trigger (released in v0.5.10)
- Tooltip (layer + mirror): bubble `whitespace-nowrap` → `w-max max-w-[min(20rem,calc(100vw-16px))] break-words` — ported back from pilot (t1325): a nowrap bubble wider than a phone screen cannot be clamped, long labels (file paths) ran off the viewport.
- Dropdown (layer + mirror): icon-only trigger wrapped in `Tooltip :label` and the native `:title` dropped — t1308 (icon-only controls need tooltip + aria-label); native title covers neither touch nor focus and double-bubbles on top of the real tooltip. Ported back from pilot's local copy (kit-drift t2151 layer-first). Review follow-up: the wrapper applies only to the default icon-only trigger (`v-if="!$slots.trigger"` — a custom #trigger with visible text or its own tooltip skips the bubble).
- Both additive for consumers on a pinned tag (nothing changes until the next release) · mirror consumers get them on the next copy. Unit +4 (wrap classes; trigger tooltip/no-title; custom #trigger skips wrapper; menu-open hides the bubble via the aria-expanded observer). `npm run gate` green (674 unit, templates 26 in sync). No version bump yet — release with the next batch.
- Review contests: IconButton still renders `:title` + Tooltip together (pre-existing convention with its own test — unifying it changes behavior for every consumer; its own task), and `.claude/worktrees/t1449-tiers-check/` predates this change (owner housekeeping).

### t2153 — Input: min/max + month type · Field: error prop (v0.5.9)
- Input (canonical, layer + template mirror): optional `min`/`max` props pass through to the native attribute (number bounds, month ceilings) + `'month'` added to the type union — ported back from dcasim's copy (month pickers for DCA start/end, `:max` = current month, `min=1` on the amount), kit-drift t2153 layer-first.
- Field (canonical, layer + template mirror): optional `error` prop renders an inline red validation line under the control (`text-xs text-red-400 mt-1`) — same prop dcasim's copy carried; fits inside the label-wrap structure from t192.
- Both additive (optional props, absent = unchanged markup) → no consumer action. `npm run gate` green (667 unit, templates 26 in sync) · `test:smoke` 4/4.
- Version 0.5.8 → 0.5.9 (package.json + `kit/runtime/api/kit-version.ts`), tag v0.5.9.

### t2109 — Btn: explicit vue imports so mirror copies run in plain Vite (v0.5.8)
- Btn (canonical, layer + template mirror): `import { computed, resolveComponent } from 'vue'` added before first use. The mirror `~/.dev-mem/templates/components` exists for non-Nuxt Vue consumers (kit-drift re-syncs their copies byte-identical, e.g. bench-llm t2109), and a copy relying on Nuxt auto-imports throws `computed is not defined` in plain Vite (no unplugin-auto-import there). Explicit imports are a no-op in Nuxt — one file serves both worlds. `npm run gate` green (667 unit, templates 26 in sync) · `test:smoke` 4/4.
- Version 0.5.7 → 0.5.8 (package.json + `kit/runtime/api/kit-version.ts`), tag v0.5.8.
- Scope: only Btn among the mirror files needed it for bench-llm's 7 copies; other mirror components using auto-import-only identifiers (e.g. IconButton, Dropdown, Tooltip) stay as-is until a plain-Vue consumer actually copies them — left as a note, not swept speculatively.

### t2108 — Select: label → aria-label + compact size sm (v0.5.7)
- Select (canonical, layer + template mirror): optional `label` renders as `aria-label` — for selects with no visible `<label>` next to them (filter bars); optional `size: 'sm' | 'md'` (default md) compacts the metrics only (`px-2.5 py-1 pr-7 text-xs`, chevron `right-2`) — surface/border stay the layer standard, so sm next to md inputs does not invent a second surface. +3 unit tests (aria passthrough + absence, sm/md classes, update:modelValue emit). `npm run gate` green (667 unit, templates 26 in sync) · `test:smoke` 4/4.
- Version 0.5.6 → 0.5.7 (package.json + `kit/runtime/api/kit-version.ts`), tag v0.5.7.
- Origin (kit-drift t2108, agent-monitor): two copy-holders had converged on the same change — agent-monitor's Select copy carried `label` + compact metrics, pilot's fork had grown `size: 'sm' | 'md'` — so per the drift guidance the change worth keeping went into the layer first, then agent-monitor re-synced its copy byte-identical (and renamed its independent QuickChat → AiChat). Optional props only, existing tags unchanged → no consumer action.

### t1919 — kit gate flaky at 'container: /version … builtAt'
- Cause: not readiness. /version answered with builtAt 66 min old: the stamp (dist/build-time.txt) is written in a cached build layer, so an identical app built by an earlier gate run keeps that earlier time (correct product behaviour); the gate asserted age < 1h.
- Fix: the gate compares /version builtAt with the stamp inside the running image (docker exec cat) + not in the future. Dockerfile/runtime unchanged. Sweep: no other clock-age assert in kit-gate.mjs.
- Proof: --only api+ (7 combos incl. api+std+container, api+full+container) pass; ai verify T1 PASS.

### t1908 — token override doc: plain `:root` vars, not `@theme` in consumer css
- Cause: utilities compile only in the layer's base.css (the one `@import "tailwindcss"`); a consumer css that just `@reference`s tailwindcss emits no theme vars, so the README's "another `@theme { --color-bg: … }` block" was dropped silently (found migrating lens/ui, t1699).
- Fix (doc, layer unchanged): README "Tokens", base.css header and the kit's nuxt-app DESIGN.md template now say `:root { --color-…: … }` in app css — works because the layer keeps `@theme` (not `inline`), so utilities read `var(--color-…)` and an unlayered `:root` beats `@layer theme`. New token names still need a layer change.
- Regression: tests/unit/theme-override.spec.ts (gate tier) compiles base.css + consumer css with @tailwindcss/node and pins all three facts. Sweep: no other doc/template repeats the old advice; apps already generated keep their own DESIGN.md (app-owned).

### t1889 — v0.5.6 rolled out to the generate-based consumers
- pagewatch/ui 6f63f12: regenerated, prerender list has no `/`, the index.html served on :3912 is byte-identical to the new build (one `</html>`); repo gate green (unit + e2e + ext e2e).
- keeper/ui 7cf48f2: bumped and dropped the local `prerender.ignore` + scripts/check-dist.mjs, since the layer now does both; rsynced to keeper's static ui/dist (previous dist backed up, decision d-b3ec0d), live / matches the build.
- drill/ui fc25e48: deployed via docker/deploy-docker.sh (tag 20261127-174125-fc25e48, smoke 200, d-114dae). Its image uses `nuxt build` (node server), so the live app was never torn.
- affiliate-video/studio/web 76fad48 and metool 8733bff sit on branch t1889-layer-v056 in worktrees, because live owner sessions hold those checkouts; handed to them to merge and rebuild. Web e2e passed and metool's npm test passed 9/9. metool (cloudflare-pages `nuxt build`) prerenders nothing, so it was never affected.
- Others (dock, lens/ui, health-dash/ui, notifer/ui, kit-ref/ui, card-shop-poc) take it on their next bump.

### t1855 — client-only `nuxt generate` tore index.html (v0.5.6)
- Root cause: with ssr:false, @nuxt/nitro-server adds `/index.html` to the prerender routes (`if (clientOnlyApp) routes.add("/index.html")`) next to `/`; both write `<publicDir>/index.html` in parallel and the interleaved writes leave a torn file — stray `__NUXT_DATA__` text under the page (seen in keeper t1698). Fix now lives in the layer: `modules/spa-generate.ts` (registered in nuxt.config) skips `/` on client-only apps (`/index.html` alone writes the identical shell) and, on `prerender:done`, fails the generate when any prerendered HTML is not one complete document or index.html is missing.
- Proof: tests/unit/spa-generate.spec.ts runs a real `nuxt generate` of the playground (own buildDir + tmp output via NUXT_BASE_GENERATE_OUT): only /200.html, /404.html and /index.html are prerendered, and with NUXT_BASE_TORN_PROBE (tears 200.html) the generate exits non-zero and names the file; plus checker unit cases. Replay with the ignore removed: the spec fails (`/` prerendered again).
- Blind review (fable): the ignore was applied on any ssr:false build, so it now sits behind `nitro.options.static` (a plain `nuxt build` that prerenders `/` keeps it), and the hook wiring was untested, which led to the real-generate spec above.
- Sweep (11 layer consumers, none SSR): generate-based = pagewatch/ui (its current .output index.html IS torn: two `</html>`), metool, drill/ui, affiliate-video/studio/web, keeper/ui (local fix + check-dist, can drop after bump). Bumps + redeploys = t1889.
- Why missed: nothing checked generated HTML; the layer had no generate test. Limit: the check runs at prerender:done, so files copied from `public/` afterwards are not checked (they are not prerendered, so not raced).

### t1880 — CI red: clean-checkout spec matched coloured vitest output
- Root cause: the inner vitest run passed in GitHub Actions, but CI sets FORCE_COLOR, so the summary read `Test Files <ANSI> 1 passed` and the regex missed it. Locally there is no FORCE_COLOR, so the output was plain. Fix: drop FORCE_COLOR, set NO_COLOR for the inner run, and run stripVTControlCharacters before matching (3916bbc).
- Sweep: the only spec that spawns a colourising tool (vitest) and matches its output; the other stdout matches run our own plain-text CLIs.
- Why missed: local runs never had FORCE_COLOR. Replay: `FORCE_COLOR=1 npx vitest run tests/unit/clean-checkout.spec.ts`: old spec exit 1, new spec exit 0.

### t1841 — nuxt specs fail on ai verify's clean checkout (symlinked node_modules)
- Root cause: ai verify (t1520) clones HEAD and symlinks node_modules from the source checkout. @nuxt/test-utils injects its runtime entry as a setupFile by absolute real path (config.mjs `resolver.resolve('./runtime/entry')`), which then lies outside the clone root; Vite's default `server.fs.allow` refused it → "Cannot find module /@fs/<repo>/node_modules/@nuxt/test-utils/dist/runtime/entry.mjs" in every nuxt-environment spec. Fix: vitest.config allows the real node_modules dir (skipped when absent = hoisted deps); same in the kit nuxt-app template + UPGRADING `0.4.0 -> next` note for existing apps.
- Sweep: other `defineVitestConfig` users with the same exposure — thaiscam, card-shop-poc, kit-ref/ui (follow-up task); kit api kind does not use @nuxt/test-utils.
- Why missed: no run exercised a symlinked node_modules. Added tests/unit/clean-checkout.spec.ts — copies the tracked tree to a tmp dir with node_modules symlinked and runs a nuxt spec there (replayed with the old config: fails with the incident error).

### t1839 — Drawer backdrop blur back to 4px under Tailwind 4
- Root cause: Drawer kept the Tailwind 3 class `backdrop-blur-sm`; Tailwind 4 rescaled blur (v4 `-sm` = 8px, v4 `-xs` = 4px = old v3 `-sm`), so every layer app showed a heavier blur than its v3 copy (seen in the t1704 pagewatch parity). Now `backdrop-blur-xs` (built CSS: `--blur-xs: 4px`); template mirror synced (dev-mem 7a4833b).
- Sweep: app/components has no other v3-scale `-sm` blur/shadow/rounded/drop-shadow token; bare `rounded`/`shadow` keep the same values in v4. Not changed: `outline-none` (v4 = outline-style none) — every use pairs it with a focus ring.
- Why missed: no test pinned the v3 scale. Added unit tests: Drawer backdrop class + a scan that fails on any v3-scale `-sm` blur/shadow/rounded token in layer components (replayed against the old class: both fail).

### t1089 — dock migrated to the layer (1st app of the remaining set) + parity-shots --state
- dock (Nuxt 4 + Tailwind 3.4 via @nuxtjs/tailwindcss) now extends v0.5.5 with Tailwind 4; deployed, parity + live proof in dock's changelog (dock 3667f2a). Recipe that worked: keep app components whose look differs from the layer's as app-level overrides (same name wins), drop the identical/superset ones; `@tailwindcss/upgrade` migrates the CSS but cannot do templates while v3 sits in node_modules — rename by hand (bare `rounded`, `backdrop-blur`, `bg-gradient-to-*`); add v3 compat (gray-200 default border, button cursor) in the app css with `@reference "tailwindcss"`.
- Visible layer-default deltas any migrating app will show: Noto Sans Thai first in `--font-sans` (Thai wraps narrower), `color-scheme: dark` (dark native checkboxes), Btn `gap-2`.
- `scripts/parity-shots.mjs shoot … --state file.json` (Playwright storageState: cookies + localStorage) — shoot logged-in pages and pages behind a first-run tour on both sides.
- Remaining apps split into one task each (see t1089 notes).

### t1450b — fresh-review r1 (3🔴 10🟡) + kit-gate round: fixed 3🔴 + 8🟡 + 1 kit-gate failure, contested 2🟡
- kit gate (first T2 run): 17/21 — the 4 container combos ELOOPed in depcruise on the preset's self-referential root symlink (`api -> .` / `web -> .`). `exclude` cannot stop the crawler; `doNotFollow: ^(api|web)$` does (8053b08). Container combos re-run: 6/6.
- 🔴 `pure-zone-framework` never fired on an INSTALLED package: `exclude: node_modules` dropped every resolved npm edge and the bare-name regex never matched `node_modules/vue/index.js` (my sandbox had no `vue` installed, so the test passed for the wrong reason — reproduced in the generated app). Now: node_modules only in `doNotFollow`, pattern matches `node_modules/<pkg>/` AND the bare specifier, no dependencyTypes filter (npm-dev / npm-no-pkg like h3 count). Spec fixture now carries a fake installed `vue`.
- 🔴 documented baseline refresh omitted the file name (bare `--baseline` writes `.dependency-cruiser-known-violations.json`, the gate reads `tests/kit/depcruise-baseline.json`) — fixed in config header, usage-arch.md, README; the spec runs the documented command.
- 🔴 (git-hooks) gate-proof's prepare step only knew `npm run prepare`; kit apps declare `nuxt prepare` in postinstall → baseline-red on every generated Nuxt project. Fixed there (per package).
- 🟡 fixed: client-not-server anchored to the package root (`^app/` → `^(src/)?server/|^~~/server/|^#server`) — `components/server/` was a false positive · zone covers `shared/utils/**` (nested files passed) · new `pure-zone-local`: no local server code or `*.repo.ts` from a zone (shared/ ships to the browser) · size-check blocks at > 500 (was >= 500), counts .tsx/.js/.mjs/.cjs, measures nested `data/` dirs, takes dir arguments — the repo gate now also measures kit/lib, kit/bin, kit/runtime (95 files, 0 over) · missing swc on typescript 7.0 now THROWS with the fix (depcruise only warned and passed on an empty .ts graph) · (git-hooks) one arch probe per cruising package + stage check by rule name.
- 🟡 contested: Python in size-check (no kit kind ships Python; the plan's py coverage belongs to the ruff/non-kit rollout) · transitive purity (`reachable`) — direct imports plus the new local-IO rule cover the realistic leaks; a reachable rule would flag every zone file that imports another pure helper which itself is fine, cost > value now.
- Proofs: repo gate green (527 modules, 0 violations; 648 tests) · runtime-arch.spec 14 cases on the real Nuxt layout · generated nuxt-app: installed-vue / nested / local-leak / `~~/server` all red, `components/server` green · api app swc 61 modules green, swc removed → config error · fresh fullstack app gate green and gate-proof PROVED [type, test, lint, arch(api/src), arch(ui/shared/utils)].

### t1450 — kit arch guards: pure-logic zones + dependency-cruiser (baseline) + size-check, in every part's gate
- Zones (t1438 part 3): UI `shared/utils/` (scaffolded, `.gitkeep` until the first pure function), API `src/resources/<name>/<name>.rules.ts` (documented in the playbook/usage — created when the first pure rule appears). dependency-cruiser 18 polices them: no fs/child_process/network, no frameworks, no db clients (zod fine), client (`app/`) never imports `server/` (`import type` exempt), no cycles. All four rules carry remediation text, printed by the gate (`--output-type err-long`).
- Known-violations baseline (`tests/kit/depcruise-baseline.json`, app-owned, committed; `[]` from the kit): old debt passes, NEW violations fail, fixed ones go stale — nothing is refactored backwards. Locked files ship from the base module (so every part of every kind gets them): `tests/kit/dependency-cruiser.config.cjs` + `tests/kit/size-check.mjs`.
- size-check: NEW source file (.ts/.vue under src/app/server/shared/lib; tests, `*.spec.ts`, `*.d.ts` exempt) > 500 lines = block; baselined over-limit file growing = warning (exit 0). `--write-baseline` records/prunes.
- Verify-first findings (t1450 deps line): `.vue` parsing works via `@vue/compiler-sfc`; `~` aliases resolve through tsconfig paths incl. one `extends` level (the ui kind's `.nuxt/tsconfig.json`); with the tsc parser `import type` is erased in .ts AND .vue (the mixed-script quirk only appears under depcruise's default parser without tsc — config pins tsc); auto-imports are invisible (rules police explicit imports); **typescript 7.0 (api kind) has no transpiler API depcruise can use and .ts files then silently drop out of the graph** → config probes the installed typescript and falls back to swc (`@swc/core` is now an api-kind devDep; swc cannot read .vue, the api kind has none). process.env lint rule verified feasible on both linters (oxlint `node/no-process-env`, eslint `n/no-process-env`) but NOT added — plan row #17 does not include it.
- Repo adoption (dogfood + the gate-proof target): repo `gate` opens with tiers-check + size-check + depcruise (config read straight from `kit/runtime/testing/`); clean on first cruise — 517 modules / 976 deps / 0 violations, no baseline entries; `shared/utils/` created. Manual proofs: scaffolded nuxt-app gate green (20 modules incl. .vue) + api+db gate green via swc (57 modules); injected `node:fs` in `shared/utils/` and in `items.rules.ts` → both gates red at the arch stage with the remediation text.
- Docs: kit README "Architecture guards" section + gate descriptions; UPGRADING 0.4.0 -> next (by-hand steps for existing apps: devDeps, gate prefix, baselines, zone dir); kinds' usage.md (where UI/API logic lives); add-resource playbook (pure rules → `<name>.rules.ts`, DB rules stay in the repo). kit/tests/runtime-arch.spec.ts (10 cases: size-check CLI fixtures + real depcruise runs of the locked config); compose/modules/lock goldens updated.

### t1444d — fresh-review r1 (1🔴 7🟡): fixed 4, contested 1, handed 2 to t1449
- 🔴 duplicate `reporter` key in the generated playwright config (my singular-key edit left the old `reporter: [['list']]` in place — oxlint no-dupe-keys made every fresh app's gate red; 12/21 combos caught it). Fixed (bd6525a).
- t1463 (ai-cli) found 2 more canonical helper bugs that had ridden into the kit copy: heavyRunReporters() must return tuples, and `reporter` is SINGULAR — a plural key is silently ignored, so the queue row had NULL counts (visible in our own smoke row: passed=4 failed=0 after the fix). Helper refreshed twice (c428c39, 370759b — bare `playwright test` with a test/ dir is heavy), host-name mentions re-sanitized for the public repo.
- 🟡 fixed: HEAVY_RUN_JSON stripped from the kit gate's combo env (concurrent e2e runs wrote one report path) · `add` validates tiers.json before any byte is written (partial-write re-run died on "already exists") · the repo's own gate now opens with `node kit/runtime/testing/tiers-check.mjs` (dogfood) · kit/tests/heavy-run-helper.spec.ts pins the two helper copies byte-identical.
- 🟡 contested with proof: "dead map key for pages nested under a dynamic segment" — `reports/[id]/edit` → key `reports/*/edit.vue` DOES match the real file; checker exit 0, no warn.
- 🟡 handed to t1449 (checker side, both = red gate for a project the kit just made green): `add page v2` → spec v2.spec.ts hits BAD_STEM; `--write-map` deletes generator-written map entries (no flow ids).

### t1444c — add maintains the tier map (fixes the 2nd kit-gate red)
- 2nd clean kit gate: still 19/21, new failures — `scaffold add page/resource` emits e2e specs with no map entry → the wired tiers-check refuses the gate during the playbook/add-resource steps. Fix: generators return `tiers` entries (`{ key, specs }`, part-relative); the add pipeline (commands.mjs) prefixes the part dir and records them in that part's `tests/tiers.json` — repo-root-relative per GATE.md. Dynamic segment → `*` (`[id]` is a glob char class). No tiers.json (pre-tier project) → note in `next[]`, never a new file. Proven: fullstack add page + resource + dynamic page all leave the checker at exit 0; re-add is deterministic.

### t1444b — tiers-check wired into the generated gate (t1449 merge) + module-spec map fix
- Merged `t1449-tiers-check` (9ed30fa + 3ac3c1f) and wired `node tests/kit/tiers-check.mjs && ` first in the nuxt-app kind's ui gate (both kinds' ui parts get it; api kind stays without — no tiers.json there). Fresh-app proof: scaffold → checker exit 0 against the generated tiers.json.
- The first post-merge kit gate caught a real gap (19/21): og combos ship `tests/e2e/og.spec.ts` with no map entry → "spec not reachable" → gate red. Template fix: `server/**` → `[app.spec, og.spec]` when og (both kinds), `ui/server/utils/**` → the api proxy spec under fullstack+api. All 5 variants render valid JSON, checker exit 0 on each.
- Edge reported to t1449: without a git toplevel (fresh project before `git init`, or no gitleaks in the kit gate) the checker loses the `ui/` pkg prefix → fullstack first gate would be red; nuxt-app at root unaffected. Fix belongs to the checker.

### t1444 — test tiers in the kit + the repo, queue helper in every playwright run
- GATE.md tiers (t1438 wave 2, task #5). Repo scripts: `gate` = typecheck + lint + vitest + templates mirror (playground build + e2e moved OUT — the contract: no build artefacts, no browser); `test:smoke` = build + the 4 `@smoke` layer tests; `gate:full` = gate + all e2e; `npm test` composite dropped. `tests/tiers.json` (exclusive — e2e port 3518 fixed; map app/playground/server/public → layer.spec; **fullOn `kit/**`** so an ai-verify diff on the kit pulls T2 = `gate:full && gate:kit`).
- Queue: `scripts/lib/heavy-run-global-setup.mjs` (copy of the t1441 helper, sanitized for the public repo — no host names) wired into the repo's own playwright config via globalSetup; smoke grep = light slot, full = heavy, bare `npx playwright test` queues too. Proved live (heavy-run log row for like12like12s/nuxt-base, light, at the smoke run).
- **Playwright >= 1.45 wiring break found**: function `globalSetup` is rejected ("must be a string") — the ai-cli helper's documented wiring throws on 1.65 before any test runs. Working form: string path (default export runs) + bare import for the env side effect; no globalTeardown (process-exit hook releases). Told t1445/t1442; helper header doc updated in both copies.
- Kit gate self-wraps heavy-run at startup (one heavy slot for the whole run; `HEAVY_RUN_HELD` passes the env filter so grandchildren — each combo's `npm run gate`, its playwright — stay out; `--list` skips; exit 75 = not run). The pulse kit-gate-weekly job and `ai verify` T2 inherit the queue for free.
- Templates: nuxt-app/fullstack(ui) get `test:smoke` + `gate:full` scripts, `@smoke` on all 3 skeleton tests, locked `scripts/lib/heavy-run-global-setup.mjs`, `tests/tiers.json` (repo-root-relative map; `ui/` prefixes under fullstack via `@kit:if kind:fullstack` — the else-comma layout keeps both renders valid JSON); api kind gets `gate:full` (= gate + build, no e2e — script split alone). Kit gate: the plain nuxt-app combo proves the generated `npm run test:smoke` itself (build + grep + helper) instead of the raw runner.
- Docs: README/usage.md (kinds + repo), UPGRADING.md 0.4.0→next by-hand steps for existing kit projects (scripts are app-owned), ai-verify lines → `gate && test:smoke` + `ai-verify-full: gate:full && gate:kit` (contract with t1445). CI keeps e2e coverage via `test:smoke` after gate:ci (browser install stays; dogfood extra-lines updated).
- t1449 (tiers-check) coordinates: they add the checker + `node tests/kit/tiers-check.mjs` first in the generated gate chain from their branch; kinds' gate script unchanged in this task.

### t1449c — t1444's blind reviewer: 2 findings fixed (checker must not fight the kit generators)
- `scaffold add page v2` generates tests/e2e/v2.spec.ts — a version-like stem that IS a page name. The naming rule now exempts a stem matching a real page file (app/pages/<stem>.vue or /index.vue): the rule hunts files named after tasks/fix rounds, not pages whose own name carries a number.
- `--write-map` deleted page entries whose specs carry no flow id — exactly what `scaffold add page` writes, so the documented --write-map run reddened a gate the kit had just made green. Now an entry under pages survives when any of its specs has no catalog flow id (another source owns it); entries whose every spec is flow-id'd are regenerated; same-key entries union instead of overwriting.
- Found by the second fix's test: Node's ES-module cache served the first catalog import forever inside one process — the loader now imports with an mtime query.

### t1449b — fresh-review round 1 (1🔴 6🟡): all 7 fixed
- 🔴 CLI main-guard compared import.meta.url to a hand-built file:// string — a script path with a space/# never matched, so `node tests/kit/tiers-check.mjs` silently exited 0 with findings present. Now pathToFileURL. (+ test: script copied into a spaced dir must exit 1.)
- 🟡s: shape validation of tags/fullOn/specs/flows/pages (a `"tags": "@fast"` typo was a TypeError stack, `"fullOn": "…"` warned per character — now exit 2 with a message) · title tags read everywhere in the literal the way Playwright does (mid-title `@fast` was a silent bypass; import-line '@playwright/test' excluded) · @layout describe coverage is paren-aware with string/comment skipping — a CLOSED describe no longer covered a later top-level branchy test · `test.fail('title')` declarations are openers · `isMobile` counts as a project discriminator · write-modes from the repo root keep the file's pkg (no bogus "no spec files discovered" note) · one-level-down scan always runs (root + sub-package tiers.json both checked from the root).
- Reviewer verified glob engine, naming regexes both directions, warn-not-block, write-map idempotency/merging/prefixes, locked wiring (api kind excluded), zero-dep, DO NOT EDIT, no internal hosts — no action. Live proof before review: t1444's post-merge kit gate caught 2 og-combo specs unreachable from map (fixed in their template), and their no-git repro fixed in f40372e (package.json-chain root inference, pkg from the tiers.json path).


### t1449 — tiers-check: the shared tier-contract guard + the page→spec map generator, shipped from base
- New locked runtime `kit/runtime/testing/tiers-check.mjs` → `tests/kit/tiers-check.mjs` of every UI part (registered in the **base** module's new `ui` contribute, so it is there with or without testkit — tiers are default-on once a tiers.json exists). Zero-dep, runs no tests, no-ops (exit 0) while a repo has no tests/tiers.json (tests/ then test/, one level down from a repo root too; several tiers.json = all checked).
- The 3 checks of the GATE.md contract: (1) every discovered spec reachable from `map` or listed in `fullOnly` (2) tags inside the closed set @smoke @layout @quarantine + declared `tags` — both the `tag:` option form and title-end tags — and a test branching on project/viewport (test.skip/fixme/if within a 3-line window; describe's @layout covers its tests; test.skip(cond) inside a test is a statement, not an opener) must carry @layout (3) spec files not in `baseline` are not named t1405-* / v112-* / fix3 / settings-v2 (tv-guide, nav2, cov19 pass). Unmatched map/fullOn glob or a stale map value = WARN, never red.
- `--init-baseline` records current spec paths; `--write-map` regenerates the page→spec part of `map` from the flow catalog (`"flows"` key; .mjs/.js/.json, personas flattened; specs reference flows by `[P7.F3]` titles). Route→glob: dynamic leaf = `*` (whole filename — `[slug]` written out would be a glob char class), catch-all `**`, flat file wins, index folder when that is what exists, neither = flat + warn; keys under `pages` only, hand-written entries kept; empty entries omitted. All paths repo-root-relative (ui/ prefix of a fullstack), repo root = git toplevel.
- t1444 wires `node tests/kit/tiers-check.mjs && ` into the generated gate chains in kind.json (separate commit, master); UPGRADING.md tells existing projects how to adopt. agent-remote (t1442) vendors the same file.
- Tests: +26 in kit/tests/runtime-tiers-check.spec.ts (fixtures in tmp repos; glob `/**/` zero-segment case, tag forms, opener-vs-statement skip, baseline, monorepo prefix, CLI exit codes + --json); modules.spec asserts the new locked set + base-without-testkit. Unit 616 green, e2e 4 green, templates in sync, typecheck + oxlint clean; gate:kit via heavy-run.

### t1368c — fresh-review round 1 (0🔴 5🟡): fixed 4, kept 1
- IconButton header now states `class` is a layout-only contract (visual state goes through `variant`). The class-on-wrapper split stays (deliberate, matches agent-remote).
- +1 unit test: `aria-expanded` flipped after mount (host component with a ref) reaches the control and hides the bubble. Fails on v0.5.4.
- ports.spec `freeBase`: band moved to [lo-1900, lo-200], above every pid's kit-gate `defaultBase` (≤ lo-2000), so concurrent gate servers don't start there. Throws when the ephemeral range starts too low to fit a band. The `base+40 ≤ lo` guard is kept (cheap).
- Comment/test-only on top of v0.5.5: no version bump. Gate green (589 unit + 4 e2e, templates in sync).

### t1368b — kit ports.spec flake: freeBase drew bases inside the ephemeral range and under-probed
- `ai verify` run 2 failed `a block with a port in use is skipped` (expected 40130, got 40140). `freeBase()` picked bases in 20000–59900, which overlaps the kernel ephemeral range (32768–60999, same root cause as t1349), and probed only base..base+29 while the test reaches base+39, so a busy fourth block slipped through.
- Fix: bases come from 15000…(ephemeral lo − 1000), all 40 ports are probed, and the test asserts base+40 ≤ lo. Sweep: the only random-port picker in tests/ scripts/ kit/tests. 10/10 isolated runs green; full gate green.

### t1368 — IconButton: fallthrough attrs land on the control, not Tooltip's wrapper (v0.5.5)
- Bug (fresh-review t1338 #1): IconButton's root is `<Tooltip>`, so `id` / `data-testid` / `aria-*` / `@click` from consumers fell through to Tooltip's wrapper `<span>`. A menu trigger's `aria-expanded` sat on the wrapper, and Tooltip reads it off its *first child*, so the hide-while-menu-open bubble never hid; the testid/id pointed at a non-interactive span; and `@click` on a disabled button still fired through the wrapper.
- Fix: `inheritAttrs: false`. `class`/`style` stay on the wrapper (it's the box the parent lays out: ml-auto, xl:hidden). Every other attr is `v-bind`-ed onto the interactive element (button / `<a>` / NuxtLink), before the component's own attrs, so `label` still wins for aria-label/title. Same split agent-remote's local copy already used.
- Tests: +3 unit (attrs on control + class/style on wrapper + link form; disabled swallows consumer click; consumer aria-expanded="true" hides the bubble). The attrs and aria-expanded tests fail on v0.5.4. `npm run gate` green (588 unit + 4 e2e, templates 26 in sync); mirror synced (`~/.dev-mem` 97b2000).
- Version 0.5.4 → 0.5.5 (package.json + kit-version.ts), tag v0.5.5.
- Consumer sweep (`grep "<IconButton" ~/projects`): no consumer of the canonical layer/mirror component passes attrs (drill/ui, kit-ref have no IconButton usages, so no bump needed). intzone's local copy only gets props + @click (bubbling made it work). agent-remote's copy already splits attrs this way. Nothing to change downstream.

### t1338 — IconButton target/rel passthrough (v0.5.4); consumers catch up to the v0.5.3 vertical clamp
- IconButton (canonical, layer + template mirror): `target`/`rel` props pass through to the link forms (`to`/`href`) for external new-tab icon links; `target="_blank"` without an explicit rel defaults to `noopener noreferrer` (tabnabbing); the button form carries neither. +1 unit test (explicit rel kept, safe default, button form clean). `npm run gate` green (585 unit + 4 e2e + templates 26 in sync).
- Version 0.5.3 → 0.5.4 (package.json + `kit/runtime/api/kit-version.ts`), tag v0.5.4.
- Consumers: drill/ui extends bumped #v0.5.2 → #v0.5.4 (superset of the v0.5.3 clamp + the passthrough), deployed 20261120-002119-745d243 (healthy, smoke 200, live chunk DHhCvT-q.js has both clamps) · dock + agent-monitor Tooltip copies re-synced from the layer and deployed/restarted (live chunks DSOUn-qc.js / C9PkazoD.js) · pilot's forked Tooltip ported the vertical clamp into its `tooltip-position` util (its width-cap fork stays), built on the serving host, PILOT-WEB restarted via the Pilot API (live chunk yLn51DNA.js) · laab checked: no Tooltip/IconButton copy — bespoke CSS `data-tooltip` in style.css, nothing to sync.
- Post-release `gate:kit` rerun against the tag: 21/21 passed (per the after-a-release rule).
- Changelog housekeeping: t1349/t1329/t1335 entries had landed above the frontmatter (t388 shape) — moved below the title.

### t1349 — kit gate: port bases out of the kernel's ephemeral range (EADDRINUSE flake)
- Root cause of the t1335-verify flake: the run base `30000 + (pid%140)*250` could land inside the kernel's ephemeral range (`ip_local_port_range` = 32768-60999 here) — every outgoing connection takes a source port from that range, so a block `isFree()`-probed one minute was someone else's by the time the combo's server bound it (EADDRINUSE on 32774/44554, 1-3 combos/run while other sessions tested).
- `ports.mjs` gains `ephemeralRange()` (reads /proc, Linux default as fallback) and `defaultBase(pid, lo)` (11000…lo-2000, 200 apart per pid); the gate refuses a pinned `--port-base` inside the range and caps the block walk at `max: lo-1` (65000 when pinned above it), so even a long skip-walk cannot cross into the range. `listen(0)` rejected: combos consume blocks of *consecutive* ports bound by their own child processes.
- Tests: +2 unit (ephemeralRange parse/fallback incl. the real host file; defaultBase determinism, every pid < lo-2000, degenerate-host value the gate refuses loudly) + structural gate test pins the cap and bans the old formula. `npm run gate` 584 pass · full `gate:kit` 21/21 (ports 14400-32767, zero NOTICE, zero EADDRINUSE) · `--port-base 40000` → exit 2 naming the range.
- Sweep: the pid-derived port formula existed only in kit-gate.mjs (grep over kit/, scripts/, tests/); nothing under `kit/runtime/**` changed → no version bump, no consumer action.

### t1329 — Tooltip: clamp the vertical axis — below-the-fold triggers left resting bubbles past the viewport edge (v0.5.3)
- Found deploying the intzone A11Y-010 fix (icon-only sweep t1308): a trigger at/below the fold (long list rows, intzone manage) put its resting bubble h+6 above itself — still outside the viewport, so lens A11Y-011 fired on every clipped row.
- position() now computes the CSS side spot, and when it falls outside [8, vh-8-h] clamps the bubble in via inline `top` and drops the side classes (their insets would fight it); scroll/resize repositions as before. X axis unchanged.
- Tests: below-the-fold clamp asserts inline top = clamp + classes detached; fully-visible trigger asserts CSS placement kept; the side=bottom test now mocks real geometry (it leaned on happy-dom's zero rect, which the clamp catches). 582 pass.

### t1335 — sweep: v0.5.2 fix confirmed as the port of pilot aade66a6; one stale consumer copy fixed
- Task asked to port the pilot fix (aade66a6: apply `left-1/2 -translate-x-1/2` only while `left == null`) — already shipped here as v0.5.2 (t1322, e2e5d0c) with the unit test asserting the centring classes are gone; mirror 4630011 identical. Closed as duplicate for the layer itself.
- Consumer sweep (`grep "Rule t1308" ~/projects`): drill/ui extends #v0.5.2 (f9f5710) ✓ · pilot has its own fixed copy (aade66a6) ✓ · kit-ref on v0.4.0 predates Tooltip ✓ · agent-monitor had copied the mirror 18 min before the t1322 fix landed (t1324, v0.5.1 shape) — re-copied, tested, built, restarted via Pilot, live-verified (bundle has the conditional translate; health ok) · crg uses element-plus, not ours.
- Lens A11Y-011 fixture (right-edge only) gained the left-edge pair — the shape this bug actually produces (lens 110578b).

### t1322 — Tooltip: clamped bubble no longer shifted left by half its width (v0.5.2)
- Bug from v0.5.1: once `position()` set an inline `left`, the bubble kept `left-1/2 -translate-x-1/2`, so every measured bubble sat w/2 left of where the clamp put it (drill /coverage first-column dots: bubble at x=-18, trigger at x=201). Found by lens A11Y-011 on drill after adopting Tooltip.
- Fix: the CSS centring classes apply only until `left` is measured. Why tests missed it: the unit test asserted `style.left` only; it now also asserts the centring classes are gone (fails on v0.5.1, passes now). `npm run gate` green (580 unit + 4 e2e, templates in sync).
- Sweep (`grep translate app/components`): UiHint is the only other computed-offset bubble and was already right — its bubble has no translate, and its arrow's `-translate-x-1/2` is intended (that `left` is the arrow centre). Nothing else combines an inline offset with a translate.

### t1308b — Tooltip: viewport clamp + flip + hide while its own menu is open (v0.5.1)
- Follow-up from t1307 (jot at 390px): a centred bubble on a right-edge trigger ran past the viewport edge and stayed visible over its own open dropdown.
- Tooltip now positions on mount (not only on hover, so the resting box a lens audit measures is the clamped one): clamps 8px inside the viewport, flips below the trigger when there is no room above, repositions on resize/scroll (capture), and force-hides (`!opacity-0`) while the trigger carries `aria-expanded="true"` (MutationObserver — menu toggles don't fire events near the tooltip).
- 2 new unit tests (clamped left at 390px + flip; aria-expanded show/hide round-trip), full `npm test` green. Companion lens rule A11Y-011 (tooltip box inside viewport), standard 1.3.0.

### t1308 — Tooltip + IconButton: icon-only controls get a hover/focus tooltip + aria-label
- User rule (2026-11-19): every icon-only button/link must show a tooltip on hover AND keyboard focus with the action name, matching aria-label — native `title=` alone is not enough ("ระบบเราเยอะ จำไม่หมด").
- New `Tooltip.vue` (primitive wrapper: `label` + `side`, shows via group-hover/group-focus-within) and `IconButton.vue` (`label` REQUIRED → aria-label + title + tooltip; ghost/danger × sm/md/lg; `to`/`href` like Btn) in `app/components/`, mirrored to `~/.dev-mem/templates/components/` (sync-templates only verifies existing files — new ones copied once, now 26).
- Version 0.4.0 → 0.5.0 (KIT_VERSION bumped with it), README component list + icon-only rule note. 4 new unit tests (tooltip render/side, label wiring, variants/link form); full `npm test` green (578 unit + 4 e2e + templates check).
- Detection lives in lens ui-audit rule A11Y-010 (separate commit in lens); per-app fixes tracked as their own Pilot tasks.

### t1135 — kit: flaky generated request-log test (marker colliding with the hex trace id)
- Root cause: `tests/app.spec.ts` asserts the request log does not contain the query-string marker `abc`, but the same log line carries the random hex trace id (`randomBytes(16).toString('hex')`) — an id containing `abc` trips the assertion. Measured 0.743% of ids (1M samples); reproduced deterministically by continuing a trusted traceparent with id `abcd`×8 through the real app (`/tmp/t1135-proof.mts`): log line contains `abc` → old assertion fails, marker absent → new one passes.
- Fix: marker is now `zz-secret-zz` (contains `z`, not a hex digit — collision probability exactly 0) in `kit/modules/api/files/tests/app.spec.ts`, `kit/kinds/api/files-plain/tests/app.spec.ts`, `kit/tests/runtime-trace.spec.ts:96`.
- Sweep of the same pattern repo-wide: `kit/tests/runtime-api.spec.ts:242` uses `?secret=abc` but has no not-contains assertion (no flake possible — left as is); `kit/modules/api/files-sample/tests/items.spec.ts:129` `limit=abc` is intentional invalid input for a validation test (no collision). No other `not.toContain` on a short hex-colliding marker.
- `tests/app.spec.ts` is app-owned → `kit/UPGRADING.md` gained a `0.4.0 -> next` step (take the file over with `scaffold update --show`, or hand-edit the two lines). Applied to kit-ref (api/tests/app.spec.ts taken over; only the 2 marker lines differ).

## 2026-11-16

### v0.4.0 + t1123 — dev-kit fix4: second-review findings + upgrade-path gaps (epic t1092)
- CI: spawn-heavy kit specs have explicit timeouts (v0.3.0 release run was red on a 5 s default)
- db: a QUERY_TIMEOUT inside a transaction runs the unit once and reaches the caller (the failed ROLLBACK on the destroyed connection no longer replaces it / triggers replays); `addLiveUnique` / `dropLiveUnique` for an existing table, portable SQLite/MySQL
- jobs: lock race tests pin the confirm step (stale lock at generation >= 1, churn round; mutation-proven); grace period on the injected clock; superseded/own lock files removed only while they hold the judged record
- api: `CommitOutcomeUnknownError` -> 503 `COMMIT_OUTCOME_UNKNOWN` (new code in the Error schema)
- auth: one identity per request on both hops (repeated header / comma in user name, uid, email = 401); bridge refuses reserved header names; a service-token role the app dropped is ignored
- generator: `update` never downgrades (`kit_older`); `update --show <path>`; duplicate route params refused; `add resource --og` is opt-in
- gate:ci scans history + (locally) uncommitted changes; kit gate probes port blocks before use
- UPGRADING: 0.2.0 -> 0.3.0 complete without a fresh scaffold; new 0.3.0 -> next section
- Tests: gate 574 unit + 4 e2e; gate:kit 21/21; CI green on 9247f60
- Release v0.4.0 (tag): contract changes for wrappers — `add resource --og`, `update --show <path>`, exit 4 `kit_older`, exit 2 `duplicate_param`/`og_unavailable`, error code `COMMIT_OUTCOME_UNKNOWN`; by-hand steps in `kit/UPGRADING.md` "0.3.0 -> 0.4.0"
- Second review (t1116): 0 Critical/High, 8 Medium, 21 Low — kit part fixed here; ai-cli part t1124, pilot/pulse part t1125

### v0.3.0 — kit after review + first real use (epic t1092)
- Tag v0.3.0 = fix round 1 (t1106) + fix round 2 (t1112) · `kit/UPGRADING.md` section `0.2.0 -> 0.3.0` lists the by-hand steps; `scaffold update` prints them

### t1112 — fix round 2: findings from the reference app kit-ref (t1096)
- Auth behind a forward-auth proxy (#1, 6d515c8): identity header names configurable (`AUTH_HEADER_PRESET`, incl. the Remote-* preset); the fullstack UI's `/api` proxy carries the bridge — forwards identity + proxy secret only for the trusted proxy peer, strips them otherwise (spoofing with the real secret from another peer = 401 on the built app)
- `.scaffold.json` hashes are `sha256:<hex>` so a fresh scaffold passes gitleaks (#2); kit gate commits every combo through gitleaks
- Generators (#3 #4): list page retry fixed; `add resource` → `<name>/index.vue` + `[id].vue` with create/edit/soft-delete forms and per-field 400 details; `add page` takes nested/dynamic paths
- New flags: `--no-sample` (#13), `--lang th|en` (#15, default th; layer labels follow `nuxtBase.lang`) · role-less service tokens (#5) · og + auth reads records with a service token (#6) · `/version` reports commit + builtAt in images (#11) · fullstack container API publishes no host port, `services[].internal` (#14) · e2e ports derive from the project's ports (#17) · scanner findings in locked files fixed, `npm audit` moderate = 0 in a fresh scaffold (#12) · title derived, one brief at `.memory/docs/brief/brief.md` (#10) · `# kit:generated KEY` line in docker/env.example for secrets created on the host
- `check` reports `state: clean | drift | kit-unreleased` with the kit commit (#7 #18); unreleased kit work is not project drift
- Tests: gate 549 unit (5 MySQL-only skipped) + 4 e2e · `gate:kit` 21 combos

### t1106 — review fix round 1 (review t1097: High 3, Medium 14, Low 19; epic t1092)
- H1 (29f0f55): a COMMIT whose acknowledgement is lost is never replayed — error `COMMIT_OUTCOME_UNKNOWN` (before: write + audit applied twice) · H2 (a1d9ff0): SQLite pre-migrate backup = `VACUUM INTO` + `integrity_check`, a failed backup refuses the migration (exit 3) · H3 (8c94d06, a253a0f): job lock by atomic `link()` per generation — 12-process race test, 1 holder every round
- M1/M2/M14 (fae1a0a): `--context`, title, description validated (hostile values refused; stored answers of existing projects only warn); no `container_name` in compose templates (two stages on one host); generated README + `next[]` say the repo must stay private · M3 (523f12d): CI runs gitleaks for real, `npm ci`, actions pinned by SHA · M4/M13 (0e28974): rate limit per client only through the trusted proxy (fullstack default off); auth fail-closed on every path, declaration must be the first handler · M5 (f8d3022): og URLs only from `NUXT_PUBLIC_SITE_URL` · M6/M7 (21324e0): MySQL timeout kills the server-side query; SQLite lock waits no longer block the event loop · M8 (42b0c7e): live-unique via generated column + UNIQUE index, duplicate → 409
- L1–L16 all fixed (client `traceparent` trusted only via the proxy or `TRUST_TRACEPARENT=1`; log fields cannot override standard ones; symlink-safe update; UI security headers; reserved words refused by generators; public guard also scans `.memory/` + README)
- Tests: gate 462 unit (5 MySQL-only skipped) + 4 e2e · `gate:kit` 18/18 twice in a row · GitHub Actions green
- Upgrade notes for v0.2.0 projects (app-owned files are not rewritten by `update`): mount auth on `*`; set `NUXT_PUBLIC_SITE_URL`; port the items live-unique pattern by hand; drop `container_name` from compose; job locks are now `<name>.lock.<n>`

### v0.2.0 — first kit release (epic t1092)
- Tag v0.2.0 = layer + kit (package.json and `kit/runtime/api/kit-version.ts` bumped together) · layer change: `useAuth` also reads the API envelope of `GET /api/v1/me`

### t1095 — dev-kit E: auth, trace, og, security, jobs, notify + playbooks (epic t1092)
- `auth`: Authentik forward-auth headers believed only with the proxy secret and/or trusted source (nothing set = never), users upserted, roles from groups, `publicRoute()` / `requireAuth()` / `requireRole()` with undeclared routes listed and refused, service tokens (hash, expiry, revoke, lastUsedAt, CLI), dev mode refuses production · `trace`: OpenTelemetry server span from a hono middleware, OTLP endpoint from env, same id in `x-trace-id` and the JSON log · `og`: one Nitro `render:html` plugin for every target · `security`: secure headers, CORS allowlist, rate limit, body limit · `jobs`: skeleton + lock + exit codes, scheduler entry as a generated doc · `notify`: 65-line client
- Playbooks `playbook-add-{resource,page,job}.md` land in the project's `.memory/docs/guides/`; `scaffold add resource|page|job` patch app files at `kit:anchor` comments (`patched[]`, exit 2 `anchor_missing`); templates use `@kit:if` blocks
- Kit fixes: `scaffold check` reads the layer tag from nuxt.config · generated gates = typecheck → oxlint → test · nuxt-base has its own CI workflow from the `ci-github` template (GitHub Actions run green) · gate:kit builds/removes docker images one at a time (flake)
- Tests: gate = 373 unit (4 MySQL-only skipped) + 4 e2e · `gate:kit` 18 combos incl. fullstack with every module + all three generators, api+container, nuxt-app+og+auth on wrangler's Pages runtime
- Limits: outgoing calls untraced; rate limit per peer and per process

### t1094 — dev-kit D: api + db + testkit modules (epic t1092)
- `api`: locked runtime `kit/runtime/api` → hono + zod-openapi `createApi`, `/api/v1`, error `{ error: { code, message, details, traceId } }` (fixed code set, 500 never leaks), `x-trace-id` + JSON request log, pagination (`limit` ≤ 200, `offset`, `sort`, `ids=`; out of range = 400, never clamped), `/health/live`, `/health/ready` (503 + checks), `/version`, `/openapi.json` + committed contract test, example `items` resource · typed client (openapi-typescript + openapi-fetch) lives in the UI as `useApi()`
- `db`: Kysely — one migration set for SQLite (`node:sqlite` adapter, no native build) and MySQL (mysql2); base tables users / audit / service_tokens + id/createdAt/updatedAt/deletedAt; ISO-8601 varchar timestamps, JSON as text, app-generated UUIDs; pool timeouts, bounded retry on transient errors (reads replayed after a lost connection, writes never); `db:migrate` up/down/status, `db:seed`, `db:check` (used by `/health/ready` and the container preset — fails closed; `DB_MIGRATE_ON_DEPLOY=1` migrates with a backup first); `new --json` gains `backup[]`
- `testkit`: deterministic factories (fixed seed + clock), temp DB per test file, app test client, playwright helpers · `api` and `db` require each other
- Generator: `when.with/without/db` conditions, `mysqlHost` context; locked runtime moved `src/kit/*.ts` → `src/kit/<area>/` (projects from 0.1.3-era scaffolds show drift until `scaffold update`)
- Tests: gate = 201 unit (4 MySQL-only skipped with a loud notice) + 4 e2e · `gate:kit` 15/15 (adds api+db on SQLite, MySQL 8.4 throwaway container, container, fullstack) · real MySQL: migrate up→down→up, KILL-connection recovery, lock-wait retry, backup refusal
- Open: not run on the central dev MySQL (needs a user with grants on `test_%`) · check-before-replace needs a pre-up `db-check` hook in the private deploy-docker.sh · bump `kit/runtime/api/kit-version.ts` with package.json

### t1093 — dev-kit A: kit core in `kit/` (epic t1092)
- `kit/bin/scaffold.mjs` + `kit/lib` — zero-dependency Node generator: `new | add | check | update | list`, `--json`, exit codes 0/1 drift/2 usage/3 dir not empty/4 unknown or planned/70 internal · pure (writes only under `--dir`; infra values arrive via `--context`, resolved by the `ai scaffold` wrapper in ai-cli, t1087)
- Kinds `nuxt-app` (extends the layer by tag), `api` (hono, zod env schema that fails fast, `/health/live`, JSON log, graceful shutdown), `fullstack` (`api/` + `ui/`, root gate runs both) · modules `base`, `ci-github` + 9 planned stubs (api, db, auth, trace, og, testkit, security, jobs, notify → t1094/t1095) · deploy presets cf-pages / container / pm2 · `gate:ci` = gate + gitleaks + npm audit
- Locked files: byte-copied from `kit/runtime/**`, sha256 in the project's `.scaffold.json`; `check` reports an edited/missing locked file or an old layer tag, `update` restores them (never touches app files or package.json)
- Public-repo ruling: `deploy-docker.sh` and the docker-node template are NOT shipped (internal hosts) — kit has its own locked Dockerfiles; the wrapper copies deploy-docker.sh · guard test fails on private IPs / `.int.` hosts / token shapes under `kit/`
- Tests: 94 kit unit specs in the vitest suite (gate: 105 unit + 4 e2e) · `npm run gate:kit` scaffolds 10 combos into temp dirs → install → gate → build → boot/health → tamper/check/update, builds and runs the container images (75 s) · `ai-verify:` = `npm run gate && npm run gate:kit`
- Notes: kit version = package.json version = layer tag (bump both together) · generated gates have no lint step yet · api uses typescript 7, the ui keeps the layer's 5.9 range · container combos in gate:kit build against the last released tag, not HEAD

## 2026-11-15

### t1086 — proof: drill/ui migrated to the layer (deployed)
- drill `ui/` now `extends github:like12like12s/nuxt-base#v0.1.3`; 11 copied components + main.css + own Tailwind plugin removed (drill 1a17df8), deployed tag `20261115-132406-1a17df8` on the container host, healthy
- Parity with `scripts/parity-shots.mjs` (10 routes, before vs after on the same live API, repeated on live): all 200, no new JS errors, pixel diff 0–3.3% on 8 routes, `/scenarios` 8.6% (+1 px/row × 365), error page replaced by the layer's. Every delta = the app's copies being behind the template (Toggle 20→24 px, Input 38→36 px, muted text zinc-500/600→400, focus ring, Modal Esc) — i.e. the drift the layer removes
- Evidence `~/archive/research/t1086-nuxt-base/` · jot note linked from the task report
- Follow-ups: t1087 (`ai scaffold`), t1088 (drift job), t1089 (remaining apps), t1090 (deploy-docker .env preflight)

### t1086 — v0.1.3: default favicon, vue-router 5 devDep
- `public/favicon.svg` default (the layer's head links `/favicon.svg`; apps without one — e.g. drill — would 404) · app's own `public/favicon.svg` overrides it · e2e +1
- devDep `vue-router` ^4.6 → ^5.5.1 to match what Nuxt 4.6.4 resolves (removed the duplicate + the `vue-router/volar/sfc-route-blocks` warning in typecheck)

### t1086 — v0.1.2: Card header-right slot + parity-shots tool
- `Card.vue`: `#header-right` slot ported back from drill's local copy (markup unchanged when the slot is absent) — mirror synced to `~/.dev-mem/templates/components`
- `scripts/parity-shots.mjs`: `shoot` (full-page screenshots per route, JS errors, optional API `--rewrite`) + `diff` (pixelmatch % per page) — used for the drill/ui migration proof; devDeps pixelmatch + pngjs
- Repo made **public** (user decision 2026-11-15) — no `GIGET_AUTH` needed in Docker/CF builds; never commit internal hosts/credentials here

### t1086 — v0.1.0: layer created (dev-velocity pilot step 1)
- New repo: Nuxt 4.6 layer with Tailwind 4 vite plugin, `base.css` (`@theme` tokens zinc dark, class-driven `dark:`, scrollbar/focus/reduced-motion), head defaults, `runtimeConfig.public.apiBase`
- Components: 24 moved from `~/.dev-mem/templates/components` (that dir is now a mirror; `scripts/sync-templates.sh --check` in `npm test`) + LoadingState / EmptyState / ErrorState / AsyncState (loading → error → empty → content, no empty flash while pending)
- Composables: `useSiteHead` (title + OG/Twitter from app.config), `useToast` (reactive), `useAuth` hook point (off by default; Nitro `GET /api/_me` reads X-Authentik-* headers) + `auth.client` plugin · `app/error.vue`
- Fixture `playground/` extends `..` · tests: vitest nuxt env (11) · playwright on the built playground (3: render/tokens/toast/async/head, 404 page, /api/_me) · typecheck 0 errors
- Gotchas found: `app.config.ts` must live in `app/` (root one is ignored in Nuxt 4 → `useAppConfig().nuxtBase` undefined) · playwright `testIdAttribute` set to `data-test` · composables return `reactive()` so `toast.message` / `auth.user` unwrap in templates

### t1086 — v0.1.1: peer deps instead of install:true
- Measured on a scratch consumer: `extends: 'github:…#v0.1.0'` with the 3 peers installed in the app → build 6 s, layer fetched to `node_modules/.c12/github_like12like12s_nuxt_*`, Tailwind compiled the layer's classes (`@source` works from node_modules) · `{ install: true }` also worked but ran `npm install` of the layer's dev deps (~600 pkgs)
- `package.json`: deps → `peerDependencies` (@tailwindcss/vite, tailwindcss, lucide-vue-next) · README/usage updated
- ui-kit now serves its registry Vue column from this repo (submodule `vendor/nuxt-base`) — see ui-kit changelog
