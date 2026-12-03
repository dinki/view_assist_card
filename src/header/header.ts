import { css, html, LitElement, nothing } from 'lit';
import { property } from 'lit/decorators.js';
import { styleMap } from 'lit/directives/style-map.js';
import type { HomeAssistant } from '../types/ha';
import { activateOnKey, fireTapAction, hasAction } from '../utils/action';
import { safeDefine } from '../utils/define';
import { resolveStatusItems } from '../viewassist/status-items';
import { getStatusValue, type VAStatus } from '../viewassist/types';
import { computeCssColor, isStatusIconVisible } from './status-icons';
import { HEADER_POSITIONS, type HeaderPosition, type ResolvedHeaderConfig } from './types';
import './clock';
import './timers';
import './weather';

type Zones = Record<HeaderPosition, unknown[]>;

/**
 * Card header with left / center / right zones. Within a zone items render in a fixed order:
 * weather, clock, timers, configured status icons, then View Assist's own status icons.
 */
export class VACardHeader extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;

  @property({ attribute: false }) public config!: ResolvedHeaderConfig;

  @property({ attribute: false }) public va?: VAStatus;

  @property({ type: Boolean }) public preview = false;

  protected override render() {
    if (!this.config) return nothing;
    const zones: Zones = { left: [], center: [], right: [] };
    const { weather, clock, timers, status_icons, view_assist_icons } = this.config;
    const deviceTimeFormat = this.va?.config?.dashboard?.display_settings?.time_format;

    if (weather.show) {
      const entity =
        weather.entity ?? (getStatusValue(this.va, 'config.default.weather_entity') as string);
      zones[weather.position].push(html`
        <va-card-header-weather
          .hass=${this.hass}
          .config=${weather}
          .entity=${entity || undefined}
          .preview=${this.preview}
        ></va-card-header-weather>
      `);
    }

    if (clock.show) {
      zones[clock.position].push(html`
        <va-card-header-clock
          .hass=${this.hass}
          .config=${clock}
          .deviceTimeFormat=${deviceTimeFormat}
          .preview=${this.preview}
        ></va-card-header-clock>
      `);
    }

    if (timers.show) {
      zones[timers.position].push(html`
        <va-card-header-timers
          .hass=${this.hass}
          .config=${timers}
          .timers=${this.va?.timers}
          .timersPath=${this.va?.config?.dashboard?.timers}
          .deviceTimeFormat=${deviceTimeFormat}
          .preview=${this.preview}
        ></va-card-header-timers>
      `);
    }

    // In the editor preview on a non-View Assist browser, show every icon so it can be styled.
    const showAll = this.preview && !this.va;
    status_icons.forEach((icon, index) => {
      const visible = showAll || isStatusIconVisible(icon, this.va);
      if (!visible) return;
      const interactive = hasAction(icon.tap_action) && !this.preview;
      const tap = () => {
        if (!this.preview) fireTapAction(this, { tap_action: icon.tap_action });
      };
      zones[icon.position].push(html`
        <ha-icon
          class="status-icon"
          data-index=${index}
          .icon=${icon.icon}
          title=${icon.name ?? nothing}
          aria-label=${icon.name ?? nothing}
          role=${interactive ? 'button' : nothing}
          tabindex=${interactive ? '0' : nothing}
          style=${styleMap({ color: computeCssColor(icon.color) ?? null })}
          @click=${tap}
          @keydown=${activateOnKey(tap)}
        ></ha-icon>
      `);
    });

    if (view_assist_icons.show) {
      const items = resolveStatusItems(this.va, this.hass, {
        showMenu: view_assist_icons.show_menu,
      });
      for (const item of items) {
        const interactive = item.action.tap_action.action !== 'none' && !this.preview;
        const tap = () => {
          if (!this.preview) fireTapAction(this, item.action);
        };
        zones[view_assist_icons.position].push(html`
          <ha-icon
            class="status-icon va-icon ${item.unknown ? 'unknown' : ''}"
            data-item=${item.key}
            .icon=${item.icon}
            title=${item.label}
            aria-label=${item.label}
            role=${interactive ? 'button' : nothing}
            tabindex=${interactive ? '0' : nothing}
            @click=${tap}
            @keydown=${activateOnKey(tap)}
          ></ha-icon>
        `);
      }
    }

    return html`
      <div class="header">
        ${HEADER_POSITIONS.map((pos) => html`<div class="zone ${pos}">${zones[pos]}</div>`)}
      </div>
    `;
  }

  static override styles = css`
    :host {
      display: block;
      --va-header-icon-size: clamp(20px, 5cqi, 56px);
    }
    .header {
      display: grid;
      /* Equal side columns keep the center zone truly centred. */
      grid-template-columns: 1fr auto 1fr;
      align-items: center;
      gap: 8px;
      min-height: var(--va-header-icon-size);
      padding: var(--va-header-padding, 8px 16px 0);
      font-size: var(--va-header-font-size, clamp(14px, 3.5cqi, 40px));
      color: var(--va-header-color, var(--primary-text-color));
    }
    .zone {
      display: flex;
      align-items: center;
      gap: var(--va-header-gap, 0.6em);
      min-width: 0;
    }
    .left {
      justify-content: flex-start;
    }
    .center {
      justify-content: center;
    }
    .right {
      justify-content: flex-end;
    }
    .status-icon {
      --mdc-icon-size: var(--va-header-icon-size);
    }
    .status-icon[role='button'] {
      cursor: pointer;
    }
    /* Unknown VA item name - same warning colour the VA dashboard uses. */
    .va-icon.unknown {
      color: var(--va-header-unknown-icon-color, var(--warning-color, #ff9800));
    }
  `;
}

safeDefine('va-card-header', VACardHeader);
