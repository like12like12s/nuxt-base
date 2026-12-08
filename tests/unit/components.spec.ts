import { describe, it, expect } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { nextTick, h, ref, defineComponent } from 'vue'
import { vi } from 'vitest'
import Btn from '../../app/components/Btn.vue'
import IconButton from '../../app/components/IconButton.vue'
import Tooltip from '../../app/components/Tooltip.vue'
import AsyncState from '../../app/components/AsyncState.vue'
import ErrorState from '../../app/components/ErrorState.vue'
import EmptyState from '../../app/components/EmptyState.vue'
import LoadingState from '../../app/components/LoadingState.vue'
import ConfirmModal from '../../app/components/ConfirmModal.vue'
import Dropdown from '../../app/components/Dropdown.vue'
import Select from '../../app/components/Select.vue'
import Input from '../../app/components/Input.vue'
import Field from '../../app/components/Field.vue'
import Tabs from '../../app/components/Tabs.vue'
import { NB_LABELS, NB_LABELS_KEY, resolveLabels } from '../../app/composables/useLabels'

describe('Btn', () => {
  it('renders a button with the primary variant by default', async () => {
    const w = await mountSuspended(Btn, { slots: { default: () => 'Go' } })
    const el = w.find('button')
    expect(el.exists()).toBe(true)
    expect(el.attributes('type')).toBe('button')
    expect(el.classes()).toContain('bg-emerald-700')
    expect(el.text()).toBe('Go')
  })
  it('renders <a> for href and disables when asked', async () => {
    const a = await mountSuspended(Btn, { props: { href: 'https://x' }, slots: { default: () => 'x' } })
    expect(a.find('a').attributes('href')).toBe('https://x')
    const d = await mountSuspended(Btn, { props: { disabled: true, variant: 'danger' }, slots: { default: () => 'x' } })
    expect(d.find('button').attributes('disabled')).toBeDefined()
    expect(d.find('button').classes()).toContain('bg-red-700')
  })
})

describe('AsyncState order (loading → error → empty → content)', () => {
  it('shows the skeleton, never the empty state, while pending', async () => {
    const w = await mountSuspended(AsyncState, { props: { pending: true, empty: true }, slots: { default: () => 'content' } })
    expect(w.find('[role="status"]').exists()).toBe(true)
    expect(w.text()).not.toContain('ยังไม่มีข้อมูล')
    expect(w.text()).not.toContain('content')
  })
  it('keeps content during a refetch when data already exists', async () => {
    const w = await mountSuspended(AsyncState, { props: { pending: true, hasData: true }, slots: { default: () => 'content' } })
    expect(w.text()).toContain('content')
    expect(w.find('[role="status"]').exists()).toBe(false)
  })
  it('error wins over empty and surfaces the real message with retry', async () => {
    let retried = 0
    const w = await mountSuspended(AsyncState, {
      props: { error: new Error('API 503: upstream down'), empty: true, retry: () => { retried++ } },
      slots: { default: () => 'content' },
    })
    expect(w.find('[role="alert"]').text()).toContain('API 503: upstream down')
    await w.find('[role="alert"] button').trigger('click')
    expect(retried).toBe(1)
  })
  it('shows empty only once settled, then content', async () => {
    const w = await mountSuspended(AsyncState, { props: { empty: true }, slots: { default: () => 'content' } })
    expect(w.text()).toContain('ยังไม่มีข้อมูล')
    await w.setProps({ empty: false })
    await nextTick()
    expect(w.text()).toContain('content')
  })
})

describe('ErrorState / EmptyState', () => {
  it('ErrorState extracts message from Nuxt-style error objects', async () => {
    const w = await mountSuspended(ErrorState, { props: { error: { statusCode: 500, data: { message: 'db locked' } } } })
    expect(w.text()).toContain('db locked')
    expect(w.find('button').exists()).toBe(false) // no retry given → no button
  })
  it('EmptyState renders title, description and CTA slot', async () => {
    const w = await mountSuspended(EmptyState, { props: { title: 'ยังไม่มีรายการ', description: 'เพิ่มรายการแรก' }, slots: { default: () => 'CTA' } })
    expect(w.find('h2').text()).toBe('ยังไม่มีรายการ')
    expect(w.text()).toContain('เพิ่มรายการแรก')
    expect(w.text()).toContain('CTA')
  })
})

