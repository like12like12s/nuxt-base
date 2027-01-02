<script lang="ts">
// The open dialogs, newest last. One key listener for all of them: with a listener each, one Esc reached every open
// dialog, and a question opened by that Esc (Vue renders between two listeners of one event) was closed by it too.
interface OpenDialog { tab: (e: KeyboardEvent) => void; escape: () => void }
const open: OpenDialog[] = []
function onKey(e: KeyboardEvent) {
  const top = open[open.length - 1]
  if (e.key === 'Escape') top?.escape()
  else if (e.key === 'Tab') top?.tab(e)
}
</script>

<script setup lang="ts">
// The box of a dialog: takes the focus when it appears, keeps Tab inside, gives the focus back when it goes.
// Render it only while the dialog is open (v-if). Shared by Modal and Drawer; attributes land on the box.
// explicit vue imports: mirrored to ~/.dev-mem/templates/components for plain-Vite consumers without auto-imports.
import { onMounted, onUnmounted, ref } from 'vue'

const emit = defineEmits<{ escape: [] }>()
const box = ref<HTMLElement | null>(null)
// Read in setup: a control inside that focuses itself when mounted does so before our own onMounted
const opener = typeof document === 'undefined' ? null : document.activeElement as HTMLElement | null

const CONTROLS = 'a[href],button,input,select,textarea,summary,[tabindex],[contenteditable="true"]'
function controls() {
  const all = [...box.value!.querySelectorAll<HTMLElement>(CONTROLS)]
    .filter((el) => el.tabIndex >= 0 && !el.matches(':disabled') && el.getClientRects().length > 0)
  // Tab stops once per radio group: at the focused or checked radio, else the first
  return all.filter((el) => {
    if (!(el instanceof HTMLInputElement) || el.type !== 'radio' || !el.name) return true
    const group = all.filter((o): o is HTMLInputElement => o instanceof HTMLInputElement && o.type === 'radio' && o.name === el.name && o.form === el.form)
    return el === (group.find((o) => o === document.activeElement) ?? group.find((o) => o.checked) ?? group[0])
  })
}

function tab(e: KeyboardEvent) {
  const el = box.value
  if (!el) return
  const now = document.activeElement
  const inside = el.contains(now)
  // A menu or popover opened from the dialog is teleported behind it in <body>: Tab works in there as usual
  if (!inside && now && el.compareDocumentPosition(now) & Node.DOCUMENT_POSITION_FOLLOWING) return
  const list = controls()
  const first = list[0] ?? el
  const last = list[list.length - 1] ?? el
  const atEdge = now === el || now === (e.shiftKey ? first : last)
  if (inside && !atEdge) return
  e.preventDefault()
  ;(e.shiftKey ? last : first).focus()
}

const self: OpenDialog = { tab, escape: () => emit('escape') }
onMounted(() => {
  if (!open.length) document.addEventListener('keydown', onKey)
  open.push(self)
  const el = box.value!
  if (el.contains(document.activeElement)) return
  // preventScroll: the first control of a long text may be far down
  ;(el.querySelector<HTMLElement>('[autofocus]') ?? controls()[0] ?? el).focus({ preventScroll: true })
})
onUnmounted(() => {
  open.splice(open.indexOf(self), 1)
  if (!open.length) document.removeEventListener('keydown', onKey)
  // Not when the app has already put the focus somewhere else
  const now = document.activeElement
  if (opener?.isConnected && (!now || now === document.body)) opener.focus({ preventScroll: true })
})
</script>

<template>
  <div ref="box" role="dialog" aria-modal="true" tabindex="-1" class="outline-none"><slot /></div>
</template>
