import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../src/widgets';
import { clockWidget, type ClockWidgetConfig } from '../src/widgets/clock';
import type { HomeAssistant } from '../src/types/ha';
import { mockHass } from './helpers';

type ClockElement = HTMLElement & {
  hass?: HomeAssistant;
  config: ClockWidgetConfig;
  updateComplete: Promise<boolean>;
};

// Wednesday 2 Dec 2026, 14:05:09 UTC. Tests use the "server" time zone (UTC) to be deterministic.
const NOW = new Date('2026-12-02T14:05:09Z');

async function createClock(
  config: Partial<ClockWidgetConfig>,
  locale: Partial<HomeAssistant['locale']> = {},
) {
  const clock = document.createElement('va-card-widget-clock') as ClockElement;
  clock.hass = mockHass([], { time_zone: 'server', ...locale });
  clock.config = {
    type: 'clock',
    time_format: 'auto',
    show_seconds: false,
    show_date: true,
    date_format: 'full',
    ...config,
  };
  document.body.appendChild(clock);
  await clock.updateComplete;
  return clock;
}

const text = (clock: ClockElement, selector: string) =>
  clock.shadowRoot!.querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim();

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterEach(() => {
  document.body.innerHTML = '';
  vi.useRealTimers();
});

describe('clock widget', () => {
  it('renders 24 hour time', async () => {
    const clock = await createClock({ time_format: '24' });
    expect(text(clock, '.time')).toBe('14:05');
    expect(clock.shadowRoot!.querySelector('.period')).toBeNull();
  });

  it('renders 12 hour time with a separate day period', async () => {
    const clock = await createClock({ time_format: '12' });
    expect(text(clock, '.time')).toBe('2:05 PM');
    expect(text(clock, '.period')).toBe('PM');
  });

  it('shows seconds', async () => {
    const clock = await createClock({ time_format: '24', show_seconds: true });
    expect(text(clock, '.time')).toBe('14:05:09');
  });

  it('auto follows the HA profile time format, then the language', async () => {
    expect(text(await createClock({}, { time_format: '12' }), '.time')).toBe('2:05 PM');
    expect(text(await createClock({}, { time_format: '24', language: 'en' }), '.time')).toBe(
      '14:05',
    );
    expect(text(await createClock({}, { language: 'en-US' }), '.time')).toBe('2:05 PM');
    expect(text(await createClock({}, { language: 'de' }), '.time')).toBe('14:05');
  });

  it('formats the date in the HA language', async () => {
    expect(text(await createClock({}, { language: 'de' }), '.date')).toBe(
      'Mittwoch, 2. Dezember 2026',
    );
  });

  it('language option overrides the HA language', async () => {
    const clock = await createClock({ language: 'fr' }, { language: 'de' });
    expect(text(clock, '.date')).toBe('mercredi 2 décembre 2026');
  });

  it('falls back gracefully on an invalid language', async () => {
    const clock = await createClock({ language: 'not a language!' }, { language: 'de' });
    expect(text(clock, '.date')).toBe('Mittwoch, 2. Dezember 2026');
  });

  it('hides the date', async () => {
    const clock = await createClock({ show_date: false });
    expect(clock.shadowRoot!.querySelector('.date')).toBeNull();
  });

  it('applies separate time and date font sizes', async () => {
    const clock = await createClock({ time_font_size: 120, date_font_size: '2rem' });
    const style = (selector: string) =>
      (clock.shadowRoot!.querySelector(selector) as HTMLElement).style.fontSize;
    expect(style('.time')).toBe('120px');
    expect(style('.date')).toBe('2rem');
  });

  it('applies separate time and date font weights', async () => {
    const clock = await createClock({ time_font_weight: 'bold', date_font_weight: 'light' });
    const weight = (selector: string) =>
      (clock.shadowRoot!.querySelector(selector) as HTMLElement).style.fontWeight;
    expect(weight('.time')).toBe('700');
    expect(weight('.date')).toBe('300');
  });

  it('leaves sizes automatic when not set', async () => {
    const clock = await createClock({});
    expect((clock.shadowRoot!.querySelector('.time') as HTMLElement).style.fontSize).toBe('');
    expect((clock.shadowRoot!.querySelector('.date') as HTMLElement).style.fontSize).toBe('');
    expect((clock.shadowRoot!.querySelector('.time') as HTMLElement).style.fontWeight).toBe('');
  });

  it('ticks on the minute boundary', async () => {
    const clock = await createClock({ time_format: '24' });
    await vi.advanceTimersByTimeAsync(51_000); // 14:06:00
    await clock.updateComplete;
    expect(text(clock, '.time')).toBe('14:06');
  });

  it('stops ticking when removed', async () => {
    const clock = await createClock({});
    clock.remove();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('clock editor schema', () => {
  type Grid = { type?: string; schema?: { name: string }[] };
  const schema = (config: Partial<ClockWidgetConfig>) =>
    clockWidget.schema(
      (k) => k,
      { type: 'clock', show_date: true, ...config },
      (k) => k,
    ) as unknown as Grid[];
  const rows = (config: Partial<ClockWidgetConfig>) =>
    schema(config)
      .filter((s) => s.type === 'grid')
      .map((s) => s.schema!.map((f) => f.name));

  it('puts size and weight side by side, one row each for time and date', () => {
    expect(rows({})).toContainEqual(['time_font_size', 'time_font_weight']);
    expect(rows({})).toContainEqual(['date_font_size', 'date_font_weight']);
  });

  it('hides the date row when the date is hidden', () => {
    expect(rows({ show_date: false })).not.toContainEqual(['date_font_size', 'date_font_weight']);
  });

  it('offers named weights as a dropdown', () => {
    const row = schema({}).find((s) => s.schema?.[1]?.name === 'time_font_weight')!;
    const selector = (
      row.schema![1] as unknown as {
        selector: { select: { mode: string; options: { value: string; label: string }[] } };
      }
    ).selector.select;
    expect(selector.mode).toBe('dropdown');
    expect(selector.options.map((o) => o.value)).toEqual([
      'thin',
      'extra_light',
      'light',
      'regular',
      'medium',
      'semi_bold',
      'bold',
      'extra_bold',
      'black',
    ]);
    expect(selector.options[6].label).toBe('font_weights.bold (700)');
  });
});
