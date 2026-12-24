// Copy text with a fallback: navigator.clipboard is missing outside a secure context (plain http over a LAN or VPN)
// and can reject (permission, a WebView, an iOS gesture rule); the hidden-textarea execCommand path still works there.

/** Copy `text`; resolves to whether the copy happened, so a UI never says "copied" for one that did not.
 * Call it straight from the click handler: after an await the browser no longer counts it as the user's tap. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch { /* fall through to the legacy path */ }
  const focused = document.activeElement
  const ta = document.createElement('textarea')
  try {
    ta.value = text
    ta.setAttribute('readonly', '') // no on-screen keyboard
    // pinned inside the viewport (iOS scrolls to a selected field that sits off-screen), 16px (below that iOS zooms in)
    ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;font-size:16px'
    // a modal <dialog> makes everything outside it inert: the field must sit inside the open one to take the selection
    const dialog = focused?.closest?.('dialog[open]')
    ;(dialog ?? document.body).appendChild(ta)
    ta.select()
    ta.setSelectionRange(0, text.length)
    return document.execCommand('copy')
  } catch {
    return false
  } finally {
    ta.remove()
    // the textarea took focus: hand it back, or an open dialog loses its place
    if (focused instanceof HTMLElement) focused.focus({ preventScroll: true })
  }
}
