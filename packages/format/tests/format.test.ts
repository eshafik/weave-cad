import { describe, expect, it } from 'vitest';
import {
  type WeaveDocument,
  SCHEMA_VERSION,
  compile,
  defaultYarn,
  draftOf,
  equals,
  toRows,
} from '@textile/engine';
import {
  InvalidDocumentError,
  InvalidWifError,
  UnsupportedVersionError,
  migrate,
  packTwz,
  readWif,
  unpackTwz,
  validateDocument,
  writeWif,
} from '../src/index.js';

function doc(): WeaveDocument {
  const now = '2026-01-01T00:00:00.000Z';
  return {
    schemaVersion: SCHEMA_VERSION,
    id: 'test-id',
    meta: { name: '2/2 twill', created: now, modified: now },
    fabric: {
      weave: { kind: 'twill', up: [2], down: [2] },
      warp: { repeat: { yarns: ['a', 'b'] }, epi: 110 },
      weft: { repeat: { yarns: ['b'] }, ppi: 94 },
      yarns: { a: defaultYarn('a', '#2b3f6b', 'Indigo'), b: defaultYarn('b', '#e8dcc3', 'Ecru') },
      ground: { color: '#1a1a1d', alpha: 0 },
    },
  };
}

describe('.twz round-trip', () => {
  it('packs and unpacks a project unchanged', () => {
    const original = doc();
    const back = unpackTwz(packTwz(original)).document;
    expect(back).toEqual(original);
  });

  it('carries a thumbnail', () => {
    const thumb = new Uint8Array([137, 80, 78, 71, 1, 2, 3]);
    const back = unpackTwz(packTwz(doc(), thumb));
    expect(back.thumbnail).toEqual(thumb);
  });

  it('rejects a file that is not a zip', () => {
    expect(() => unpackTwz(new Uint8Array([1, 2, 3, 4]))).toThrow(InvalidDocumentError);
  });
});

