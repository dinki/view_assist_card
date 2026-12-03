import { mdiViewDashboardOutline } from '@mdi/js';
import { css, html, nothing, type PropertyValues } from 'lit';
import { state } from 'lit/decorators.js';
import { classMap } from 'lit/directives/class-map.js';
import { styleMap } from 'lit/directives/style-map.js';
import { localize } from '../localize/localize';
import type {
  LovelaceCard,
  LovelaceCardConfig,
  LovelaceDashboardConfig,
  LovelaceGridOptions,
  LovelaceViewConfig,
} from '../types/ha';
import { createCard } from '../utils/cards';
import {
  cachedDashboard,
  dashboardError,
  dashboardUrlPath,
  findView,
  loadDashboard,
  subscribeDashboard,
  viewId,
} from '../utils/lovelace';
import { VALayout, defineLayout } from './base-layout';
import type { LayoutConfig } from './types';

export interface ViewLayoutConfig extends LayoutConfig {
  type: 'view';
  /** Dashboard url path (e.g. `view-assist`); defaults to the dashboard being shown. */
  dashboard?: string;
  /** View path (as in its URL), or its position (0 = first). */
  view?: string;
}

/** HA's sections view: 12 columns per section, 56px rows (hui-grid-section). */
const SECTION_COLUMNS = 12;
const DEFAULT_GRID: LovelaceGridOptions = { columns: SECTION_COLUMNS, rows: 'auto' };
const DEFAULT_MAX_COLUMNS = 4;

/** HA's sections view defaults (hui-sections-view), used when the theme doesn't set them. */
const SECTION_MIN_WIDTH = 320;
const SECTION_GAP = 32;
const SECTION_NARROW_GAP = 8;
const NARROW_WIDTH = 600;

/**
 * How many section columns fit, as HA computes it: as many as fit at the minimum width, between 1
 * and the view's max_columns.
 */
export function sectionColumnCount(
  width: number,
  maxColumns: number,
  minWidth = SECTION_MIN_WIDTH,
  gap = SECTION_GAP,
): number {
  return clamp(Math.floor((width + gap) / (minWidth + gap)), 1, Math.max(maxColumns, 1));
}

interface BuiltSection {
  /** Columns the section spans (column_span), before clamping to the columns that fit. */
  span: number;
  rowSpan: number;
  cards: BuiltCard[];
}

interface BuiltCard {
  config: LovelaceCardConfig;
  element: LovelaceCard;
}

type BuiltView =
  | { kind: 'panel'; card?: BuiltCard }
  | { kind: 'masonry'; cards: BuiltCard[] }
  | { kind: 'sections'; maxColumns: number; sections: BuiltSection[] };

const clamp = (value: number, min = -Infinity, max = Infinity) =>
  Math.min(Math.max(value, min), max);

/** A card's size in a section, as HA computes it (defaults < card's own < config). */
function gridSize(card: BuiltCard): { columns: number | 'full'; rows: number | 'auto' } {
  const options: LovelaceGridOptions = {
    ...DEFAULT_GRID,
    ...card.element.getGridOptions?.(),
    ...(card.config.grid_options as LovelaceGridOptions | undefined),
  };
  const { columns = SECTION_COLUMNS, rows = 'auto' } = options;
  return {
    columns:
      typeof columns === 'number'
        ? clamp(columns, options.min_columns, options.max_columns)
        : columns,
    rows: typeof rows === 'number' ? clamp(rows, options.min_rows, options.max_rows) : rows,
  };
}

/**
 * Shows an existing dashboard view inside the card. The view's cards are built with HA's own card
 * helpers and arranged like HA's view types (panel / masonry / sections), so the device can show
 * any view under the card's header and background. Widgets in the `main` slot sit above the view.
 *
 * Not reproduced: view badges, card/section visibility conditions and generated (strategy)
 * dashboards, which need HA's internal view elements.
 */
class ViewLayout extends VALayout<ViewLayoutConfig> {
  @state() private _dashboard?: LovelaceDashboardConfig;

  @state() private _loadError?: string;

  @state() private _built?: BuiltView;

  /** The target view is already being shown by an enclosing view layout. */
  @state() private _loop = false;

  @state() private _hasSlotted = false;

  private _unsubscribe?: () => void;

  private _subscribedTo?: string;

  /** View config the cards were built from (JSON), so unrelated dashboard edits don't rebuild. */
  private _builtFor?: string;

