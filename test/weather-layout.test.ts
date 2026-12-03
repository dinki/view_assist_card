import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HomeAssistant } from '../src/types/ha';
import '../src/view-assist-card';
import type { ViewAssistCard } from '../src/view-assist-card';
import type { VAStatus } from '../src/viewassist/types';
import { clearForecastCache, toForecastDays, type ForecastEntry } from '../src/utils/weather';
import { weatherLayout } from '../src/layouts/weather';
import { mockEntity, mockHass } from './helpers';

type Updatable = HTMLElement & { updateComplete: Promise<boolean> };

// Wednesday 2 Dec 2026, 10:00 UTC; the mock HA uses the server time zone (UTC).
const NOW = new Date('2026-12-02T10:00:00Z');

const daily: ForecastEntry[] = [
  { datetime: '2026-12-01T00:00:00Z', condition: 'rainy', temperature: 9, templow: 4 }, // past
  {
    datetime: '2026-12-02T00:00:00Z',
    condition: 'sunny',
    temperature: 12,
    templow: 5,
    precipitation_probability: 0,
  },
  {
    datetime: '2026-12-03T00:00:00Z',
    condition: 'rainy',
    temperature: 10,
    templow: 6,
    precipitation_probability: 80,
  },
  { datetime: '2026-12-04T00:00:00Z', condition: 'cloudy', temperature: 8, templow: 2 },
  { datetime: '2026-12-05T00:00:00Z', condition: 'snowy', temperature: 3, templow: -2 },
  { datetime: '2026-12-06T00:00:00Z', condition: 'partlycloudy', temperature: 7.6, templow: 1 },
  { datetime: '2026-12-07T00:00:00Z', condition: 'sunny', temperature: 11, templow: 3 },
];

// 09:00-20:00 UTC on 2 Dec; 09:00 is already past at NOW.
const hourly: ForecastEntry[] = Array.from({ length: 12 }, (_, i) => ({
  datetime: `2026-12-02T${String(9 + i).padStart(2, '0')}:00:00Z`,
  condition: i < 6 ? 'sunny' : 'rainy',
  temperature: 5 + i,
  precipitation_probability: i < 6 ? 0 : 40,
  is_daytime: i < 7,
}));

function weatherHass(features = 1, language = 'en', time_format = 'language') {
  const unsubscribe = vi.fn();
  const subscribeMessage = vi.fn(
    async (callback: (msg: unknown) => void, msg: { forecast_type: string }) => {
      callback({
        type: msg.forecast_type,
        forecast: msg.forecast_type === 'hourly' ? hourly : daily,
      });
      return unsubscribe;
    },
  );
  const hass = mockHass(
    [
      mockEntity('weather.home', 'partlycloudy', {
        friendly_name: 'Home',
        temperature: 11.4,
        temperature_unit: '°C',
        apparent_temperature: 9.8,
        humidity: 71,
        wind_speed: 14,
        supported_features: features,
      }),
      mockEntity('weather.va', 'rainy', { temperature: 5, supported_features: 1 }),
    ],
    { time_zone: 'server', language, time_format },
  );
  hass.connection = { subscribeMessage } as unknown as HomeAssistant['connection'];
  hass.formatEntityState = (s) => (s.state === 'partlycloudy' ? 'Partly cloudy' : s.state);
  hass.formatEntityAttributeValue = (s, attr) =>
    `${s.attributes[attr]}${attr === 'humidity' ? ' %' : ' km/h'}`;
  return { hass, subscribeMessage, unsubscribe };
}

async function createCard(
  layout: Record<string, unknown>,
  hass: HomeAssistant,
  va?: VAStatus,
  widgets: unknown[] = [],
) {
  window.viewassist = va ? { config: va } : undefined;
  const card = document.createElement('view-assist-card') as ViewAssistCard;
  card.setConfig({
    type: 'custom:view-assist-card',
    layout: { type: 'weather', ...layout },
    widgets: widgets as never,
  });
  card.hass = hass;
  document.body.appendChild(card);
  await card.updateComplete;
  const el = card.shadowRoot!.querySelector('va-card-layout-weather') as Updatable;
  await el.updateComplete;
  await vi
    .waitFor(() => expect(el.shadowRoot!.querySelectorAll('.day').length).toBeGreaterThan(0), {
      timeout: 500,
    })
    .catch(() => undefined);
  await el.updateComplete;
  return { card, el };
}

const texts = (el: HTMLElement, selector: string) =>
  [...el.shadowRoot!.querySelectorAll(selector)].map((n) =>
    n.textContent!.replace(/\s+/g, ' ').trim(),
  );

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  document.body.innerHTML = '';
  window.viewassist = undefined;
  clearForecastCache();
  vi.useRealTimers();
});

