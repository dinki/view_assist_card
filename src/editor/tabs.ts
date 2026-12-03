import { css, html, LitElement } from 'lit';
import { property } from 'lit/decorators.js';
import { safeDefine } from '../utils/define';
import { fireEvent } from '../utils/fire-event';

export interface Tab {
  id: string;
  label: string;
  /** MDI path (from @mdi/js). */
  icon?: string;
}

declare global {
  interface HASSDomEvents {
    'tab-changed': { id: string };
  }
}

/**
 * Editor tab bar styled like HA's own tabs. Self-contained rather than wrapping HA's tab element,
 * whose implementation has changed several times (mwc-tab-bar, sl-tab-group, ha-tab-group).
 * Follows the WAI-ARIA tabs pattern: arrow keys / Home / End move between tabs.
 */
export class EditorTabs extends LitElement {
  @property({ attribute: false }) public tabs: Tab[] = [];

  @property() public selected = '';

  protected override render() {
    return html`
      <div class="tabs" role="tablist" @keydown=${this._onKeyDown}>
        ${this.tabs.map((tab) => {
          const active = tab.id === this.selected;
          return html`
            <button
              role="tab"
              id="tab-${tab.id}"
              aria-selected=${active ? 'true' : 'false'}
              tabindex=${active ? '0' : '-1'}
              class=${active ? 'active' : ''}
              @click=${() => this._select(tab.id)}
            >
              ${tab.icon ? html`<ha-svg-icon .path=${tab.icon}></ha-svg-icon>` : ''}
              <span>${tab.label}</span>
            </button>
          `;
        })}
      </div>
    `;
  }

  private _select(id: string): void {
    if (id !== this.selected) fireEvent(this, 'tab-changed', { id });
  }

  private _onKeyDown(ev: KeyboardEvent): void {
    const index = this.tabs.findIndex((tab) => tab.id === this.selected);
    const last = this.tabs.length - 1;
    const next =
      ev.key === 'ArrowRight'
        ? index === last
          ? 0
          : index + 1
        : ev.key === 'ArrowLeft'
          ? index <= 0
            ? last
            : index - 1
          : ev.key === 'Home'
            ? 0
            : ev.key === 'End'
              ? last
              : undefined;
    if (next === undefined) return;
    ev.preventDefault();
    const id = this.tabs[next].id;
    this._select(id);
    void this.updateComplete.then(() =>
      this.shadowRoot?.querySelector<HTMLButtonElement>(`#tab-${id}`)?.focus(),
    );
  }

  static override styles = css`
    :host {
      display: block;
      margin-bottom: 16px;
    }
    .tabs {
      display: flex;
      border-bottom: 1px solid var(--divider-color);
    }
    button {
      flex: 1;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      padding: 12px 16px;
      background: none;
      border: none;
      border-bottom: 2px solid transparent;
      margin-bottom: -1px;
      color: var(--secondary-text-color);
      font: inherit;
      font-weight: var(--ha-font-weight-medium, 500);
      cursor: pointer;
      -webkit-tap-highlight-color: transparent;
    }
    button:hover {
      background: rgba(var(--rgb-primary-color, 3, 169, 244), 0.04);
    }
    button:focus-visible {
      outline: 2px solid var(--primary-color);
      outline-offset: -2px;
    }
    button.active {
      color: var(--primary-color);
      border-bottom-color: var(--primary-color);
    }
    ha-svg-icon {
      --mdc-icon-size: 20px;
    }
  `;
}

safeDefine('va-card-editor-tabs', EditorTabs);
