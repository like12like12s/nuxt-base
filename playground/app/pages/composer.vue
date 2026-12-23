<!-- packages/web-shared through the layer's auto-imports, as an app would wire it (tests/e2e/web-shared.spec.ts). -->
<template>
  <main class="fit mx-auto flex h-dvh max-w-xl flex-col gap-3 p-6">
    <h1 class="text-lg font-semibold" data-test="composer-title">Shared composer <span class="text-sm font-normal text-muted" data-test="composer-device">{{ device }}</span></h1>
    <ul class="min-h-0 flex-1 overflow-y-auto text-sm text-fg-2" data-test="composer-sent">
      <li v-for="(m, i) in sent" :key="i" class="whitespace-pre-wrap">{{ m }}</li>
    </ul>
    <p class="text-sm text-muted" data-test="composer-files">{{ files.join(', ') }}</p>
    <textarea
      ref="box" v-model="text" rows="1" aria-label="Message" data-test="composer-box"
      class="max-h-32 min-h-10 w-full resize-none rounded-ui border border-line bg-surface px-3 py-2 text-base leading-6"
      v-on="keys" @paste="onPaste"
    />
  </main>
</template>

<script setup lang="ts">
import { devClass } from '@like12like12s/web-shared/standalone'

const device = devClass(readStandaloneEnv())
const drafts = createDrafts({ prefix: 'playground_draft:' })
const text = drafts.useDraftText('composer')
const box = ref<HTMLTextAreaElement | null>(null)
const sent = ref<string[]>([])
const files = ref<string[]>([])

useComposerBox(() => box.value, () => text.value)
const keys = composerKeys(() => {
  if (!text.value.trim()) return
  sent.value.push(text.value)
  text.value = ''
})
function onPaste(e: ClipboardEvent) {
  const got = clipboardFilesToAttach(e.clipboardData)
  if (!got.length) return
  e.preventDefault()
  files.value.push(...got.map((f) => f.name))
}

let stop: Array<() => void> = []
onMounted(() => {
  stop = [installKeyboardInset(), installZoomLock()]
})
onBeforeUnmount(() => { for (const s of stop) s() })
</script>

<style>
html.app-kb-open .fit { position: fixed; inset-inline: 0; top: var(--app-vv-top, 0px); height: var(--app-vv-h, 100%); }
</style>
