import { css, html, LitElement, nothing } from 'lit';
import { property, state } from 'lit/decorators.js';
import { localize, scopedLocalize } from '../localize/localize';
import type { HaFormSchema, HomeAssistant } from '../types/ha';
import { safeDefine } from '../utils/define';
import { fireEvent } from '../utils/fire-event';
import { getWidget, widgetList, type WidgetConfig } from '../widgets';
import './events';
import { moveItem, type ListItem } from './item-list';
import { editorStyles } from './styles';

/**
 * The card's list of widgets and embedded HA cards: reorder, remove, open an item's options, and
 * add new ones (one dropdown lists every widget type plus "Home Assistant card").
 * Emits `widgets-changed` with a new array, and `edit-widget` with the index to open.
 */
export class WidgetListEditor extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;

  @property({ attribute: false }) public widgets: WidgetConfig[] = [];

  /** Bound to the "Add widget" picker; replaced with a fresh object to reset it after each add. */
  @state() private _addData: { type?: string } = {};

  protected override render() {
    if (!this.hass) return nothing;

    return html`
      <va-card-item-list
        .hass=${this.hass}
        .items=${this.widgets.map((widget) => this._toItem(widget))}
        .emptyText=${localize(this.hass, 'editor.no_widgets')}
        @item-moved=${(ev: CustomEvent<{ from: number; to: number }>) =>
          this._changed(moveItem(this.widgets, ev.detail.from, ev.detail.to))}
        @item-removed=${(ev: CustomEvent<{ index: number }>) =>
          this._changed(this.widgets.filter((_, i) => i !== ev.detail.index))}
        @item-edit=${(ev: CustomEvent<{ index: number }>) =>
          fireEvent(this, 'edit-widget', { index: ev.detail.index })}
      ></va-card-item-list>
      <ha-form
        .hass=${this.hass}
        .data=${this._addData}
        .schema=${this._addSchema()}
        .computeLabel=${() => localize(this.hass, 'editor.add_widget')}
        @value-changed=${this._addWidget}
      ></ha-form>
    `;
  }

  private _toItem(widget: WidgetConfig): ListItem {
    const definition = getWidget(widget.type);
    if (!definition) {
      return {
        name: widget.type,
        description: localize(this.hass, 'card.unknown_widget', { type: widget.type }),
        editable: false,
      };
    }
    const t = scopedLocalize(this.hass, `widgets.${widget.type}`);
    return {
      name: t('name'),
      description: definition.describe?.(t, { ...definition.defaults, ...widget }),
      iconPath: definition.icon,
    };
  }

  private _addSchema(): readonly HaFormSchema[] {
    return [
      {
        name: 'type',
        selector: {
          select: {
            mode: 'dropdown',
            options: widgetList().map((widget) => ({
              value: widget.type,
              label: localize(this.hass, `widgets.${widget.type}.name`),
            })),
          },
        },
      },
    ];
  }

  private _addWidget(ev: CustomEvent<{ value: { type?: string } }>): void {
    ev.stopPropagation();
    const definition = ev.detail.value.type ? getWidget(ev.detail.value.type) : undefined;
    this._addData = {};
    if (!definition) return;
    const widgets = [...this.widgets, { ...definition.stub }];
    this._changed(widgets);
    fireEvent(this, 'edit-widget', { index: widgets.length - 1 });
  }

  private _changed(widgets: WidgetConfig[]): void {
    fireEvent(this, 'widgets-changed', { widgets });
  }

  static override styles = [
    editorStyles,
    css`
      va-card-item-list {
        display: block;
      }
    `,
  ];
}

safeDefine('va-card-widget-list', WidgetListEditor);
