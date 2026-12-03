import {
  mdiThermometer,
  mdiWaterOutline,
  mdiWaterPercent,
  mdiWeatherPartlyCloudy,
  mdiWeatherWindy,
} from '@mdi/js';
import { css, html, nothing, type PropertyValues } from 'lit';
import { state } from 'lit/decorators.js';
import { classMap } from 'lit/directives/class-map.js';
import { styleMap } from 'lit/directives/style-map.js';
import { localize } from '../localize/localize';
import type { HassEntity } from '../types/ha';
import {
  getDateTimeFormat,
  resolveHourCycle,
  resolveLanguage,
  resolveTimeZone,
} from '../utils/datetime';
import {
  dayKey,
  pickForecastType,
  cachedForecast,
  subscribeForecast,
  supportsHourly,
  toForecastDays,
  upcomingHours,
  weatherIcon,
  type ForecastDay,
  type ForecastEntry,
  type ForecastType,
} from '../utils/weather';
import { VALayout, defineLayout } from './base-layout';
import type { LayoutConfig } from './types';

export const MIN_DAYS = 3;
export const MAX_DAYS = 7;
export const MIN_HOURS = 3;
export const MAX_HOURS = 12;
/** Up to this many hours fit one column; more are split over two. */
export const MAX_SINGLE_COLUMN_HOURS = 6;

export interface WeatherLayoutConfig extends LayoutConfig {
  type: 'weather';
  /** Weather entity; defaults to the View Assist device's weather entity. */
  entity?: string;
  /** Number of forecast days (including today). */
  days?: number;
  /** Feels like / humidity / wind line. */
  show_details?: boolean;
  /** Hourly forecast to the right of the current conditions. */
  show_hourly?: boolean;
  /** Number of hours in the hourly forecast (starting with the current hour). */
  hours?: number;
}

const PLACEHOLDER_DAY: ForecastDay = { key: '', date: new Date(0) };
const PLACEHOLDER_HOUR: ForecastEntry & { date: Date } = { datetime: '', date: new Date(0) };
const placeholders = <T>(count: number, item: T): T[] => Array.from({ length: count }, () => item);

/**
 * Full-page weather: current conditions on top (optionally with an hourly strip to their right),
 * an N-day forecast strip below. Widgets placed in the `main` slot appear beside the current
 * conditions (e.g. a clock).
 */
class WeatherLayout extends VALayout<WeatherLayoutConfig> {
  @state() private _days?: ForecastDay[];

  @state() private _hourly?: ForecastEntry[];

  @state() private _hasSlotted = false;

  private _unsubscribes: Promise<(() => void) | undefined>[] = [];

  /** Entity + options the current subscriptions were made for. */
  private _subscribedTo?: string;

  /** Entity + options the forecast state was last seeded from the cache for. */
  private _seededFor?: string;

  private get _entityId(): string | undefined {
    return this.config?.entity || this.va?.config?.default?.weather_entity || undefined;
  }

  protected override get entities() {
    return [this._entityId, 'sun.sun'];
  }

