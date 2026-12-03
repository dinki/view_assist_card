import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import '../src/view-assist-card';
import type { ViewAssistCard } from '../src/view-assist-card';
import { sectionColumnCount, viewLayout } from '../src/layouts/view';
import type {
  HomeAssistant,
  LovelaceCardConfig,
  LovelaceDashboardConfig,
  LovelaceGridOptions,
} from '../src/types/ha';
import { clearDashboardCache, dashboardUrlPath, findView } from '../src/utils/lovelace';
import { mockHass } from './helpers';

type Updatable = HTMLElement & { updateComplete: Promise<boolean> };
type FakeCard = HTMLElement & {
  hass?: HomeAssistant;
  layout?: string;
  getGridOptions?: () => LovelaceGridOptions;
};

const DASHBOARDS: Record<string, LovelaceDashboardConfig> = {
  'view-assist': {
    views: [
      { path: 'home', title: 'Home', cards: [{ type: 'entity' }, { type: 'markdown' }] },
      { path: 'music', type: 'panel', cards: [{ type: 'media-control' }, { type: 'ignored' }] },
      {
        path: 'rooms',
        type: 'sections',
        max_columns: 2,
        sections: [
          { type: 'grid', cards: [{ type: 'heading' }, { type: 'tile' }] },
          {
            type: 'grid',
            column_span: 4,
            row_span: 2,
            cards: [{ type: 'tile', grid_options: { columns: 'full', rows: 2 } }],
          },
        ],
      },
      { title: 'No path', cards: [{ type: 'glance' }] },
      { path: 'auto', strategy: { type: 'areas' } },
    ],
  },
  '': { views: [{ path: 'default', cards: [{ type: 'button' }] }] },
  generated: { strategy: { type: 'original-states' } },
};

beforeAll(() => {
  // HA's card helpers: plain elements tagged with their card type. A `custom:view-assist-card`
  // becomes a real card, for the nesting check.
  window.loadCardHelpers = async () => ({
    createCardElement: async (config: LovelaceCardConfig) => {
      if (config.type === 'custom:view-assist-card') {
        const card = document.createElement('view-assist-card') as ViewAssistCard;
        card.setConfig(config);
        return card;
      }
      const el = document.createElement('div') as unknown as FakeCard;
      el.dataset.type = config.type;
      if (config.type === 'tile') el.getGridOptions = () => ({ columns: 6, rows: 1 });
      return el as never;
    },
  });
});

function viewHass(dashboards = DASHBOARDS, panelUrl = 'view-assist') {
  let fire: ((event: { data?: { url_path?: string | null } }) => void) | undefined;
  const callWS = vi.fn(async (msg: { type: string; url_path: string | null }) => {
    const config = dashboards[msg.url_path ?? ''];
    if (!config) throw new Error('Unknown dashboard');
    return structuredClone(config);
  });
  const hass = mockHass();
  Object.assign(hass, {
    callWS,
    panelUrl,
    panels: {
      lovelace: { component_name: 'lovelace', url_path: 'lovelace', title: null },
      'view-assist': { component_name: 'lovelace', url_path: 'view-assist', title: 'View Assist' },
      map: { component_name: 'map', url_path: 'map', title: 'Map' },
    },
    connection: {
      subscribeEvents: vi.fn(async (callback: typeof fire) => {
        fire = callback;
        return () => undefined;
      }),
    },
  });
  return {
    hass,
    callWS,
    fireUpdated: (urlPath: string | null) => fire?.({ data: { url_path: urlPath } }),
  };
}

async function createCard(layout: Record<string, unknown>, hass: HomeAssistant) {
  const card = document.createElement('view-assist-card') as ViewAssistCard;
  card.setConfig({ type: 'custom:view-assist-card', layout: { type: 'view', ...layout } });
  card.hass = hass;
  document.body.appendChild(card);
  await card.updateComplete;
  const el = card.shadowRoot!.querySelector('va-card-layout-view') as Updatable;
  await el.updateComplete;
  return { card, el };
}

const cardTypes = (el: HTMLElement, selector = '[data-type]') =>
  [...el.shadowRoot!.querySelectorAll<HTMLElement>(selector)].map((c) => c.dataset.type);

const settle = async (el: Updatable, check: () => void) => {
  await vi.waitFor(check, { timeout: 500 });
  await el.updateComplete;
};

afterEach(() => {
  document.body.innerHTML = '';
  clearDashboardCache();
});

