import type { VAStatus } from '../viewassist/types';
import {
  BACKGROUND_DEFAULTS,
  BACKGROUND_FITS,
  BACKGROUND_SOURCES,
  MAX_DIM,
  type BackgroundConfig,
  type ResolvedBackgroundConfig,
} from './types';

/** Expand shorthand strings into a BackgroundConfig. */
export function normalizeBackground(raw: unknown): BackgroundConfig {
  if (raw === undefined || raw === null) return {};
  if (typeof raw === 'string') {
    return BACKGROUND_SOURCES.includes(raw as never)
      ? { source: raw as BackgroundConfig['source'] }
      : { source: 'image', image: raw };
  }
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('background must be an object or a string');
  }
  return raw as BackgroundConfig;
}

/** Validate (throwing for setConfig) and apply defaults. */
export function resolveBackground(raw: unknown): ResolvedBackgroundConfig {
  const config = { ...BACKGROUND_DEFAULTS, ...normalizeBackground(raw) };
  if (!BACKGROUND_SOURCES.includes(config.source)) {
    throw new Error(`background: source must be one of ${BACKGROUND_SOURCES.join(', ')}`);
  }
  if (config.source === 'image' && (typeof config.image !== 'string' || !config.image)) {
    throw new Error('background: image is required when source is image');
  }
  if (!BACKGROUND_FITS.includes(config.fit)) {
    throw new Error(`background: fit must be one of ${BACKGROUND_FITS.join(', ')}`);
  }
  if (typeof config.dim !== 'number' || config.dim < 0 || config.dim > MAX_DIM) {
    throw new Error(`background: dim must be between 0 and ${MAX_DIM}`);
  }
  return config;
}

/** The image URL to show right now, or undefined for the normal theme card background. */
export function backgroundUrl(
  config: ResolvedBackgroundConfig,
  va: VAStatus | undefined,
): string | undefined {
  if (config.source === 'image') return config.image;
  if (config.source === 'view_assist') {
    const url = va?.background;
    return typeof url === 'string' && url ? url : undefined;
  }
  return undefined;
}
