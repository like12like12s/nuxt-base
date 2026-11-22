## API (`{{kit.apiDir}}`)

```bash
cd {{kit.apiDir}}
cp .env.example .env        # PORT is required — the API refuses to boot without it and names the missing key
npm run dev                 # tsx watch on :{{kit.apiPort}}
npm run build && npm start  # dist/index.js
npm run gate                # typecheck + lint (oxlint) + unit tests
npm run gate:full           # gate + build — the full tier (no e2e here; GATE.md tiers)
```

- `src/app.ts` creates the hono app (routes go here) · `src/config.ts` is the env schema · `src/index.ts` boots it.
- Where logic lives: pure calculation / parsing / validation for a resource goes in `src/resources/<name>/<name>.rules.ts`
  — the pure-logic zone (no fs, no frameworks, no db clients; zod is fine — the gate's depcruise stage enforces it).
  A route handler only wires: request → rules/repo → response. Rules that must read the DB stay in the repo.
- `src/kit/**` is locked kit runtime — never edit it; `scaffold check` / `scaffold update` keep it in sync.
- New env key: add it to `src/config.ts` (list it in `SECRETS` if it is one) and to `.env.example`.
- Health: `GET /health/live` · logs: one JSON line per request on stdout.