describe('dashboard helpers', () => {
  it('resolves the dashboard url path, defaulting to the one shown', () => {
    const hass = { panelUrl: 'view-assist' } as HomeAssistant;
    expect(dashboardUrlPath(undefined, hass)).toBe('view-assist');
    expect(dashboardUrlPath('/other/', hass)).toBe('other');
    expect(dashboardUrlPath('lovelace', hass)).toBeNull();
    expect(dashboardUrlPath(undefined, { panelUrl: 'lovelace' } as HomeAssistant)).toBeNull();
  });

  it('finds views by path, full path or position', () => {
    const config = DASHBOARDS['view-assist'];
    expect(findView(config, 'music')?.path).toBe('music');
    expect(findView(config, '/view-assist/music')?.path).toBe('music');
    expect(findView(config, '3')?.title).toBe('No path');
    expect(findView(config, 'nope')).toBeUndefined();
    expect(findView(config, undefined)).toBeUndefined();
  });
});

describe('section columns', () => {
  it('fits as many 320px columns as the width allows, up to max_columns', () => {
    expect(sectionColumnCount(1280, 4)).toBe(3);
    expect(sectionColumnCount(1280, 2)).toBe(2);
    expect(sectionColumnCount(500, 4)).toBe(1);
    expect(sectionColumnCount(200, 4)).toBe(1);
    expect(sectionColumnCount(2000, 4)).toBe(4);
    expect(sectionColumnCount(700, 4, 320, 8)).toBe(2);
  });
});

