import { describe, it, expect, afterEach } from 'vitest'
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
import Skeleton from '../../app/components/Skeleton.vue'
import { skeletonItems } from '../../app/utils/skeleton'
import ConfirmModal from '../../app/components/ConfirmModal.vue'
import Dropdown from '../../app/components/Dropdown.vue'
import Select from '../../app/components/Select.vue'
import Input from '../../app/components/Input.vue'
import Field from '../../app/components/Field.vue'
import Tabs from '../../app/components/Tabs.vue'
import HelpPopover from '../../app/components/HelpPopover.vue'
import UiHint from '../../app/components/UiHint.vue'
import Slider from '../../app/components/Slider.vue'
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

describe('Skeleton (t3729: the real component, masked)', () => {
  it('renders the real markup inert + aria-hidden with one status label, and marks text runs when there is no Highlight API', async () => {
    const w = await mountSuspended(Skeleton, { props: { loading: true }, slots: { default: () => h('div', { class: 'card' }, [h('h3', 'Project name'), h('button', 'Open')]) } })
    const mask = w.find('.nb-skeleton')
    expect(mask.exists()).toBe(true)
    expect(mask.attributes('inert')).toBeDefined()
    expect(mask.attributes('aria-hidden')).toBe('true')
    expect(mask.find('.card h3').exists()).toBe(true)
    expect(w.findAll('[role="status"]')).toHaveLength(1)
    await nextTick()
    expect(mask.find('h3').attributes('data-skeleton-text')).toBeDefined()
  })
  it('shows the slot as is once loaded', async () => {
    const w = await mountSuspended(Skeleton, { props: { loading: false }, slots: { default: () => h('p', 'real') } })
    expect(w.find('.nb-skeleton').exists()).toBe(false)
    expect(w.find('p').attributes('data-skeleton-text')).toBeUndefined()
    expect(w.text()).toBe('real')
  })
  it('skeletonItems gives n copies with stable unique ids', () => {
    const rows = skeletonItems({ name: 'Somchai' }, 3)
    expect(rows.map(r => r.id)).toEqual(['skeleton-0', 'skeleton-1', 'skeleton-2'])
    expect(rows[2]!.name).toBe('Somchai')
    expect(skeletonItems((i) => ({ n: i }), 2).map(r => r.n)).toEqual([0, 1])
  })
})

