/** Remove keys whose value is `undefined` or an empty string (cleared editor fields). */
export function stripEmpty<T extends object>(config: T): T {
  return Object.fromEntries(
    Object.entries(config).filter(([, value]) => value !== undefined && value !== ''),
  ) as T;
}

/** Structural equality for plain config values (selectors return fresh objects). */
const sameValue = (a: unknown, b: unknown): boolean =>
  a === b || (typeof a === 'object' && JSON.stringify(a) === JSON.stringify(b));

/** Remove cleared keys and keys equal to their default, so the YAML stays minimal. */
export function stripDefaults<T extends object>(config: T, defaults: Partial<T>): T {
  return Object.fromEntries(
    Object.entries(stripEmpty(config)).filter(
      ([key, value]) => !sameValue(defaults[key as keyof T], value),
    ),
  ) as T;
}
