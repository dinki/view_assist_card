import { mdiArrowLeft } from '@mdi/js';
import { css, html } from 'lit';
import { localize } from '../localize/localize';
import type { HomeAssistant } from '../types/ha';
import { fireEvent } from '../utils/fire-event';
import './events';

/** Back arrow + icon + title, as in HA's sub-element editors. Fires `go-back` from `host`. */
export function renderSubEditorHeader(
  host: HTMLElement,
  hass: HomeAssistant | undefined,
  title: string,
  icon: { path?: string; name?: string },
) {
  return html`
    <div class="sub-header">
      <ha-icon-button
        .label=${localize(hass, 'editor.back')}
        .path=${mdiArrowLeft}
        @click=${() => fireEvent(host, 'go-back', undefined)}
      ></ha-icon-button>
      ${
        icon.path
          ? html`<ha-svg-icon .path=${icon.path}></ha-svg-icon>`
          : html`<ha-icon .icon=${icon.name}></ha-icon>`
      }
      <span class="sub-title">${title}</span>
    </div>
  `;
}

export const subEditorHeaderStyles = css`
  .sub-header {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 16px;
  }
  .sub-header ha-svg-icon,
  .sub-header ha-icon {
    color: var(--secondary-text-color);
  }
  .sub-title {
    font-size: var(--ha-font-size-l, 16px);
    font-weight: var(--ha-font-weight-medium, 500);
  }
`;
