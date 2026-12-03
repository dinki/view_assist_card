import type { Translate } from '../localize/localize';
import type { HaFormSchema, HomeAssistant, LovelaceGridOptions } from '../types/ha';

/** Layout section of the card config: `layout: { type: stack, ...options }`. */
export interface LayoutConfig {
  type: string;
  [key: string]: unknown;
}

/**
 * Everything the card and editor need to know about a layout. One definition per file in
 * `src/layouts/`, registered in `src/layouts/index.ts`.
 *
 * Methods (not arrow properties) are used deliberately so definitions with narrower config types
 * can live in the shared registry.
 */
export interface LayoutDefinition<C extends LayoutConfig = LayoutConfig> {
  type: C['type'];
  /** Custom element tag that renders the layout. */
  element: string;
  /** MDI icon path (from @mdi/js). */
  icon: string;
  /** Named `<slot>`s widgets can be placed in. The first is the default. */
  slots: readonly string[];
  /** Option values used when not set in config. */
  defaults: Partial<C>;
  /** Sections-view sizing for the card while this layout is active. */
  gridOptions?: LovelaceGridOptions;
  /**
   * ha-form schema for the layout's options (the `type` field is added by the editor). `hass` is
   * there for options listed from HA itself (e.g. dashboards).
   */
  schema(t: Translate, config: C, hass?: HomeAssistant): readonly HaFormSchema[];
  /**
   * Optional: load data the schema lists (e.g. a dashboard's views). The editor calls it when the
   * layout config changes and re-renders once it resolves; `schema` reads the loaded data.
   */
  loadEditorData?(hass: HomeAssistant, config: C): Promise<unknown>;
}
