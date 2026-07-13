/**
 * WIF is an INI file. This parses it, and nothing else.
 *
 * Kept separate because WIF files in the wild are messy: they come from a dozen
 * programs across thirty years, with inconsistent case, stray whitespace, CRLF,
 * and comments in two different styles. Being liberal about all of that here
 * means the WIF reader itself can be strict about the weaving.
 */
export type Ini = Map<string, Map<string, string>>;

export function parseIni(text: string): Ini {
  const sections: Ini = new Map();
  let current: Map<string, string> | null = null;

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line === '' || line.startsWith(';') || line.startsWith('#')) continue;

    if (line.startsWith('[') && line.endsWith(']')) {
      // Section names are matched case-insensitively: real files disagree about
      // whether it is [TIEUP], [Tieup] or [tieup].
      const name = line.slice(1, -1).trim().toUpperCase();
      current = new Map();
      sections.set(name, current);
      continue;
    }

    const eq = line.indexOf('=');
    if (eq < 0 || !current) continue;

    const key = line.slice(0, eq).trim().toUpperCase();
    const value = line.slice(eq + 1).trim();
    current.set(key, value);
  }
  return sections;
}

export function section(ini: Ini, name: string): Map<string, string> | undefined {
  return ini.get(name.toUpperCase());
}

export function value(ini: Ini, sectionName: string, key: string): string | undefined {
  return section(ini, sectionName)?.get(key.toUpperCase());
}

export function intValue(ini: Ini, sectionName: string, key: string): number | undefined {
  const raw = value(ini, sectionName, key);
  if (raw === undefined) return undefined;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) ? n : undefined;
}

export function boolValue(ini: Ini, sectionName: string, key: string): boolean | undefined {
  const raw = value(ini, sectionName, key)?.toLowerCase();
  if (raw === undefined) return undefined;
  return raw === 'yes' || raw === 'true' || raw === 'on' || raw === '1';
}

/** WIF lists are comma-separated: "1,3,5". Empty entries mean an empty list. */
export function listValue(raw: string): number[] {
  return raw
    .split(',')
    .map((s) => Number.parseInt(s.trim(), 10))
    .filter((n) => Number.isFinite(n));
}

export function writeIni(sections: [string, [string, string][]][]): string {
  const out: string[] = [];
  for (const [name, entries] of sections) {
    out.push(`[${name}]`);
    for (const [key, val] of entries) out.push(`${key}=${val}`);
    out.push('');
  }
  return out.join('\r\n'); // WIF is a DOS-era format; CRLF is what tools expect
}
