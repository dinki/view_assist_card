import type { ActionConfig } from '../types/ha';
import type { CssSize } from '../utils/css';
import type { TimeFormat } from '../utils/datetime';

export const HEADER_POSITIONS = ['left', 'center', 'right'] as const;
export type HeaderPosition = (typeof HEADER_POSITIONS)[number];

export interface HeaderWeatherConfig {
  show?: boolean;
  /** Defaults to the View Assist device's weather entity. */
  entity?: string;
  position?: HeaderPosition;
  tap_action?: ActionConfig;
}

/** Time-only clock (no date - use the clock widget for that). */
export interface HeaderClockConfig {
  show?: boolean;
  position?: HeaderPosition;
  /** `auto` follows the View Assist device setting, then the HA profile, then the language. */
  time_format?: TimeFormat;
  show_seconds?: boolean;
  /** Number (px) or CSS length; defaults to the header font size. */
  font_size?: CssSize;
  tap_action?: ActionConfig;
}

export interface HeaderTimersConfig {
  show?: boolean;
  position?: HeaderPosition;
  /** How many of the next expiring timers/alarms/reminders to show (1-2). */
  count?: number;
  show_name?: boolean;
  /** Unset: open the View Assist device's timers view (`config.dashboard.timers`). */
  tap_action?: ActionConfig;
}

/**
 * The View Assist device's own status bar items (mic muted, DND, hold, custom `view:` /
 * `entity:` / `service:` items, the menu, ...), rendered as the stock VA dashboard does.
 */
export interface HeaderViewAssistIconsConfig {
  show?: boolean;
  position?: HeaderPosition;
  /** Include open-menu items and the menu button, per the device's menu settings. */
  show_menu?: boolean;
}

/**
 * An icon shown while a View Assist status value matches - same semantics as HA's conditional
 * card: `state` (equals / one of), `state_not`, or neither (truthy). List values such as
 * `status_icons` match when they contain the state.
 */
export interface HeaderStatusIconConfig {
  icon: string;
  /** Dot path into `window.viewassist.config`, e.g. `muted`, `mode`, `config.default.mode`. */
  attribute: string;
  state?: string | number | boolean | (string | number | boolean)[];
  state_not?: string | number | boolean | (string | number | boolean)[];
  name?: string;
  /** HA UI colour name (`red`, `primary`, ...) or any CSS colour. */
  color?: string;
  position?: HeaderPosition;
  tap_action?: ActionConfig;
}

export interface HeaderConfig {
  show?: boolean;
  weather?: HeaderWeatherConfig;
  clock?: HeaderClockConfig;
  timers?: HeaderTimersConfig;
  view_assist_icons?: HeaderViewAssistIconsConfig;
  status_icons?: HeaderStatusIconConfig[];
}

/** Header with every default applied - what the header element receives. */
export interface ResolvedHeaderConfig {
  show: boolean;
  weather: Required<Pick<HeaderWeatherConfig, 'show' | 'position' | 'tap_action'>> &
    HeaderWeatherConfig;
  clock: Required<Omit<HeaderClockConfig, 'font_size'>> & Pick<HeaderClockConfig, 'font_size'>;
  timers: Required<Omit<HeaderTimersConfig, 'tap_action'>> & Pick<HeaderTimersConfig, 'tap_action'>;
  view_assist_icons: Required<HeaderViewAssistIconsConfig>;
  status_icons: (HeaderStatusIconConfig & Required<Pick<HeaderStatusIconConfig, 'position'>>)[];
}

export const WEATHER_DEFAULTS = {
  show: true,
  position: 'left',
  tap_action: { action: 'more-info' },
} as const satisfies HeaderWeatherConfig;

/** Off by default so adding the option doesn't change existing headers. */
export const CLOCK_DEFAULTS = {
  show: false,
  position: 'center',
  time_format: 'auto',
  show_seconds: false,
  tap_action: { action: 'none' },
} as const satisfies HeaderClockConfig;

/** Off by default so adding the option doesn't change existing headers. */
export const VIEW_ASSIST_ICONS_DEFAULTS = {
  show: false,
  position: 'right',
  show_menu: true,
} as const satisfies HeaderViewAssistIconsConfig;

export const TIMERS_DEFAULTS = {
  show: true,
  position: 'center',
  count: 2,
  show_name: false,
} as const satisfies HeaderTimersConfig;

export const STATUS_ICON_DEFAULTS = {
  position: 'right',
  tap_action: { action: 'none' },
} as const satisfies Partial<HeaderStatusIconConfig>;

export const MAX_TIMERS = 2;

/** Common View Assist status paths, offered as suggestions in the editor. */
export const STATUS_ATTRIBUTES = [
  'muted',
  'do_not_disturb',
  'mode',
  'hold',
  'alarm_sounding',
  'has_timers',
  'is_music_playing',
  'assist_state',
  'menu_active',
  'browser_connected',
  'status_icons',
] as const;
