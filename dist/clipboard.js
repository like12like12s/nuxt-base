// Copy text with a fallback: navigator.clipboard is missing outside a secure context (plain http over a LAN or VPN)
// and can reject (permission, a WebView, an iOS gesture rule); the hidden-textarea execCommand path still works there.
/** The open modal <dialog> the page is behind. The focus says which one; Safari does not focus a tapped button, so
 * without it the last modal one. */
function modalDialog(focused) {
    const inside = focused?.closest('dialog[open]');
    if (inside)
        return inside;
    try {
        return [...document.querySelectorAll('dialog:modal')].at(-1) ?? null;
    }
    catch {
        return null; /* no :modal */
    }
}
/** Copy `text`; resolves to whether the copy happened, so a UI never says "copied" for one that did not.
 * Call it straight from the click handler: after an await the browser no longer counts it as the user's tap. */
export async function copyText(text) {
    try {
        if (navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(text);
            return true;
        }
    }
    catch { /* fall through to the legacy path */ }
    const focused = document.activeElement;
    const ta = document.createElement('textarea');
    // execCommand can say true with nothing selected: write the text in the copy event itself, and count only that or a
    // field that really took the focus
    let wrote = false;
    const onCopy = (e) => {
        if (!e.clipboardData)
            return;
        e.clipboardData.setData('text/plain', text);
        e.preventDefault();
        wrote = true;
    };
    try {
        ta.value = text;
        ta.setAttribute('readonly', ''); // no on-screen keyboard
        // pinned inside the viewport (iOS scrolls to a selected field that sits off-screen), 16px (below that iOS zooms in)
        ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;font-size:16px';
        (modalDialog(focused) ?? document.body).appendChild(ta);
        ta.focus({ preventScroll: true });
        ta.select();
        ta.setSelectionRange(0, text.length);
        const took = document.activeElement === ta;
        document.addEventListener('copy', onCopy, true);
        return document.execCommand('copy') && (wrote || took);
    }
    catch {
        return false;
    }
    finally {
        document.removeEventListener('copy', onCopy, true);
        ta.remove();
        // the textarea took focus: hand it back, or an open dialog loses its place
        if (focused instanceof HTMLElement)
            focused.focus({ preventScroll: true });
    }
}