describe('AsyncState order (loading → error → empty → content)', () => {
  it('shows the skeleton, never the empty state, while pending', async () => {
    const w = await mountSuspended(AsyncState, { props: { pending: true, empty: true }, slots: { default: () => 'content' } })
    expect(w.find('[role="status"]').exists()).toBe(true)
    expect(w.text()).not.toContain('ยังไม่มีข้อมูล')
    expect(w.text()).not.toContain('content')
  })
  it('placeholder: the first load renders the slot itself as the skeleton (real shape), not grey rows', async () => {
    const w = await mountSuspended(AsyncState, { props: { pending: true, placeholder: true, empty: true }, slots: { default: () => h('ul', [h('li', 'row')]) } })
    expect(w.find('.nb-skeleton ul li').exists()).toBe(true)
    expect(w.find('.animate-pulse').exists()).toBe(false)
    expect(w.text()).not.toContain('ยังไม่มีข้อมูล')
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

describe('Select: accessible name (t6938)', () => {
  it('keeps an aria-label passed as an attribute; label sets it too', async () => {
    const a = await mountSuspended(Select, { props: { modelValue: 'a' }, attrs: { 'aria-label': 'Sort' } })
    expect(a.find('select').attributes('aria-label')).toBe('Sort')
    const b = await mountSuspended(Select, { props: { modelValue: 'a', label: 'Sort' } })
    expect(b.find('select').attributes('aria-label')).toBe('Sort')
  })
})

describe('Tooltip / IconButton (t1308: icon-only controls need a tooltip + aria-label)', () => {
  // the bubble is teleported to <body> and exists only while shown (t2546) — query the document, not the wrapper
  const bubble = () => document.body.querySelector<HTMLElement>('[role="tooltip"]')
  const wait = () => new Promise((r) => setTimeout(r, 25)).then(() => nextTick())
  const rect = (top: number, left: number, width: number, height: number) =>
    ({ top, left, width, height, bottom: top + height, right: left + width, x: left, y: top, toJSON: () => {} }) as DOMRect
  // geometry: trigger rect on the root, bubble size via the prototype (the bubble only mounts on hover)
  function geometry(root: Element, r: DOMRect, tip: { w: number; h: number }, vw = 375, vh = 812) {
    return [
      vi.spyOn(root, 'getBoundingClientRect').mockReturnValue(r),
      vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(tip.w),
      vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(tip.h),
      vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(vw),
      vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(vh),
    ]
  }
  afterEach(() => { vi.restoreAllMocks() })

  it('Tooltip: nothing at rest; a body-level role=tooltip bubble on hover AND on keyboard focus', async () => {
    const w = await mountSuspended(Tooltip, { props: { label: 'คัดลอก' }, slots: { default: () => h('button', { type: 'button' }, '×') } })
    expect(w.text()).toContain('×')
    expect(bubble()).toBeNull()
    await w.trigger('mouseenter')
    expect(bubble()?.textContent?.trim()).toBe('คัดลอก')
    expect(bubble()?.parentElement).toBe(document.body) // teleported: no overflow ancestor can clip it
    expect(bubble()?.classList.contains('fixed')).toBe(true)
    await w.trigger('mouseleave')
    expect(bubble()).toBeNull()
    await w.find('button').trigger('focusin')
    expect(bubble()?.textContent?.trim()).toBe('คัดลอก')
    await w.find('button').trigger('focusout')
    expect(bubble()).toBeNull()
    w.unmount()
  })

  it('Tooltip: a touch tap shows no bubble, also when the focus comes back later; mouse and keyboard still do (t6938)', async () => {
    const w = await mountSuspended(Tooltip, { props: { label: 'ลบ' }, slots: { default: () => h('button', { type: 'button' }, '×') }, attachTo: document.body })
    const btn = w.find('button')
    const pointer = (el: Element, type: string, pointerType: string) => el.dispatchEvent(new PointerEvent(type, { pointerType, bubbles: type === 'pointerdown' }))
    const tap = async () => {
      pointer(w.element, 'pointerenter', 'touch'); pointer(btn.element, 'pointerdown', 'touch')
      await w.trigger('mouseenter'); await btn.trigger('focusin')
    }
    await tap()
    expect(bubble()).toBeNull()
    await btn.trigger('focusout'); await btn.trigger('focusin') // a dialog opened by the tap closes
    expect(bubble()).toBeNull()
    await btn.trigger('focusout')
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' })); await btn.trigger('focusin')
    expect(bubble()).not.toBeNull()
    await tap() // a tap ends the one the keyboard opened
    expect(bubble()).toBeNull()
    await w.trigger('mouseleave')
    pointer(w.element, 'pointerenter', 'mouse'); await w.trigger('mouseenter')
    expect(bubble()).not.toBeNull()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift' })) // the last input is kept per document: back to the keyboard
    w.unmount()
  })

  it('Tooltip: inside an overflow:hidden container the bubble is still outside it (t2546, video-agent MediaBin)', async () => {
    const Host = defineComponent({ setup: () => () => h('div', { class: 'overflow-hidden h-4', 'data-pane': '' }, [h(Tooltip, { label: 'Delete clip' }, () => h('button', 'x'))]) })
    const w = await mountSuspended(Host)
    await w.findComponent(Tooltip).trigger('mouseenter') // mouseenter does not bubble: it fires on the wrapper itself
    const tip = bubble()
    expect(tip).not.toBeNull()
    expect(tip!.closest('[data-pane]')).toBeNull()
    w.unmount()
    expect(bubble()).toBeNull() // unmounting the trigger takes the bubble with it
  })

  it('Tooltip: document scroll/resize listeners exist only while a bubble is shown (t2546)', async () => {
    const add = vi.spyOn(document, 'addEventListener')
    const remove = vi.spyOn(document, 'removeEventListener')
    const ws = await Promise.all([1, 2, 3].map((i) => mountSuspended(Tooltip, { props: { label: `t${i}` }, slots: { default: () => 'x' } })))
    const scrollAdds = () => add.mock.calls.filter(([t]) => t === 'scroll').length
    expect(scrollAdds()).toBe(0) // 3 mounted, none hovered -> no listeners, no layout reads
    await ws[0]!.trigger('mouseenter')
    expect(scrollAdds()).toBe(1)
    await ws[0]!.trigger('mouseleave')
    expect(remove.mock.calls.filter(([t]) => t === 'scroll').length).toBe(1)
    for (const w of ws) w.unmount()
  })

  it('Tooltip: side=bottom places the bubble below the trigger', async () => {
    const w = await mountSuspended(Tooltip, { props: { label: 'x', side: 'bottom' }, slots: { default: () => '×' } })
    geometry(w.element, rect(400, 200, 28, 28), { w: 30, h: 24 })
    await w.trigger('mouseenter')
    expect(parseFloat(bubble()!.style.top)).toBe(428 + 6)
    expect(parseFloat(bubble()!.style.left)).toBe(200 + 14 - 15)
    w.unmount()
  })

  it('Tooltip: a fully visible trigger gets the bubble centred above it', async () => {
    const w = await mountSuspended(Tooltip, { props: { label: 'Copy URL' }, slots: { default: () => '×' } })
    geometry(w.element, rect(400, 200, 28, 28), { w: 58, h: 24 })
    await w.trigger('mouseenter')
    expect(parseFloat(bubble()!.style.top)).toBe(400 - 24 - 6)
    expect(parseFloat(bubble()!.style.left)).toBe(200 + 14 - 29)
    expect(bubble()!.style.visibility).toBe('')
    w.unmount()
  })

  it('Tooltip: clamps inside the viewport at the right edge (390px, t1307 follow-up) and flips below when there is no room above', async () => {
    const w = await mountSuspended(Tooltip, { props: { label: 'ชนิดของโน้ตที่จะสร้าง' }, slots: { default: () => '×' } })
    geometry(w.element, rect(20, 340, 32, 20), { w: 140, h: 24 }, 390)
    await w.trigger('mouseenter')
    // unclamped centred bubble would end at 340+16+70=426 > 382 — clamped to viewport-8
    expect(parseFloat(bubble()!.style.left)).toBe(390 - 8 - 140)
    expect(parseFloat(bubble()!.style.top)).toBe(40 + 6) // 20px of room above < 24+8 -> flipped below
    w.unmount()
  })

  it('Tooltip: clamps the vertical axis too — a below-the-fold trigger leaves no bubble hanging past the viewport bottom (t1329)', async () => {
    const w = await mountSuspended(Tooltip, { props: { label: 'Remove' }, slots: { default: () => '×' } })
    // trigger at y=830 on a 375x812 phone: the bubble above it (800..824) still pokes past 812
    geometry(w.element, rect(830, 299, 28, 28), { w: 58, h: 24 })
    await w.trigger('mouseenter')
    expect(parseFloat(bubble()!.style.top)).toBe(812 - 8 - 24)
    w.unmount()
  })

  it('Tooltip: a scroll while shown repositions the bubble (one rAF per frame)', async () => {
    const w = await mountSuspended(Tooltip, { props: { label: 'Copy' }, slots: { default: () => '×' } })
    const spies = geometry(w.element, rect(400, 200, 28, 28), { w: 58, h: 24 })
    await w.trigger('mouseenter')
    spies[0]!.mockReturnValue(rect(300, 200, 28, 28))
    document.dispatchEvent(new Event('scroll'))
    await new Promise((r) => requestAnimationFrame(() => r(null)))
    expect(parseFloat(bubble()!.style.top)).toBe(300 - 24 - 6)
    w.unmount()
  })

  it('Tooltip: hides itself while the trigger menu is open (aria-expanded, t1307 follow-up)', async () => {
    const w = await mountSuspended(Tooltip, { props: { label: 'เมนู' }, slots: { default: () => h('button', { type: 'button' }, 'm') } })
    const btn = w.find('button').element
    await w.trigger('mouseenter')
    expect(bubble()).not.toBeNull()
    btn.setAttribute('aria-expanded', 'true')
    await wait()
    expect(bubble()).toBeNull()
    btn.setAttribute('aria-expanded', 'false')
    await wait()
    expect(bubble()).not.toBeNull()
    w.unmount()
  })

  it('Tooltip: long labels wrap within a capped width instead of overflowing the viewport (t1325)', async () => {
    const w = await mountSuspended(Tooltip, { props: { label: '/a/very/long/file/path/that/would/overflow.png' }, slots: { default: () => '×' } })
    await w.trigger('mouseenter')
    const cls = bubble()!.classList
    expect(cls.contains('max-w-[min(20rem,calc(100vw-16px))]')).toBe(true)
    expect(cls.contains('break-words')).toBe(true)
    expect(cls.contains('whitespace-nowrap')).toBe(false)
    w.unmount()
  })

  it('Dropdown: the icon-only trigger carries a real Tooltip and aria-label, not a native title (t1308, t2151)', async () => {
    const w = await mountSuspended(Dropdown, { props: { label: 'More actions' }, slots: { default: () => h('div', 'item') } })
    const btn = w.find('button')
    expect(btn.attributes('aria-label')).toBe('More actions')
    expect(btn.attributes('title')).toBeUndefined() // native title double-bubbles on top of the Tooltip
    await btn.trigger('focusin')
    expect(bubble()?.textContent?.trim()).toBe('More actions')
    w.unmount()
  })

  it('Dropdown: a custom #trigger (visible text / own tooltip) skips the Tooltip wrapper', async () => {
    const w = await mountSuspended(Dropdown, { props: { label: 'More actions' }, slots: { default: () => h('div', 'item'), trigger: () => h('span', 'Actions ▾') } })
    await w.find('button').trigger('focusin')
    expect(bubble()).toBeNull()
    expect(w.text()).toContain('Actions ▾')
    expect(w.find('button').attributes('aria-expanded')).toBe('false')
    w.unmount()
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
    await w.find('button').trigger('focusin')
    expect(bubble()?.textContent?.trim()).toBe('More actions')
    w.unmount()
  })

  it('Dropdown: an explicit label drives both the icon-only aria-label and the tooltip from one source (t1308)', async () => {
    // non-default value: a divergence between the two bindings must not hide behind the fallback
    const w = await mountSuspended(Dropdown, { props: { label: 'เมนู' }, slots: { default: () => h('div', 'item') } })
    expect(w.find('button').attributes('aria-label')).toBe('เมนู')
    await w.find('button').trigger('focusin')
    expect(bubble()?.textContent?.trim()).toBe('เมนู')
    w.unmount()
  })

  it('Dropdown: opening the menu hides the trigger tooltip (aria-expanded reaches the Tooltip observer)', async () => {
    const w = await mountSuspended(Dropdown, { props: { label: 'More actions' }, slots: { default: () => h('div', 'item') } })
    await w.findComponent(Tooltip).trigger('mouseenter')
    expect(bubble()).not.toBeNull()
    await w.find('button').trigger('click')
    expect(w.find('button').attributes('aria-expanded')).toBe('true')
    await wait()
    expect(bubble()).toBeNull()
    w.unmount()
  })

  it('IconButton: label becomes aria-label + the tooltip, with no visible text', async () => {
    const w = await mountSuspended(IconButton, { props: { label: 'ลบ' }, slots: { default: () => 'svg' } })
    const btn = w.find('button')
    expect(btn.attributes('aria-label')).toBe('ลบ')
    expect(btn.attributes('type')).toBe('button')
    expect(btn.text()).toBe('svg') // only the icon slot — no stray visible label
    await w.trigger('mouseenter')
    expect(bubble()?.textContent?.trim()).toBe('ลบ')
    w.unmount()
  })

  it('IconButton: no native title next to the Tooltip bubble (t2163 double bubble) — not even a consumer-passed one', async () => {
    const w = await mountSuspended(IconButton, { props: { label: 'ลบ' }, attrs: { title: 'stray' }, slots: { default: () => 'x' } })
    expect(w.find('button').attributes('title')).toBeUndefined()
    // the bubble still carries the label — the accessible name and the visible hint stay one source
    await w.trigger('mouseenter')
    expect(bubble()?.textContent?.trim()).toBe('ลบ')
    w.unmount()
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
    expect(bubble()).toBeNull()
    w.unmount()
  })

  it('IconButton: aria-expanded flipping after mount (a real dropdown) still reaches the control and hides the bubble', async () => {
    const open = ref(false)
    const Host = defineComponent({ setup: () => () => h(IconButton, { label: 'Menu', 'aria-expanded': open.value ? 'true' : 'false' }, () => 'x') })
    const w = await mountSuspended(Host)
    await w.findComponent(Tooltip).trigger('mouseenter')
    expect(bubble()).not.toBeNull()
    open.value = true
    await nextTick()
    expect(w.find('button').attributes('aria-expanded')).toBe('true')
    await wait() // Tooltip's MutationObserver callback
    expect(bubble()).toBeNull()
    w.unmount()
  })
})

describe('Select (t2546: attrs land on the native <select>)', () => {
  const opts = () => [h('option', { value: 'a' }, 'a'), h('option', { value: 'b' }, 'b')]
  it('disabled / name / data-* / listeners reach the <select>; class/style stay on the wrapper', async () => {
    let focus = 0
    const w = await mountSuspended(Select, {
      props: { modelValue: 'a' },
      attrs: { disabled: true, name: 'mode', 'data-testid': 'mode-select', class: 'w-40', style: 'order: 2' },
      slots: { default: opts },
    })
    const sel = w.find('select')
    expect(sel.attributes('disabled')).toBeDefined()
    expect((sel.element as HTMLSelectElement).disabled).toBe(true)
    expect(sel.attributes('name')).toBe('mode')
    expect(sel.attributes('data-testid')).toBe('mode-select')
    expect(sel.classes()).toContain('disabled:opacity-50')
    expect(sel.classes()).not.toContain('w-40')
    const root = w.element as HTMLElement
    expect(root.classList.contains('w-40')).toBe(true)
    expect(root.style.order).toBe('2')
    for (const a of ['disabled', 'name', 'data-testid']) expect(root.hasAttribute(a)).toBe(false)
    // test-utils skips events on disabled controls — the listener check needs an enabled one
    const e = await mountSuspended(Select, { props: { modelValue: 'a' }, attrs: { onFocus: () => { focus++ } }, slots: { default: opts } })
    await e.find('select').trigger('focus')
    expect(focus).toBe(1)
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
  // WCAG 1.4.11 field boundary >= 3:1 (lens BORDER-004): zinc-500 is 4.1/3.7/3.1:1 on zinc-950/900/800,
  // zinc-700 only 1.9/1.7/1.4:1 (t3798).
  it('Input and Select draw a border-zinc-500 boundary, not zinc-700', async () => {
    const i = await mountSuspended(Input, { props: { modelValue: '' } })
    const s = await mountSuspended(Select, { props: { modelValue: 'a' }, slots: { default: () => [h('option', { value: 'a' }, 'a')] } })
    for (const c of [i.find('input').classes(), s.find('select').classes()]) {
      expect(c).toContain('border-zinc-500')
      expect(c).not.toContain('border-zinc-700')
    }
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

describe('Popovers escape overflow containers; listeners only while open (t3424)', () => {
  const tick = () => new Promise((r) => setTimeout(r, 25)).then(() => nextTick())
  const pane = (child: ReturnType<typeof h>) => defineComponent({ setup: () => () => h('div', { class: 'overflow-hidden h-4', 'data-pane': '' }, [child]) })
  const docAdds = (spy: ReturnType<typeof vi.spyOn>, type: string) => spy.mock.calls.filter(([t]) => t === type).length
  afterEach(() => { vi.restoreAllMocks() })

  it('Dropdown: menu is a body-level fixed element outside the clipping pane; click-away/keydown only while open', async () => {
    const add = vi.spyOn(document, 'addEventListener')
    const remove = vi.spyOn(document, 'removeEventListener')
    const w = await mountSuspended(pane(h(Dropdown, { label: 'Row actions' }, { default: () => h('button', { 'data-item': '' }, 'Edit') })))
    expect(docAdds(add, 'click') + docAdds(add, 'keydown')).toBe(0) // at rest: nothing on document
    await w.find('button[aria-label="Row actions"]').trigger('click')
    const menu = document.body.querySelector<HTMLElement>('[role="menu"]')
    expect(menu).not.toBeNull()
    expect(w.element.contains(menu)).toBe(false) // teleported (Transition is stubbed in tests, so not a direct body child)
    expect(menu!.classList.contains('fixed')).toBe(true)
    expect(menu!.closest('[data-pane]')).toBeNull()
    expect(docAdds(add, 'click')).toBe(1)
    expect(docAdds(add, 'scroll')).toBe(1)
    // a click inside the teleported menu is not an outside click
    menu!.querySelector<HTMLElement>('[data-item]')!.click()
    await tick()
    expect(document.body.querySelector('[role="menu"]')).not.toBeNull()
    document.body.click()
    await tick()
    expect(document.body.querySelector('[role="menu"]')).toBeNull()
    expect(docAdds(remove, 'click')).toBe(1)
    expect(docAdds(remove, 'keydown')).toBe(1)
    w.unmount()
  })

  it('Dropdown: Esc closes; unmount while open removes the menu and its listeners', async () => {
    const add = vi.spyOn(document, 'addEventListener')
    const remove = vi.spyOn(document, 'removeEventListener')
    const w = await mountSuspended(Dropdown, { slots: { default: () => h('div', 'item') } })
    await w.find('button').trigger('click')
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await tick()
    expect(document.body.querySelector('[role="menu"]')).toBeNull()
    await w.find('button').trigger('click')
    expect(document.body.querySelector('[role="menu"]')).not.toBeNull()
    w.unmount()
    await tick()
    expect(document.body.querySelector('[role="menu"]')).toBeNull()
    expect(docAdds(remove, 'click')).toBe(docAdds(add, 'click')) // every open's listener came off again
  })

  it('Dropdown: align=right lines the menu up with the trigger right edge, clamped and flipped inside the viewport', async () => {
    const w = await mountSuspended(Dropdown, { slots: { default: () => h('div', 'item') } })
    const rect = (top: number, left: number, width: number, height: number) =>
      ({ top, left, width, height, bottom: top + height, right: left + width, x: left, y: top, toJSON: () => {} }) as DOMRect
    vi.spyOn(w.element as HTMLElement, 'getBoundingClientRect').mockReturnValue(rect(100, 300, 36, 36))
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(180)
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(120)
    vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(375)
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(812)
    await w.find('button').trigger('click')
    await tick()
    const menu = document.body.querySelector<HTMLElement>('[role="menu"]')!
    expect(menu.style.left).toBe('156px') // 336 - 180
    expect(menu.style.top).toBe('140px') // below: 136 + 4
    await w.find('button').trigger('click')
    vi.spyOn(w.element as HTMLElement, 'getBoundingClientRect').mockReturnValue(rect(760, 0, 36, 36))
    await w.find('button').trigger('click')
    await tick()
    const m2 = document.body.querySelector<HTMLElement>('[role="menu"]')!
    expect(m2.style.left).toBe('8px') // clamped at the left edge
    expect(m2.style.top).toBe('636px') // no room below -> above: 760 - 4 - 120
    w.unmount()
  })

  it('HelpPopover: panel teleported out of the pane; no document listener at rest or after unmount (old one leaked per mount)', async () => {
    const add = vi.spyOn(document, 'addEventListener')
    const remove = vi.spyOn(document, 'removeEventListener')
    const ws = await Promise.all([1, 2].map(() => mountSuspended(pane(h(HelpPopover, { title: 'Legend' }, () => h('li', 'row'))))))
    expect(docAdds(add, 'click')).toBe(0)
    const w = ws[0]!
    await w.find('button').trigger('click')
    const panel = document.body.querySelector<HTMLElement>('[role="dialog"][aria-label="Legend"]')
    expect(panel).not.toBeNull()
    expect(w.element.contains(panel)).toBe(false)
    expect(panel!.closest('[data-pane]')).toBeNull()
    expect(docAdds(add, 'click')).toBe(1)
    // a click on any other `div.relative.inline-block` on the page used to count as "inside" and kept it open
    const other = document.body.appendChild(Object.assign(document.createElement('div'), { className: 'relative inline-block' }))
    other.click()
    other.remove()
    await tick()
    expect(document.body.querySelector('[role="dialog"]')).toBeNull()
    expect(docAdds(remove, 'click')).toBe(1)
    await w.find('button').trigger('click')
    document.body.querySelector<HTMLElement>('[role="dialog"] li')!.click() // inside the panel: stays open
    await tick()
    expect(document.body.querySelector('[role="dialog"]')).not.toBeNull()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await tick()
    expect(document.body.querySelector('[role="dialog"]')).toBeNull()
    for (const x of ws) x.unmount()
    expect(docAdds(add, 'click')).toBe(docAdds(remove, 'click'))
  })

  it('UiHint: bubble teleported out of the pane, flips below the icon near the top; listeners only while open', async () => {
    const add = vi.spyOn(document, 'addEventListener')
    const w = await mountSuspended(pane(h(UiHint, { message: 'Database path' })))
    expect(docAdds(add, 'mousedown')).toBe(0)
    const icon = w.find('span.relative.inline-flex').element as HTMLElement
    vi.spyOn(icon, 'getBoundingClientRect').mockReturnValue({ top: 10, left: 4, width: 14, height: 14, bottom: 24, right: 18, x: 4, y: 10, toJSON: () => {} } as DOMRect)
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(224)
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(40)
    vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(375)
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(812)
    await w.find('button').trigger('click')
    await tick()
    const b = document.body.querySelector<HTMLElement>('[role="tooltip"]')!
    expect(w.element.contains(b)).toBe(false)
    expect(b.closest('[data-pane]')).toBeNull()
    expect(b.style.left).toBe('8px') // clamped at the left edge
    expect(b.style.top).toBe('32px') // no room above (10 - 8 - 40 < 8) -> below: 24 + 8
    expect((b.firstElementChild as HTMLElement).style.left).toBe('10px') // arrow re-aimed at the icon (11 - 8, min 10)
    expect(docAdds(add, 'mousedown')).toBe(1)
    document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    await tick()
    expect(document.body.querySelector('[role="tooltip"]')).toBeNull()
    w.unmount()
  })
})

describe('Slider (t3424: attrs land on the native range input)', () => {
  it('disabled / name / data-* reach the <input>; class/style stay on the wrapper; disabled hides reset', async () => {
    const w = await mountSuspended(Slider, {
      props: { modelValue: 20, label: 'Gain' },
      attrs: { disabled: true, name: 'gain', 'data-testid': 'gain', class: 'w-40', style: 'order: 2' },
    })
    const input = w.find('input[type="range"]')
    expect((input.element as HTMLInputElement).disabled).toBe(true)
    expect(input.attributes('name')).toBe('gain')
    expect(input.attributes('data-testid')).toBe('gain')
    expect(input.classes()).not.toContain('w-40')
    const root = w.element as HTMLElement
    expect(root.classList.contains('w-40')).toBe(true)
    expect(root.style.order).toBe('2')
    for (const a of ['disabled', 'name', 'data-testid']) expect(root.hasAttribute(a)).toBe(false)
    expect(w.find('button').exists()).toBe(false) // reset would still change a disabled value
    const e = await mountSuspended(Slider, { props: { modelValue: 20, label: 'Gain' } })
    expect(e.find('button[aria-label="คืนค่า Gain"]').exists()).toBe(true)
  })
})
