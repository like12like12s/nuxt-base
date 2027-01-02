<template>
  <main class="mx-auto max-w-3xl p-6 space-y-8">
    <header>
      <h1 class="text-xl font-semibold text-fg" data-test="title">nuxt-base playground</h1>
      <p class="text-sm text-muted">Every component/pattern below comes from the layer — this app has no components of its own.</p>
    </header>

    <section class="space-y-3">
      <h2 class="text-sm font-medium text-faint uppercase tracking-wide">Tokens</h2>
      <div class="flex gap-2">
        <div class="h-8 w-8 rounded-ui bg-bg border border-line" data-test="swatch-bg" />
        <div class="h-8 w-8 rounded-ui bg-surface" />
        <div class="h-8 w-8 rounded-ui bg-surface-2" />
        <div class="h-8 w-8 rounded-ui bg-accent" data-test="swatch-accent" />
        <div class="h-8 w-8 rounded-ui bg-danger" data-test="swatch-danger" />
      </div>
      <div class="flex gap-2 text-xs text-danger" data-test="danger-text">
        <p>on bg</p>
        <p class="bg-surface">on surface</p>
        <p class="bg-surface-2">on surface-2</p>
      </div>
    </section>

    <section class="space-y-3">
      <h2 class="text-sm font-medium text-faint uppercase tracking-wide">Components</h2>
      <div class="flex flex-wrap items-center gap-2">
        <Btn data-test="btn-primary" @click="toast.show('primary clicked')">Primary</Btn>
        <Btn variant="secondary">Secondary</Btn>
        <Btn variant="ghost">Ghost</Btn>
        <Btn variant="danger" size="sm">Danger</Btn>
        <Badge>badge</Badge>
        <Toggle v-model="on" />
      </div>
      <Card><p class="text-sm">Card body · toggle is {{ on ? 'on' : 'off' }}</p></Card>
      <Field label="Name"><Input v-model="name" placeholder="type here" /></Field>
      <Btn variant="secondary" size="sm" @click="modal = true">Open modal</Btn>
      <Modal v-model="modal" label="Demo"><p class="text-sm">Hello from the layer's Modal.</p></Modal>
      <Btn variant="secondary" size="sm" @click="drawer = true">Open drawer</Btn>
      <!-- a question on top of a drawer: Esc and Tab belong to the newest dialog only (t7001) -->
      <Drawer :model-value="drawer" label="Edit" @update:model-value="ask = true"><Field label="Note"><Input v-model="name" /></Field></Drawer>
      <ConfirmModal v-model="ask" title="Discard the note?" confirm-label="Discard" cancel-label="Keep" danger @confirm="ask = drawer = false" />
      <Btn variant="secondary" size="sm" @click="moveCard">Move card</Btn>
      <span class="text-sm" data-test="card-place">{{ place }}</span>
    </section>

    <section class="space-y-3">
      <h2 class="text-sm font-medium text-faint uppercase tracking-wide">Inside an overflow container</h2>
      <!-- a clipping pane (scroll list / media bin): the Tooltip bubble must escape it, a disabled Select must be disabled (t2546) -->
      <div class="flex h-10 items-center gap-2 overflow-hidden rounded-ui border border-line px-2" data-test="clip-pane">
        <IconButton label="Delete clip" data-test="clip-action"><span aria-hidden="true">×</span></IconButton>
        <Select v-model="mode" size="sm" label="Mode" disabled data-test="clip-select"><option value="a">a</option><option value="b">b</option></Select>
        <!-- menus/popovers/hints escape the pane too; a disabled Slider is really disabled (t3424) -->
        <Dropdown label="Clip actions" data-test="clip-menu"><DropdownItem>Rename</DropdownItem></Dropdown>
        <HelpPopover title="Legend" data-test="clip-help"><li>green = ready</li></HelpPopover>
        <UiHint message="Hint text outside the pane" data-test="clip-hint" />
        <Slider v-model="gain" label="Gain" disabled data-test="clip-slider" class="w-32" />
      </div>
    </section>

    <section class="space-y-3">
      <h2 class="text-sm font-medium text-faint uppercase tracking-wide">Async patterns</h2>
      <Segmented v-model="demo" :options="[{ value: 'loading', label: 'loading' }, { value: 'error', label: 'error' }, { value: 'empty', label: 'empty' }, { value: 'data', label: 'data' }]" />
      <div data-test="async">
        <AsyncState :pending="demo === 'loading'" :error="demo === 'error' ? new Error('API 503: upstream down') : undefined" :empty="demo === 'empty'" :retry="() => (demo = 'data')">
          <template #empty><EmptyState title="ยังไม่มีรายการ" description="เริ่มด้วยการเพิ่มรายการแรก" hint="กด N เพื่อเพิ่มรายการ"><Btn size="sm">เพิ่มรายการ</Btn></EmptyState></template>
          <ul class="text-sm list-disc pl-5"><li>item 1</li><li>item 2</li></ul>
        </AsyncState>
      </div>
      <!-- t3729: the skeleton is the real card list rendered with placeholder rows - the next block must not move when data lands -->
      <Btn size="sm" data-test="skel-toggle" @click="cardsLoading = !cardsLoading">{{ cardsLoading ? 'load cards' : 'reload cards' }}</Btn>
      <div data-test="skel-cards" class="grid gap-3 sm:grid-cols-2">
        <AsyncState :pending="cardsLoading" placeholder>
          <Card v-for="c in cardsLoading ? skeletonItems(CARD_SAMPLE, 2) : cards" :key="c.id" :title="c.title"><p class="text-sm">{{ c.body }}</p><Btn size="sm" variant="secondary" class="mt-3">Open</Btn></Card>
        </AsyncState>
      </div>
      <p data-test="skel-after" class="text-sm">Text under the cards</p>
    </section>

    <section class="space-y-2">
      <h2 class="text-sm font-medium text-faint uppercase tracking-wide">Auth hook</h2>
      <p class="text-sm text-muted" data-test="auth">enabled={{ auth.enabled }} ready={{ auth.ready }} user={{ auth.user?.name ?? 'anonymous' }}</p>
      <NuxtLink to="/does-not-exist" class="text-sm text-accent underline">404 page</NuxtLink>
    </section>
  </main>
</template>

<script setup lang="ts">
const toast = useToast()
const auth = useAuth()
const on = ref(true)
const name = ref('')
const modal = ref(false)
const drawer = ref(false)
const ask = ref(false)
const place = ref('New')
function moveCard() {
  place.value = 'Closed'
  toast.show('Moved to Closed', { action: { label: 'Undo', run: () => { place.value = 'New' } } })
}
const mode = ref('a')
const gain = ref(0)
const demo = ref<'loading' | 'error' | 'empty' | 'data'>('data')
const cardsLoading = ref(true)
const CARD_SAMPLE = { title: 'Project name', body: 'A two-line description of about this length, as the real cards usually have.' }
const cards = [{ id: 'a', title: 'Roomfit', body: 'Floor plans and furniture fitting for small rooms, shared with family.' }, { id: 'b', title: 'Pilot', body: 'Tasks, sessions and services across every machine in the house.' }]
</script>
