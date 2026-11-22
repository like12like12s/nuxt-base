// DO NOT EDIT — locked file from the nuxt-base kit (runtime/testing/dependency-cruiser.config.cjs). Its hash is recorded in
// .scaffold.json; `scaffold check` reports local edits and `scaffold update` overwrites them.
//
// The arch stage of `gate` (t1450): dependency-cruiser with a known-violations baseline, so existing debt passes and only
// NEW violations turn the gate red (nothing is refactored backwards). Four rules, each carrying its remediation in
// `comment` — that text is what the gate prints when the rule fires:
//   pure-zone-io /      shared/utils and <name>.rules.ts are the pure-logic zones (plain calculation / parsing /
//   pure-zone-framework validation): no fs or process spawning, no frameworks, no db clients. zod is allowed.
//   client-not-server   files under app/ must not import server code (import type IS allowed — see the quirk below).
//   no-circular         import cycles.
//
// Cruised from the package root (targets come from the gate script, usually `.`); generated trees and node_modules are
// excluded below. Aliases (~, #app, #imports) resolve through the package tsconfig; Nuxt AUTO-imports create no import
// statement, so they are invisible here — these rules police explicit imports only.
//
// Quirks verified against dependency-cruiser 18 (see kit/tests/runtime-arch.spec.ts):
//   - with the tsc parser (typescript 5.x, the ui kind) `import type` is erased in BOTH .ts and .vue files — the
//     client-not-server exemption works; a VALUE import from server/ still trips the rule.
//   - typescript 7.0 (the api kind) has no transpiler API dependency-cruiser can use; the probe below switches that
//     case to swc. Without it the api kind's .ts files silently drop out of the graph entirely.
//   - Nuxt's generated .nuxt/tsconfig.json maps `~` -> ../app WITHOUT baseUrl, so depcruise leaves `~` specifiers
//     UNRESOLVED. That is a false-negative-only limitation, and the rules are anchored to survive it: a `~/server/x`
//     import still trips client-not-server through the raw specifier (it contains /server/), zone rules match the
//     file's own path, and bare specifiers (node:fs, vue) resolve as-is. Only an alias-only import CYCLE is
//     invisible. `#app` / `#imports` are unresolved for the same reason.
//
// Baseline (app-owned, commit it): `depcruise . --config tests/kit/dependency-cruiser.config.cjs --ignore-known
// tests/kit/depcruise-baseline.json` fails only on violations not in the baseline; refresh with
// `--baseline --baseline-mode shrink-only` after fixing some (stale entries are reported on every run).

/** The pure-logic zones: UI side shared/utils, API side <name>.rules.ts next to the resource. */
const PURE_ZONE = '(^|/)(shared|src/shared)/utils/[^/]+\\.[cm]?[jt]s$|\\.rules\\.ts$'
/** Core modules that do I/O or spawn — a pure-logic zone must not reach any of them. */
const IO_CORE = '^(node:)?(fs|fs/promises|child_process|worker_threads|net|http|https|tls|dgram|cluster|repl|v8|vm|os)(/|$)'
/** Frameworks and db clients — UI frameworks, servers, ORM/db drivers (validation libraries like zod are fine). */
const FRAMEWORK_OR_DB =
  '^(vue|@vue/|nuxt|@nuxt/|hono|@hono/|h3|nitro|nitropack|kysely|drizzle-orm|better-sqlite3|mysql2|pg|postgres|prisma|@prisma/|knex|typeorm|mongoose|redis|ioredis|sqlite3)(/|$)'

// dependency-cruiser needs a transpiler with an API for .ts: typescript <7 or >=7.1, else swc. The ui kind ships
// typescript 5 (tsc; .vue then goes through @vue/compiler-sfc); the api kind ships typescript 7.0 — no transpiler
// API — so it falls through to swc (@swc/core is an api-kind devDependency; swc cannot read .vue, but the api kind
// has none). Without this probe the api kind's .ts files silently drop out of the graph.
const parser = (() => {
  try {
    const [maj, min] = require('typescript/package.json').version.split('.').map(Number)
    if ((maj >= 2 && maj < 7) || (maj === 7 && min >= 1) || maj >= 8) return 'tsc'
  } catch {
    /* no typescript at all — swc is the only chance */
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
        'this file a pure function. See the kit README, "pure-logic zones".',
      from: { path: PURE_ZONE },
      to: { dependencyTypes: ['core', 'unknown'], path: IO_CORE },
    },
    {
      name: 'pure-zone-framework',
      severity: 'error',
      comment:
        'pure-logic zone: shared/utils and *.rules.ts hold plain calculation/parsing/validation — no UI frameworks, no ' +
        'servers, no db clients (zod is fine). Move the framework or db call to the caller and keep this file a pure ' +
        'function. See the kit README, "pure-logic zones".',
      from: { path: PURE_ZONE },
      // 'unknown' covers a specifier that resolves to nothing (not installed / bad alias) — if it looks like fs or a
      // framework it is flagged, so a missing dependency cannot hide a zone violation.
      to: { dependencyTypes: ['npm', 'unknown'], path: FRAMEWORK_OR_DB },
    },
    {
      name: 'client-not-server',
      severity: 'error',
      comment:
        'the browser must not import server code (`import type` is exempt). If a page/component needs a type, take it ' +
        'from the generated schema (app/api/schema.d.ts) or a shared/utils module — not from server/.',
      from: { path: '(^|/)app/' },
      to: { path: '(^|/)server/', dependencyTypesNot: ['type-only'] },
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
    // node_modules is never descended into; the deploy presets' stable-path symlinks (container:
    // `api -> .` / `web -> .` at the package root) are self-referential — exclude alone cannot
    // stop them, the directory walk itself must not follow (ELOOP). Real source never sits in a
    // root-level api/ or web/ of a single-part package (the api kind uses src/, the ui kind app/;
    // fullstack gates run per part, so its real api/ dir is never cruised from the root). A
    // future preset symlinking another root name must extend this list.
    doNotFollow: { path: 'node_modules|^(api|web)$' },
    exclude: { path: '(^|/)(\\.git|\\.nuxt|\\.output|\\.data|dist|coverage|test-results|playwright-report|node_modules)(/|$)' },
    tsConfig: { fileName: 'tsconfig.json' },
    enhancedResolveOptions: { extensions: ['.ts', '.tsx', '.mts', '.cts', '.vue', '.mjs', '.js', '.cjs', '.json'] },
  },
}