  public override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated) this._subscribe();
  }

  public override disconnectedCallback(): void {
    super.disconnectedCallback();
    this._unsubscribeForecast();
  }

  private get _subscriptionKey(): string | undefined {
    const entityId = this._entityId;
    return entityId && this.hass ? `${entityId}|${!!this.config.show_hourly}` : undefined;
  }

  protected override willUpdate(changedProps: PropertyValues): void {
    super.willUpdate(changedProps);
    // Seed before rendering (state set here doesn't cost another render), so the first paint
    // already has the forecast and any slotted widget in place.
    this._seed();
    if (!this.hasUpdated) {
      this._hasSlotted = [...this.children].some((child) => child.getAttribute('slot') === 'main');
    }
  }

  protected override updated(changedProps: PropertyValues): void {
    super.updated(changedProps);
    if (this._subscriptionKey !== this._subscribedTo) this._subscribe();
  }

  /** Which forecasts to fetch for the current entity and options. */
  private _plan() {
    const entityId = this._entityId;
    const stateObj = entityId ? this.hass?.states[entityId] : undefined;
    const dayType = pickForecastType(stateObj);
    if (!this.hass || !entityId || !dayType) return undefined;
    return {
      entityId,
      dayType,
      wantHourly: !!this.config.show_hourly && supportsHourly(stateObj),
      timeZone: resolveTimeZone(this.hass),
    };
  }

  /** Show the last known forecast for the current entity until fresh data arrives. */
  private _seed(): void {
    const key = this._subscriptionKey;
    if (key === this._seededFor) return;
    this._seededFor = key;
    const plan = this._plan();
    const days = plan && cachedForecast(plan.entityId, plan.dayType);
    this._days = days && plan ? toForecastDays(days, plan.dayType, plan.timeZone) : undefined;
    this._hourly = plan?.wantHourly ? cachedForecast(plan.entityId, 'hourly') : undefined;
  }

  /**
   * One subscription for the day forecast and, with `show_hourly`, one for hourly data. An entity
   * that only provides hourly data gets a single subscription feeding both.
   */
  private _subscribe(): void {
    this._unsubscribeForecast();
    this._seed();
    this._subscribedTo = this._subscriptionKey;
    const plan = this._plan();
    if (!plan) return;
    const { entityId, dayType, wantHourly, timeZone } = plan;

    const subscribe = (type: ForecastType, callback: (forecast: ForecastEntry[]) => void) =>
      this._unsubscribes.push(
        subscribeForecast(this.hass!, entityId, type, callback).catch(() => undefined),
      );

    subscribe(dayType, (forecast) => {
      this._days = toForecastDays(forecast, dayType, timeZone);
      if (wantHourly && dayType === 'hourly') this._hourly = forecast;
    });
    if (wantHourly && dayType !== 'hourly') {
      subscribe('hourly', (forecast) => (this._hourly = forecast));
    }
  }

  private _unsubscribeForecast(): void {
    for (const unsubscribe of this._unsubscribes) {
      void unsubscribe.then((unsub) => unsub?.());
    }
    this._unsubscribes = [];
    this._subscribedTo = undefined;
  }

  /* ---------- Render ---------- */

  protected override render() {
    const entityId = this._entityId;
    const stateObj = entityId ? this.hass?.states[entityId] : undefined;
    if (!this.hass || !stateObj) {
      return html`
        <div class="message">
          <ha-alert alert-type="warning">
            ${
              entityId
                ? localize(this.hass, 'layouts.weather.entity_not_found', { entity: entityId })
                : localize(this.hass, 'layouts.weather.no_entity')
            }
          </ha-alert>
        </div>
      `;
    }

    // Until the first forecast arrives, empty tiles hold its space so nothing moves when it does.
    const plan = this._plan();
    const days = this._visibleDays();
    const dayCount = Math.min(Math.max(Math.round(this.config.days ?? 5), MIN_DAYS), MAX_DAYS);
    const hourCount = Math.min(Math.max(Math.round(this.config.hours ?? 6), MIN_HOURS), MAX_HOURS);
    const hours = plan?.wantHourly ? upcomingHours(this._hourly ?? [], new Date(), hourCount) : [];
    const daysPending = !days.length && !!plan;
    const hoursPending = !hours.length && !!plan?.wantHourly;
    const shownHours = hoursPending ? placeholders(hourCount, PLACEHOLDER_HOUR) : hours;
    const shownDays = daysPending ? placeholders(dayCount, PLACEHOLDER_DAY) : days;
    return html`
      <div class=${classMap({ weather: true, 'with-hourly': shownHours.length > 0 })}>
        <div class="now">
          ${this._renderCurrent(stateObj, days[0])}
          ${shownHours.length ? this._renderHourly(shownHours, hoursPending) : nothing}
          <div class="extras ${this._hasSlotted ? '' : 'empty'}">
            <slot name="main" @slotchange=${this._slotChanged}></slot>
          </div>
        </div>
        ${shownDays.length ? this._renderForecast(shownDays, daysPending) : nothing}
      </div>
    `;
  }

  private _renderCurrent(stateObj: HassEntity, today: ForecastDay | undefined) {
    const attrs = stateObj.attributes;
    const night = this.hass!.states['sun.sun']?.state === 'below_horizon';
    const condition = stateObj.state;
    const t = (key: string) => localize(this.hass, `layouts.weather.${key}`);
    const today_ =
      today && today.key === dayKey(new Date(), resolveTimeZone(this.hass)) ? today : undefined;

    const details = this.config.show_details
      ? [
          attrs.apparent_temperature !== undefined
            ? {
                icon: mdiThermometer,
                label: t('feels_like'),
                value: this._temp(attrs.apparent_temperature),
              }
            : undefined,
          attrs.humidity !== undefined
            ? {
                icon: mdiWaterPercent,
                label: t('humidity'),
                value: this.hass!.formatEntityAttributeValue(stateObj, 'humidity'),
              }
            : undefined,
          attrs.wind_speed !== undefined
            ? {
                icon: mdiWeatherWindy,
                label: t('wind'),
                value: this.hass!.formatEntityAttributeValue(stateObj, 'wind_speed'),
              }
            : undefined,
        ].filter((d) => d !== undefined)
      : [];

    return html`
      <div class="current">
        <div class="hero">
          <ha-svg-icon
            class="hero-icon cond-${condition}"
            .path=${weatherIcon(condition, night)}
          ></ha-svg-icon>
          <div class="temperature">
            ${this._number(attrs.temperature)}<span class="unit"
              >${attrs.temperature_unit ?? '°'}</span
            >
          </div>
        </div>
        <div class="hero-text">
          <div class="condition">${this.hass!.formatEntityState(stateObj)}</div>
          <div class="meta">
            ${attrs.friendly_name ?? ''}
            ${
              today_?.high !== undefined
                ? html`<span class="hilo">
                    ${t('high')} ${this._temp(today_.high)} · ${t('low')} ${this._temp(today_.low)}
                  </span>`
                : nothing
            }
          </div>
          ${
            details.length
              ? html`<div class="details">
                  ${details.map(
                    (d) =>
                      html`<span class="detail" title=${d.label}>
                        <ha-svg-icon .path=${d.icon}></ha-svg-icon>${d.value}
                      </span>`,
                  )}
                </div>`
              : nothing
          }
        </div>
      </div>
    `;
  }

  private _renderForecast(days: ForecastDay[], placeholder = false) {
    const lows = days.map((d) => d.low ?? d.high).filter((v): v is number => v !== undefined);
    const highs = days.map((d) => d.high ?? d.low).filter((v): v is number => v !== undefined);
    const min = lows.length ? Math.min(...lows) : 0;
    const max = highs.length ? Math.max(...highs) : 1;
    const span = max - min || 1;

    return html`
      <div
        class=${classMap({ forecast: true, placeholder })}
        style=${styleMap({ '--days': String(days.length) })}
        aria-busy=${placeholder ? 'true' : nothing}
      >
        ${days.map((day) => {
          const low = day.low ?? day.high;
          const high = day.high ?? day.low;
          const start = low !== undefined ? ((low - min) / span) * 100 : 0;
          const end = high !== undefined ? ((high - min) / span) * 100 : 100;
          return html`
            <div class="day">
              <div class="day-name">${this._dayName(day)}</div>
              <ha-svg-icon
                class="day-icon cond-${day.condition ?? 'unknown'}"
                .path=${weatherIcon(day.condition)}
              ></ha-svg-icon>
              <div class="temps">
                <span class="high">${this._temp(day.high)}</span>
                <span class="low">${this._temp(day.low)}</span>
              </div>
              <div class="range" aria-hidden="true">
                <div
                  class="range-fill"
                  style=${styleMap({ left: `${start}%`, width: `${Math.max(end - start, 4)}%` })}
                ></div>
              </div>
              <div class=${classMap({ precip: true, hidden: !day.precipitation })}>
                <ha-svg-icon .path=${mdiWaterOutline}></ha-svg-icon
                >${Math.round(day.precipitation ?? 0)}%
              </div>
            </div>
          `;
        })}
      </div>
    `;
  }

  private _renderHourly(hours: (ForecastEntry & { date: Date })[], placeholder = false) {
    const hourCycle = resolveHourCycle(
      undefined,
      this.hass,
      this._locale,
      this.va?.config?.dashboard?.display_settings?.time_format,
    );
    const columns = hours.length > MAX_SINGLE_COLUMN_HOURS ? 2 : 1;
    const format = getDateTimeFormat(this._locale, {
      timeZone: resolveTimeZone(this.hass),
      hourCycle,
      hour: hourCycle === 'h12' ? 'numeric' : '2-digit',
      minute: hourCycle === 'h12' ? undefined : '2-digit',
    });
    return html`
      <div
        class=${classMap({ hourly: true, placeholder })}
        aria-busy=${placeholder ? 'true' : nothing}
        style=${styleMap({
          '--columns': String(columns),
          '--rows': String(Math.ceil(hours.length / columns)),
        })}
      >
        ${hours.map(
          (hour) => html`
            <div class="hour">
              <div class="hour-time">${format.format(hour.date)}</div>
              <ha-svg-icon
                class="hour-icon cond-${hour.condition ?? 'unknown'}"
                .path=${weatherIcon(hour.condition, hour.is_daytime === false)}
              ></ha-svg-icon>
              <div class="hour-temp">${this._temp(hour.temperature)}</div>
              <div class=${classMap({ precip: true, hidden: !hour.precipitation_probability })}>
                <ha-svg-icon .path=${mdiWaterOutline}></ha-svg-icon
                >${Math.round(hour.precipitation_probability ?? 0)}%
              </div>
            </div>
          `,
        )}
      </div>
    `;
  }

  /* ---------- Helpers ---------- */

  /** Forecast from today onwards (drops any past days the provider still returns). */
  private _visibleDays(): ForecastDay[] {
    const today = dayKey(new Date(), resolveTimeZone(this.hass));
    return (this._days ?? []).filter((d) => d.key >= today).slice(0, this.config.days);
  }

  private get _locale(): string | undefined {
    return resolveLanguage(this.hass?.locale?.language, this.hass?.language);
  }

  private _number(value: unknown): string {
    const n = Number(value);
    if (value === undefined || value === null || Number.isNaN(n)) return '–';
    return new Intl.NumberFormat(this._locale, { maximumFractionDigits: 0 }).format(n);
  }

  private _temp(value: unknown): string {
    return value === undefined || value === null ? '–' : `${this._number(value)}°`;
  }

  /** "Today" (localised by Intl), then short weekday names. */
  private _dayName(day: ForecastDay): string {
    const timeZone = resolveTimeZone(this.hass);
    if (day.key === dayKey(new Date(), timeZone)) {
      const today = new Intl.RelativeTimeFormat(this._locale, { numeric: 'auto' }).format(0, 'day');
      return today.charAt(0).toLocaleUpperCase(this._locale) + today.slice(1);
    }
    return getDateTimeFormat(this._locale, { weekday: 'short', timeZone }).format(day.date);
  }

  private _slotChanged(ev: Event): void {
    this._hasSlotted = (ev.target as HTMLSlotElement).assignedElements().length > 0;
  }

  static override styles = [
    VALayout.styles,
    css`
      /*
       * The host is a size container: every size below is the smaller of a width share (cqw) and
       * a height share (cqh), so the page fits whatever space is left under the header on any
       * screen shape. Height budget, roughly: padding 6 + current conditions ~48 + gap 2 +
       * forecast ~40 (cqh).
       */
      :host {
        container-type: size;
        /*
         * When the card height comes from content (masonry, editor preview), use a ratio. The
         * explicit width matters: with a definite height and auto width, aspect-ratio would derive
         * the width from the height and leave the page narrower than the card.
         */
        width: 100%;
        aspect-ratio: var(--va-weather-aspect-ratio, 16 / 9);
        --weather-gap: min(2cqw, 2cqh);
        color: var(--primary-text-color);
      }
      .weather {
        height: 100%;
        box-sizing: border-box;
        display: flex;
        flex-direction: column;
        gap: var(--weather-gap);
        padding-block: var(--va-card-padding, min(3cqw, 3cqh));
        /* Generous side margins so content never sits against the screen edge. */
        padding-inline: var(--va-weather-padding-inline, max(24px, min(5cqw, 8cqh)));
        overflow: hidden;
      }
      .message {
        padding: 16px;
      }

      /* ---- Current conditions ---- */
      .now {
        flex: 1;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--weather-gap);
        min-height: 0;
        overflow: hidden;
      }
      .extras {
        flex: none;
        max-width: 45%;
        max-height: 100%;
      }
      .extras.empty {
        display: none;
      }
      /* Widgets beside the current conditions share its height budget. */
      ::slotted(*) {
        --va-clock-time-font-size: max(24px, min(12cqw, 20cqh));
        --va-clock-date-font-size: max(11px, min(2.6cqw, 4.5cqh));
      }
      /* Icon and temperature on top, the condition and details underneath. */
      .current {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        min-width: 0;
      }
      .hero {
        display: flex;
        align-items: center;
        gap: min(2cqw, 3cqh);
      }
      .hero-icon {
        --mdc-icon-size: var(--va-weather-icon-size, min(16cqw, 24cqh));
        width: var(--mdc-icon-size);
        height: var(--mdc-icon-size);
        flex: none;
        filter: drop-shadow(0 4px 12px rgba(0, 0, 0, 0.25));
      }
      .hero-text {
        min-width: 0;
        max-width: 100%;
      }
      .temperature {
        font-size: var(--va-weather-temp-font-size, max(24px, min(16cqw, 22cqh)));
        font-weight: var(--ha-font-weight-light, 300);
        line-height: 1;
        letter-spacing: -0.03em;
      }
      .unit {
        font-size: 0.35em;
        vertical-align: top;
        margin-inline-start: 0.1em;
        color: var(--secondary-text-color);
        letter-spacing: 0;
      }
      .condition {
        font-size: max(14px, min(4.5cqw, 6cqh));
        font-weight: var(--ha-font-weight-medium, 500);
        margin-top: 0.2em;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .meta,
      .details {
        font-size: max(11px, min(2.6cqw, 4cqh));
        color: var(--secondary-text-color);
        margin-top: 0.3em;
        display: flex;
        flex-wrap: wrap;
        gap: 0.3em 1em;
      }
      .detail {
        display: inline-flex;
        align-items: center;
        gap: 0.25em;
        white-space: nowrap;
      }
      .detail ha-svg-icon {
        --mdc-icon-size: 1.1em;
      }

      /* ---- Hourly ---- */
      /* Beside the hourly panel the current conditions give up some width. */
      .with-hourly .hero-icon {
        --mdc-icon-size: var(--va-weather-icon-size, min(11cqw, 24cqh));
      }
      .with-hourly .temperature {
        font-size: var(--va-weather-temp-font-size, max(24px, min(10cqw, 22cqh)));
      }
      .with-hourly .current {
        flex: none;
        max-width: 45%;
      }
      /*
       * Hours run down one column, or two (first column first) when there are more than
       * MAX_SINGLE_COLUMN_HOURS; rows spread evenly over the height.
       */
      .hourly {
        flex: 1;
        align-self: stretch;
        min-width: 0;
        max-width: var(--va-weather-hourly-max-width, calc(var(--columns) * max(160px, 50cqh)));
        margin-inline-start: auto;
        box-sizing: border-box;
        display: grid;
        grid-template-columns: repeat(var(--columns), minmax(0, 1fr));
        grid-template-rows: repeat(var(--rows), minmax(0, 1fr));
        grid-auto-flow: column;
        column-gap: min(3cqw, 4cqh);
        padding: min(1.5cqw, 2cqh) min(2.5cqw, 3cqh);
        border-radius: var(--ha-border-radius-xl, 16px);
        background: var(
          --va-weather-tile-background,
          rgba(var(--rgb-primary-text-color, 255, 255, 255), 0.08)
        );
        backdrop-filter: blur(8px);
        -webkit-backdrop-filter: blur(8px);
      }
      .hour {
        display: flex;
        align-items: center;
        gap: min(1.2cqw, 1.8cqh);
        min-width: 0;
        min-height: 0;
        font-size: max(11px, min(2cqw, 4cqh));
        line-height: 1.2;
      }
      .hour-time {
        flex: none;
        min-width: 3.2em;
        color: var(--secondary-text-color);
        white-space: nowrap;
        font-variant-numeric: tabular-nums;
      }
      .hour-icon {
        --mdc-icon-size: max(16px, min(3.2cqw, 6cqh));
        width: var(--mdc-icon-size);
        height: var(--mdc-icon-size);
        flex: none;
      }
      .hour-temp {
        font-size: 1.15em;
        font-weight: var(--ha-font-weight-medium, 500);
        font-variant-numeric: tabular-nums;
      }
      .hour .precip {
        margin-inline-start: auto;
        font-size: 0.9em;
      }

      /* Space held for a forecast that hasn't arrived yet: empty tiles, no content. */
      .placeholder .day > *,
      .placeholder .hour > * {
        visibility: hidden;
      }

      /* ---- Forecast ---- */
      /*
       * Tiles share the full width equally, up to a maximum tied to the height so they stay
       * tile-shaped on very wide screens; the row is then centred.
       */
      .forecast {
        --tile-gap: min(1.5cqw, 1.5cqh);
        --tile-max: var(--va-weather-day-max-width, max(140px, 40cqh));
        flex: none;
        display: grid;
        grid-template-columns: repeat(var(--days), minmax(0, 1fr));
        gap: var(--tile-gap);
        width: min(100%, calc(var(--days) * var(--tile-max) + (var(--days) - 1) * var(--tile-gap)));
        align-self: center;
      }
      .day {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: min(1cqw, 1.2cqh);
        padding: min(2cqw, 2.2cqh) min(1cqw, 1.2cqh);
        border-radius: var(--ha-border-radius-xl, 16px);
        background: var(
          --va-weather-tile-background,
          rgba(var(--rgb-primary-text-color, 255, 255, 255), 0.08)
        );
        backdrop-filter: blur(8px);
        -webkit-backdrop-filter: blur(8px);
        min-width: 0;
      }
      .day-name {
        font-size: max(11px, min(2.6cqw, 5cqh));
        font-weight: var(--ha-font-weight-medium, 500);
        line-height: 1.2;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        max-width: 100%;
      }
      .day-icon {
        --mdc-icon-size: max(20px, min(7cqw, 11cqh));
        width: var(--mdc-icon-size);
        height: var(--mdc-icon-size);
      }
      .temps {
        display: flex;
        gap: 0.5em;
        font-size: max(12px, min(2.8cqw, 5.5cqh));
        line-height: 1.2;
        font-variant-numeric: tabular-nums;
      }
      .high {
        font-weight: var(--ha-font-weight-bold, 600);
      }
      .low {
        color: var(--secondary-text-color);
      }
      .range {
        position: relative;
        width: 80%;
        height: 4px;
        border-radius: 2px;
        background: rgba(var(--rgb-primary-text-color, 255, 255, 255), 0.15);
      }
      .range-fill {
        position: absolute;
        top: 0;
        bottom: 0;
        border-radius: 2px;
        background: linear-gradient(
          90deg,
          var(--va-weather-cold-color, #4fc3f7),
          var(--va-weather-warm-color, #ffb74d)
        );
      }
      .precip {
        display: inline-flex;
        align-items: center;
        gap: 0.15em;
        font-size: max(10px, min(2cqw, 4cqh));
        line-height: 1.2;
        color: var(--va-weather-rain-color, #64b5f6);
      }
      .precip.hidden {
        visibility: hidden;
      }
      .precip ha-svg-icon {
        --mdc-icon-size: 1em;
      }

      /* ---- Condition colours ---- */
      .cond-sunny {
        color: var(--va-weather-sunny-color, #fdb813);
      }
      .cond-clear-night {
        color: var(--va-weather-night-color, #c5cae9);
      }
      .cond-partlycloudy {
        color: var(--va-weather-partlycloudy-color, #ffd54f);
      }
      .cond-cloudy {
        color: var(--va-weather-cloudy-color, #b0bec5);
      }
      .cond-fog {
        color: var(--va-weather-fog-color, #cfd8dc);
      }
      .cond-rainy,
      .cond-snowy-rainy {
        color: var(--va-weather-rainy-color, #64b5f6);
      }
      .cond-pouring {
        color: var(--va-weather-pouring-color, #42a5f5);
      }
      .cond-lightning,
      .cond-lightning-rainy {
        color: var(--va-weather-lightning-color, #ffca28);
      }
      .cond-snowy,
      .cond-hail {
        color: var(--va-weather-snowy-color, #e3f2fd);
      }
      .cond-windy,
      .cond-windy-variant {
        color: var(--va-weather-windy-color, #80cbc4);
      }
      .cond-exceptional {
        color: var(--va-weather-exceptional-color, var(--error-color, #ef5350));
      }

      /* Narrow cards: stack the extras under the current conditions. */
      @container (max-width: 480px) {
        .now {
          flex-direction: column;
          align-items: flex-start;
        }
        .extras {
          max-width: none;
        }
        .with-hourly .current {
          max-width: none;
        }
        .hourly {
          width: 100%;
          max-width: none;
          margin-inline-start: 0;
          align-self: auto;
        }
      }
    `,
  ];
}

export const weatherLayout = defineLayout<WeatherLayoutConfig>(
  {
    type: 'weather',
    element: 'va-card-layout-weather',
    icon: mdiWeatherPartlyCloudy,
    slots: ['main'],
    defaults: { days: 5, show_details: true, show_hourly: false, hours: 6 },
    gridOptions: { columns: 'full', rows: 8, min_columns: 6, min_rows: 4 },
    schema: (_t, config) => [
      { name: 'entity', selector: { entity: { filter: { domain: 'weather' } } } },
      {
        name: '',
        type: 'grid',
        schema: [
          {
            name: 'days',
            selector: { number: { min: MIN_DAYS, max: MAX_DAYS, step: 1, mode: 'slider' } },
          },
          { name: 'show_details', selector: { boolean: {} } },
        ],
      },
      {
        name: '',
        type: 'grid',
        schema: [
          { name: 'show_hourly', selector: { boolean: {} } },
          ...(config.show_hourly
            ? [
                {
                  name: 'hours',
                  selector: {
                    number: { min: MIN_HOURS, max: MAX_HOURS, step: 1, mode: 'slider' as const },
                  },
                },
              ]
            : []),
        ],
      },
    ],
  },
  WeatherLayout,
);
