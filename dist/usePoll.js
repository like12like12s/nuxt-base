import { onMounted, onUnmounted } from 'vue';
import { createPoll } from './poll.js';
/** A component's own poll: starts on mount, stops on unmount. */
export function usePoll(body, ms, opts = {}) {
    const p = createPoll(body, ms, opts);
    onMounted(() => p.start());
    onUnmounted(() => p.stop());
    return p;
}
