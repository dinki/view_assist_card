import { mdiViewSplitHorizontal } from '@mdi/js';
import { css, html } from 'lit';
import { styleMap } from 'lit/directives/style-map.js';
import { VALayout, defineLayout } from './base-layout';
import type { LayoutConfig } from './types';

const DIRECTIONS = ['vertical', 'horizontal'] as const;
const ALIGNS = ['start', 'center', 'end', 'stretch'] as const;
const JUSTIFIES = ['start', 'center', 'end', 'space-between', 'space-evenly'] as const;

export interface StackLayoutConfig extends LayoutConfig {
  type: 'stack';
  direction?: (typeof DIRECTIONS)[number];
  align?: (typeof ALIGNS)[number];
  justify?: (typeof JUSTIFIES)[number];
  gap?: number;
}

/** Widgets in a single row or column. */
class StackLayout extends VALayout<StackLayoutConfig> {
  protected override render() {
    const { direction, align, justify, gap } = this.config;
    return html`
      <div
        class="stack"
        style=${styleMap({
          flexDirection: direction === 'horizontal' ? 'row' : 'column',
          alignItems: align === 'start' || align === 'end' ? `flex-${align}` : (align ?? null),
          justifyContent:
            justify === 'start' || justify === 'end' ? `flex-${justify}` : (justify ?? null),
          gap: `${gap ?? 0}px`,
        })}
      >
        <slot name="main"></slot>
      </div>
    `;
  }

  static override styles = [
    VALayout.styles,
    css`
      .stack {
        display: flex;
        height: 100%;
        box-sizing: border-box;
        padding: var(--va-card-padding, 16px);
      }
    `,
  ];
}

const options = (t: (key: string) => string, field: string, values: readonly string[]) =>
  values.map((value) => ({ value, label: t(`options.${field}.${value}`) }));

export const stackLayout = defineLayout<StackLayoutConfig>(
  {
    type: 'stack',
    element: 'va-card-layout-stack',
    icon: mdiViewSplitHorizontal,
    slots: ['main'],
    defaults: { direction: 'vertical', align: 'stretch', justify: 'center', gap: 8 },
    gridOptions: { columns: 12, rows: 4, min_columns: 3, min_rows: 2 },
    schema: (t) => [
      {
        name: '',
        type: 'grid',
        schema: [
          {
            name: 'direction',
            selector: {
              select: { mode: 'dropdown', options: options(t, 'direction', DIRECTIONS) },
            },
          },
          {
            name: 'gap',
            selector: {
              number: { min: 0, max: 64, step: 1, mode: 'box', unit_of_measurement: 'px' },
            },
          },
          {
            name: 'align',
            selector: { select: { mode: 'dropdown', options: options(t, 'align', ALIGNS) } },
          },
          {
            name: 'justify',
            selector: { select: { mode: 'dropdown', options: options(t, 'justify', JUSTIFIES) } },
          },
        ],
      },
    ],
  },
  StackLayout,
);
