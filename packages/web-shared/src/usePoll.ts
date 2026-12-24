import { onMounted, onUnmounted } from 'vue'
import { createPoll, type Poll, type PollOptions } from './poll.js'

/** A component's own poll: starts on mount, stops on unmount. */
export function usePoll(body: () => unknown, ms: number, opts: PollOptions = {}): Poll {
  const p = createPoll(body, ms, opts)
  onMounted(() => p.start())
  onUnmounted(() => p.stop())
  return p
}