describe('a project file is untrusted input', () => {
  it('refuses a weave repeat that would exhaust memory', () => {
    const evil = doc();
    // 2 billion ends: a naive loader allocates and dies.
    (evil.fabric.weave as unknown as Record<string, unknown>) = {
      kind: 'resize',
      base: { kind: 'plain' },
      width: 2_000_000_000,
      height: 2_000_000_000,
    };
    expect(() => validateDocument(evil)).toThrow(InvalidDocumentError);
  });

  it('refuses a colour that is really markup', () => {
    const evil = doc();
    evil.fabric.yarns['a']!.color = '"><script>alert(1)</script>' as string;
    expect(() => validateDocument(evil)).toThrow(InvalidDocumentError);
  });

  it('refuses a weave nested deeply enough to blow the stack', () => {
    const evil = doc();
    let spec: unknown = { kind: 'plain' };
    for (let i = 0; i < 50; i++) spec = { kind: 'derived', base: spec, ops: [] };
    (evil.fabric.weave as unknown) = spec;
    expect(() => validateDocument(evil)).toThrow(InvalidDocumentError);
  });

  it('refuses a matrix with ragged rows', () => {
    const evil = doc();
    (evil.fabric.weave as unknown) = { kind: 'matrix', rows: ['1100', '011'] };
    expect(() => validateDocument(evil)).toThrow(/different lengths/);
  });

  it('refuses an absurd sett', () => {
    const evil = doc();
    evil.fabric.warp.epi = 1e9;
    expect(() => validateDocument(evil)).toThrow(InvalidDocumentError);
  });

  // Yarn textures are the most dangerous field: a data URI handed to the browser
  // to decode. The schema is the first gate.
  it('accepts a real PNG data URI texture', () => {
    const ok = doc();
    ok.fabric.assets = {
      t1: { id: 't1', name: 'slub', dataUri: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==' },
    };
    ok.fabric.yarns['a']!.textureId = 't1';
    expect(() => validateDocument(ok)).not.toThrow();
  });

  it('refuses an SVG data URI: it can carry script and external references', () => {
    const evil = doc();
    evil.fabric.assets = {
      x: { id: 'x', name: 'x', dataUri: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=' },
    };
    expect(() => validateDocument(evil)).toThrow(InvalidDocumentError);
  });

  it('refuses an http(s) texture URL: a file must not make the app fetch', () => {
    const evil = doc();
    evil.fabric.assets = {
      x: { id: 'x', name: 'x', dataUri: 'https://evil.example/track.png' as string },
    };
    expect(() => validateDocument(evil)).toThrow(InvalidDocumentError);
  });

  it('a project with a texture round-trips through .twz', () => {
    const withTex = doc();
    withTex.fabric.assets = {
      t1: { id: 't1', name: 'slub', dataUri: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==' },
    };
    withTex.fabric.yarns['a']!.textureId = 't1';
    withTex.fabric.yarns['a']!.textureScale = 3;

    const back = unpackTwz(packTwz(withTex)).document;
    expect(back.fabric.assets?.['t1']?.dataUri).toBe(withTex.fabric.assets['t1']!.dataUri);
    expect(back.fabric.yarns['a']?.textureId).toBe('t1');
    expect(back.fabric.yarns['a']?.textureScale).toBe(3);
  });
});

describe('migrations', () => {
  it('passes a current file through untouched', () => {
    expect(migrate(doc())['schemaVersion']).toBe(SCHEMA_VERSION);
  });

  it('refuses a file from the future rather than mangling it', () => {
    // Silently opening a newer file and dropping the fields we do not understand
    // would corrupt someone's work on the next save.
    expect(() => migrate({ ...doc(), schemaVersion: 999 })).toThrow(/newer version/);
  });

  it('refuses a file with no version', () => {
    expect(() => migrate({ fabric: {} })).toThrow(UnsupportedVersionError);
  });
});

describe('WIF', () => {
  // The whole point of WIF: a weaver's existing drafts open here, and what they
  // design here opens in the software they already own.
  it('round-trips a draft through WIF without changing the cloth', () => {
    const original = doc();
    const wif = writeWif(original);
    const imported = readWif(wif).document;

    expect(equals(compile(imported.fabric.weave), compile(original.fabric.weave))).toBe(true);
  });

  it('preserves the loom setup, not just the cloth', () => {
    const original = doc();
    const back = readWif(writeWif(original)).document;

    const before = draftOf(original.fabric.weave, compile(original.fabric.weave));
    const after = draftOf(back.fabric.weave, compile(back.fabric.weave));

    expect(after.shafts).toBe(before.shafts);
    expect([...after.threading]).toEqual([...before.threading]);
    expect([...after.treadling]).toEqual([...before.treadling]);
  });

  // Found by round-tripping in the browser: writing the spacing as a rounded
  // integer turned 150 EPI into 144 on the way back, so the sett drifted every
  // time a file was opened and saved.
  it('preserves the sett exactly, with no drift', () => {
    const original = doc();
    original.fabric.warp.epi = 150;
    original.fabric.weft.ppi = 88;

    const back = readWif(writeWif(original)).document;
    expect(back.fabric.warp.epi).toBe(150);
    expect(back.fabric.weft.ppi).toBe(88);
  });

  it('does not drift over repeated open/save cycles', () => {
    let d = doc();
    d.fabric.warp.epi = 110;
    for (let i = 0; i < 5; i++) d = readWif(writeWif(d)).document;
    expect(d.fabric.warp.epi).toBe(110);
  });

  it('preserves the colours', () => {
    const back = readWif(writeWif(doc())).document;
    const colors = Object.values(back.fabric.yarns).map((y) => y.color.toLowerCase());
    expect(colors).toContain('#2b3f6b');
    expect(colors).toContain('#e8dcc3');
  });

  it('writes 1-indexed shafts, treadles and colours -- WIF counts from one', () => {
    const wif = writeWif(doc());
    expect(wif).toMatch(/\[THREADING\]\r\n1=1/);
    expect(wif).not.toMatch(/\[THREADING\]\r\n1=0/); // a 0 here means an off-by-one
    expect(wif).toMatch(/\[WIF\]/);
    expect(wif).toMatch(/Shafts=4/);
  });

  // A sinking-shed loom LOWERS the tied shafts, so the same tie-up gives the
  // inverse cloth. A reader that ignores this produces the back of the fabric.
  it('inverts the tie-up for a sinking-shed file', () => {
    const rising = SAMPLE_WIF.replace('Rising Shed=yes', 'Rising Shed=yes');
    const sinking = SAMPLE_WIF.replace('Rising Shed=yes', 'Rising Shed=no');

    const a = compile(readWif(rising).document.fabric.weave);
    const b = compile(readWif(sinking).document.fabric.weave);

    // Every intersection flipped: one is the face, the other the back.
    for (let i = 0; i < a.bits.length; i++) {
      expect(b.bits[i]).toBe(a.bits[i] ? 0 : 1);
    }
    expect(readWif(sinking).warnings.join(' ')).toMatch(/sinking-shed/i);
  });

  it('scales colours by the declared range, not an assumed 255', () => {
    // A file using Range=0,999 would come out nearly black if we assumed 255.
    const wide = SAMPLE_WIF.replace('Range=0,255', 'Range=0,999').replace(
      '1=255,0,0',
      '1=999,0,0',
    );
    const yarns = Object.values(readWif(wide).document.fabric.yarns);
    expect(yarns.some((y) => y.color.toLowerCase() === '#ff0000')).toBe(true);
  });

  it('reads a plain-weave WIF as a plain weave', () => {
    const m = compile(readWif(SAMPLE_WIF).document.fabric.weave);
    expect(toRows(m)).toEqual(['10', '01']);
  });

  it('rejects a file that is not a WIF', () => {
    expect(() => readWif('hello world')).toThrow(InvalidWifError);
  });

  it('survives the messy formatting real WIF files have', () => {
    const messy = SAMPLE_WIF.replace(/\[WEAVING\]/, '[weaving]  ')
      .replace(/Shafts=2/, '  Shafts = 2  ')
      .replace(/\n/g, '\r\n');
    expect(() => readWif(messy)).not.toThrow();
    expect(readWif(messy).document.fabric.weave).toBeDefined();
  });
});

/** A minimal, valid 2-shaft plain weave WIF, of the kind a real tool emits. */
const SAMPLE_WIF = `[WIF]
Version=1.1
Date=April 20, 1997
Developers=wif@mhsoft.com
Source Program=Test

[CONTENTS]
COLOR PALETTE=yes
WEAVING=yes
WARP=yes
WEFT=yes
COLOR TABLE=yes
THREADING=yes
TIEUP=yes
TREADLING=yes

[COLOR PALETTE]
Entries=2
Form=RGB
Range=0,255

[WEAVING]
Rising Shed=yes
Treadles=2
Shafts=2

[WARP]
Threads=2
Units=Decipoints
Color=1

[WEFT]
Threads=2
Units=Decipoints
Color=2

[COLOR TABLE]
1=255,0,0
2=0,0,255

[THREADING]
1=1
2=2

[TIEUP]
1=1
2=2

[TREADLING]
1=1
2=2
`;
