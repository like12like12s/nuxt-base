export interface MarkdownClasses {
    headings: readonly string[];
    p: string;
    code: string;
    pre: string;
    strong: string;
    em: string;
    del: string;
    mark: string;
    a: string;
    ul: string;
    ol: string;
    /** lists inside a list; default = `ul` / `ol` */
    ulNested: string;
    olNested: string;
    taskItem: string;
    taskBox: string;
    quote: string;
    quoteP: string;
    hr: string;
    tableWrap: string;
    table: string;
    th: string;
    td: string;
}
export interface MarkdownOptions {
    classes?: Partial<MarkdownClasses>;
    /** false = no links at all (text inside a button: no nested interactive content) */
    links?: boolean;
    /** the HTML of a link whose address already passed the allowlist */
    link?: (url: string, label: string) => string;
    /** the HTML of `inline code` */
    inlineCode?: (code: string) => string;
    /** true when `inlineCode` returns something interactive: a link label holding code stays text, the address follows it */
    codeIsInteractive?: boolean;
    /** opening and closing HTML of a fenced block; the lines between them are escaped text */
    codeBlock?: {
        open: (lang: string) => string;
        close: string;
    };
    /** a last pass over the escaped text outside code, links and tags, one call per piece between them: wrap what it finds
     * in `stash(html)` */
    refs?: (text: string, stash: (html: string) => string) => string;
}
export declare const escapeHtml: (s: string) => string;
/** One line of inline markdown, no blocks. */
export declare function renderMarkdownInline(source: string | null | undefined, opts?: MarkdownOptions): string;
export declare function renderMarkdown(source: string | null | undefined, opts?: MarkdownOptions): string;