// One language per app (kit finding #15): the layer's own words come from app.config (nuxtBase.lang / labels) through
// provide/inject. Default = Thai, exactly as before.
describe('labels follow the app language', () => {
  const en = { global: { provide: { [NB_LABELS_KEY]: resolveLabels('en') } } }

  it('resolveLabels: th by default and for an unknown language; en is complete; overrides replace single entries only', () => {
    expect(resolveLabels(undefined)).toEqual(NB_LABELS.th)
    expect(resolveLabels('fr')).toEqual(NB_LABELS.th)
    expect(Object.keys(NB_LABELS.en).sort()).toEqual(Object.keys(NB_LABELS.th).sort())
    for (const value of Object.values(NB_LABELS.en)) expect(value).toMatch(/^[\x20-\x7e…]+$/) // no Thai left in the English set
    expect(resolveLabels('en', { retry: 'Reload the list', bogus: 'x' } as never)).toEqual({ ...NB_LABELS.en, retry: 'Reload the list' })
    expect(resolveLabels('en', { retry: '' })).toEqual(NB_LABELS.en)
  })

  it('the app config of the layer defaults to th, and useLabels() reads it', () => {
    expect(useAppConfig().nuxtBase.lang).toBe('th')
    expect(useLabels()).toEqual(NB_LABELS.th)
  })

  it('default (th): the words are the ones the components always had', async () => {
    const error = await mountSuspended(ErrorState, { props: { error: new Error('x'), retry: () => {} } })
    expect(error.text()).toContain('โหลดข้อมูลไม่สำเร็จ')
    expect(error.find('button').text()).toBe('ลองใหม่')
    expect((await mountSuspended(LoadingState)).find('[role="status"]').attributes('aria-label')).toBe('กำลังโหลด…')
    expect((await mountSuspended(AsyncState, { props: { empty: true } })).text()).toContain('ยังไม่มีข้อมูล')
  })

  it('en: loading, empty, error title and retry are English — nothing Thai is left on screen', async () => {
    const error = await mountSuspended(ErrorState, { props: { error: new Error('boom'), retry: () => {} }, ...en })
    expect(error.text()).toContain('Could not load the data')
    expect(error.find('button').text()).toBe('Try again')
    expect((await mountSuspended(LoadingState, en)).find('[role="status"]').attributes('aria-label')).toBe('Loading…')
    const empty = await mountSuspended(AsyncState, { props: { empty: true }, ...en })
    expect(empty.text()).toContain('Nothing here yet')
    const failed = await mountSuspended(AsyncState, { props: { error: new Error('boom'), retry: () => {} }, ...en })
    expect(failed.find('[role="alert"] button').text()).toBe('Try again')
    for (const w of [error, empty, failed]) expect(w.text()).not.toMatch(/[\u0E00-\u0E7F]/)
  })

  it('a prop still wins over the language', async () => {
    const w = await mountSuspended(ErrorState, { props: { title: 'Custom title', error: new Error('x') }, ...en })
    expect(w.text()).toContain('Custom title')
    expect((await mountSuspended(LoadingState, { props: { label: 'Fetching' }, ...en })).find('.sr-only').text()).toBe('Fetching')
  })

  it('ConfirmModal: confirm / cancel follow the language, the props win, and without a provider it stays Thai', async () => {
    const buttons = async (options: object) => {
      await mountSuspended(ConfirmModal, { props: { modelValue: true, title: 'Delete?' }, attachTo: document.body, ...options } as never)
      const texts = [...document.body.querySelectorAll('[role="dialog"] button')].map((b) => b.textContent?.trim())
      document.body.innerHTML = ''
      return texts
    }
    expect(await buttons(en)).toEqual(['Cancel', 'Confirm'])
    expect(await buttons({ ...en, props: { modelValue: true, title: 'Delete?', confirmLabel: 'Delete', cancelLabel: 'Keep' } })).toEqual(['Keep', 'Delete'])
    expect(await buttons({ global: { provide: { [NB_LABELS_KEY]: {} } } })).toEqual(['ยกเลิก', 'ยืนยัน'])
  })
})