describe('weather layout', () => {
  it('subscribes to the daily forecast', async () => {
    const { hass, subscribeMessage } = weatherHass();
    await createCard({ entity: 'weather.home' }, hass);
    expect(subscribeMessage).toHaveBeenCalledOnce();
    expect(subscribeMessage.mock.calls[0][1]).toEqual({
      type: 'weather/subscribe_forecast',
      forecast_type: 'daily',
      entity_id: 'weather.home',
    });
  });

  it('shows current conditions', async () => {
    const { hass } = weatherHass();
    const { el } = await createCard({ entity: 'weather.home' }, hass);
    expect(texts(el, '.temperature')).toEqual(['11°C']);
    expect(texts(el, '.condition')).toEqual(['Partly cloudy']);
    expect(texts(el, '.hilo')).toEqual(['H 12° · L 5°']);
    expect(texts(el, '.detail')).toEqual(['10°', '71 %', '14 km/h']);
  });

  it('puts the icon and temperature above the condition and details', async () => {
    const { hass } = weatherHass();
    const { el } = await createCard({ entity: 'weather.home' }, hass);
    const current = el.shadowRoot!.querySelector('.current')!;
    expect([...current.children].map((c) => c.className)).toEqual(['hero', 'hero-text']);
    expect(current.querySelector('.hero .hero-icon')).not.toBeNull();
    expect(current.querySelector('.hero .temperature')).not.toBeNull();
    expect(current.querySelector('.hero-text .condition')).not.toBeNull();
  });

  it('shows the next 5 days from today with short day names, highs and lows', async () => {
    const { hass } = weatherHass();
    const { el } = await createCard({ entity: 'weather.home' }, hass);
    expect(texts(el, '.day-name')).toEqual(['Today', 'Thu', 'Fri', 'Sat', 'Sun']);
    expect(texts(el, '.high')).toEqual(['12°', '10°', '8°', '3°', '8°']);
    expect(texts(el, '.low')).toEqual(['5°', '6°', '2°', '-2°', '1°']);
    const icons = [...el.shadowRoot!.querySelectorAll('.day-icon')].map((i) =>
      i.getAttribute('class'),
    );
    expect(icons[1]).toContain('cond-rainy');
    expect(texts(el, '.precip:not(.hidden)')).toEqual(['80%']);
  });

  it('localises day names', async () => {
    const { hass } = weatherHass(1, 'de');
    const { el } = await createCard({ entity: 'weather.home', days: 3 }, hass);
    const names = texts(el, '.day-name');
    // ICU versions differ on the trailing period for German short weekdays.
    expect(names[0]).toBe('Heute');
    expect(names.slice(1)).toEqual([
      expect.stringMatching(/^Do\.?$/),
      expect.stringMatching(/^Fr\.?$/),
    ]);
  });

  it('draws range bars across the week', async () => {
    const { hass } = weatherHass();
    const { el } = await createCard({ entity: 'weather.home', days: 4 }, hass);
    // Week range -2..12: Saturday (-2..3) starts at 0%.
    const fills = [...el.shadowRoot!.querySelectorAll('.range-fill')] as HTMLElement[];
    expect(fills[3].style.left).toBe('0%');
    expect(fills[0].style.left).toBe(`${(7 / 14) * 100}%`);
  });

  it("defaults to the View Assist device's weather entity", async () => {
    const { hass, subscribeMessage } = weatherHass();
    const { el } = await createCard({}, hass, {
      config: { default: { weather_entity: 'weather.va' } },
    });
    expect(subscribeMessage.mock.calls[0][1]).toMatchObject({ entity_id: 'weather.va' });
    expect(el.shadowRoot!.querySelector('.hero-icon')!.getAttribute('class')).toContain(
      'cond-rainy',
    );
  });

  it('falls back to twice-daily forecasts merged into days', () => {
    const days = toForecastDays(
      [
        {
          datetime: '2026-12-03T06:00:00Z',
          condition: 'rainy',
          temperature: 9,
          is_daytime: true,
          precipitation_probability: 60,
        },
        {
          datetime: '2026-12-03T18:00:00Z',
          condition: 'cloudy',
          temperature: 3,
          is_daytime: false,
        },
      ],
      'twice_daily',
      'UTC',
    );
    expect(days).toEqual([
      expect.objectContaining({
        key: '2026-12-03',
        condition: 'rainy',
        high: 9,
        low: 3,
        precipitation: 60,
      }),
    ]);
  });

  it('picks twice_daily when daily is not supported', async () => {
    const { hass, subscribeMessage } = weatherHass(4);
    await createCard({ entity: 'weather.home' }, hass);
    expect(subscribeMessage.mock.calls[0][1]).toMatchObject({ forecast_type: 'twice_daily' });
  });

  it('warns when no entity is available', async () => {
    const { hass } = weatherHass();
    const { el } = await createCard({}, hass);
    expect(texts(el, 'ha-alert')[0]).toContain('Choose a weather entity');
  });

  it('unsubscribes when removed', async () => {
    const { hass, unsubscribe } = weatherHass();
    await createCard({ entity: 'weather.home' }, hass);
    document.body.innerHTML = '';
    await Promise.resolve();
    await Promise.resolve();
    expect(unsubscribe).toHaveBeenCalled();
  });

  it('only re-renders for its own entity', async () => {
    const { hass } = weatherHass();
    const { card, el } = await createCard({ entity: 'weather.home' }, hass);
    const render = vi.spyOn(el as unknown as { render: () => unknown }, 'render');
    card.hass = { ...hass, states: { ...hass.states, 'light.x': mockEntity('light.x', 'on') } };
    await card.updateComplete;
    await el.updateComplete;
    expect(render).not.toHaveBeenCalled();
  });

  it('places widgets beside the current conditions', async () => {
    const { hass } = weatherHass();
    const { card } = await createCard({ entity: 'weather.home' }, hass, undefined, [
      { type: 'clock' },
    ]);
    const clock = card.shadowRoot!.querySelector('va-card-widget-clock')!;
    expect(clock.getAttribute('slot')).toBe('main');
  });
});

