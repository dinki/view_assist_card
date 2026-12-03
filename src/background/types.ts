export const BACKGROUND_SOURCES = ['view_assist', 'image', 'none'] as const;
export type BackgroundSource = (typeof BACKGROUND_SOURCES)[number];

export const BACKGROUND_FITS = ['cover', 'contain'] as const;
export type BackgroundFit = (typeof BACKGROUND_FITS)[number];

/**
 * `background:` card option. Also accepts shorthand: `background: none`,
 * `background: view_assist`, or `background: /local/image.jpg` (= source image).
 */
export interface BackgroundConfig {
  /** `view_assist` follows the device background (incl. rotation); `image` uses `image`. */
  source?: BackgroundSource;
  /** Image URL (`/local/...`, `/api/...` or absolute) when source is `image`. */
  image?: string;
  fit?: BackgroundFit;
  /** Darken the image for legibility, 0-90 %. */
  dim?: number;
}

export type ResolvedBackgroundConfig = Required<Omit<BackgroundConfig, 'image'>> &
  Pick<BackgroundConfig, 'image'>;

export const BACKGROUND_DEFAULTS = {
  source: 'view_assist',
  fit: 'cover',
  dim: 20,
} as const satisfies BackgroundConfig;

export const MAX_DIM = 90;
