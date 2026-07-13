/**
 * Translation.
 *
 * Deliberately small: a catalogue, a lookup, and a substitution. No library, no
 * plural-rules engine, no ICU parser -- this app's strings are labels and short
 * sentences, and a 40kB dependency to interpolate a name would be silly.
 *
 * Adding a language means adding ONE file and registering it. Nothing else in the
 * app changes. There is a test that every locale has every key, because a missing
 * key that silently falls back to English is how a half-translated app ships and
 * nobody notices.
 *
 * IMPORTANT: the app currently ships English only. The plumbing is here and the
 * strings are extracted, but I have not written translations I cannot check --
 * a wrong word for "warp" or "shed" in a teaching tool is worse than an English
 * one, because a student cannot tell it is wrong.
 */
import { create } from 'zustand';
import { type Catalogue, en } from './en.js';

export type Locale = 'en';

const CATALOGUES: Record<Locale, Catalogue> = { en };

/** Locales the app can actually offer, in the user's own language. */
export const LOCALE_NAMES: Record<Locale, string> = {
  en: 'English',
};

interface I18nState {
  locale: Locale;
  setLocale: (locale: Locale) => void;
}

function detect(): Locale {
  if (typeof navigator === 'undefined') return 'en';
  const preferred = navigator.language.slice(0, 2);
  return preferred in CATALOGUES ? (preferred as Locale) : 'en';
}

export const useI18n = create<I18nState>((set) => ({
  locale: detect(),
  setLocale: (locale) => {
    set({ locale });
    document.documentElement.lang = locale;
  },
}));

/** Dotted paths into the catalogue: 'tool.pencil'. */
type Path<T, Prefix extends string = ''> = {
  [K in keyof T & string]: T[K] extends string
    ? `${Prefix}${K}`
    : Path<T[K], `${Prefix}${K}.`>;
}[keyof T & string];

export type MessageKey = Path<Catalogue>;

function lookup(catalogue: unknown, key: string): string | undefined {
  let node: unknown = catalogue;
  for (const part of key.split('.')) {
    if (typeof node !== 'object' || node === null) return undefined;
    node = (node as Record<string, unknown>)[part];
  }
  return typeof node === 'string' ? node : undefined;
}

/**
 * Look up a message. `{name}` placeholders are replaced from `params`.
 *
 * A missing key returns the KEY, not an empty string: a screen showing
 * "tool.pencil" is obviously broken, and gets fixed. A screen showing a blank
 * button looks like a rendering bug and gets ignored.
 */
export function translate(
  locale: Locale,
  key: MessageKey,
  params?: Record<string, string | number>,
): string {
  const message = lookup(CATALOGUES[locale], key) ?? lookup(en, key) ?? key;
  if (!params) return message;

  return message.replace(/\{(\w+)\}/g, (whole, name: string) =>
    name in params ? String(params[name]) : whole,
  );
}

/** The hook components use. Re-renders when the locale changes, and only then. */
export function useT(): (key: MessageKey, params?: Record<string, string | number>) => string {
  const locale = useI18n((s) => s.locale);
  return (key, params) => translate(locale, key, params);
}

/** For code outside React (commands, stores). */
export function t(key: MessageKey, params?: Record<string, string | number>): string {
  return translate(useI18n.getState().locale, key, params);
}

export { en };
export type { Catalogue };