describe('weather layout hourly forecast', () => {
  const forecastTypes = (mock: ReturnType<typeof weatherHass>['subscribeMessage']) =>
    mock.mock.calls.map((call) => call[1].forecast_type);

  it('is off by default', async () => {
    const { hass, subscribeMessage } = weatherHass(3);
    const { el } = await createCard({ entity: 'weather.home' }, hass);
    expect(forecastTypes(subscribeMessage)).toEqual(['daily']);
    expect(el.shadowRoot!.querySelector('.hourly')).toBeNull();
  });

  it('subscribes to hourly data alongside the daily forecast', async () => {
    const { hass, subscribeMessage } = weatherHass(3);
    await createCard({ entity: 'weather.home', show_hourly: true }, hass);
    expect(forecastTypes(subscribeMessage)).toEqual(['daily', 'hourly']);
  });

  it('shows the next hours from the current hour beside the current conditions', async () => {
    const { hass } = weatherHass(3, 'en-GB');
    const { el } = await createCard({ entity: 'weather.home', show_hourly: true }, hass);
    await vi.waitFor(() => expect(el.shadowRoot!.querySelector('.hourly')).not.toBeNull());
    expect(el.shadowRoot!.querySelector('.now .hourly')).not.toBeNull();
    expect(el.shadowRoot!.querySelector('.weather')!.classList.contains('with-hourly')).toBe(true);
    expect(texts(el, '.hour-time')).toEqual(['10:00', '11:00', '12:00', '13:00', '14:00', '15:00']);
    expect(texts(el, '.hour-temp')).toEqual(['6°', '7°', '8°', '9°', '10°', '11°']);
    expect(texts(el, '.hour .precip:not(.hidden)')).toEqual(['40%']);
  });

  it.each([
    [6, '1', '6'],
    [7, '2', '4'],
    [12, '2', '6'],
  ])('lays %i hours out in %s column(s) of %s rows', async (hours, columns, rows) => {
    const { hass } = weatherHass(3);
    const { el } = await createCard({ entity: 'weather.home', show_hourly: true, hours }, hass);
    await vi.waitFor(() => expect(el.shadowRoot!.querySelector('.hourly')).not.toBeNull());
    const hourlyEl = el.shadowRoot!.querySelector('.hourly') as HTMLElement;
    expect(hourlyEl.style.getPropertyValue('--columns')).toBe(columns);
    expect(hourlyEl.style.getPropertyValue('--rows')).toBe(rows);
  });

  it('honours the number of hours, 12 hour time and night icons', async () => {
    const { hass } = weatherHass(3, 'en', '12');
    const { el } = await createCard({ entity: 'weather.home', show_hourly: true, hours: 8 }, hass);
    await vi.waitFor(() => expect(el.shadowRoot!.querySelector('.hourly')).not.toBeNull());
    expect(texts(el, '.hour-time')).toHaveLength(8);
    expect(texts(el, '.hour-time')[0]).toBe('10 AM');
    const night = el.shadowRoot!.querySelectorAll('.hour-icon')[7] as HTMLElement & {
      path: string;
    };
    expect(night.path).not.toBe(
      (el.shadowRoot!.querySelectorAll('.hour-icon')[0] as HTMLElement & { path: string }).path,
    );
  });

  it('uses a single subscription for entities with only hourly data', async () => {
    const { hass, subscribeMessage } = weatherHass(2);
    const { el } = await createCard({ entity: 'weather.home', show_hourly: true }, hass);
    expect(forecastTypes(subscribeMessage)).toEqual(['hourly']);
    await vi.waitFor(() => expect(texts(el, '.hour-time')).toHaveLength(6));
  });

  it('shows nothing extra when the entity has no hourly data', async () => {
    const { hass, subscribeMessage } = weatherHass(1);
    const { el } = await createCard({ entity: 'weather.home', show_hourly: true }, hass);
    expect(forecastTypes(subscribeMessage)).toEqual(['daily']);
    expect(el.shadowRoot!.querySelector('.hourly')).toBeNull();
  });

  it('resubscribes when the option is turned off', async () => {
    const { hass, subscribeMessage, unsubscribe } = weatherHass(3);
    const { card, el } = await createCard({ entity: 'weather.home', show_hourly: true }, hass);
    card.setConfig({
      type: 'custom:view-assist-card',
      layout: { type: 'weather', entity: 'weather.home' },
    });
    await card.updateComplete;
    await el.updateComplete;
    await vi.waitFor(() => expect(unsubscribe).toHaveBeenCalledTimes(2));
    expect(forecastTypes(subscribeMessage)).toEqual(['daily', 'hourly', 'daily']);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('.hourly')).toBeNull();
  });

  it('adds the hours field to the editor only when enabled', () => {
    const names = (config: Record<string, unknown>) =>
      JSON.stringify(weatherLayout.schema((k) => k, { type: 'weather', ...config }));
    expect(names({})).toContain('show_hourly');
    expect(names({})).not.toContain('"hours"');
    expect(names({ show_hourly: true })).toContain('"hours"');
  });
});