  private _buildId = 0;

  /** Section columns that fit the current width (measured); undefined until measured. */
  @state() private _columns?: number;

  private _resizeObserver?: ResizeObserver;

  private get _urlPath() {
    return dashboardUrlPath(this.config?.dashboard, this.hass);
  }

  /** Identifies the shown view, for the nesting check. */
  private get _target(): string {
    return `${this._urlPath ?? ''}|${this.config?.view ?? ''}`;
  }

  private get _view(): LovelaceViewConfig | undefined {
    return findView(this._dashboard, this.config.view);
  }

  public override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated) this._subscribe();
  }

  public override disconnectedCallback(): void {
    super.disconnectedCallback();
    this._resizeObserver?.disconnect();
    this._resizeObserver = undefined;
    this._unsubscribe?.();
    this._unsubscribe = undefined;
    this._subscribedTo = undefined;
  }

  /**
   * Every hass update goes straight to the embedded cards (they filter for themselves, as in HA's
   * own views); the layout itself only re-renders when its own state changes.
   */
  protected override shouldUpdate(changedProps: PropertyValues): boolean {
    if (!this.config) return false;
    if (changedProps.has('hass') && this.hass) {
      this._cards().forEach((card) => (card.element.hass = this.hass));
    }
    if (changedProps.has('preview')) {
      this._cards().forEach((card) => (card.element.preview = this.preview));
    }
    return !this.hasUpdated || [...changedProps.keys()].some((k) => k !== 'hass' && k !== 'va');
  }

  protected override willUpdate(changedProps: PropertyValues): void {
    super.willUpdate(changedProps);
    if (!this.hasUpdated) {
      this._hasSlotted = [...this.children].some((child) => child.getAttribute('slot') === 'main');
    }
    // Before the first paint: render from the page-level dashboard cache when it's there.
    this._subscribe();
    if (changedProps.has('config')) this._loop = this._isNested();
    const view = this._loop ? undefined : this._view;
    const key = view && !view.strategy ? JSON.stringify(view) : undefined;
    if (key !== this._builtFor) {
      this._builtFor = key;
      void this._build(key ? view : undefined);
    }
  }

  private _subscribe(): void {
    if (!this.hass || !this.config) return;
    const urlPath = this._urlPath;
    const key = urlPath ?? '';
    if (key === this._subscribedTo) return;
    this._unsubscribe?.();
    this._subscribedTo = key;
    const read = () => {
      this._dashboard = cachedDashboard(urlPath);
      this._loadError = dashboardError(urlPath);
    };
    read();
    this._unsubscribe = subscribeDashboard(this.hass, urlPath, read);
  }

  /** True when an enclosing view layout already shows this view (A shows B shows A ...). */
  private _isNested(): boolean {
    const target = this._target;
    let node: Node | null = this.parentNode;
    for (; node; node = node instanceof ShadowRoot ? node.host : node.parentNode) {
      if (node instanceof ViewLayout && node._target === target) return true;
    }
    return false;
  }

  private _cards(): BuiltCard[] {
    const built = this._built;
    if (!built) return [];
    if (built.kind === 'panel') return built.card ? [built.card] : [];
    if (built.kind === 'masonry') return built.cards;
    return built.sections.flatMap((section) => section.cards);
  }

  private async _build(view: LovelaceViewConfig | undefined): Promise<void> {
    const id = ++this._buildId;
    if (!view) {
      this._built = undefined;
      return;
    }
    const make = async (config: LovelaceCardConfig, layout?: string) => {
      const element = await createCard(config, {
        hass: this.hass,
        preview: this.preview,
        onRebuild: () => void this._build(this._view),
      });
      if (element && layout) element.layout = layout;
      return element ? { config, element } : undefined;
    };
    const all = async (configs: LovelaceCardConfig[] = [], layout?: string) =>
      (await Promise.all(configs.map((config) => make(config, layout)))).filter(
        (card): card is BuiltCard => !!card,
      );

    let built: BuiltView;
    if (view.type === 'panel') {
      const first = view.cards?.[0];
      built = { kind: 'panel', card: first ? await make(first) : undefined };
    } else if (view.type === 'sections') {
      built = {
        kind: 'sections',
        maxColumns: view.max_columns ?? DEFAULT_MAX_COLUMNS,
        // HA tells cards they're in a section grid, which some use for their own sizing.
        sections: await Promise.all(
          (view.sections ?? []).map(async (section) => ({
            span: Math.max(Math.round(section.column_span ?? 1), 1),
            rowSpan: Math.max(Math.round(section.row_span ?? 1), 1),
            cards: await all(section.cards, 'grid'),
          })),
        ),
      };
    } else {
      built = { kind: 'masonry', cards: await all(view.cards) };
    }
    if (id === this._buildId) this._built = built;
  }

  /* ---------- Render ---------- */

  protected override render() {
    return html`
      <div class="view">
        <div class="extras ${this._hasSlotted ? '' : 'empty'}">
          <slot name="main" @slotchange=${this._slotChanged}></slot>
        </div>
        ${this._renderView()}
      </div>
    `;
  }

  private _renderView() {
    const t = (key: string, values?: Record<string, string>) =>
      localize(this.hass, `layouts.view.${key}`, values);
    if (!this.config.view) return this._alert('info', t('no_view'));
    if (this._loop) return this._alert('warning', t('loop'));
    if (!this._dashboard) {
      // Still loading: render nothing rather than a flash of a message.
      return this._loadError
        ? this._alert('error', t('load_error', { error: this._loadError }))
        : nothing;
    }
    const view = this._view;
    if (this._dashboard.strategy || view?.strategy) return this._alert('warning', t('strategy'));
    if (!view) return this._alert('warning', t('not_found', { view: this.config.view }));

    const built = this._built;
    if (!built) return nothing;
    if (built.kind === 'panel') {
      return html`<div class="panel">${built.card?.element ?? nothing}</div>`;
    }
    if (built.kind === 'masonry') {
      return html`<div class="masonry">${built.cards.map((card) => card.element)}</div>`;
    }
    // Unmeasured (first frame without ResizeObserver): assume the view's max columns fit.
    const columns = Math.min(this._columns ?? built.maxColumns, built.maxColumns);
    return html`
      <div class="sections" style=${styleMap({ '--columns': String(columns) })}>
        ${built.sections.map(
          (section) => html`
            <div
              class="section"
              style=${styleMap({
                '--column-span': String(Math.min(section.span, columns)),
                '--row-span': String(section.rowSpan),
              })}
            >
              ${section.cards.map((card) => {
                const { columns: size, rows } = gridSize(card);
                return html`<div
                  class=${classMap({
                    card: true,
                    'full-width': size === 'full',
                    'fit-rows': typeof rows === 'number',
                  })}
                  style=${styleMap({
                    '--column-size': typeof size === 'number' ? String(size) : null,
                    '--row-size': typeof rows === 'number' ? String(rows) : null,
                  })}
                >
                  ${card.element}
                </div>`;
              })}
            </div>
          `,
        )}
      </div>
    `;
  }

  protected override updated(changedProps: PropertyValues): void {
    super.updated(changedProps);
    if (this._built?.kind === 'sections') this._observeWidth();
  }

  /**
   * Sections need the column count in JS (HA does the same): a section spans
   * `min(column_span, columns that fit)`, which CSS grid can't express. The resize callback runs
   * before paint, so the first frame already has the right count.
   */
  private _observeWidth(): void {
    if (this._resizeObserver || typeof ResizeObserver === 'undefined') return;
    const view = this.renderRoot.querySelector('.view');
    if (!view) return;
    this._resizeObserver = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width;
      const built = this._built;
      if (!width || built?.kind !== 'sections') return;
      const style = getComputedStyle(this);
      const px = (name: string, fallback: number) => {
        const value = parseFloat(style.getPropertyValue(name));
        return Number.isFinite(value) ? value : fallback;
      };
      const gap =
        width <= NARROW_WIDTH
          ? px('--ha-view-sections-narrow-column-gap', SECTION_NARROW_GAP)
          : px('--ha-view-sections-column-gap', SECTION_GAP);
      const columns = sectionColumnCount(
        width,
        built.maxColumns,
        px('--ha-view-sections-column-min-width', SECTION_MIN_WIDTH),
        gap,
      );
      if (columns !== this._columns) this._columns = columns;
      if (this.style.getPropertyValue('--column-gap') !== `${gap}px`) {
        this.style.setProperty('--column-gap', `${gap}px`);
      }
    });
    this._resizeObserver.observe(view);
  }

  private _alert(type: 'info' | 'warning' | 'error', message: string) {
    return html`<ha-alert alert-type=${type}>${message}</ha-alert>`;
  }

  private _slotChanged(ev: Event): void {
    this._hasSlotted = (ev.target as HTMLSlotElement).assignedElements().length > 0;
  }

  static override styles = [
    VALayout.styles,
    css`
      /* The view scrolls inside the card when it's taller than the screen; the header stays. */
      :host {
        overflow-y: auto;
        overscroll-behavior: contain;
        -webkit-overflow-scrolling: touch;
        --view-gap: var(--va-view-gap, 8px);
        --row-height: var(--ha-section-grid-row-height, 56px);
      }
      .view {
        box-sizing: border-box;
        min-height: 100%;
        display: flex;
        flex-direction: column;
        gap: var(--view-gap);
        padding: var(--va-view-padding, var(--view-gap));
      }
      .extras.empty {
        display: none;
      }

      /* Panel: the first card fills the space. */
      .panel {
        flex: 1;
        min-height: 0;
        display: flex;
        flex-direction: column;
      }
      .panel > * {
        flex: 1;
      }

      /* Masonry / sidebar: cards flow down balanced columns. */
      .masonry {
        column-width: var(--va-view-column-width, 360px);
        column-gap: var(--view-gap);
      }
      .masonry > * {
        display: block;
        break-inside: avoid;
        margin-bottom: var(--view-gap);
      }

      /*
       * Sections, as HA's sections view: the column count comes from _observeWidth(); each column
       * is at most 500px and the whole grid is centred. A section spans --column-span columns, and
       * its card grid has 12 columns per spanned column, so card sizes keep their meaning.
       */
      .sections {
        --column-max-width: var(--ha-view-sections-column-max-width, 500px);
        --section-row-gap: var(--ha-view-sections-row-gap, 24px);
        display: grid;
        grid-template-columns: repeat(var(--columns, 1), minmax(0, 1fr));
        gap: var(--section-row-gap) var(--column-gap, 32px);
        align-items: start;
        width: 100%;
        max-width: calc(
          var(--columns, 1) * var(--column-max-width) + (var(--columns, 1) - 1) *
            var(--column-gap, 32px)
        );
        margin-inline: auto;
      }
      .section {
        --grid-column-count: calc(12 * var(--column-span, 1));
        grid-column: span var(--column-span, 1);
        grid-row: span var(--row-span, 1);
        display: grid;
        grid-template-columns: repeat(var(--grid-column-count), minmax(0, 1fr));
        grid-auto-rows: auto;
        gap: var(--ha-section-grid-row-gap, 8px) var(--ha-section-grid-column-gap, 8px);
      }
      .card {
        grid-column: span min(var(--column-size, 12), var(--grid-column-count));
      }
      .card.full-width {
        grid-column: 1 / -1;
      }
      .card.fit-rows {
        height: calc(var(--row-size, 1) * (var(--row-height) + var(--view-gap)) - var(--view-gap));
      }
      .card > * {
        display: block;
        height: 100%;
      }
    `,
  ];
}

