<template>
  <Teleport to="body">
    <!-- Always there, also without a message: a screen reader reads out changes in a live region, not a region that arrives with its text -->
    <div role="status" aria-live="polite" class="fixed bottom-24 left-4 right-4 sm:bottom-4 sm:left-auto sm:right-4 sm:w-auto z-50">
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
          @focusin="onFocusIn" @focusout="hold('focus', false)"
        >
          <span class="min-w-0 break-words">{{ message }}</span>
          <!-- negative margins: a 36px target that does not make the toast taller -->
          <button
            v-if="action" type="button"
            class="-my-2 -mr-2 min-h-9 shrink-0 rounded-md px-2 font-medium text-emerald-400 hover:text-emerald-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
            @click="run"
          >{{ action.label }}</button>
        </div>
      </Transition>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
// <Toast :message="toast.message" :action="toast.action" /> with useToast(). Mount it once, without v-if or :key.
// `action.hold` keeps the toast up while the pointer or the keyboard is on it.
const props = defineProps<{ message: string; action?: { label: string; run: () => void; hold?: (on: boolean) => void } | null }>()

const on = { pointer: false, focus: false }
function hold(by: keyof typeof on, value: boolean) {
  on[by] = value
  props.action?.hold?.(on.pointer || on.focus)
}

let cameFrom: HTMLElement | null = null
function onFocusIn(e: FocusEvent) {
  cameFrom = e.relatedTarget as HTMLElement | null
  hold('focus', true)
}
function run() {
  // The button goes away with the toast: hand the focus back first
  if (cameFrom?.isConnected) cameFrom.focus({ preventScroll: true })
  cameFrom = null
  on.pointer = on.focus = false // the toast goes from under the pointer without a pointerleave
  props.action?.run()
}
</script>
