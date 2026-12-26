/**
 * `copy(text)` copies and sets `copied` (or `failed`) for `ms`. One state for many buttons: `copy(text, id)` and
 * `isCopied(id)`. The latest tap wins: an older copy that settles late changes nothing.
 */
export declare function useCopyFeedback(ms?: number): {
    copied: Readonly<import("vue").Ref<boolean, boolean>>;
    failed: Readonly<import("vue").Ref<boolean, boolean>>;
    copy: (text: string, id?: string) => Promise<boolean>;
    isCopied: (id: string) => boolean;
};