export const viewLayout = defineLayout<ViewLayoutConfig>(
  {
    type: 'view',
    element: 'va-card-layout-view',
    icon: mdiViewDashboardOutline,
    slots: ['main'],
    defaults: {},
    gridOptions: { columns: 'full', rows: 8, min_columns: 6, min_rows: 4 },
    schema: (t, config, hass) => {
      const dashboards = Object.values(hass?.panels ?? {})
        .filter((panel) => panel.component_name === 'lovelace')
        .map((panel) => ({
          value: panel.url_path,
          label:
            panel.title ||
            (panel.url_path === 'lovelace' ? t('default_dashboard') : panel.url_path),
        }));
      const views = (cachedDashboard(dashboardUrlPath(config.dashboard, hass))?.views ?? []).map(
        (view, index) => ({
          value: viewId(view, index),
          label: view.title || view.path || t('view_number', { number: index + 1 }),
        }),
      );
      return [
        { name: 'dashboard', selector: { select: { mode: 'dropdown', options: dashboards } } },
        {
          name: 'view',
          selector: { select: { mode: 'dropdown', custom_value: true, options: views } },
        },
      ];
    },
    loadEditorData: (hass, config) => {
      const urlPath = dashboardUrlPath(config.dashboard, hass);
      return cachedDashboard(urlPath) ? Promise.resolve() : loadDashboard(hass, urlPath);
    },
  },
  ViewLayout,
);
