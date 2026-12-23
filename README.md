# @like12like12s/web-shared

Browser code our web apps share, without Nuxt: works in any Vite + Vue 3 app. `vue` is the only peer dependency
(`useComposer` and `drafts` use it; everything else is plain DOM code).

## Install

```bash
npm i https://github.com/like12like12s/nuxt-base/archive/refs/tags/web-shared-v0.2.0.tar.gz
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
- **storage** — `lsGet` / `lsSet` / `lsDel` that never throw.

## Change and release

Source `src/`, specs `tests/` (run by the repo's `npm run gate`). Bump `version` here, commit, push, then
`npm run release:web-shared` and `git push origin web-shared-v<version>`; bump the URL in each consumer.
