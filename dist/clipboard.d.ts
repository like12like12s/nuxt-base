/** Copy `text`; resolves to whether the copy happened, so a UI never says "copied" for one that did not.
 * Call it straight from the click handler: after an await the browser no longer counts it as the user's tap. */
export declare function copyText(text: string): Promise<boolean>;
