// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 CAD prohlížeč contributors
//
// Rozpoznání formátu a načtení souboru do datového modelu (běží ve workeru).

import { type DwgConversion, checkDwgVersion } from './dwg/convert';
import { LoadError } from './errors';
import { isBinaryDxf } from './dxf/tokenizer';
import { parseDxf } from './dxf/parser';
import type { Drawing } from './model/types';

export type FileFormat = 'DXF' | 'DWG';

/** Verze DWG podle hlavičky souboru. */
export const DWG_VERSIONS: Record<string, string> = {
  MC0: 'R1.0',
  AC1001: 'R2.2',
  AC1002: 'R2.5',
  AC1003: 'R2.6',
  AC1004: 'R9',
  AC1006: 'R10',
  AC1009: 'R11/R12',
  AC1012: 'R13',
  AC1014: 'R14',
  AC1015: 'AutoCAD 2000',
  AC1018: 'AutoCAD 2004',
  AC1021: 'AutoCAD 2007',
  AC1024: 'AutoCAD 2010',
  AC1027: 'AutoCAD 2013',
  AC1032: 'AutoCAD 2018',
};

export function detectFormat(bytes: Uint8Array, fileName = ''): FileFormat {
  if (bytes.length === 0) throw new LoadError('emptyFile');
  const head = String.fromCharCode(...bytes.subarray(0, 6));
  if (/^AC10\d\d$/.test(head) || head.startsWith('MC0')) return 'DWG';
  if (isBinaryDxf(bytes)) return 'DXF';
  // ASCII DXF: v prvních bajtech by měl být skupinový kód 0/999 a SECTION
  const start = new TextDecoder('latin1').decode(bytes.subarray(0, 2048));
  if (/^\s*(0|999)\s*\r?\n/.test(start) && /SECTION|EOF/.test(start)) return 'DXF';
  if (/\.dxf$/i.test(fileName)) return 'DXF';
  if (/\.dwg$/i.test(fileName)) throw new LoadError('corrupted', 'neplatná hlavička DWG');
  throw new LoadError('unknownFormat');
}

/** Převodník DWG → DXF (v aplikaci LibreDWG ve workeru, v testech přímo). */
export type DwgConverter = (bytes: Uint8Array) => Promise<DwgConversion>;

export function dwgVersionName(code: string): string {
  return DWG_VERSIONS[code] ?? (code.replace(/[^\x20-\x7e]/g, '?') || '?');
}

export async function loadDrawing(
  bytes: Uint8Array,
  fileName: string,
  onProgress?: (fraction: number, stage?: 'convert') => void,
  convertDwg?: DwgConverter,
): Promise<Drawing> {
  const fmt = detectFormat(bytes, fileName);
  if (fmt === 'DWG') {
    const code = checkDwgVersion(bytes, dwgVersionName);
    if (!convertDwg) throw new LoadError('dwgNotAvailable', dwgVersionName(code));
    onProgress?.(0, 'convert');
    const conv = await convertDwg(bytes);
    let drawing: Drawing;
    try {
      drawing = parseDxf(conv.dxf, (f, stage) => onProgress?.(stage === 'tokenize' ? f * 0.4 : 0.4 + f * 0.6));
    } catch (e) {
      // Výstup LibreDWG, kterému náš parser nerozumí, je pro uživatele poškozený výkres
      if (e instanceof LoadError) throw new LoadError('corrupted', `DXF z LibreDWG: ${e.detail ?? e.code}`);
      throw e;
    }
    drawing.format = 'DWG';
    drawing.warnings.push(...conv.warnings);
    return drawing;
  }
  return parseDxf(bytes, (f, stage) => onProgress?.(stage === 'tokenize' ? f * 0.4 : 0.4 + f * 0.6));
}
