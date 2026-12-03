import { describe, expect, it } from 'vitest';
import { cssFontWeight, cssSize, isCssSize, isFontWeight } from '../src/utils/css';

describe('css size helpers', () => {
  it('accepts numbers and CSS lengths', () => {
    for (const value of [96, '96', '96px', '6rem', '1.5em', '20cqi', '10vw', '50%']) {
      expect(isCssSize(value)).toBe(true);
    }
  });

  it('rejects anything else', () => {
    for (const value of ['big', '6 rem', '-4px', '10px; color: red', 'calc(1px)', -1, NaN, {}]) {
      expect(isCssSize(value)).toBe(false);
    }
  });

  it('treats unitless values as px', () => {
    expect(cssSize(96)).toBe('96px');
    expect(cssSize('96')).toBe('96px');
    expect(cssSize(' 6rem ')).toBe('6rem');
    expect(cssSize('')).toBeUndefined();
    expect(cssSize(undefined)).toBeUndefined();
    expect(cssSize('nope')).toBeUndefined();
  });
});

describe('font weight helpers', () => {
  it('maps names to CSS weights', () => {
    expect(cssFontWeight('light')).toBe('300');
    expect(cssFontWeight('black')).toBe('900');
    expect(cssFontWeight(undefined)).toBeUndefined();
  });

  it('only accepts known names', () => {
    expect(isFontWeight('semi_bold')).toBe(true);
    expect(isFontWeight('700')).toBe(false);
    expect(isFontWeight('toString')).toBe(false);
  });
});
