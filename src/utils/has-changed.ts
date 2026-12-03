import type { PropertyValues } from 'lit';
import type { HomeAssistant } from '../types/ha';

/**
 * Port of HA frontend's `hasConfigOrEntityChanged`: only re-render when something the card actually
 * displays has changed. `hass` is replaced on every state change in the whole system, so rendering
 * on every hass update is wasteful on low-powered View Assist displays.
 */
export function hasConfigOrEntitiesChanged(
  changedProps: PropertyValues,
  hass: HomeAssistant | undefined,
  entityIds: readonly (string | undefined)[],
): boolean {
  if (changedProps.size !== 1 || !changedProps.has('hass')) {
    return true;
  }
  const oldHass = changedProps.get('hass') as HomeAssistant | undefined;
  if (!oldHass || !hass) {
    return true;
  }
  if (
    oldHass.connected !== hass.connected ||
    oldHass.themes !== hass.themes ||
    oldHass.locale !== hass.locale ||
    oldHass.localize !== hass.localize
  ) {
    return true;
  }
  return entityIds.some((id) => !!id && oldHass.states[id] !== hass.states[id]);
}
