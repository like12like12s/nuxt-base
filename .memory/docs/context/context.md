---
name: nuxt-base-context
description: Current state of nuxt-base — the Nuxt 4 base layer + the dev-kit (project generator) for internal apps
---
# nuxt-base — Context

## Current State

- Two things in one repo (`like12like12s/nuxt-base`, path `~/projects/nuxt-base`, **public** — keep internal hosts/credentials out), one version = package.json = git tag (now **v0.5.5**):
  - Nuxt 4 **layer**: `extends: ['github:like12like12s/nuxt-base#vX.Y.Z']` + peer deps in the app — Tailwind 4 preset + zinc-dark tokens, 26 core Vue components (incl. Tooltip + icon-only IconButton, rule t1308) + Loading/Empty/Error/AsyncState, `useSiteHead`/`useToast`/`useAuth`, `error.vue`
  - **dev-kit** in `kit/` (epic t1092): zero-dep generator `kit/bin/scaffold.mjs` (`new | add | check | update | list`, `--json`) — kinds nuxt-app / api / fullstack; modules base, ci-github, api, db, auth, trace, og, testkit, security, jobs, notify; deploy presets cf-pages / container / pm2
- Kit model: app-owned files are generated once; locked runtime files are copied from `kit/runtime/**` to the app's `src/kit/<area>/` with hashes in `.scaffold.json`; `check` = clean | drift | kit-unreleased; `update` re-copies locked files and prints the by-hand steps from `kit/UPGRADING.md`
- Stack the kit generates: hono + zod-openapi (`/api/v1`, error shape with traceId, openapi.json contract test, typed client), Kysely (one migration set for SQLite and MySQL), forward-auth headers behind a trusted proxy + service tokens, OTel trace, generated gate = typecheck → oxlint → test
- Normal entry point is `ai scaffold` (ai-cli) — it reads the kit from the newest release tag on origin (cache), adds infra context and registers the project; never from this working tree
- Test tiers (GATE.md, t1444): `gate` (tiers-check + arch guards + typecheck + lint + vitest + templates mirror — no build, no e2e) · `test:smoke` (build + 4 `@smoke` layer tests) = T1 · `gate:full` = gate + all e2e · `gate:kit` (every combo: install, gate, build, docker, MySQL — again after a release once the tag is on GitHub) · `tests/tiers.json` (exclusive, fullOn `kit/**` → ai-verify T2 runs gate:full + gate:kit) · every playwright run + the kit gate hold a heavy-run queue slot (globalSetup helper / self-wrap; exit 75 = not run) · CI = gate:ci + test:smoke
- Arch guards (t1450), in every kit part's `gate` + the repo's own: size-check (new source file > 500 lines = block, baselined growth = warn) + dependency-cruiser 18 with a known-violations baseline (repo clean: 0 entries) policing the pure-logic zones (`shared/utils/**`, `<name>.rules.ts`: no fs/frameworks/db clients/local server or repo; zod ok), client-not-server (`app/` → `server/`), no cycles — remediation text in every error. gate-proof (git-hooks) proves it weekly with one arch probe per cruising package. Locked from the base module (`tests/kit/size-check.mjs`, `tests/kit/dependency-cruiser.config.cjs`); api kind adds `@swc/core` (typescript 7.0 has no transpiler API depcruise can use — the config throws without it, else its .ts files would drop out of the graph); baselines app-owned; existing kit apps adopt by hand (UPGRADING 0.4.0 -> next) — dry run on kit-ref + card-shop-poc: 0 findings
- No running service of its own. Jobs in pulse: `kit-drift-weekly` (Mon), `kit-gate-weekly` (Thu)
- Consumers: **dock** (layer only, v0.5.5) · **kit-ref** (reference fullstack app, built only from the kit) · **drill/ui** (layer only) · **ui-kit** (submodule) · `~/.dev-mem/templates/components` (cmp mirror, `scripts/sync-templates.sh [--check]`)
- Fixture app `playground/` (port 3517 dev, 3518 e2e) · `scripts/parity-shots.mjs shoot|diff` (migration proof)
- Not built: `uploads` module · Layer migration (t1089): drill + dock done (dock 2026-11-27, parity evidence ~/archive/research/t1089-dock); remaining Nuxt 3 apps = t1691-t1704 (one each), Nuxt 4 non-layer apps = t1705 · skipped pending retire decisions: imgen t874, paged t877, td t879
- How-to in [usage](../guides/usage.md) + `kit/README.md` · history in [changelog](../changelog/changelog.md)
