import { isCssSize } from '../utils/css';
import { TIME_FORMATS } from '../utils/datetime';
import {
  CLOCK_DEFAULTS,
  HEADER_POSITIONS,
  MAX_TIMERS,
  STATUS_ICON_DEFAULTS,
  TIMERS_DEFAULTS,
  VIEW_ASSIST_ICONS_DEFAULTS,
  WEATHER_DEFAULTS,
  type HeaderConfig,
  type ResolvedHeaderConfig,
} from './types';

const isObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

function checkPosition(value: unknown, where: string): void {
  if (value !== undefined && !HEADER_POSITIONS.includes(value as never)) {
    throw new Error(`${where}: position must be one of ${HEADER_POSITIONS.join(', ')}`);
  }
}

/** Validate (throwing for setConfig) and apply defaults. Returns undefined when hidden. */
export function resolveHeader(header: unknown): ResolvedHeaderConfig | undefined {
  if (header === undefined || header === null) return undefined;
  if (!isObject(header)) throw new Error('header must be an object');
  const config = header as HeaderConfig;

  for (const key of ['weather', 'clock', 'timers', 'view_assist_icons'] as const) {
    if (config[key] !== undefined && !isObject(config[key])) {
      throw new Error(`header.${key} must be an object`);
    }
    checkPosition(config[key]?.position, `header.${key}`);
  }
  const clock = config.clock;
  if (clock?.time_format !== undefined && !TIME_FORMATS.includes(clock.time_format)) {
    throw new Error(`header.clock: time_format must be one of ${TIME_FORMATS.join(', ')}`);
  }
  if (clock?.font_size !== undefined && clock.font_size !== '' && !isCssSize(clock.font_size)) {
    throw new Error('header.clock: font_size must be a number (px) or a size such as 2rem');
  }
  const count = config.timers?.count;
  if (count !== undefined && (!Number.isInteger(count) || count < 1 || count > MAX_TIMERS)) {
    throw new Error(`header.timers: count must be between 1 and ${MAX_TIMERS}`);
  }
  if (config.status_icons !== undefined && !Array.isArray(config.status_icons)) {
    throw new Error('header.status_icons must be a list');
  }
  (config.status_icons ?? []).forEach((icon, index) => {
    const where = `header.status_icons[${index}]`;
    if (!isObject(icon) || typeof icon.icon !== 'string' || typeof icon.attribute !== 'string') {
      throw new Error(`${where}: icon and attribute are required`);
    }
    checkPosition(icon.position, where);
  });

  if (config.show === false) return undefined;
  return {
    show: true,
    weather: { ...WEATHER_DEFAULTS, ...config.weather },
    clock: { ...CLOCK_DEFAULTS, ...config.clock },
    timers: { ...TIMERS_DEFAULTS, ...config.timers },
    view_assist_icons: { ...VIEW_ASSIST_ICONS_DEFAULTS, ...config.view_assist_icons },
    status_icons: (config.status_icons ?? []).map((icon) => ({ ...STATUS_ICON_DEFAULTS, ...icon })),
  };
}
