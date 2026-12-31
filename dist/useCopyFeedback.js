// "Copied" state for a copy button (or a list of them), per component: two components never share it.
import { onScopeDispose, readonly, ref } from 'vue';
import { copyText } from './clipboard.js';
/**
 * `copy(text)` copies and sets `copied` (or `failed`) for `ms`. One state for many buttons: `copy(text, id)` and
 * `isCopied(id)`. The latest tap wins: an older copy that settles late changes nothing.
 */
export function useCopyFeedback(ms = 2000) {
    const copied = ref(false);
    const failed = ref(false);
    const key = ref('');
    let timer;
    let seq = 0;
    async function copy(text, id = '') {
        const my = ++seq;
        const ok = await copyText(text);
        if (my !== seq)
            return ok;
        copied.value = ok;
        failed.value = !ok;
        key.value = id;
        clearTimeout(timer);
        timer = setTimeout(() => {
            copied.value = false;
            failed.value = false;
        }, ms);
        return ok;
    }
    onScopeDispose(() => {
        seq++;
        clearTimeout(timer);
    });
    return { copied: readonly(copied), failed: readonly(failed), copy, isCopied: (id) => copied.value && key.value === id };
}
