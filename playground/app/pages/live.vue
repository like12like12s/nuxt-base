<!-- Live channel, copy button and markdown of packages/web-shared on the layer (tests/e2e/web-shared.spec.ts). -->
<template>
  <main class="mx-auto flex max-w-xl flex-col gap-4 p-6">
    <h1 class="text-lg font-semibold">Shared live channel <span class="text-sm font-normal text-muted" data-test="live-state">{{ state }}</span></h1>
    <p class="text-sm text-muted" data-test="live-log">{{ log.join(' ') }}</p>
    <div class="flex items-center gap-2">
      <Btn data-test="copy" @click="copy('copied text')">{{ copied ? 'Copied' : 'Copy' }}</Btn>
      <Btn data-test="notice-float" @click="notice = 'float'">Floating notice</Btn>
      <Btn data-test="notice-push" @click="notice = 'push'">Pushing notice</Btn>
    </div>
    <p v-if="notice" data-test="notice" :class="notice === 'float' ? 'fixed bottom-4 right-4' : '-order-1'">Saved</p>
    <Btn data-test="open-dialog" @click="dialog?.showModal()">Open dialog</Btn>
    <dialog ref="dialog"><Btn data-test="dialog-copy" @click="copyUnfocused">{{ copied ? 'Copied' : 'Copy' }}</Btn></dialog>
    <Markdown data-test="md" :source="md" />
  </main>
</template>

<script setup lang="ts">
import type { LiveState } from '@like12like12s/web-shared/liveChannel'

const state = ref<LiveState>('stopped')
const log = ref<string[]>([])
const notice = ref<'' | 'float' | 'push'>('')
const { copied, copy } = useCopyFeedback()
const dialog = ref<HTMLDialogElement>()
// what Safari does: a tapped button takes no focus
const copyUnfocused = () => { (document.activeElement as HTMLElement).blur(); copy('from the dialog') }
const md = '## Title\n- [ ] open\n- [x] done\n\n|a|b|\n|--|--|\n|1|2|\n\n[bad](javascript:alert(1)) and https://example.com/x.'

const live = createLiveChannel({
  url: '/live-stream',
  events: ['change'],
  onEvent: (e) => log.value.push(e.data),
  onOpen: (again) => log.value.push(again ? 'again' : 'first'),
  onState: (s) => { state.value = s },
})
onMounted(live.start)
onBeforeUnmount(live.stop)
</script>
