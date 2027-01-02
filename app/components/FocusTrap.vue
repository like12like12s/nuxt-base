<script lang="ts">
// The open dialogs, newest last. One key listener for all of them: with a listener each, one Esc reached every open
// dialog, and a question opened by that Esc (Vue renders between two listeners of one event) was closed by it too.
interface OpenDialog { box: () => HTMLElement | null; openers: HTMLElement[]; take: () => void; tab: (e: KeyboardEvent) => void; escape: () => void }
const open: OpenDialog[] = []
// Of a dialog that is closing and has not given the focus back yet: one that opens in its place takes this over
let returning: HTMLElement[] = []
function onKey(e: KeyboardEvent) {
  const top = open[open.length - 1]
  if (e.key === 'Escape') top?.escape()
  // defaultPrevented: something in or above the dialog used this Tab itself
  else if (e.key === 'Tab' && !e.defaultPrevented) top?.tab(e)
}
/** The child of <body> an element lives in: the app itself, or one teleported layer */
function layerOf(el: Element | null | undefined) {
  while (el?.parentElement && el.parentElement !== document.body) el = el.parentElement
  return el && el !== document.body ? el : null
}
</script>

<script setup lang="ts">
// The box of a dialog: takes the focus when it appears, keeps Tab inside, gives the focus back when it goes.
// Render it only while the dialog is open (v-if). Shared by Modal and Drawer; attributes land on the box.
// explicit vue imports: mirrored to ~/.dev-mem/templates/components for plain-Vite consumers without auto-imports.
import { onBeforeUnmount, onMounted, onUnmounted, ref } from 'vue'

const emit = defineEmits<{ escape: [] }>()
const box = ref<HTMLElement | null>(null)

// Where the focus goes back to: the first of these still on the page. Opened from another dialog that may close
// meanwhile: then what opened that one. Read in setup: a control inside may focus itself when it is mounted.
function findOpeners(): HTMLElement[] {
  const now = typeof document === 'undefined' ? null : document.activeElement as HTMLElement | null
  if (!now || now === document.body) return returning
  return [now, ...(open.find((d) => d.box()?.contains(now))?.openers ?? [])]
}
const openers = findOpeners()

// A Tab stop past a player at the edge of the dialog, which sends the focus to the other end
const fences: HTMLElement[] = []
function fence(list = controls()) {
  const el = box.value!
  if (!fences.length) {
    for (const other of [() => controls().at(-1), () => controls()[0]]) {
      const stop = document.createElement('span')
      stop.tabIndex = 0
      stop.style.position = 'fixed' // no room taken
      stop.addEventListener('focus', () => other()?.focus())
      fences.push(stop)
    }
  }
  const [before, after] = fences as [HTMLElement, HTMLElement]
  if (!list[0]?.matches(OWN_STOPS)) before.remove()
  else if (el.firstElementChild !== before) el.prepend(before)
  if (!list.at(-1)?.matches(OWN_STOPS)) after.remove()
  else if (el.lastElementChild !== after) el.append(after)
}

// Players and frames have Tab stops of their own, and keep the keys pressed on those to themselves
const OWN_STOPS = 'audio[controls],video[controls],iframe'
const CONTROLS = `a[href],button,input,select,textarea,summary,[tabindex],[contenteditable]:not([contenteditable="false"]),${OWN_STOPS}`
function controls() {
  const all = [...box.value!.querySelectorAll<HTMLElement>(CONTROLS)].filter((el) =>
    (el.tabIndex >= 0 || (el.matches(OWN_STOPS) && !el.hasAttribute('tabindex'))) && !el.matches(':disabled') && !fences.includes(el) && el.getClientRects().length > 0)
  // Tab stops once per radio group: at the focused or checked radio, else the first
  return all.filter((el) => {
    if (!(el instanceof HTMLInputElement) || el.type !== 'radio' || !el.name) return true
    const group = all.filter((o): o is HTMLInputElement => o instanceof HTMLInputElement && o.type === 'radio' && o.name === el.name && o.form === el.form)
    return el === (group.find((o) => o === document.activeElement) ?? group.find((o) => o.checked) ?? group[0])
  })
}

/** On the page behind, or nowhere. A menu or a search opened above the dialog is a layer of its own: Tab is left to it. */
function isBehind(now: Element | null) {
  if (!now || now === document.body) return true
  const layer = layerOf(now)
  return layer !== layerOf(box.value) && layer === (layerOf(openers[0]) ?? document.body.firstElementChild)
}

function tab(e: KeyboardEvent) {
  const el = box.value
  if (!el) return
  const now = document.activeElement
  const inside = el.contains(now)
  if (!inside && !isBehind(now)) return
  const list = controls()
  const first = list[0] ?? el
  const last = list[list.length - 1] ?? el
  const next = e.shiftKey ? last : first
  fence(list)
  const atEdge = now === el || now === (e.shiftKey ? first : last)
  if (inside && !atEdge) return
  if (inside && now!.matches(OWN_STOPS)) return // its next stop may be one of its own buttons; fence() catches the last
  e.preventDefault()
  next.focus()
}

function take() {
  const el = box.value
  if (!el || el.contains(document.activeElement)) return
  const list = controls()
  // preventScroll: the first control of a long text may be far down
  ;(list.find((c) => c.matches('[autofocus]')) ?? list[0] ?? el).focus({ preventScroll: true })
}

const self: OpenDialog = { box: () => box.value, openers, take, tab, escape: () => emit('escape') }
// Both focus moves wait for the current event to end: moved during a keydown, the same Enter would press the button
// that just got the focus (and answer the question, or open the dialog again)
let taking: ReturnType<typeof setTimeout> | undefined
onMounted(() => {
  if (!open.length) document.addEventListener('keydown', onKey)
  open.push(self)
  taking = setTimeout(() => { if (open[open.length - 1] === self) take() })
})
onBeforeUnmount(() => { returning = openers })
onUnmounted(() => {
  clearTimeout(taking)
  open.splice(open.indexOf(self), 1)
  if (!open.length) document.removeEventListener('keydown', onKey)
  setTimeout(() => {
    if (returning === openers) returning = []
    // Not when the app has already put the focus somewhere else
    const now = document.activeElement
    if (now && now !== document.body) return
    // Another dialog still open: never past it to the page behind, also when the opener in it is gone (a deleted row)
    const top = open[open.length - 1]
    const opener = openers.find((o) => o.isConnected && (!top || top.box()?.contains(o)))
    if (opener) opener.focus({ preventScroll: true })
    else top?.take()
  })
})
</script>

<template>
  <div ref="box" role="dialog" aria-modal="true" tabindex="-1" class="outline-none" @focusin="fence()"><slot /></div>
</template>
