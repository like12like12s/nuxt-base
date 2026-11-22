// DO NOT EDIT — locked file from the nuxt-base kit (runtime/testing/dependency-cruiser.config.cjs). Its hash is recorded in
// .scaffold.json; `scaffold check` reports local edits and `scaffold update` overwrites them.
//
// The arch stage of `gate` (t1450): dependency-cruiser with a known-violations baseline, so existing debt passes and only
// NEW violations turn the gate red (nothing is refactored backwards). Each rule carries its remediation in `comment` —
// that text is what the gate prints when the rule fires:
//   pure-zone-io        shared/utils/** and <name>.rules.ts are the pure-logic zones (plain calculation / parsing /
//   pure-zone-framework validation): no fs, process spawning or network modules, no frameworks, no db clients, and no
//   pure-zone-local     local server code or repositories. zod is allowed.
//   client-not-server   files under app/ must not import server/ (`import type` IS allowed — see the quirks below).
//   no-circular         import cycles.
//
// Cruised from the package root (the gate runs `depcruise .`); generated trees are excluded below and node_modules is
// never descended into. Paths in the rules are relative to the package root (in a fullstack repo each part runs its
// own gate, so ui/server/… is `server/…` here). Nuxt AUTO-imports create no import statement, so they are invisible
// to these rules — they police explicit imports only.
//
// Quirks verified against dependency-cruiser 18 (see kit/tests/runtime-arch.spec.ts):
//   - with the tsc parser (typescript 5.x, the ui kind) `import type` is erased in BOTH .ts and .vue files — the
//     client-not-server exemption works; a VALUE import from server/ still trips the rule.
//   - typescript 7.0 (the api kind) has no transpiler API dependency-cruiser can use; the probe below switches that
//     case to swc and refuses to run when @swc/core is missing (depcruise itself would only warn and pass on a graph
//     with every .ts file dropped).
//   - an installed package resolves to node_modules/<name>/… (matched as such below); one that is not installed stays
//     the bare specifier (also matched).
//   - Nuxt's generated .nuxt/tsconfig.json maps `~` / `~~` WITHOUT baseUrl, so depcruise leaves those specifiers
//     UNRESOLVED. The rules are anchored to survive that: `~~/server/x` (and `#server`) are matched as raw
//     specifiers, zone rules match the importing file's own path, and bare specifiers (node:fs, vue) resolve as-is.
//     Only an alias-only import CYCLE stays invisible.
//
// Baseline (app-owned, commit it): the gate's `--ignore-known tests/kit/depcruise-baseline.json` fails only on
// violations not in it. Adopt / refresh with `depcruise . --config tests/kit/dependency-cruiser.config.cjs --baseline
// tests/kit/depcruise-baseline.json` (add `--baseline-mode shrink-only` after fixing some, so nothing new sneaks in);
// stale entries are reported on every run.

/** The pure-logic zones: UI side shared/utils (any depth), API side <name>.rules.ts next to the resource. */
const PURE_ZONE = '(^|/)(shared|src/shared)/utils/.+\\.[cm]?[jt]s$|\\.rules\\.ts$'
/** Core modules that do I/O or spawn — a pure-logic zone must not reach any of them. */
const IO_CORE = '^(node:)?(fs|fs/promises|child_process|worker_threads|net|http|https|tls|dgram|cluster|repl|v8|vm|os)(/|$)'
/** Frameworks and db clients (validation libraries like zod are fine). */
const FRAMEWORKS =
  'vue|@vue/[^/]+|nuxt|@nuxt/[^/]+|nuxi|hono|@hono/[^/]+|h3|nitro|nitropack|kysely|drizzle-orm|better-sqlite3|mysql2|pg|postgres|prisma|@prisma/[^/]+|knex|typeorm|mongoose|redis|ioredis|sqlite3'
// No dependencyTypes filter on purpose: npm / npm-dev / npm-peer / npm-no-pkg (an undeclared hoisted package such as
// h3) / unknown (not installed) must all count.
const FRAMEWORK_OR_DB = `(^|/)node_modules/(${FRAMEWORKS})/|^(${FRAMEWORKS})(/|$)`
/** The server tree of this package, resolved or as a raw Nuxt alias (`~~/server`, `#server`). */
const SERVER = '^(src/)?server/|^~~/server/|^#server(/|$)'
/** Local code a pure zone must not lean on: the server tree and the repositories (they read the DB). */
const LOCAL_IO = `${SERVER}|\\.repo\\.ts$`

