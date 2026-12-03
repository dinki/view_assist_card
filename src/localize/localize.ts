import type { HomeAssistant } from '../types/ha';
import en from './languages/en.json';

type Translations = { [key: string]: string | Translations };

export type Translate = (key: string, values?: Record<string, string | number>) => string;

/** Add a language by importing its JSON here. Missing keys fall back to English. */
const LANGUAGES: Record<string, Translations> = { en };

function lookup(translations: Translations | undefined, key: string): string | undefined {
  let node: string | Translations | undefined = translations;
  for (const part of key.split('.')) {
    if (typeof node !== 'object') return undefined;
    node = node[part];
  }
  return typeof node === 'string' ? node : undefined;
}

/** Translate a dotted key, or return `undefined` when no language has it. */
export function tryLocalize(
  hass: HomeAssistant | undefined,
  key: string,
  values: Record<string, string | number> = {},
): string | undefined {
  const lang = hass?.locale?.language ?? hass?.language ?? 'en';
  const text =
    lookup(LANGUAGES[lang], key) ??
    lookup(LANGUAGES[lang.split('-')[0]], key) ??
    lookup(LANGUAGES.en, key);
  return text?.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in values ? String(values[name]) : match,
  );
}

/**
 * Translate a dotted key, e.g. `localize(hass, 'card.unknown_widget', { type })`.
 * Uses the user's HA frontend language, then the base language (`en-GB` -> `en`), then English,
 * and finally the key itself.
 */
export function localize(
  hass: HomeAssistant | undefined,
  key: string,
  values: Record<string, string | number> = {},
): string {
  return tryLocalize(hass, key, values) ?? key;
}

/** A translator bound to a key prefix, e.g. `scopedLocalize(hass, 'widgets.clock')('name')`. */
export function scopedLocalize(hass: HomeAssistant | undefined, prefix: string): Translate {
  return (key, values) => localize(hass, `${prefix}.${key}`, values);
}
