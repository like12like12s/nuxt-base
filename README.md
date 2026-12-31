# @like12like12s/web-shared

Browser code our web apps share, without Nuxt: works in any Vite + Vue 3 app. `vue` is an optional
peer: `useComposer`, `drafts`, `useCopyFeedback`, `usePoll` and `net` need it. An app without Vue (React) imports the plain
modules by path: `/clipboard`, `/poll`, `/sse`, `/liveChannel`, `/markdown`; never the index, which loads Vue.

## Install

```bash
npm i https://github.com/like12like12s/nuxt-base/archive/refs/tags/web-shared-v0.5.0.tar.gz
```
```ts
import { installKeyboardInset } from '@like12like12s/web-shared/keyboardInset'   // one module
import { composerKeys, createDrafts } from '@like12like12s/web-shared'           // or the index
```
A Nuxt app on the nuxt-base layer installs nothing: the entry points are auto-imported
(`app/composables/webShared.ts`; `downscale` is called `downscaleImage` there) and the rest is imported by the package name,
which the layer aliases to the same source. Do not install the tarball there: a second copy has its own state.

## Names on the page: `prefix`

CSS variables, classes, window events, the storage key and the draft channel start with `prefix` (default `app`). Pass the same one to every
function that takes it.

## Modules

- **keyboardInset** — `installKeyboardInset(window, { prefix })` publishes the height the on-screen keyboard covers
  (`--app-kb`, `.app-kb-open`, event `app-kb`) and the visible box (`--app-vv-top`, `--app-vv-h`); `foldKeyboard()` for a
  fold button shown under `.app-kb-guess`. The app's CSS does the layout:
  ```css
  html.app-kb-open .app-shell { position: fixed; inset-inline: 0; top: var(--app-vv-top, 0px); height: var(--app-vv-h, 100%); }
  ```
- **safeArea** — `startLiveSafeArea({ prefix })` + `pokeSafeArea()` after each navigation. Pad with
  `var(--app-safe-top, env(safe-area-inset-top))` / `var(--app-safe-bottom, env(safe-area-inset-bottom))`.
- **zoomLock** — `installZoomLock(document, undefined, { prefix })`. Its CSS layer is the app's:
  ```css
  html:not(.app-zoomed) :not([data-zoom-free], [data-zoom-free] *) { touch-action: pan-x pan-y; }
  ```
- **standalone** — `devClass(readStandaloneEnv())`, `isIosStandalone(readStandaloneEnv())`: which OS, installed or in a tab.
- **posthog** (import by path) — `posthogOptions({ app, segments, events, errorMessages })` for `posthog.init`: an
  allowlist `before_send` (no titles, element text, query strings or record names in paths), no replay, flags or
  external scripts. Use with `posthog-js/dist/module.no-external` + `posthog-js/dist/exception-autocapture`.
- **composer** — pure rules: `enterAction` (Enter sends on a fine pointer, newline on touch, never on an IME's commit
  key), `boxHeight`, `joinDrafts` (two unsent texts in one box).
- **useComposer** — `useComposerBox(() => el, () => text)` grows a textarea between its CSS `min-height` and `max-height`;
  `composerKeys(send)` goes on the textarea as `v-on="keys"`.
- **drafts** — `createDrafts({ prefix: 'myapp_draft:' })`: `useDraftText(key)`, `usePersistedState(key, init)`,
  `pruneDrafts()` at boot (drafts older than a week).
- **draftSync** — `createDraftUploader(read, { put, get })` + `shouldApplyRemoteDraft()`: one draft across devices.
  The app brings the endpoint and the live channel. `get` answers `{}` when the server holds no draft (a rejection means
  offline and is tried again). Optional: `settled(id)` = read the server's copy once now, `stored(id, at)` = an upload was
  taken. On a send call `cancel(id)`; `edits(id)` tells whether the user typed since an earlier look.
  `openDraftWindows(onMsg, { prefix })`: the windows and tabs of one browser tell each other (`DraftWindowMsg`: `edit`,
  `stored`, `sent`); an `edit` from another window = `superseded(id)`.
- **attachments** — `clipboardFilesToAttach(e.clipboardData)` (copied spreadsheet cells paste as text, not as the picture
  the clipboard also carries), `isImageFile`, `downscale(file)`.
- **liveChannel** — `createLiveChannel({ url, onEvent, events, onOpen(again), onState, poll })` → `start` / `stop` / `restart`:
  an EventSource that lets go while the page is hidden, comes back when it is shown or the network returns, retries a
  refused stream (2 s to 16 s) and, given `poll`, polls after 3 failures in a row. Behind a proxy that may buffer, have the server send a first event and
  name it in `helloEvent`. `again` = something may have been missed (every open but the first try after `start()`): load the data. The server must resend or the app must reload; the channel does not replay.
- **sse** — `readSse(url, onEvent, signal, headers)`: a stream over `fetch`, for an endpoint that needs a header (EventSource
  sends none). One connection, no retry; `parseSseFrames` alone for a body the app reads itself.
- **poll** — `createPoll(fn, ms, { immediate, backoff })`: no request while the page is hidden, one on return.
  `kickAllPolls()` runs every started one. **usePoll** — the same, tied to a component.
- **net** — `createBackSignal()`: `backCount` goes up when the connection may work again (online, page shown). One per app.
- **clipboard** — `copyText(text)` → did it copy: works without https and inside an open `<dialog>`.
  **useCopyFeedback** — `{ copied, failed, isCopied(id), copy(text, id?) }` for the button.
  Not moved yet: bare `navigator.clipboard.writeText` in affiliate-video (5 files), dcasim SummaryCard, laab (2),
  print-parts StlViewer, waypoint (7, shows "Copied" without checking), meejaa (4), printq `utils/clipboard.ts`. Move an
  app's calls when you next change that app (t5443).
- **markdown** — `renderMarkdown(source, { classes, … })` / `renderMarkdownInline`: small and safe for `v-html` (raw HTML is text,
  links only http, https, mailto, this origin, `#`). The class strings must be full literals in the app's own code, where its
  Tailwind finds them. Hooks: `link`, `inlineCode`, `codeBlock`, `refs`. No raw HTML, images or diagrams: use `marked` for those.
- **testing/** (Playwright; needs `@playwright/test`) — `testing/layout-shift` `expectNoLayoutShift`, `testing/layout-lint`
  `settledLayoutLint`, `testing/layout-sweep` `settledSweep`, `tooltipChecks`, `tapArea`. Source: `kit/runtime/testing/`; a project the kit made
  has them in `tests/kit/` and does not import them from here.
- **signInNotice** — `showSignInNotice({ origin })` on a 401 of the app's own API: a floating "Session expired, sign in again" bar, once,
  nothing moves and nothing reloads until the click; closed by the user it stays away until the next page load. For an app behind forward-auth SSO; it
  replaces a token typed into the browser.
- **ssoIdentity** (server) — `createSsoIdentity(process.env.SSO_HOP_SECRET)` → `(req.headers) => user | null`: believes `Remote-User` only with the
  secret the proxy adds as `X-Auth-Proxy-Secret`. `SSO_PRIVATE_HEADERS`: drop these when the app
  forwards the request to another service. Scripts keep the app's own token next to it.
- **storage** — `lsGet` / `lsSet` / `lsDel` that never throw.

## Change and release

Source `src/`, specs `tests/` (run by the repo's `npm run gate`). Bump `version` here, commit, push, then
`npm run release:web-shared` and `git push origin web-shared-v<version>`; bump the URL in each consumer.
