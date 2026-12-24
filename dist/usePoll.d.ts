import { type Poll, type PollOptions } from './poll.js';
/** A component's own poll: starts on mount, stops on unmount. */
export declare function usePoll(body: () => unknown, ms: number, opts?: PollOptions): Poll;
