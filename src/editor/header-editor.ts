import { mdiPlus } from '@mdi/js';
import { css, html, LitElement, nothing } from 'lit';
import { property } from 'lit/decorators.js';
import {
  HEADER_POSITIONS,
  MAX_TIMERS,
  STATUS_ICON_DEFAULTS,
  CLOCK_DEFAULTS,
  TIMERS_DEFAULTS,
  VIEW_ASSIST_ICONS_DEFAULTS,
  WEATHER_DEFAULTS,
  type HeaderConfig,
  type HeaderStatusIconConfig,
} from '../header/types';
import { localize, tryLocalize } from '../localize/localize';
import type { HaFormSchema, HomeAssistant } from '../types/ha';
import { stripDefaults } from '../utils/config';
import { TIME_FORMATS } from '../utils/datetime';
import { safeDefine } from '../utils/define';
import { fireEvent } from '../utils/fire-event';
import './events';
import { moveItem, type ListItem } from './item-list';
import { editorStyles } from './styles';

/** Stub inserted by "Add status icon": a working example (muted microphone). */
const STATUS_ICON_STUB: HeaderStatusIconConfig = { icon: 'mdi:microphone-off', attribute: 'muted' };

interface HeaderFormData {
  show: boolean;
  weather: Record<string, unknown>;
  clock: Record<string, unknown>;
  timers: Record<string, unknown>;
  view_assist_icons: Record<string, unknown>;
}

/**
 * Header section of the card editor: show toggle, weather / clock / timers options (one ha-form with
 * expandable groups) and the status icon list. Emits `header-changed` and `edit-status-icon`.
 */
