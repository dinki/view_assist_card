/**
 * Register a custom element only if the tag is not already taken.
 *
 * The bundle may be loaded twice (View Assist resource + a manual resource, or a cached older
 * version), and `customElements.define` throws on duplicates, which would break the dashboard.
 */
export function safeDefine(tag: string, ctor: CustomElementConstructor): void {
  if (!customElements.get(tag)) {
    customElements.define(tag, ctor);
  }
}
