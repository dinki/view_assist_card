import { css, LitElement, type CSSResultGroup, type PropertyValues } from 'lit';
import { property } from 'lit/decorators.js';
import type { HomeAssistant } from '../types/ha';
import { safeDefine } from '../utils/define';
import { hasConfigOrEntitiesChanged } from '../utils/has-changed';
import type { VAStatus } from '../viewassist/types';
import type { LayoutConfig, LayoutDefinition } from './types';

/**
 * Base class for layout elements. A layout only arranges widgets: the card renders widget elements
 * as light-DOM children with a `slot` attribute, and the layout positions its named `<slot>`s.
 * Layouts never know which widgets they contain.
 *
 * `config` arrives with the definition's defaults already applied. Layouts that display data
 * (e.g. weather) also get `hass` and `va`. They override `entities`, and only changes to those
 * entities re-render. Purely structural layouts ignore `hass` updates entirely.
 */
export abstract class VALayout<C extends LayoutConfig = LayoutConfig> extends LitElement {
  @property({ attribute: false }) public config!: C;

  @property({ attribute: false }) public hass?: HomeAssistant;

  /** Live View Assist device status, or undefined when not on a View Assist device. */
  @property({ attribute: false }) public va?: VAStatus;

  /** Editor preview: no side effects (actions, service calls). */
  @property({ type: Boolean }) public preview = false;

  /** Entity ids the layout displays; undefined = the layout doesn't use hass. */
  protected get entities(): readonly (string | undefined)[] | undefined {
    return undefined;
  }

  protected override shouldUpdate(changedProps: PropertyValues): boolean {
    if (!this.config) return false;
    const entities = this.entities;
    if (!entities) {
      // Structural layout: hass/va changes are irrelevant.
      return [...changedProps.keys()].some((key) => key !== 'hass' && key !== 'va');
    }
    return hasConfigOrEntitiesChanged(changedProps, this.hass, entities);
  }

  static override styles: CSSResultGroup = css`
    :host {
      display: block;
      height: 100%;
      box-sizing: border-box;
    }
  `;
}

/** Register a layout's element and return its definition for the registry. */
export function defineLayout<C extends LayoutConfig>(
  definition: LayoutDefinition<C>,
  element: CustomElementConstructor,
): LayoutDefinition<C> {
  safeDefine(definition.element, element);
  return definition;
}
