import { mdiArrowDown, mdiArrowUp, mdiDelete, mdiPencil } from '@mdi/js';
import { css, html, LitElement, nothing } from 'lit';
import { property } from 'lit/decorators.js';
import { localize } from '../localize/localize';
import type { HomeAssistant } from '../types/ha';
import { safeDefine } from '../utils/define';
import { fireEvent } from '../utils/fire-event';
import { editorStyles } from './styles';

export interface ListItem {
  name: string;
  description?: string;
  /** MDI path (ha-svg-icon) ... */
  iconPath?: string;
  /** ... or an `mdi:` icon name (ha-icon). */
  icon?: string;
  editable?: boolean;
}

declare global {
  interface HASSDomEvents {
    'item-moved': { from: number; to: number };
    'item-removed': { index: number };
    'item-edit': { index: number };
  }
}

/** Reusable editor list rows: icon, name, summary, move up/down, edit, remove. */
export class ItemList extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;

  @property({ attribute: false }) public items: ListItem[] = [];

  @property() public emptyText = '';

  protected override render() {
    if (!this.items.length) {
      return this.emptyText ? html`<p class="secondary">${this.emptyText}</p>` : nothing;
    }
    const label = (key: string) => localize(this.hass, `editor.${key}`);
    const last = this.items.length - 1;
    return html`
      <div class="items">
        ${this.items.map(
          (item, index) => html`
            <div class="item">
              ${
                item.iconPath
                  ? html`<ha-svg-icon .path=${item.iconPath}></ha-svg-icon>`
                  : item.icon
                    ? html`<ha-icon .icon=${item.icon}></ha-icon>`
                    : nothing
              }
              <div class="info">
                <span>${item.name}</span>
                ${
                  item.description
                    ? html`<span class="secondary">${item.description}</span>`
                    : nothing
                }
              </div>
              <ha-icon-button
                .label=${label('move_up')}
                .path=${mdiArrowUp}
                .disabled=${index === 0}
                @click=${() => fireEvent(this, 'item-moved', { from: index, to: index - 1 })}
              ></ha-icon-button>
              <ha-icon-button
                .label=${label('move_down')}
                .path=${mdiArrowDown}
                .disabled=${index === last}
                @click=${() => fireEvent(this, 'item-moved', { from: index, to: index + 1 })}
              ></ha-icon-button>
              <ha-icon-button
                .label=${label('edit')}
                .path=${mdiPencil}
                .disabled=${item.editable === false}
                @click=${() => fireEvent(this, 'item-edit', { index })}
              ></ha-icon-button>
              <ha-icon-button
                .label=${label('remove')}
                .path=${mdiDelete}
                @click=${() => fireEvent(this, 'item-removed', { index })}
              ></ha-icon-button>
            </div>
          `,
        )}
      </div>
    `;
  }

  static override styles = [
    editorStyles,
    css`
      .items {
        display: flex;
        flex-direction: column;
        gap: 4px;
        margin-bottom: 12px;
      }
      .item {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 4px 0 4px 12px;
        border: 1px solid var(--divider-color);
        border-radius: var(--ha-border-radius-md, 8px);
      }
      .item ha-svg-icon,
      .item ha-icon {
        color: var(--secondary-text-color);
        flex: none;
      }
      .info {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
      }
      .info span {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      ha-icon-button {
        --mdc-icon-button-size: 40px;
        color: var(--secondary-text-color);
      }
    `,
  ];
}

safeDefine('va-card-item-list', ItemList);

/** Immutable move helper for `item-moved`. */
export function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
  const result = [...items];
  const [moved] = result.splice(from, 1);
  result.splice(to, 0, moved);
  return result;
}
