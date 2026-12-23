import { format } from 'date-fns';
import { enUS, fr } from 'date-fns/locale';
import { describe, expect, test } from 'vitest';
import { getDateLocale } from './lang';

describe('getDateLocale', () => {
  test('returns the configured date-fns locale', () => {
    expect(getDateLocale('fr-FR')).toBe(fr);
  });

  test('formats Galician dates with Galician weekday and month names', () => {
    expect(
      format(new Date(2024, 0, 1), 'EEEE, d MMMM yyyy', {
        locale: getDateLocale('ga-ES'),
      }),
    ).toBe('luns, 1 xaneiro 2024');
  });

  test('falls back to en-US for unknown locales', () => {
    expect(getDateLocale('xx-XX')).toBe(enUS);
  });

  test('falls back to en-US when a language has no dateLocale', () => {
    expect(getDateLocale('fo-FO')).toBe(enUS);
  });

  test('does not format Urdu or Sinhala dates in another language', () => {
    expect(getDateLocale('ur-PK')).toBe(enUS);
    expect(getDateLocale('si-LK')).toBe(enUS);
  });
});
