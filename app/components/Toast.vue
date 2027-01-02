<template>
  <Teleport to="body">
    <!-- Always there, also without a message: a screen reader reads out changes in a live region, not a region that arrives with its text -->
    <div ref="region" role="status" aria-live="polite" class="fixed bottom-24 left-4 right-4 sm:bottom-4 sm:left-auto sm:right-4 sm:w-auto z-50">
      <Transition
        enter-from-class="opacity-0 translate-y-2"
        enter-active-class="transition duration-200"
        leave-to-class="opacity-0 translate-y-2"
        leave-active-class="transition duration-200"
      >
        <div
          v-if="message"
          class="flex items-center justify-between gap-3 bg-zinc-800 border border-zinc-700 text-zinc-200 text-sm px-4 py-2.5 rounded-lg shadow-lg"
          @pointerenter="hold('pointer', true)" @pointerleave="hold('pointer', false)"
          @focusin="onFocusIn" @focusout="onFocusOut"
        >
          <span class="min-w-0 break-words">{{ message }}</span>
          <!-- negative margins: a 36px target that does not make the toast taller -->
          <button
            v-if="action" type="button"
            class="-my-2 -mr-2 min-h-9 shrink-0 rounded-md px-2 font-medium text-emerald-400 hover:text-emerald-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
            @click="action?.run()"
          >{{ action.label }}</button>
        </div>
      </Transition>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
// explicit vue imports: mirrored to ~/.dev-mem/templates/components for plain-Vite consumers without auto-imports.
import { ref, watch } from 'vue'
// <Toast :message="toast.message" :action="toast.action" /> with useToast(). Mount it once, without v-if or :key.
// `action.hold` keeps the toast up while the pointer or the keyboard is on it.
const props = defineProps<{ message: string; action?: { label: string; run: () => void; hold?: (on: boolean) => void } | null }>()

const region = ref<HTMLElement | null>(null)
const on = { pointer: false, focus: false }
function hold(by: keyof typeof on, value: boolean) {
  on[by] = value && !!props.message // not by a toast that is fading out
  props.action?.hold?.(on.pointer || on.focus)
}
// A toast or button that is taken away sends no leave or blur, and one that is replaced in place sends no new enter or focus
watch(() => [props.message, props.action], () => {
  on.focus = !!props.message && !!region.value?.contains(document.activeElement)
  if (!props.message) on.pointer = false
  if (!on.focus) giveFocusBack()
  if (on.pointer || on.focus) props.action?.hold?.(true)
}, { flush: 'post' })

let cameFrom: HTMLElement | null = null
function onFocusIn(e: FocusEvent) {
  if (e.relatedTarget) cameFrom = e.relatedTarget as HTMLElement // none when the browser window gets the focus back
  hold('focus', true)
}
function onFocusOut(e: FocusEvent) {
  if (e.relatedTarget) cameFrom = null // moved on by hand; no target = the button or the window went away
  hold('focus', false)
}
function giveFocusBack() {
  const now = document.activeElement
  if (cameFrom?.isConnected && (!now || now === document.body || region.value?.contains(now))) cameFrom.focus({ preventScroll: true })
  cameFrom = null
}
</script>