describe('Tooltip / IconButton (t1308: icon-only controls need a tooltip + aria-label)', () => {
  it('Tooltip: renders the slot plus a role=tooltip bubble that shows on hover AND focus-within', async () => {
    const w = await mountSuspended(Tooltip, { props: { label: 'คัดลอก' }, slots: { default: () => '×' } })
    expect(w.text()).toContain('×')
    const tip = w.find('[role="tooltip"]')
    expect(tip.exists()).toBe(true)
    expect(tip.text()).toBe('คัดลอก')
    expect(tip.classes()).toContain('group-hover/tt:opacity-100')
    expect(tip.classes()).toContain('group-focus-within/tt:opacity-100')
  })

  it('Tooltip: side=bottom flips below the trigger', async () => {
    const w = await mountSuspended(Tooltip, { props: { label: 'x', side: 'bottom' }, slots: { default: () => '×' } })
    // real geometry (the old version leaned on happy-dom's zero rect, which the t1329 vertical clamp now catches)
    const rect = { top: 400, bottom: 428, left: 200, right: 228, width: 28, height: 28, x: 200, y: 400, toJSON: () => {} } as DOMRect
    const rootEl = w.element as HTMLElement
    const tipEl = w.find('[role="tooltip"]').element as HTMLElement
    const spies = [
      vi.spyOn(rootEl, 'getBoundingClientRect').mockReturnValue(rect),
      vi.spyOn(tipEl, 'offsetWidth', 'get').mockReturnValue(30),
      vi.spyOn(tipEl, 'offsetHeight', 'get').mockReturnValue(24),
      vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(375),
      vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(812),
    ]
    await w.trigger('mouseenter')
    // side=bottom with room below -> not flipped -> bubble below the trigger (top:100%)
    expect(w.find('[role="tooltip"]').classes()).toContain('top-full')
    // and the CSS class owns placement alone — no inline top fighting it (t1329 hazard)
    expect(tipEl.style.top).toBe('')
    for (const sp of spies) sp.mockRestore()
  })

  it('Tooltip: clamps inside the viewport at the right edge (390px, t1307 follow-up) and flips below when there is no room above', async () => {
    const w = await mountSuspended(Tooltip, { props: { label: 'ชนิดของโน้ตที่จะสร้าง' }, slots: { default: () => '×' } })
    const rootEl = w.element as HTMLElement
    const tipEl = w.find('[role="tooltip"]').element as HTMLElement
    const rect = { top: 20, bottom: 40, left: 340, right: 372, width: 32, height: 20, x: 340, y: 20, toJSON: () => {} } as DOMRect
    const spies = [
      vi.spyOn(rootEl, 'getBoundingClientRect').mockReturnValue(rect),
      vi.spyOn(tipEl, 'offsetWidth', 'get').mockReturnValue(140),
      vi.spyOn(tipEl, 'offsetHeight', 'get').mockReturnValue(24),
      vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(390),
    ]
    await w.trigger('mouseenter')
    // unclamped centred bubble would end at 340+16+70=426 > 382 — clamped to viewport-8
    expect(parseFloat(tipEl.style.left)).toBe(390 - 8 - 140 - 340)
    // `left` is the final offset — no CSS centring on top of it (it pushed the bubble w/2 off, t1322)
    expect(w.find('[role="tooltip"]').classes()).not.toContain('-translate-x-1/2')
    expect(w.find('[role="tooltip"]').classes()).not.toContain('left-1/2')
    expect(w.find('[role="tooltip"]').classes()).toContain('top-full') // 20px of room above < 24+8 -> flipped below
    for (const sp of spies) sp.mockRestore()
  })

  it('Tooltip: clamps the vertical axis too — a below-the-fold trigger leaves no bubble hanging past the viewport bottom (t1329, intzone manage rows)', async () => {
    const w = await mountSuspended(Tooltip, { props: { label: 'Remove' }, slots: { default: () => '×' } })
    const rootEl = w.element as HTMLElement
    const tipEl = w.find('[role="tooltip"]').element as HTMLElement
    // trigger at y=830 on a 375x812 phone: plenty of room above, but the bubble above it (y 800..824.5) still pokes past 812
    const rect = { top: 830, bottom: 858, left: 299, right: 327, width: 28, height: 28, x: 299, y: 830, toJSON: () => {} } as DOMRect
    const spies = [
      vi.spyOn(rootEl, 'getBoundingClientRect').mockReturnValue(rect),
      vi.spyOn(tipEl, 'offsetWidth', 'get').mockReturnValue(58),
      vi.spyOn(tipEl, 'offsetHeight', 'get').mockReturnValue(24),
      vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(375),
      vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(812),
    ]
    await w.trigger('mouseenter')
    // side=top not flipped -> CSS spot at 830-24-6=800 > 812-8-24=780 -> clamped to 780 absolute = -50 from the trigger
    expect(parseFloat(tipEl.style.top)).toBe(780 - 830)
    // while clamped the bubble detaches from the CSS side classes (their insets would fight the inline top)
    const cls = w.find('[role="tooltip"]').classes()
    expect(cls).not.toContain('top-full')
    expect(cls).not.toContain('bottom-full')
    for (const sp of spies) sp.mockRestore()
  })

  it('Tooltip: a fully visible trigger keeps the CSS side placement (no vertical clamp)', async () => {
    const w = await mountSuspended(Tooltip, { props: { label: 'Copy URL' }, slots: { default: () => '×' } })
    const rootEl = w.element as HTMLElement
    const tipEl = w.find('[role="tooltip"]').element as HTMLElement
    const rect = { top: 400, bottom: 428, left: 200, right: 228, width: 28, height: 28, x: 200, y: 400, toJSON: () => {} } as DOMRect
    const spies = [
      vi.spyOn(rootEl, 'getBoundingClientRect').mockReturnValue(rect),
      vi.spyOn(tipEl, 'offsetWidth', 'get').mockReturnValue(58),
      vi.spyOn(tipEl, 'offsetHeight', 'get').mockReturnValue(24),
      vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(375),
      vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(812),
    ]
    await w.trigger('mouseenter')
    expect(tipEl.style.top).toBe('') // no inline top — the bottom-full mb-1.5 class owns placement
    expect(w.find('[role="tooltip"]').classes()).toContain('bottom-full')
    for (const sp of spies) sp.mockRestore()
  })

  it('Tooltip: hides itself while the trigger menu is open (aria-expanded, t1307 follow-up)', async () => {
    const w = await mountSuspended(Tooltip, { props: { label: 'เมนู' }, slots: { default: () => h('button', { type: 'button' }, 'm') } })
    const btn = w.find('button').element
    expect(w.find('[role="tooltip"]').classes()).not.toContain('!opacity-0')
    btn.setAttribute('aria-expanded', 'true')
    await new Promise(r => setTimeout(r, 25))
    await nextTick()
    expect(w.find('[role="tooltip"]').classes()).toContain('!opacity-0')
    btn.setAttribute('aria-expanded', 'false')
    await new Promise(r => setTimeout(r, 25))
    await nextTick()
    expect(w.find('[role="tooltip"]').classes()).not.toContain('!opacity-0')
  })

  it('Tooltip: long labels wrap within a capped width instead of overflowing the viewport (t1325)', async () => {
    const w = await mountSuspended(Tooltip, { props: { label: '/a/very/long/file/path/that/would/overflow.png' }, slots: { default: () => '×' } })
    const tip = w.find('[role="tooltip"]')
    expect(tip.classes()).toContain('max-w-[min(20rem,calc(100vw-16px))]')
    expect(tip.classes()).toContain('break-words')
    expect(tip.classes()).not.toContain('whitespace-nowrap')
  })

  it('Dropdown: the icon-only trigger carries a real Tooltip and aria-label, not a native title (t1308, t2151)', async () => {
    const w = await mountSuspended(Dropdown, { props: { label: 'More actions' }, slots: { default: () => h('div', 'item') } })
    const btn = w.find('button')
    expect(btn.attributes('aria-label')).toBe('More actions')
    expect(btn.attributes('title')).toBeUndefined() // native title double-bubbles on top of the Tooltip
    const tip = w.find('[role="tooltip"]')
    expect(tip.exists()).toBe(true)
    expect(tip.text()).toBe('More actions')
  })

  it('Dropdown: a custom #trigger (visible text / own tooltip) skips the Tooltip wrapper', async () => {
    const w = await mountSuspended(Dropdown, { props: { label: 'More actions' }, slots: { default: () => h('div', 'item'), trigger: () => h('span', 'Actions ▾') } })
    expect(w.find('[role="tooltip"]').exists()).toBe(false)
    expect(w.text()).toContain('Actions ▾')
    expect(w.find('button').attributes('aria-expanded')).toBe('false')
  })

  it('Dropdown: custom #trigger without an explicit label gets no aria-label — the visible slot text is the accessible name (t2166, WCAG 2.5.3)', async () => {
    const w = await mountSuspended(Dropdown, { slots: { default: () => h('div', 'item'), trigger: () => h('span', 'Actions ▾') } })
    expect(w.find('button').attributes('aria-label')).toBeUndefined() // a 'More actions' default would fight the visible text
    expect(w.text()).toContain('Actions ▾')
  })

  it('Dropdown: custom #trigger with an explicitly passed label keeps it as aria-label (icon-only slot content etc.)', async () => {
    const w = await mountSuspended(Dropdown, { props: { label: 'ตัวเลือก' }, slots: { default: () => h('div', 'item'), trigger: () => h('span', '☰') } })
    expect(w.find('button').attributes('aria-label')).toBe('ตัวเลือก')
  })

  it('Dropdown: the icon-only trigger keeps its More-actions default when no label is passed', async () => {
    const w = await mountSuspended(Dropdown, { slots: { default: () => h('div', 'item') } })
    expect(w.find('button').attributes('aria-label')).toBe('More actions')
    expect(w.find('[role="tooltip"]').text()).toBe('More actions')
  })

  it('Dropdown: an explicit label drives both the icon-only aria-label and the tooltip from one source (t1308)', async () => {
    // non-default value: a divergence between the two bindings must not hide behind the fallback
    const w = await mountSuspended(Dropdown, { props: { label: 'เมนู' }, slots: { default: () => h('div', 'item') } })
    expect(w.find('button').attributes('aria-label')).toBe('เมนู')
    expect(w.find('[role="tooltip"]').text()).toBe('เมนู')
  })

  it('Dropdown: opening the menu hides the trigger tooltip (aria-expanded reaches the Tooltip observer)', async () => {
    const w = await mountSuspended(Dropdown, { props: { label: 'More actions' }, slots: { default: () => h('div', 'item') } })
    const tip = w.find('[role="tooltip"]')
    expect(tip.classes()).not.toContain('!opacity-0')
    await w.find('button').trigger('click')
    expect(w.find('button').attributes('aria-expanded')).toBe('true')
    await new Promise(r => setTimeout(r, 25))
    await nextTick()
    expect(tip.classes()).toContain('!opacity-0')
  })

  it('IconButton: label becomes aria-label + the tooltip, with no visible text', async () => {
    const w = await mountSuspended(IconButton, { props: { label: 'ลบ' }, slots: { default: () => 'svg' } })
    const btn = w.find('button')
    expect(btn.attributes('aria-label')).toBe('ลบ')
    expect(btn.attributes('type')).toBe('button')
    expect(btn.text()).toBe('svg') // only the icon slot — no stray visible label
    expect(w.find('[role="tooltip"]').text()).toBe('ลบ')
  })

  it('IconButton: no native title next to the Tooltip bubble (t2163 double bubble) — not even a consumer-passed one', async () => {
    const w = await mountSuspended(IconButton, { props: { label: 'ลบ' }, attrs: { title: 'stray' }, slots: { default: () => 'x' } })
    expect(w.find('button').attributes('title')).toBeUndefined()
    // the bubble still carries the label — the accessible name and the visible hint stay one source
    expect(w.find('[role="tooltip"]').text()).toBe('ลบ')
    const a = await mountSuspended(IconButton, { props: { label: 'Open', href: 'https://x' }, attrs: { title: 'stray' }, slots: { default: () => 'x' } })
    expect(a.find('a').attributes('title')).toBeUndefined()
    const n = await mountSuspended(IconButton, { props: { label: 'Docs', to: '/x' }, attrs: { title: 'stray' }, slots: { default: () => 'x' } })
    expect(n.find('a').attributes('title')).toBeUndefined()
  })

  it('IconButton: variant/size/disabled and href link form', async () => {
    const d = await mountSuspended(IconButton, { props: { label: 'Delete', variant: 'danger', size: 'sm', disabled: true }, slots: { default: () => 'x' } })
    expect(d.find('button').attributes('disabled')).toBeDefined()
    expect(d.find('button').classes()).toContain('h-7')
    expect(d.find('button').classes()).toContain('w-7')
    const a = await mountSuspended(IconButton, { props: { label: 'Open', href: 'https://x' }, slots: { default: () => 'x' } })
    expect(a.find('a').attributes('href')).toBe('https://x')
    expect(a.find('a').attributes('aria-label')).toBe('Open')
  })

  it('IconButton: target/rel pass through to the link form; _blank without rel defaults to noopener noreferrer', async () => {
    // explicit rel is kept verbatim
    const a = await mountSuspended(IconButton, { props: { label: 'Docs', href: 'https://x', target: '_blank', rel: 'noopener' }, slots: { default: () => 'x' } })
    expect(a.find('a').attributes('target')).toBe('_blank')
    expect(a.find('a').attributes('rel')).toBe('noopener')
    // bare target=_blank gets the safe default (tabnabbing)
    const b = await mountSuspended(IconButton, { props: { label: 'Docs', href: 'https://x', target: '_blank' }, slots: { default: () => 'x' } })
    expect(b.find('a').attributes('rel')).toBe('noopener noreferrer')
    // plain button form carries neither
    const c = await mountSuspended(IconButton, { props: { label: 'Copy', target: '_blank' }, slots: { default: () => 'x' } })
    expect(c.find('button').attributes('target')).toBeUndefined()
    expect(c.find('button').attributes('rel')).toBeUndefined()
    // the to (NuxtLink) link form passes them through too
    const n = await mountSuspended(IconButton, { props: { label: 'Docs', to: '/x', target: '_blank' }, slots: { default: () => 'x' } })
    const link = n.find('a')
    expect(link.attributes('href')).toBe('/x')
    expect(link.attributes('target')).toBe('_blank')
    expect(link.attributes('rel')).toBe('noopener noreferrer')
  })

  it('IconButton: fallthrough attrs land on the control; class/style stay on the layout wrapper (t1368)', async () => {
    let clicks = 0
    const w = await mountSuspended(IconButton, {
      props: { label: 'Menu' },
      attrs: { id: 'm1', 'data-testid': 'menu-btn', 'aria-haspopup': 'menu', 'aria-expanded': 'false', class: 'ml-auto', style: 'order: 2', onClick: () => { clicks++ } },
      slots: { default: () => 'x' },
    })
    const wrapper = w.element as HTMLElement
    const btn = w.find('button')
    // control carries identity, ARIA state and the listener
    expect(btn.attributes('id')).toBe('m1')
    expect(btn.attributes('data-testid')).toBe('menu-btn')
    expect(btn.attributes('aria-haspopup')).toBe('menu')
    expect(btn.attributes('aria-expanded')).toBe('false')
    expect(btn.classes()).not.toContain('ml-auto')
    // wrapper keeps the layout class/style and none of the control attrs
    expect(wrapper.classList.contains('ml-auto')).toBe(true)
    expect(wrapper.style.order).toBe('2')
    for (const a of ['id', 'data-testid', 'aria-expanded', 'aria-haspopup']) expect(wrapper.hasAttribute(a)).toBe(false)
    await btn.trigger('click')
    expect(clicks).toBe(1)
    // the component's own label still wins over a stray consumer aria-label
    const o = await mountSuspended(IconButton, { props: { label: 'Real' }, attrs: { 'aria-label': 'stray' }, slots: { default: () => 'x' } })
    expect(o.find('button').attributes('aria-label')).toBe('Real')
    // the link forms get the attrs too
    const a = await mountSuspended(IconButton, { props: { label: 'Open', href: 'https://x' }, attrs: { 'data-testid': 'open-link' }, slots: { default: () => 'x' } })
    expect(a.find('a').attributes('data-testid')).toBe('open-link')
  })

  it('IconButton: disabled swallows a consumer @click (listener is on the <button>, not the wrapper)', async () => {
    let clicks = 0
    const w = await mountSuspended(IconButton, { props: { label: 'Del', disabled: true }, attrs: { onClick: () => { clicks++ } }, slots: { default: () => 'x' } })
    await w.find('button').trigger('click')
    expect(clicks).toBe(0)
  })

  it('IconButton: aria-expanded="true" from the consumer hides the Tooltip bubble (menu open)', async () => {
    const w = await mountSuspended(IconButton, { props: { label: 'Menu' }, attrs: { 'aria-expanded': 'true' }, slots: { default: () => 'x' } })
    await w.trigger('mouseenter')
    await nextTick()
    expect(w.find('[role="tooltip"]').classes()).toContain('!opacity-0')
  })

  it('IconButton: aria-expanded flipping after mount (a real dropdown) still reaches the control and hides the bubble', async () => {
    const open = ref(false)
    const Host = defineComponent({ setup: () => () => h(IconButton, { label: 'Menu', 'aria-expanded': open.value ? 'true' : 'false' }, () => 'x') })
    const w = await mountSuspended(Host)
    const tip = () => w.find('[role="tooltip"]')
    expect(tip().classes()).not.toContain('!opacity-0')
    open.value = true
    await nextTick()
    expect(w.find('button').attributes('aria-expanded')).toBe('true')
    await new Promise((r) => setTimeout(r, 0)) // Tooltip's MutationObserver callback
    expect(tip().classes()).toContain('!opacity-0')
  })
})

