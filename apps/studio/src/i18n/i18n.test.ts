import { describe, expect, it } from 'vitest';
import { LOCALE_NAMES, en, translate } from './index.js';

/** Every leaf string in a catalogue, as a dotted path. */
function keysOf(node: unknown, prefix = ''): string[] {
  if (typeof node === 'string') return [prefix];
  if (typeof node !== 'object' || node === null) return [];

  return Object.entries(node).flatMap(([key, value]) =>
    keysOf(value, prefix ? `${prefix}.${key}` : key),
  );
}

describe('translation', () => {
  it('substitutes placeholders', () => {
    expect(translate('en', 'edit.selected', { width: 3, height: 4 })).toBe('3×4 selected');
  });

  it('leaves a placeholder alone if nothing was passed for it', () => {
    // Better a visible {name} than a sentence with a hole in it.
    expect(translate('en', 'file.opened')).toContain('{name}');
  });

  it('returns the KEY for a missing message, not an empty string', () => {
    // A button reading "tool.nonsense" is obviously broken and gets fixed. A
    // blank button looks like a rendering bug and gets ignored.
    expect(translate('en', 'tool.nonsense' as 'tool.pencil')).toBe('tool.nonsense');
  });
});

describe('every locale is complete', () => {
  // A missing key silently falls back to English, which is exactly how a
  // half-translated app ships and nobody notices until a user complains that
  // their language "mostly works".
  const reference = keysOf(en).sort();

  it('the English catalogue has no empty strings', () => {
    for (const key of reference) {
      expect(translate('en', key as 'app.name').length, key).toBeGreaterThan(0);
    }
  });

  it.each(Object.keys(LOCALE_NAMES))('%s has every key English has', (locale) => {
    const missing = reference.filter(
      (key) => translate(locale as 'en', key as 'app.name') === key,
    );
    expect(missing, `${locale} is missing: ${missing.join(', ')}`).toEqual([]);
  });

  it('offers a display name for every locale it claims to support', () => {
    for (const [locale, name] of Object.entries(LOCALE_NAMES)) {
      expect(name.length, locale).toBeGreaterThan(0);
    }
  });
});
