/**
 * Typed custom event dispatch - same contract as HA frontend's src/common/dom/fire_event.ts.
 * Events bubble and are composed so they cross shadow roots up to the HA root.
 */
declare global {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface HASSDomEvents {}
}

export type ValidHassDomEvent = keyof HASSDomEvents;

export function fireEvent<E extends ValidHassDomEvent>(
  node: HTMLElement | Window,
  type: E,
  detail: HASSDomEvents[E],
  options: { bubbles?: boolean; cancelable?: boolean; composed?: boolean } = {},
): Event {
  const event = new CustomEvent(type, {
    bubbles: options.bubbles ?? true,
    cancelable: options.cancelable ?? false,
    composed: options.composed ?? true,
    detail,
  });
  node.dispatchEvent(event);
  return event;
}