export class HeaderEditor extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;

  @property({ attribute: false }) public header?: HeaderConfig;

  private get _shown(): boolean {
    return !!this.header && this.header.show !== false;
  }

  private get _icons(): HeaderStatusIconConfig[] {
    return Array.isArray(this.header?.status_icons) ? this.header.status_icons : [];
  }

  protected override render() {
    if (!this.hass) return nothing;
    const data: HeaderFormData = {
      show: this._shown,
      weather: { ...WEATHER_DEFAULTS, ...this.header?.weather },
      clock: { ...CLOCK_DEFAULTS, ...this.header?.clock },
      timers: { ...TIMERS_DEFAULTS, ...this.header?.timers },
      view_assist_icons: { ...VIEW_ASSIST_ICONS_DEFAULTS, ...this.header?.view_assist_icons },
    };

    return html`
      <ha-form
        .hass=${this.hass}
        .data=${data}
        .schema=${this._schema()}
        .computeLabel=${this._computeLabel}
        .computeHelper=${this._computeHelper}
        @value-changed=${this._formChanged}
      ></ha-form>
      ${this._shown ? this._renderStatusIcons() : nothing}
    `;
  }

  private _renderStatusIcons() {
    const items: ListItem[] = this._icons.map((icon) => ({
      name: icon.name || icon.attribute,
      description: this._describeIcon(icon),
      icon: icon.icon,
    }));
    return html`
      <div class="subsection-title">${this._t('status_icons')}</div>
      <va-card-item-list
        .hass=${this.hass}
        .items=${items}
        .emptyText=${this._t('no_status_icons')}
        @item-moved=${(ev: CustomEvent<{ from: number; to: number }>) =>
          this._iconsChanged(moveItem(this._icons, ev.detail.from, ev.detail.to))}
        @item-removed=${(ev: CustomEvent<{ index: number }>) =>
          this._iconsChanged(this._icons.filter((_, i) => i !== ev.detail.index))}
        @item-edit=${(ev: CustomEvent<{ index: number }>) =>
          fireEvent(this, 'edit-status-icon', { index: ev.detail.index })}
      ></va-card-item-list>
      <ha-button @click=${this._addIcon}>
        <ha-svg-icon slot="start" .path=${mdiPlus}></ha-svg-icon>
        ${this._t('add_status_icon')}
      </ha-button>
    `;
  }

  private _describeIcon(icon: HeaderStatusIconConfig): string {
    const condition =
      icon.state !== undefined
        ? `= ${icon.state}`
        : icon.state_not !== undefined
          ? `≠ ${icon.state_not}`
          : '';
    const position = this._t(`positions.${icon.position ?? STATUS_ICON_DEFAULTS.position}`);
    return [`${icon.attribute} ${condition}`.trim(), position].join(' · ');
  }

  private _t(key: string): string {
    return localize(this.hass, `editor.header.${key}`);
  }

  private _schema(): HaFormSchema[] {
    const position = {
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
    };
    const show = { name: 'show', label: this._t('fields.show'), selector: { boolean: {} } };
    return [
      { name: 'show', label: this._t('fields.show_header'), selector: { boolean: {} } },
      ...(this._shown
        ? [
            {
              name: 'weather',
              type: 'expandable' as const,
              title: this._t('weather'),
              icon: 'mdi:weather-partly-cloudy',
              schema: [
                show,
                { name: 'entity', selector: { entity: { filter: { domain: 'weather' } } } },
                position,
                { name: 'tap_action', selector: { ui_action: { default_action: 'more-info' } } },
              ],
            },
            {
              name: 'clock',
              type: 'expandable' as const,
              title: this._t('clock'),
              icon: 'mdi:clock-outline',
              schema: [
                show,
                position,
                {
                  name: 'time_format',
                  selector: {
                    select: {
                      mode: 'dropdown',
                      options: TIME_FORMATS.map((value) => ({
                        value,
                        label: this._t(`time_formats.${value}`),
                      })),
                    },
                  },
                },
                {
                  name: '',
                  type: 'grid' as const,
                  schema: [
                    { name: 'show_seconds', selector: { boolean: {} } },
                    { name: 'font_size', selector: { text: {} } },
                  ],
                },
                { name: 'tap_action', selector: { ui_action: { default_action: 'none' } } },
              ],
            },
            {
              name: 'timers',
              type: 'expandable' as const,
              title: this._t('timers'),
              icon: 'mdi:timer-outline',
              schema: [
                show,
                position,
                {
                  name: 'count',
                  selector: { number: { min: 1, max: MAX_TIMERS, step: 1, mode: 'box' } },
                },
                { name: 'show_name', selector: { boolean: {} } },
                // Unset = the View Assist timers view (see HeaderTimers._action).
                { name: 'tap_action', selector: { ui_action: { default_action: 'navigate' } } },
              ],
            },
            {
              name: 'view_assist_icons',
              type: 'expandable' as const,
              title: this._t('view_assist_icons'),
              icon: 'mdi:dots-horizontal-circle-outline',
              schema: [show, position, { name: 'show_menu', selector: { boolean: {} } }],
            },
          ]
        : []),
    ];
  }

  private _computeLabel = (schema: HaFormSchema): string =>
    schema.label ?? this._t(`fields.${schema.name}`);

  private _computeHelper = (schema: HaFormSchema): string | undefined =>
    tryLocalize(this.hass, `editor.header.helpers.${schema.name}`);

  private _formChanged(ev: CustomEvent<{ value: HeaderFormData }>): void {
    ev.stopPropagation();
    const value = ev.detail.value;
    if (!value.show) {
      // Hiding keeps the settings (show: false) unless there is nothing worth keeping.
      const rest = { ...this.header, show: false };
      const keep =
        rest.weather ||
        rest.clock ||
        rest.timers ||
        rest.view_assist_icons ||
        rest.status_icons?.length;
      this._emit(keep ? rest : undefined);
      return;
    }
    const header: HeaderConfig = { status_icons: this._icons };
    const weather = stripDefaults(value.weather ?? {}, WEATHER_DEFAULTS);
    const clock = stripDefaults(value.clock ?? {}, CLOCK_DEFAULTS);
    const timers = stripDefaults(value.timers ?? {}, TIMERS_DEFAULTS);
    if (Object.keys(weather).length) header.weather = weather;
    if (Object.keys(clock).length) header.clock = clock;
    if (Object.keys(timers).length) header.timers = timers;
    const vaIcons = stripDefaults(value.view_assist_icons ?? {}, VIEW_ASSIST_ICONS_DEFAULTS);
    if (Object.keys(vaIcons).length) header.view_assist_icons = vaIcons;
    this._emit(header);
  }

  private _addIcon = (): void => {
    const icons = [...this._icons, { ...STATUS_ICON_STUB }];
    this._iconsChanged(icons);
    fireEvent(this, 'edit-status-icon', { index: icons.length - 1 });
  };

  private _iconsChanged(status_icons: HeaderStatusIconConfig[]): void {
    this._emit({ ...this.header, status_icons });
  }

  private _emit(header: HeaderConfig | undefined): void {
    if (header && !header.status_icons?.length) delete header.status_icons;
    fireEvent(this, 'header-changed', { header });
  }

  static override styles = [
    editorStyles,
    css`
      .subsection-title {
        margin: 16px 0 8px;
        font-weight: var(--ha-font-weight-medium, 500);
      }
      ha-button {
        margin-top: 4px;
      }
    `,
  ];
}

safeDefine('va-card-header-editor', HeaderEditor);