describe('view layout', () => {
  it('asks for a view when none is chosen', async () => {
    const { el } = await createCard({}, viewHass().hass);
    expect(el.shadowRoot!.querySelector('ha-alert')!.getAttribute('alert-type')).toBe('info');
  });

  it("shows a view of the card's own dashboard, with hass passed to its cards", async () => {
    const { hass, callWS } = viewHass();
    const { card, el } = await createCard({ view: 'home' }, hass);
    await settle(el, () =>
      expect(cardTypes(el, '.masonry [data-type]')).toEqual(['entity', 'markdown']),
    );
    expect(callWS).toHaveBeenCalledWith({
      type: 'lovelace/config',
      url_path: 'view-assist',
      force: false,
    });

    const inner = el.shadowRoot!.querySelector('[data-type="entity"]') as FakeCard;
    expect(inner.hass).toBe(hass);
    const next = { ...hass, states: {} };
    card.hass = next;
    await card.updateComplete;
    expect(inner.hass).toBe(next);
  });

  it('finds views by position and on other dashboards', async () => {
    const { hass, callWS } = viewHass();
    const { el } = await createCard({ view: '3' }, hass);
    await settle(el, () => expect(cardTypes(el)).toEqual(['glance']));
    document.body.innerHTML = '';
    const other = await createCard({ dashboard: 'lovelace', view: 'default' }, hass);
    await settle(other.el, () => expect(cardTypes(other.el)).toEqual(['button']));
    expect(callWS).toHaveBeenLastCalledWith(expect.objectContaining({ url_path: null }));
  });

  it('fills the space with the first card of a panel view', async () => {
    const { el } = await createCard({ view: 'music' }, viewHass().hass);
    await settle(el, () => expect(cardTypes(el, '.panel [data-type]')).toEqual(['media-control']));
  });

  it('lays out sections on a 12 column grid using each card size', async () => {
    const { el } = await createCard({ view: 'rooms' }, viewHass().hass);
    await settle(el, () => expect(el.shadowRoot!.querySelectorAll('.section')).toHaveLength(2));
    const sections = el.shadowRoot!.querySelector('.sections') as HTMLElement;
    expect(sections.style.getPropertyValue('--columns')).toBe('2');
    // A full width section (column_span 4) spans every column that fits, here the view's 2.
    const spans = [...el.shadowRoot!.querySelectorAll<HTMLElement>('.section')].map((s) => [
      s.style.getPropertyValue('--column-span'),
      s.style.getPropertyValue('--row-span'),
    ]);
    expect(spans).toEqual([
      ['1', '1'],
      ['2', '2'],
    ]);
    const slots = [...el.shadowRoot!.querySelectorAll<HTMLElement>('.card')];
    expect(slots.map((s) => s.style.getPropertyValue('--column-size'))).toEqual(['12', '6', '']);
    expect(slots.map((s) => s.className.trim())).toEqual([
      'card',
      'card fit-rows',
      'card full-width fit-rows',
    ]);
    expect(slots[2].style.getPropertyValue('--row-size')).toBe('2');
    expect((slots[1].firstElementChild as FakeCard).layout).toBe('grid');
  });

  it('spans full width sections across the columns that fit the measured width', async () => {
    let resize: ((entries: { contentRect: { width: number } }[]) => void) | undefined;
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: typeof resize) {
          resize = callback;
        }
        observe() {}
        disconnect() {}
      },
    );
    try {
      const dashboards = structuredClone(DASHBOARDS);
      dashboards['view-assist'].views![2].max_columns = 4;
      const { el } = await createCard({ view: 'rooms' }, viewHass(dashboards).hass);
      await settle(el, () => expect(resize).toBeDefined());
      const sectionSpans = () =>
        [...el.shadowRoot!.querySelectorAll<HTMLElement>('.section')].map((s) =>
          s.style.getPropertyValue('--column-span'),
        );

      resize!([{ contentRect: { width: 1000 } }]); // 2 columns of >= 320px fit
      await el.updateComplete;
      expect(
        (el.shadowRoot!.querySelector('.sections') as HTMLElement).style.getPropertyValue(
          '--columns',
        ),
      ).toBe('2');
      expect(sectionSpans()).toEqual(['1', '2']);

      resize!([{ contentRect: { width: 1500 } }]); // 4 fit: the full width section spans all 4
      await el.updateComplete;
      expect(sectionSpans()).toEqual(['1', '4']);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('explains views it cannot show', async () => {
    const { hass } = viewHass();
    const alert = async (layout: Record<string, unknown>) => {
      document.body.innerHTML = '';
      const { el } = await createCard(layout, hass);
      await settle(el, () => expect(el.shadowRoot!.querySelector('ha-alert')).not.toBeNull());
      return el.shadowRoot!.querySelector('ha-alert')!.textContent!.trim();
    };
    expect(await alert({ view: 'nope' })).toBe('View not found: nope');
    expect(await alert({ view: 'auto' })).toMatch(/generated automatically/);
    expect(await alert({ dashboard: 'generated', view: '0' })).toMatch(/generated automatically/);
    expect(await alert({ dashboard: 'missing', view: '0' })).toMatch(
      /Couldn't load the dashboard: Unknown dashboard/,
    );
  });

  it('renders a later card from the cached dashboard without fetching again', async () => {
    const { hass, callWS } = viewHass();
    const first = await createCard({ view: 'home' }, hass);
    await settle(first.el, () => expect(cardTypes(first.el)).toHaveLength(2));
    document.body.innerHTML = '';
    const second = await createCard({ view: 'home' }, hass);
    await settle(second.el, () => expect(cardTypes(second.el)).toHaveLength(2));
    expect(callWS).toHaveBeenCalledOnce();
  });

  it('follows dashboard edits, rebuilding only when its view changed', async () => {
    const dashboards = structuredClone(DASHBOARDS);
    const { hass, fireUpdated } = viewHass(dashboards);
    const { el } = await createCard({ view: 'home' }, hass);
    await settle(el, () => expect(cardTypes(el)).toHaveLength(2));
    const before = el.shadowRoot!.querySelector('[data-type="entity"]');

    dashboards['view-assist'].views![1].cards = [{ type: 'other' }];
    fireUpdated('view-assist');
    await new Promise((resolve) => setTimeout(resolve, 20));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[data-type="entity"]')).toBe(before);

    dashboards['view-assist'].views![0].cards = [{ type: 'clock' }];
    fireUpdated('view-assist');
    await settle(el, () => expect(cardTypes(el)).toEqual(['clock']));
  });

  it('refuses to show a view inside itself', async () => {
    const dashboards = structuredClone(DASHBOARDS);
    dashboards['view-assist'].views![0].cards = [
      { type: 'custom:view-assist-card', layout: { type: 'view', view: 'home' } },
    ];
    const { el } = await createCard({ view: 'home' }, viewHass(dashboards).hass);
    let inner: Updatable | undefined;
    await settle(el, () => {
      const nested = el.shadowRoot!.querySelector('view-assist-card') as ViewAssistCard | null;
      inner = nested?.shadowRoot?.querySelector('va-card-layout-view') as Updatable | undefined;
      expect(inner?.shadowRoot?.querySelector('ha-alert')).toBeTruthy();
    });
    expect(inner!.shadowRoot!.querySelector('ha-alert')!.textContent).toMatch(/inside itself/);
  });
});

describe('view layout editor', () => {
  it('lists dashboards and, once loaded, the chosen dashboard views', async () => {
    const { hass, callWS } = viewHass();
    const schema = () =>
      viewLayout.schema(
        (key, values) => `${key}${values ? JSON.stringify(values) : ''}`,
        { type: 'view' },
        hass,
      ) as unknown as {
        name: string;
        selector: { select: { options: { value: string; label: string }[] } };
      }[];
    expect(schema()[0].selector.select.options).toEqual([
      { value: 'lovelace', label: 'default_dashboard' },
      { value: 'view-assist', label: 'View Assist' },
    ]);
    expect(schema()[1].selector.select.options).toEqual([]);

    await viewLayout.loadEditorData!(hass, { type: 'view' });
    expect(callWS).toHaveBeenCalledOnce();
    expect(schema()[1].selector.select.options).toEqual([
      { value: 'home', label: 'Home' },
      { value: 'music', label: 'music' },
      { value: 'rooms', label: 'rooms' },
      { value: '3', label: 'No path' },
      { value: 'auto', label: 'auto' },
    ]);
  });
});
