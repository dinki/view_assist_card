import type { LovelaceCardConfig } from '../types/ha';

/**
 * HA lazy-loads its own elements (ha-form, selectors, card picker/editor). A custom card editor can
 * be opened before any built-in editor has pulled them in, so force-load them by asking a core card
 * for its editor, which imports them as a side effect:
 *  - tile card editor        -> ha-form + selectors
 *  - vertical-stack editor   -> hui-card-picker + hui-card-element-editor (embedded cards)
 */
const SOURCES: { tags: string[]; card: LovelaceCardConfig }[] = [
  { tags: ['ha-form', 'ha-selector'], card: { type: 'tile', entity: 'sun.sun' } },
  {
    tags: ['hui-card-picker', 'hui-card-element-editor'],
    card: { type: 'vertical-stack', cards: [] },
  },
];

export async function loadHaComponents(): Promise<void> {
  const missing = SOURCES.filter(({ tags }) => !tags.every((tag) => customElements.get(tag)));
  if (!missing.length) return;

  const helpers = await window.loadCardHelpers?.();
  if (!helpers) return;

  await Promise.all(
    missing.map(async ({ card }) => {
      const element = await helpers.createCardElement(card);
      const ctor = element.constructor as unknown as {
        getConfigElement?: () => Promise<HTMLElement>;
      };
      await ctor.getConfigElement?.();
    }),
  );
}
