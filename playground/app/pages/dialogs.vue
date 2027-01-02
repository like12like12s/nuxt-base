<template>
  <main class="mx-auto max-w-3xl space-y-4 p-6">
    <h1 class="text-xl font-semibold text-fg">Dialogs: ways in and out</h1>
    <Field label="Command"><Input v-model="command" @keydown.enter="ask = true" /></Field>
    <div class="flex items-center gap-2">
      <IconButton label="Delete row" @click="ask = true"><span aria-hidden="true">×</span></IconButton>
      <Dropdown label="Row menu"><template #default="{ close }"><DropdownItem @click="close(); ask = true">Delete</DropdownItem></template></Dropdown>
      <Btn size="sm" @click="media = true">Compare takes</Btn>
      <Btn size="sm" @click="first = true">Two steps</Btn>
      <Btn size="sm" @click="list = true">Show rows</Btn>
    </div>
    <div class="flex gap-2">
      <Btn size="sm" @click="toast.show('Plain', 1000)">Plain toast</Btn>
      <Btn size="sm" @click="act">Action toast</Btn>
    </div>
    <SearchSpotlight v-model:open="search" v-model:query="query" :results="[]" />
    <ConfirmModal v-model="ask" title="Delete it?" confirm-label="Delete" cancel-label="Keep" danger @confirm="ask = false" />
    <Modal v-model="media" label="Takes">
      <Btn size="sm" @click="search = true">Search</Btn>
      <audio controls data-test="take" />
    </Modal>
    <Modal v-model="list" label="Rows">
      <Btn size="sm" @click="list = false">Close rows</Btn>
      <Btn v-if="row" size="sm" @click="askRow = true">Delete the row</Btn>
    </Modal>
    <ConfirmModal v-model="askRow" title="Delete the row?" confirm-label="Yes" cancel-label="No" @confirm="row = askRow = false" />
    <Modal v-model="first" label="Step one"><Btn @click="first = false; second = true">Next</Btn></Modal>
    <Modal v-model="second" label="Step two"><Btn @click="second = false">Done</Btn></Modal>
  </main>
</template>

<script setup lang="ts">
// Fixture for tests/e2e/dialogs.spec.ts
const toast = useToast()
const command = ref('')
const ask = ref(false)
const media = ref(false)
const list = ref(false)
const row = ref(true)
const askRow = ref(false)
const first = ref(false)
const second = ref(false)
const search = ref(false)
const query = ref('')
let n = 0
function act() { toast.show(`Moved ${++n}`, { action: { label: 'Undo', run: () => {} } }) }
</script>
