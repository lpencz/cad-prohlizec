// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 CAD prohlížeč contributors
//
// Převod DWG → DXF pomocí GNU LibreDWG (WebAssembly). Výsledné DXF pak
// zpracuje stejný parser jako ostatní DXF soubory, takže DWG i DXF končí
// ve stejném interním modelu a sdílejí veškeré vykreslování.

import { LoadError } from '../errors';

/** Minimální rozhraní modulu LibreDWG (Emscripten), které potřebujeme. */
export interface LibreDwgModule {
  FS: {
    writeFile(path: string, data: Uint8Array): void;
    readFile(path: string): Uint8Array;
    unlink(path: string): void;
    analyzePath(path: string, dontResolveLastLink?: boolean): { exists: boolean };
  };
  dwg_write_dxf(input: string, output: string): number;
}

/** Chybové příznaky LibreDWG (include/dwg.h). Od CLASSESNOTFOUND výš jde o kritické chyby. */
export const DWG_ERR = {
  WRONGCRC: 1,
  NOTYETSUPPORTED: 2,
  UNHANDLEDCLASS: 4,
  INVALIDTYPE: 8,
  INVALIDHANDLE: 16,
  INVALIDEED: 32,
  VALUEOUTOFBOUNDS: 64,
  CLASSESNOTFOUND: 128,
  SECTIONNOTFOUND: 256,
  PAGENOTFOUND: 512,
  INTERNALERROR: 1024,
  INVALIDDWG: 2048,
  IOERROR: 4096,
  OUTOFMEM: 8192,
} as const;
export const DWG_ERR_CRITICAL = DWG_ERR.CLASSESNOTFOUND;

/** Verze DWG, které LibreDWG spolehlivě čte (R13 až 2018). */
export const SUPPORTED_DWG = new Set(['AC1012', 'AC1014', 'AC1015', 'AC1018', 'AC1021', 'AC1024', 'AC1027', 'AC1032']);

export interface DwgConversion {
  dxf: Uint8Array;
  /** Nekritické potíže při čtení (popis česky). */
  warnings: string[];
}

function describeFlags(code: number): string[] {
  const out: string[] = [];
  if (code & DWG_ERR.WRONGCRC) out.push('nesouhlasí kontrolní součet (CRC)');
  if (code & DWG_ERR.NOTYETSUPPORTED) out.push('část dat zatím není podporována');
  if (code & DWG_ERR.UNHANDLEDCLASS) out.push('neznámé třídy objektů');
  if (code & DWG_ERR.INVALIDTYPE) out.push('neplatný typ objektu');
  if (code & DWG_ERR.INVALIDHANDLE) out.push('neplatný odkaz (handle)');
  if (code & DWG_ERR.INVALIDEED) out.push('neplatná rozšířená data (EED)');
  if (code & DWG_ERR.VALUEOUTOFBOUNDS) out.push('hodnota mimo rozsah');
  return out;
}

/** Ověří verzi DWG podle hlavičky; nepodporovanou verzi odmítne srozumitelnou chybou. */
export function checkDwgVersion(bytes: Uint8Array, versionName: (code: string) => string): string {
  const code = String.fromCharCode(...bytes.subarray(0, 6));
  if (!SUPPORTED_DWG.has(code)) throw new LoadError('unsupportedDwgVersion', versionName(code));
  return code;
}

const IN = '/vstup.dwg';
const OUT = '/vystup.dxf';

function remove(m: LibreDwgModule, path: string): void {
  try {
    if (m.FS.analyzePath(path, false).exists) m.FS.unlink(path);
  } catch {
    /* ignorovat */
  }
}

/**
 * Převede DWG na DXF. Vyhazuje LoadError ('corrupted', 'tooLarge').
 * Výjimka typu WebAssembly.RuntimeError znamená pád knihovny – modul je pak
 * třeba vytvořit znovu (řeší volající).
 */
export function dwgToDxf(m: LibreDwgModule, bytes: Uint8Array): DwgConversion {
  remove(m, OUT);
  try {
    m.FS.writeFile(IN, bytes);
    const code = m.dwg_write_dxf(IN, OUT) >>> 0;
    if (code & DWG_ERR.OUTOFMEM) throw new LoadError('tooLarge');
    const exists = m.FS.analyzePath(OUT, false).exists;
    const dxf = exists ? m.FS.readFile(OUT) : new Uint8Array(0);
    if (code >= DWG_ERR_CRITICAL || dxf.length < 32) {
      throw new LoadError('corrupted', `LibreDWG: chyba ${code}${dxf.length ? '' : ', žádný výstup'}`);
    }
    const flags = describeFlags(code);
    return {
      // Kopie mimo paměť WASM (ta se při dalším převodu přepíše)
      dxf: new Uint8Array(dxf),
      warnings: flags.length ? [`DWG načteno s výhradami: ${flags.join(', ')}.`] : [],
    };
  } finally {
    remove(m, IN);
    remove(m, OUT);
  }
}
