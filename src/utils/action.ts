import type { ActionConfig } from '../types/ha';
import { fireEvent } from './fire-event';

export const hasAction = (action: ActionConfig | undefined): action is ActionConfig =>
  !!action && action.action !== 'none';

/**
 * Hand a tap to HA's own action handler (more-info, toggle, navigate, perform-action, url, ...).
 * `entity` is used by more-info/toggle.
 */
export function fireTapAction(
  node: HTMLElement,
  config: { entity?: string; tap_action?: ActionConfig },
): void {
  if (!hasAction(config.tap_action)) return;
  fireEvent(node, 'hass-action', { config, action: 'tap' });
}

/** Enter/Space activation for elements with role="button". */
export function activateOnKey(handler: () => void) {
  return (ev: KeyboardEvent): void => {
    if (ev.key === 'Enter' || ev.key === ' ') {
      ev.preventDefault();
      handler();
    }
  };
}
