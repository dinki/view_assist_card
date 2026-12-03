import { html, LitElement, nothing } from 'lit';
import { property } from 'lit/decorators.js';
import {
  HEADER_POSITIONS,
  STATUS_ATTRIBUTES,
  STATUS_ICON_DEFAULTS,
  type HeaderStatusIconConfig,
} from '../header/types';
import { localize, tryLocalize } from '../localize/localize';
import type { HaFormSchema, HomeAssistant } from '../types/ha';
import { stripDefaults } from '../utils/config';
import { safeDefine } from '../utils/define';
import { fireEvent } from '../utils/fire-event';
import './events';
import { editorStyles } from './styles';
import { renderSubEditorHeader, subEditorHeaderStyles } from './sub-editor-header';

/** Options for one header status icon. Emits `status-icon-changed` and `go-back`. */
export class StatusIconEditor extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;

  @property({ attribute: false }) public config!: HeaderStatusIconConfig;

  protected override render() {
    if (!this.hass || !this.config) return nothing;
    return html`
      ${renderSubEditorHeader(this, this.hass, this._t('status_icon'), { name: this.config.icon })}
      <ha-form
        .hass=${this.hass}
        .data=${{ ...STATUS_ICON_DEFAULTS, ...this.config }}
        .schema=${this._schema()}
        .computeLabel=${(schema: HaFormSchema) => this._t(`fields.${schema.name}`)}
        .computeHelper=${this._computeHelper}
        @value-changed=${this._valueChanged}
      ></ha-form>
    `;
  }

  private _t(key: string): string {
    return localize(this.hass, `editor.header.${key}`);
  }

  private _schema(): HaFormSchema[] {
    return [
      {
        name: '',
        type: 'grid',
        schema: [
          { name: 'icon', required: true, selector: { icon: {} } },
          { name: 'name', selector: { text: {} } },
        ],
      },
      {
        name: 'attribute',
        required: true,
        selector: {
          select: { mode: 'dropdown', custom_value: true, options: [...STATUS_ATTRIBUTES] },
        },
      },
      {
        name: '',
        type: 'grid',
        schema: [
          { name: 'state', selector: { text: {} } },
          { name: 'state_not', selector: { text: {} } },
        ],
      },
      {
        name: '',
        type: 'grid',
        schema: [
          {
            name: 'position',
            selector: {
              select: {
                mode: 'dropdown',
                options: HEADER_POSITIONS.map((value) => ({
                  value,
                  label: this._t(`positions.${value}`),
                })),
              },
            },
          },
          { name: 'color', selector: { ui_color: {} } },
        ],
      },
      { name: 'tap_action', selector: { ui_action: { default_action: 'none' } } },
    ];
  }

  private _computeHelper = (schema: HaFormSchema): string | undefined =>
    tryLocalize(this.hass, `editor.header.helpers.${schema.name}`);

  private _valueChanged(ev: CustomEvent<{ value: HeaderStatusIconConfig }>): void {
    ev.stopPropagation();
    fireEvent(this, 'status-icon-changed', {
      config: stripDefaults(ev.detail.value, STATUS_ICON_DEFAULTS),
    });
  }

  static override styles = [editorStyles, subEditorHeaderStyles];
}

safeDefine('va-card-status-icon-editor', StatusIconEditor);
