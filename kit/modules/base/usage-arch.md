## Architecture guards — size-check + dependency-cruiser (both stages run inside `gate`)

- `node tests/kit/size-check.mjs` — a NEW source file (.ts/.tsx/.vue/.js/.mjs/.cjs under src, app, server, shared,
  lib) over 500 lines fails the gate; a file already over the limit when the baseline was taken may exist, but growing
  it prints a warning. Tests (`tests/`, `*.spec.*`, `*.test.*`) and `*.d.ts` are not counted. `node
  tests/kit/size-check.mjs --write-baseline` re-records current sizes — run it when you adopt, or after shrinking
  files so the baseline tightens. Passing directories replaces the default roots.
- `depcruise . --config tests/kit/dependency-cruiser.config.cjs --ignore-known tests/kit/depcruise-baseline.json
  --output-type err-long` — import rules, each printing its own remediation when it fires:
  - **pure-logic zones**: UI side `shared/utils/**`, API side `<name>.rules.ts` next to the resource — plain
    calculation/parsing/validation only. No fs/child_process/network modules, no frameworks or db clients (vue, nuxt,
    h3, hono, kysely… — installed or not), no import of local server code or a `*.repo.ts`. zod is allowed. Put the
    I/O or framework call in the caller (component, composable, route handler, repo) and pass plain values in.
  - **client ≠ server**: files under `app/` never import from `server/` (`import type` is exempt — take UI types from
    the generated schema `app/api/schema.d.ts` or a shared/utils module).
  - **no import cycles**.
- The baseline (`tests/kit/depcruise-baseline.json`) is a committed list of known violations: existing debt passes, only
  NEW violations turn the gate red, and fixed ones are reported stale. Record or shrink it with the file name the gate
  reads: `depcruise . --config tests/kit/dependency-cruiser.config.cjs --baseline tests/kit/depcruise-baseline.json`
  (add `--baseline-mode shrink-only` after fixing some, so nothing new is grandfathered by accident).
- Nuxt auto-imports (composables, utils) create no import statement, so dependency-cruiser cannot see them — these
  rules police explicit imports only.
