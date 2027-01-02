// Toast state for <Toast :message="toast.message" :action="toast.action" />. Shared across the app via useState.
//   toast.show('Saved')
//   toast.show('Moved to Closed', { action: { label: 'Undo', run: () => moveBack() } })
export interface ToastAction { label: string; run: () => void }
interface ShownAction extends ToastAction { hold: (on: boolean) => void }

const PLAIN_MS = 2500
const ACTION_MS = 8000 // time to read it, decide and reach the button
// One timer for the one shared message: with a timer per useToast() call, an older toast of another component cleared this one early
let timer: ReturnType<typeof setTimeout> | undefined

export function useToast() {
  const message = useState<string>('nb-toast-message', () => '')
  const action = useState<ShownAction | null>('nb-toast-action', () => null)
  function hide() {
    clearTimeout(timer)
    message.value = ''
    action.value = null
  }
  function show(msg: string, options: number | { ms?: number; action?: ToastAction } = {}) {
    const { ms, action: wanted } = typeof options === 'number' ? { ms: options, action: undefined } : options
    const shownFor = ms ?? (wanted ? ACTION_MS : PLAIN_MS)
    const start = () => { clearTimeout(timer); timer = setTimeout(hide, shownFor) }
    message.value = msg
    action.value = wanted
      ? { label: wanted.label, run: () => { hide(); wanted.run() }, hold: (on) => { if (on) clearTimeout(timer); else if (message.value) start() } }
      : null
    start()
  }
  // reactive → `toast.message` unwraps in templates (<Toast :message="toast.message" />)
  return reactive({ message, action, show, hide })
}