describe('Select (t2108: label -> aria-label, compact size)', () => {
  it('passes label as aria-label and omits the attribute without one', async () => {
    const withLabel = await mountSuspended(Select, { props: { modelValue: 'a', label: 'project' }, slots: { default: () => [h('option', { value: 'a' }, 'a')] } })
    expect(withLabel.find('select').attributes('aria-label')).toBe('project')
    const bare = await mountSuspended(Select, { props: { modelValue: 'a' }, slots: { default: () => [h('option', { value: 'a' }, 'a')] } })
    expect(bare.find('select').attributes('aria-label')).toBeUndefined()
  })
  it('md by default; sm compacts the metrics only — surface and border stay the layer standard', async () => {
    const md = await mountSuspended(Select, { props: { modelValue: 'a' }, slots: { default: () => [h('option', { value: 'a' }, 'a')] } })
    const mdClasses = md.find('select').classes()
    expect(mdClasses).toContain('px-3')
    expect(mdClasses).toContain('text-sm')
    expect(md.find('svg').classes()).toContain('right-2.5')
    const sm = await mountSuspended(Select, { props: { modelValue: 'a', size: 'sm' }, slots: { default: () => [h('option', { value: 'a' }, 'a')] } })
    const smClasses = sm.find('select').classes()
    expect(smClasses).toContain('px-2.5')
    expect(smClasses).toContain('text-xs')
    expect(smClasses).toContain('bg-zinc-800') // same surface as md — size is geometry only
    expect(smClasses).not.toContain('text-sm')
    expect(sm.find('svg').classes()).toContain('right-2')
  })
  it('emits update:modelValue on change', async () => {
    const w = await mountSuspended(Select, { props: { modelValue: 'a' }, slots: { default: () => [h('option', { value: 'a' }, 'a'), h('option', { value: 'b' }, 'b')] } })
    await w.find('select').setValue('b')
    expect(w.emitted('update:modelValue')![0]).toEqual(['b'])
  })
})

