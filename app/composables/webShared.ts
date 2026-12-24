// Auto-imports of packages/web-shared for apps on the layer (same source a Vite app installs as its own package).
// Only the entry points: helpers with everyday names (boxHeight, isImageFile, lsGet, …) stay out of every app's
// auto-import namespace — `import { … } from '@like12like12s/web-shared'` works in every layer app (alias in nuxt.config.ts).
export { installKeyboardInset, foldKeyboard } from '../../packages/web-shared/src/keyboardInset'
export { startLiveSafeArea, pokeSafeArea } from '../../packages/web-shared/src/safeArea'
export { installZoomLock } from '../../packages/web-shared/src/zoomLock'
export { isIosStandalone, readStandaloneEnv } from '../../packages/web-shared/src/standalone'
export { composerKeys, fitComposerBox, useComposerBox } from '../../packages/web-shared/src/useComposer'
export { createDrafts } from '../../packages/web-shared/src/drafts'
export { createDraftUploader, openDraftWindows, shouldApplyRemoteDraft } from '../../packages/web-shared/src/draftSync'
export { clipboardFilesToAttach, downscale as downscaleImage } from '../../packages/web-shared/src/attachments'
export { copyText } from '../../packages/web-shared/src/clipboard'
export { useCopyFeedback } from '../../packages/web-shared/src/useCopyFeedback'
export { createPoll } from '../../packages/web-shared/src/poll'
export { usePoll } from '../../packages/web-shared/src/usePoll'
export { createLiveChannel } from '../../packages/web-shared/src/liveChannel'