describe('weather layout first paint', () => {
  /** A connection whose subscriptions never deliver, like a slow device right after a switch. */
  function silent(hass: HomeAssistant) {
    const subscribeMessage = vi.fn(async () => vi.fn());
    return {
      ...hass,
      connection: { subscribeMessage } as unknown as HomeAssistant['connection'],
    } as HomeAssistant;
  }

  async function firstPaint(layout: Record<string, unknown>, hass: HomeAssistant) {
    const card = document.createElement('view-assist-card') as ViewAssistCard;
    card.setConfig({ type: 'custom:view-assist-card', layout: { type: 'weather', ...layout } });
    card.hass = hass;
    document.body.appendChild(card);
    await card.updateComplete;
    const el = card.shadowRoot!.querySelector('va-card-layout-weather') as Updatable;
    await el.updateComplete;
    return el;
  }

  it('holds the forecast space with empty tiles until data arrives', async () => {
    const { hass } = weatherHass(3);
    const el = await firstPaint(
      { entity: 'weather.home', days: 4, show_hourly: true, hours: 8 },
      silent(hass),
    );
    expect(el.shadowRoot!.querySelectorAll('.forecast.placeholder .day')).toHaveLength(4);
    expect(el.shadowRoot!.querySelectorAll('.hourly.placeholder .hour')).toHaveLength(8);
    expect(el.shadowRoot!.querySelector('.weather')!.classList.contains('with-hourly')).toBe(true);
  });

  it('renders a re-created card from the last forecast straight away', async () => {
    const { hass } = weatherHass(3);
    await createCard({ entity: 'weather.home', show_hourly: true }, hass);
    await vi.waitFor(() => expect(document.body.querySelector('view-assist-card')).not.toBeNull());
    document.body.innerHTML = '';

    const el = await firstPaint({ entity: 'weather.home', show_hourly: true }, silent(hass));
    expect(el.shadowRoot!.querySelector('.placeholder')).toBeNull();
    expect(texts(el, '.day-name')).toEqual(['Today', 'Thu', 'Fri', 'Sat', 'Sun']);
    expect(texts(el, '.hour-time')).toHaveLength(6);
  });

  it('keeps its forecast when re-attached', async () => {
    const { hass } = weatherHass();
    const { card, el } = await createCard({ entity: 'weather.home' }, hass);
    card.remove();
    document.body.appendChild(card);
    await card.updateComplete;
    await el.updateComplete;
    expect(texts(el, '.day-name')).toHaveLength(5);
  });
});