// dependency-cruiser needs a transpiler with an API for .ts: typescript <7 or >=7.1, else swc. The ui kind ships
// typescript 5 (tsc; .vue then goes through @vue/compiler-sfc); the api kind ships typescript 7.0 — no transpiler
// API — so it falls through to swc (@swc/core is an api-kind devDependency; swc cannot read .vue, the api kind has
// none). Without a usable transpiler the .ts files silently drop out of the graph, so a missing one is an error.
const parser = (() => {
  try {
    const [maj, min] = require('typescript/package.json').version.split('.').map(Number)
    if ((maj >= 2 && maj < 7) || (maj === 7 && min >= 1) || maj >= 8) return 'tsc'
  } catch {
    /* no typescript at all — swc is the only chance */
  }
  try {
    require.resolve('@swc/core')
  } catch {
    throw new Error(
      'dependency-cruiser.config.cjs: no transpiler for .ts — typescript here is 7.0 (or absent), which has no API ' +
        'dependency-cruiser can use, and @swc/core is not installed. Add the devDependency `@swc/core` (npm i -D @swc/core); ' +
        'without it every .ts file would silently drop out of the import graph and the arch stage would prove nothing.',
    )
  }
  return 'swc'
})()

module.exports = {
  forbidden: [
    {
      name: 'pure-zone-io',
      severity: 'error',
      comment:
        'pure-logic zone: shared/utils and *.rules.ts hold plain calculation/parsing/validation — no fs, no child_process, ' +
        'no worker or network modules. Move the I/O to the caller (component, composable, route handler, repo) and keep ' +
        'this file a pure function. See the kit README, "Architecture guards".',
      from: { path: PURE_ZONE },
      to: { path: IO_CORE },
    },
    {
      name: 'pure-zone-framework',
      severity: 'error',
      comment:
        'pure-logic zone: shared/utils and *.rules.ts hold plain calculation/parsing/validation — no UI frameworks, no ' +
        'servers, no db clients (zod is fine). Move the framework or db call to the caller and keep this file a pure ' +
        'function that takes plain values. See the kit README, "Architecture guards".',
      from: { path: PURE_ZONE },
      to: { path: FRAMEWORK_OR_DB },
    },
    {
      name: 'pure-zone-local',
      severity: 'error',
      comment:
        'pure-logic zone: shared/utils and *.rules.ts must not import server code or a repository (*.repo.ts) — that is ' +
        'I/O one hop away, and shared/ also ships to the browser. Pass the data in as an argument instead, and let the ' +
        'route handler / repo call the pure function.',
      from: { path: PURE_ZONE },
      to: { path: LOCAL_IO },
    },
    {
      name: 'client-not-server',
      severity: 'error',
      comment:
        'the browser must not import server code (`import type` is exempt). If a page/component needs a type, take it ' +
        'from the generated schema (app/api/schema.d.ts) or a shared/utils module; if it needs data, call the API.',
      from: { path: '^app/' },
      to: { path: SERVER, dependencyTypesNot: ['type-only'] },
    },
    {
      name: 'no-circular',
      severity: 'error',
      comment:
        'import cycle. Pick the direction the data flows, keep it, and break the other edge with an interface, a callback, ' +
        'or by moving the shared piece into a lower-level module (e.g. shared/utils or a *.rules.ts file).',
      from: {},
      to: { circular: true },
    },
  ],
  options: {
    parser,
    // node_modules is never descended into (imports into it still show up, resolved). The deploy presets'
    // stable-path symlinks (container: `api -> .` / `web -> .` at the package root) are self-referential — exclude
    // cannot stop them, the directory walk itself must not follow (ELOOP). Real source never sits in a root-level
    // api/ or web/ of a single-part package (the api kind uses src/, the ui kind app/; fullstack gates run per part).
    // A future preset symlinking another root name must extend this list.
    doNotFollow: { path: '(^|/)node_modules/|^(api|web)$' },
    exclude: { path: '(^|/)(\\.git|\\.nuxt|\\.output|\\.data|dist|coverage|test-results|playwright-report)(/|$)' },
    tsConfig: { fileName: 'tsconfig.json' },
    enhancedResolveOptions: { extensions: ['.ts', '.tsx', '.mts', '.cts', '.vue', '.mjs', '.js', '.cjs', '.json'] },
  },
}
