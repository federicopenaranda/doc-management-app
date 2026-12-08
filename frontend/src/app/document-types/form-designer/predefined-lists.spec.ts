import { isPredefined, predefinedOptions } from './predefined-lists';
import { newField, valueIsValid } from './form-rules';

describe('predefinedOptions', () => {
  it('names countries, languages and currencies in the given locale, sorted by name', () => {
    const countries = predefinedOptions('country', 'es');
    expect(countries.find((o) => o.value === 'BO')?.label).toBe('Bolivia');
    expect(countries.map((o) => o.label)).toEqual(
      [...countries.map((o) => o.label)].sort((a, b) => a.localeCompare(b, 'es')),
    );
    expect(predefinedOptions('language', 'en').find((o) => o.value === 'es')?.label).toBe(
      'Spanish',
    );
    expect(predefinedOptions('currency', 'en').find((o) => o.value === 'BOB')?.label).toContain(
      'Bolivian',
    );
  });

  it('lists timezones by their IANA name', () => {
    expect(predefinedOptions('timezone', 'en')).toContainEqual({
      value: 'America/La_Paz',
      label: 'America/La_Paz',
    });
  });

  it.each(['country', 'timezone', 'language', 'currency'] as const)(
    'only offers %s values that the field rules accept',
    (type) => {
      const field = newField(type, new Set(), 'x');
      const options = predefinedOptions(type, 'en');
      expect(options.length).toBeGreaterThan(0);
      expect(options.filter((o) => !valueIsValid(field, o.value))).toEqual([]);
    },
  );

  it('knows which field types are predefined lists', () => {
    expect(isPredefined('country')).toBe(true);
    expect(isPredefined('select')).toBe(false);
  });
});