describe('Tabs (t2110: tablist roles, roving tabindex, arrow keys)', () => {
  const tabs = [{ label: 'A', value: 'a' }, { label: 'B', value: 'b' }, { label: 'C', value: 'c' }]
  it('marks the tablist and only the selected tab as a Tab stop', async () => {
    const w = await mountSuspended(Tabs, { props: { tabs, modelValue: 'b' } })
    expect(w.find('[role="tablist"]').exists()).toBe(true)
    const btns = w.findAll('[role="tab"]')
    expect(btns.map((b) => b.attributes('aria-selected'))).toEqual(['false', 'true', 'false'])
    expect(btns.map((b) => b.attributes('tabindex'))).toEqual(['-1', '0', '-1'])
  })
  it('ArrowRight/ArrowLeft select the next/previous tab and wrap around', async () => {
    const w = await mountSuspended(Tabs, { props: { tabs, modelValue: 'c' } })
    await w.findAll('[role="tab"]')[2]!.trigger('keydown', { key: 'ArrowRight' })
    expect(w.emitted('update:modelValue')![0]).toEqual(['a'])
    await w.findAll('[role="tab"]')[2]!.trigger('keydown', { key: 'ArrowLeft' })
    expect(w.emitted('update:modelValue')![1]).toEqual(['b'])
  })
  it('click selects', async () => {
    const w = await mountSuspended(Tabs, { props: { tabs, modelValue: 'a' } })
    await w.findAll('[role="tab"]')[1]!.trigger('click')
    expect(w.emitted('update:modelValue')![0]).toEqual(['b'])
  })
})

