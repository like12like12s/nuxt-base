# nuxt-base — Nuxt 4 base layer

One layer every internal Nuxt app extends instead of copying files. Tailwind 4 preset + design tokens, the core UI
components (single source — `~/.dev-mem/templates/components` is a verified mirror, ui-kit's registry reads from here),
loading/empty/error patterns, head/OG defaults, and an auth hook point. Versioned with git tags.

## Use it

```bash
npm i -D nuxt@^4.6 && npm i @tailwindcss/vite@^4.3 tailwindcss@^4.3 lucide-vue-next@^1   # the layer's peer deps
npm i -D https://github.com/like12like12s/nuxt-base/archive/refs/tags/v0.5.15.tar.gz       # the layer itself (>= v0.5.15)
```
```ts
// nuxt.config.ts of the app
import { nuxtBase } from '@like12like12s/nuxt-base/layer.mjs'

export default defineNuxtConfig({
  extends: [nuxtBase(import.meta.url)],
  // app-specific only: devServer port, runtimeConfig, modules, extra css…
})
```
`nuxtBase()` returns the installed dir and stops the config load when package.json pins another tag than the one
installed (bumped without `npm install`) or the layer is not installed. Do **not** use `extends: ['github:…#vX.Y.Z']`
any more: c12 deletes `node_modules/.c12/<layer>` and downloads it again on **every** config load, so a second nuxt
process on the same node_modules (a worktree with symlinked node_modules, parallel gate steps) removes the layer under a
running build — UNRESOLVED_IMPORT (t3770, t3800). The layer's prepare script does not run on install (tarball dep).
Moving an app off `github:`: `node scripts/migrate-consumer.mjs <dir with nuxt.config.ts>` (this checkout) rewrites the
extends + pins the tarball; then `npm install`. npm now enforces the layer's peer ranges — an app on an older
tailwindcss/@tailwindcss/vite gets ERESOLVE: raise them to the layer's (`npm i -D tailwindcss@^4.3.5 @tailwindcss/vite@^4.3.5`).
npm workspace apps: `nuxt` must resolve from where the layer is installed (usually the root `node_modules`) — a lockfile
that keeps `nuxt` nested under the app folder fails `nuxt prepare` with "Cannot find module 'nuxt/kit'"; the layer
declares `nuxt` as a peer from the next release on, until then reinstall without the stale nested entries (t3805).

- The layer already sets `ssr: false`, the Tailwind Vite plugin, `base.css`, head defaults (lang th, dark class, viewport,
  theme-color, favicon). Do **not** add `@nuxtjs/tailwindcss` or a second `tailwindcss()` plugin.
- JS/CSS and other text files of 1 KB or more get `.br` + `.gz` copies at build time and the node server sends those (t5159).
  Files a module writes later in the build (the PWA module's `sw.js`, `workbox-*.js`) have no copies and are sent raw.
  Opt out with `nitro: { compressPublicAssets: false }`; do not change files in `.output/public` after the build, the copies
  would keep the old content.
- The repo is public — builds need no token. Keep internal hosts/credentials out of it.
- Bump = change the tag in package.json + `npm install`.
- Local development of the layer itself: `extends: ['../nuxt-base']` (relative path), then switch back to `nuxtBase()`.

## What you get

- **Tokens** (`app/assets/css/base.css`, `@theme`): `bg-bg bg-surface bg-surface-2 border-line text-fg text-fg-2 text-muted
  text-faint bg-accent text-accent-fg bg-danger text-danger rounded-ui` — zinc dark default (UI standard v1). `dark:` is class-driven
  (`html.dark`). Scrollbar/focus/reduced-motion base styles included. External sites re-skin by overriding the CSS
  variables in their own css (nuxt.config `css`): `:root { --color-bg: …; --color-accent: … }` — the layer's utilities
  read the tokens through `var()`, and an unlayered `:root` beats the layer's `@layer theme`. `text-danger` (error text,
  red-400) has its own variable, `--text-color-danger`; `--color-danger` (red-700) is the fill behind text. A light theme
  must set `--text-color-danger` as well (red-400 on white is 2.89:1). Do **not** use an
  `@theme { … }` block for this: utilities compile only in the layer's `base.css`, so an `@theme` in a css that just
  `@reference`s tailwindcss is dropped silently. A brand-new token name (new utility) needs a layer change, not app css
  (`tests/unit/theme-override.spec.ts`).
- **Components** (auto-imported, no prefix): Avatar Badge Btn Card ConfirmModal Drawer Dropdown DropdownItem Field
  FocusTrap HelpPopover IconButton Input Markdown Modal QuickChat SearchSpotlight Segmented Select Slider StatCard Table Tabs Toast
  Toggle Tooltip UiHint (the former template set) + `LoadingState` `EmptyState` `ErrorState` `AsyncState`.
- **Icon-only controls** (t1308): every icon-only button/link shows a tooltip on hover AND keyboard focus and carries a
  matching `aria-label` — native `title=` alone is not enough. Use `<IconButton label="…">` (label required → aria-label
  + tooltip; no native `title` — it would double-bubble next to the tooltip, and a passed-through `title` is dropped) or
  wrap any trigger in `<Tooltip label="…">`. A `<Dropdown>` custom `#trigger` skips the Tooltip wrapper, so it owns its
  own accessible name: visible text needs nothing, icon-only slot content must pass `label` (no `label` → no `aria-label`
  at all, the visible slot text is the name — WCAG 2.5.3).
- **Dialogs** (t7001): `Modal`, `ConfirmModal` and `Drawer` take the focus when they open (the `[autofocus]` control, else the
  first one), keep Tab inside and give the focus back on close. With several open, Esc and Tab belong to the newest. A
  dialog of your own gets the same from `<FocusTrap v-if="open" @escape="…">` as its box.
- **Browser helpers** (auto-imported, `packages/web-shared`): on-screen keyboard inset, live safe areas, zoom lock,
  composer autosize + Enter rules, drafts that survive a reload, paste-to-attach. Plain Vite apps install the same code as
  a package: [packages/web-shared/README.md](packages/web-shared/README.md).
- **Patterns**: `<AsyncState :pending :error :empty :retry :has-data>` enforces loading → error → empty → content and never
  flashes an empty state while pending. `EmptyState` = title + what to do + CTA slot. `ErrorState` = what failed + real
  message + retry. `app/error.vue` default error page.
- **Composables**: `useSiteHead({ title, description, image })` (title + OG/Twitter from `app.config.nuxtBase.site`;
  call it in `app.vue` — SPA mode needs client-side head). `useToast()` → `toast.show(msg)`, or with a button
  `toast.show(msg, { action: { label: 'Undo', run } })` (8 s, longer while pointed at or focused; `ms` overrides), +
  `<Toast :message="toast.message" :action="toast.action" />` once in `app.vue`, without `v-if` or `:key`: it is the
  live region screen readers listen to, so it must be there before the message.
- **Language of the layer's own words**: `nuxtBase: { lang: 'th' | 'en' }` in `app/app.config.ts` (default `th`) —
  loading, empty, error title, retry, confirm / cancel, the error page and `<html lang>` follow it; override single
  entries with `nuxtBase.labels: { retry: '…' }`; read them yourself with `useLabels()`. One language per app.
- **Auth hook point**: `useAuth()` → `{ user, ready, isAuthenticated, load, login }`. Off by default. Enable in
  `app/app.config.ts`: `nuxtBase: { auth: { enabled: true, loginUrl: '/outpost.goauthentik.io/start?rd={rd}' } }` — the
  layer's Nitro route `GET /api/_me` reads the `X-Authentik-*` headers Caddy forward-auth sets. Other schemes: ship your
  own `app/composables/useAuth.ts` (project files override layer files of the same name).
- **Config defaults**: `runtimeConfig.public.apiBase` ('' = same origin; `NUXT_PUBLIC_API_BASE` in dev), `typescript.strict`.

Override anything by defining the same file/key in the app (Nuxt deep-merges config, app files win).

## Start a new project from the kit

`kit/` is the project generator that ships with the layer (same tag): kinds `nuxt-app` · `api` · `fullstack`, composable
modules, deploy presets (`cf-pages` · `container` · `pm2`), locked kit files tracked in `.scaffold.json`. Contract and
authoring guide: [kit/README.md](kit/README.md).

```bash
node kit/bin/scaffold.mjs list
node kit/bin/scaffold.mjs new my-app --kind nuxt-app --dir ../my-app && cd ../my-app && npm install && npm run gate
```

## Develop the layer

```bash
npm install
npm run dev          # playground on :3517
npm run gate         # tiers-check + arch guards (size-check + dependency-cruiser) + typecheck + lint + vitest (layer + kit unit tests) + templates mirror check — no build, no e2e
npm run test:smoke   # build playground + @smoke e2e — the T1 pair with gate (GATE.md tiers; queue via heavy-run)
npm run gate:full    # gate + playground build + all e2e — T2
npm run gate:kit     # kit: scaffold every kind/preset into a temp dir -> install -> gate -> build -> run (through heavy-run)
scripts/sync-templates.sh   # push component changes to ~/.dev-mem/templates/components (mirror for non-Nuxt Vue apps)
node scripts/parity-shots.mjs shoot <url> <dir> / /page … && node scripts/parity-shots.mjs diff <before> <after> <out>   # migration proof = every page `same: true` (changedPct 0 alone hides colour shifts)
git tag v0.x.y && git push --tags
```

Rules: components change **here** (never in an app); after a release bump the tag in each app. Drift checks are jobs
(templates mirror in `npm run gate`; app-side layer version check = next pilot step).
