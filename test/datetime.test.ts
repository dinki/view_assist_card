import { describe, expect, it } from 'vitest';
import { resolveHourCycle, resolveLanguage, resolveTimeZone } from '../src/utils/datetime';
import { mockHass } from './helpers';

describe('datetime helpers', () => {
  it('resolves languages, skipping invalid ones', () => {
    expect(resolveLanguage(undefined, 'bad tag!', 'de')).toBe('de');
    expect(resolveLanguage()).toBeUndefined();
  });

  it('explicit format wins over the profile', () => {
    const hass = mockHass([], { time_format: '24' });
    expect(resolveHourCycle('12', hass, 'en')).toBe('h12');
    expect(resolveHourCycle('24', mockHass([], { time_format: '12' }), 'en-US')).toBe('h23');
  });

  it('auto uses the profile then the language', () => {
    expect(resolveHourCycle('auto', mockHass([], { time_format: '12' }), 'de')).toBe('h12');
    expect(resolveHourCycle('auto', mockHass(), 'en-US')).toBe('h12');
    expect(resolveHourCycle('auto', mockHass(), 'en-GB')).toBe('h23');
  });

  it('uses the server time zone only when asked', () => {
    expect(resolveTimeZone(mockHass([], { time_zone: 'server' }))).toBe('UTC');
    expect(resolveTimeZone(mockHass([], { time_zone: 'local' }))).toBeUndefined();
  });
});