describe('Input / Select keep a visible keyboard focus ring (t2110)', () => {
  // focus:outline-none also suppresses base.css :focus-visible, so the control must draw its own ring.
  it('Input and Select carry focus-visible:ring-2; Select md is h-9 like Input/Btn', async () => {
    const i = await mountSuspended(Input, { props: { modelValue: '' } })
    expect(i.find('input').classes()).toContain('focus-visible:ring-2')
    const s = await mountSuspended(Select, { props: { modelValue: 'a' }, slots: { default: () => [h('option', { value: 'a' }, 'a')] } })
    expect(s.find('select').classes()).toContain('focus-visible:ring-2')
    expect(s.find('select').classes()).toContain('h-9')
  })
})

describe('Input (t2153: min/max pass-through + month type) / Field (t2153: error line)', () => {
  it('Input: min/max land as native attributes and are omitted without props', async () => {
    const bounded = await mountSuspended(Input, { props: { modelValue: '5', type: 'number', min: 1, max: 99 } })
    expect(bounded.find('input').attributes('type')).toBe('number')
    expect(bounded.find('input').attributes('min')).toBe('1')
    expect(bounded.find('input').attributes('max')).toBe('99')
    const bare = await mountSuspended(Input, { props: { modelValue: 'x' } })
    expect(bare.find('input').attributes('min')).toBeUndefined()
    expect(bare.find('input').attributes('max')).toBeUndefined()
  })
  it('Input: type=month is allowed and emits update:modelValue on input', async () => {
    const w = await mountSuspended(Input, { props: { modelValue: '2026-11', type: 'month', max: '2026-11' } })
    expect(w.find('input').attributes('type')).toBe('month')
    expect(w.find('input').attributes('max')).toBe('2026-11')
    await w.find('input').setValue('2026-10')
    expect(w.emitted('update:modelValue')![0]).toEqual(['2026-10'])
  })
  it('Field: the label wraps the control, and error renders a red line only when given', async () => {
    const plain = await mountSuspended(Field, { props: { label: 'เดือนละ' }, slots: { default: () => [h(Input, { props: { modelValue: '1', type: 'number' } })] } })
    const label = plain.find('label')
    expect(label.exists()).toBe(true)
    expect(label.find('input').exists()).toBe(true) // a11y: control inside its label (t192)
    expect(plain.findAll('p').some(p => p.classes().includes('text-red-400'))).toBe(false)
    const bad = await mountSuspended(Field, { props: { label: 'เดือนละ', error: 'ต้องมากกว่า 0' }, slots: { default: () => [h(Input, { props: { modelValue: '0', type: 'number' } })] } })
    expect(bad.find('label').text()).toContain('ต้องมากกว่า 0')
    expect(bad.findAll('p').some(p => p.classes().includes('text-red-400'))).toBe(true)
  })
})

