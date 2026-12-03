import {
  mdiAlertCircleOutline,
  mdiWeatherCloudy,
  mdiWeatherFog,
  mdiWeatherHail,
  mdiWeatherLightning,
  mdiWeatherLightningRainy,
  mdiWeatherNight,
  mdiWeatherNightPartlyCloudy,
  mdiWeatherPartlyCloudy,
  mdiWeatherPouring,
  mdiWeatherRainy,
  mdiWeatherSnowy,
  mdiWeatherSnowyRainy,
  mdiWeatherSunny,
  mdiWeatherWindy,
  mdiWeatherWindyVariant,
} from '@mdi/js';
import type { HassEntity, HomeAssistant } from '../types/ha';
import { dayKey } from './datetime';

/** HA weather conditions -> MDI icon paths (same set as HA's weather domain icons). */
const CONDITION_ICONS: Record<string, string> = {
  'clear-night': mdiWeatherNight,
  cloudy: mdiWeatherCloudy,
  exceptional: mdiAlertCircleOutline,
  fog: mdiWeatherFog,
  hail: mdiWeatherHail,
  lightning: mdiWeatherLightning,
  'lightning-rainy': mdiWeatherLightningRainy,
  partlycloudy: mdiWeatherPartlyCloudy,
  pouring: mdiWeatherPouring,
  rainy: mdiWeatherRainy,
  snowy: mdiWeatherSnowy,
  'snowy-rainy': mdiWeatherSnowyRainy,
  sunny: mdiWeatherSunny,
  windy: mdiWeatherWindy,
  'windy-variant': mdiWeatherWindyVariant,
};

export function weatherIcon(condition: string | undefined, night = false): string {
  if (night && condition === 'partlycloudy') return mdiWeatherNightPartlyCloudy;
  if (night && condition === 'sunny') return mdiWeatherNight;
  return CONDITION_ICONS[condition ?? ''] ?? mdiWeatherCloudy;
}

/* ---------- Forecast ---------- */

/** One entry of `weather/subscribe_forecast` (HA weather entity forecast). */
export interface ForecastEntry {
  datetime: string;
  condition?: string;
  temperature?: number;
  templow?: number;
  precipitation_probability?: number;
  is_daytime?: boolean;
}

export type ForecastType = 'daily' | 'twice_daily' | 'hourly';

/** One calendar day, whatever forecast type it came from. */
export interface ForecastDay {
  date: Date;
  /** `YYYY-MM-DD` in the display time zone - for grouping and "today". */
  key: string;
  condition?: string;
  high?: number;
  low?: number;
  precipitation?: number;
}

/** WeatherEntityFeature: FORECAST_DAILY = 1, FORECAST_HOURLY = 2, FORECAST_TWICE_DAILY = 4. */
export function pickForecastType(stateObj: HassEntity | undefined): ForecastType | undefined {
  const features = Number(stateObj?.attributes.supported_features ?? 0);
  if (features & 1) return 'daily';
  if (features & 4) return 'twice_daily';
  if (features & 2) return 'hourly';
  return undefined;
}

export { dayKey };

const maxOf = (values: (number | undefined)[]) => {
  const nums = values.filter((v): v is number => typeof v === 'number');
  return nums.length ? Math.max(...nums) : undefined;
};
const minOf = (values: (number | undefined)[]) => {
  const nums = values.filter((v): v is number => typeof v === 'number');
  return nums.length ? Math.min(...nums) : undefined;
};

/**
 * Normalise any forecast type to calendar days. Daily entries map 1:1. Twice-daily and hourly
 * entries are merged per day: high/low from the extremes, the condition from the daytime (or
 * midday-most) entry, and the highest chance of rain.
 */
export function toForecastDays(
  entries: readonly ForecastEntry[],
  type: ForecastType,
  timeZone?: string,
): ForecastDay[] {
  const groups = new Map<string, ForecastEntry[]>();
  for (const entry of entries) {
    const date = new Date(entry.datetime);
    if (Number.isNaN(date.getTime())) continue;
    const key = dayKey(date, timeZone);
    groups.set(key, [...(groups.get(key) ?? []), entry]);
  }

  return [...groups.entries()].map(([key, group]) => {
    const temps = group.map((e) => e.temperature);
    const lows = group.map((e) => e.templow ?? (type === 'daily' ? undefined : e.temperature));
    const representative =
      type === 'daily'
        ? group[0]
        : (group.find((e) => e.is_daytime) ?? group[Math.floor(group.length / 2)]);
    return {
      date: new Date(group[0].datetime),
      key,
      condition: representative.condition,
      high: maxOf(temps),
      low: type === 'daily' ? group[0].templow : minOf(lows),
      precipitation: maxOf(group.map((e) => e.precipitation_probability)),
    };
  });
}

/**
 * Last forecast received per entity + type, for the life of the page. A card that is created or
 * re-attached (e.g. switching to the weather view) renders from it straight away instead of
 * waiting a round trip for the subscription's first message - visible on slow wall tablets.
 */
const forecastCache = new Map<string, ForecastEntry[]>();

const cacheKey = (entityId: string, type: ForecastType) => `${entityId}|${type}`;

export function cachedForecast(entityId: string, type: ForecastType): ForecastEntry[] | undefined {
  return forecastCache.get(cacheKey(entityId, type));
}

/** For tests. */
export function clearForecastCache(): void {
  forecastCache.clear();
}

/**
 * Subscribe to an entity's forecast (HA 2024.3+). Returns the unsubscribe function, or undefined
 * when the entity provides no forecast. Every message also updates the forecast cache.
 */
export async function subscribeForecast(
  hass: HomeAssistant,
  entityId: string,
  type: ForecastType,
  callback: (forecast: ForecastEntry[]) => void,
): Promise<(() => void) | undefined> {
  return hass.connection.subscribeMessage<{ type: string; forecast: ForecastEntry[] | null }>(
    (message) => {
      const forecast = message.forecast ?? [];
      forecastCache.set(cacheKey(entityId, type), forecast);
      callback(forecast);
    },
    { type: 'weather/subscribe_forecast', forecast_type: type, entity_id: entityId },
  );
}

/** The next `count` hourly entries, starting with the current hour. */
export function upcomingHours(
  entries: readonly ForecastEntry[],
  now: Date,
  count: number,
): (ForecastEntry & { date: Date })[] {
  const hourStart = now.getTime() - (now.getTime() % 3_600_000);
  return entries
    .map((entry) => ({ ...entry, date: new Date(entry.datetime) }))
    .filter((entry) => entry.date.getTime() >= hourStart)
    .slice(0, count);
}

/** Whether the entity provides an hourly forecast (FORECAST_HOURLY = 2). */
export function supportsHourly(stateObj: HassEntity | undefined): boolean {
  return (Number(stateObj?.attributes.supported_features ?? 0) & 2) !== 0;
}
