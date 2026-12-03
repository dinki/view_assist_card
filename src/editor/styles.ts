import { css } from 'lit';

/** Shared editor styles, matching the spacing of HA's core card editors. */
export const editorStyles = css`
  :host {
    display: block;
  }
  .section-title {
    margin: 24px 0 8px;
    font-size: var(--ha-font-size-l, 16px);
    font-weight: var(--ha-font-weight-medium, 500);
    color: var(--primary-text-color);
  }
  .section-title:first-child {
    margin-top: 0;
  }
  .secondary {
    color: var(--secondary-text-color);
    font-size: var(--ha-font-size-s, 12px);
  }
`;