describe('Tailwind 4 scale (t1839: v3 `*-sm` utilities render one step larger under v4)', () => {
  it('Drawer: backdrop uses backdrop-blur-xs (4px, the v3 blur-sm look), not backdrop-blur-sm (8px in v4)', async () => {
    const { default: Drawer } = await import('../../app/components/Drawer.vue')
    const w = await mountSuspended(Drawer, { props: { modelValue: true, label: 'Filters' }, attachTo: document.body })
    try {
      const backdrop = document.body.querySelector('[role="dialog"]')?.previousElementSibling
      expect(backdrop?.classList.contains('backdrop-blur-xs')).toBe(true)
      expect(backdrop?.classList.contains('backdrop-blur-sm')).toBe(false)
    } finally { w.unmount() }
  })
  // Policy: the layer never uses the `-sm` step of these scales (v4 `-xs` = the v3 `-sm` look), so a v3 copy can't slip in.
  it('layer components carry no v3-scale `-sm` blur/shadow/rounded utilities (copied v3 markup would render bigger)', async () => {
    const { readdirSync, readFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    const dir = join(process.cwd(), 'app/components')
    const bad = /(?<![\w-])(?:backdrop-blur|blur|drop-shadow|shadow|rounded(?:-(?:[tblrse]|tl|tr|bl|br|ss|se|es|ee))?)-sm(?![\w-])/
    const hits = readdirSync(dir).filter(f => f.endsWith('.vue'))
      .filter(f => bad.test(readFileSync(join(dir, f), 'utf8')))
    expect(hits).toEqual([])
  })
})
