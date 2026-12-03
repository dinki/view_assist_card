import type { CardHelpers, HomeAssistant, LovelaceCard, LovelaceCardConfig } from '../types/ha';

let helpers: Promise<CardHelpers> | undefined;

/** HA's card helpers, loaded once per page (`window.loadCardHelpers` itself isn't cached by HA). */
export function cardHelpers(): Promise<CardHelpers> | undefined {
  if (!helpers && window.loadCardHelpers) {
    helpers = window.loadCardHelpers();
    // Don't keep a failed load: a later call may succeed once HA has finished loading.
    helpers.catch(() => (helpers = undefined));
  }
  return helpers;
}

export interface CreateCardOptions {
  hass?: HomeAssistant;
  preview?: boolean;
  /** HA asks for a rebuild when e.g. a custom card's definition loads after first render. */
  onRebuild: () => void;
}

/**
 * Build any card (core, custom or HA's error card) with HA's own `createCardElement`, the same way
 * HA's stack cards do. Returns undefined when HA's helpers aren't available.
 */
export async function createCard(
  config: LovelaceCardConfig,
  { hass, preview = false, onRebuild }: CreateCardOptions,
): Promise<LovelaceCard | undefined> {
  const loaded = await cardHelpers();
  if (!loaded) return undefined;
  const element = await loaded.createCardElement(config);
  if (hass) element.hass = hass;
  element.preview = preview;
  element.addEventListener(
    'll-rebuild',
    (ev) => {
      ev.stopPropagation();
      onRebuild();
    },
    { once: true },
  );
  return element;
}
