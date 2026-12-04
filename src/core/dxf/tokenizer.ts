// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 CAD prohlížeč contributors
//
// Rozklad DXF souboru (ASCII i binárního) na dvojice (skupinový kód, hodnota).

import { LoadError } from '../errors';
import { codepageToEncoding, decodeUnicodeEscapes, looksLikeUtf8 } from './encoding';

export interface GroupStream {
  codes: Int32Array;
  values: string[];
  length: number;
  encoding: string;
}

const BINARY_SENTINEL = 'AutoCAD Binary DXF\r\n\x1a\x00';

export function isBinaryDxf(bytes: Uint8Array): boolean {
  if (bytes.length < 22) return false;
  for (let i = 0; i < 22; i++) if (bytes[i] !== BINARY_SENTINEL.charCodeAt(i)) return false;
  return true;
}

/** Najde v hlavičce hodnotu proměnné (rychlý průchod nad latin1 textem). */
function sniffHeaderVar(head: string, name: string): string {
  const idx = head.indexOf(name);
  if (idx < 0) return '';
  const m = /^\s*\r?\n\s*\d+\s*\r?\n([^\r\n]*)/.exec(head.slice(idx + name.length, idx + name.length + 200));
  return m ? m[1].trim() : '';
}

export function detectAsciiEncoding(bytes: Uint8Array): { encoding: string; version: string; codepage: string } {
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, Math.min(bytes.length, 512 * 1024)));
  const version = sniffHeaderVar(head, '$ACADVER');
  const codepage = sniffHeaderVar(head, '$DWGCODEPAGE');
  let encoding = codepageToEncoding(codepage, version);
  if (encoding !== 'utf-8' && looksLikeUtf8(bytes)) encoding = 'utf-8';
  return { encoding, version, codepage };
}

export function tokenize(bytes: Uint8Array, onProgress?: (fraction: number) => void): GroupStream {
  if (bytes.length === 0) throw new LoadError('emptyFile');
  return isBinaryDxf(bytes) ? tokenizeBinary(bytes) : tokenizeAscii(bytes, onProgress);
}

function tokenizeAscii(bytes: Uint8Array, onProgress?: (fraction: number) => void): GroupStream {
  const { encoding } = detectAsciiEncoding(bytes);
  let start = 0;
  // UTF-8 BOM
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) start = 3;
  const text = new TextDecoder(encoding).decode(bytes.subarray(start));
  const lines = text.split(/\r\n|\r|\n/);
  const pairCount = lines.length >> 1;
  const codes = new Int32Array(pairCount);
  const values: string[] = new Array(pairCount);
  let n = 0;
  const step = Math.max(1, Math.floor(pairCount / 50));
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const codeStr = lines[i].trim();
    if (codeStr === '') {
      // Prázdný řádek na konci souboru apod.
      if (i + 2 >= lines.length) break;
    }
    const code = parseInt(codeStr, 10);
    if (Number.isNaN(code)) {
      if (n === 0) throw new LoadError('unknownFormat');
      throw new LoadError('corrupted', `neplatný skupinový kód na řádku ${i + 1}`);
    }
    codes[n] = code;
    let v = lines[i + 1];
    // Textové hodnoty (1, 3, 300–309, 1000) se netrimují – mezery v textech jsou významné.
    if (!(code === 1 || code === 3 || (code >= 300 && code < 310) || code === 1000)) v = v.trim();
    if (v.indexOf('\\') >= 0) v = decodeUnicodeEscapes(v);
    values[n] = v;
    n++;
    if (onProgress && n % step === 0) onProgress(n / pairCount);
  }
  if (n === 0) throw new LoadError('unknownFormat');
  return { codes, values, length: n, encoding };
}

/** Typ hodnoty podle skupinového kódu (DXF reference, binární formát). */
function valueKind(code: number): 'str' | 'f64' | 'i16' | 'i32' | 'i64' | 'bool' | 'bin' {
  if (code >= 0 && code <= 9) return 'str';
  if (code >= 10 && code <= 59) return 'f64';
  if (code >= 60 && code <= 79) return 'i16';
  if (code >= 90 && code <= 99) return 'i32';
  if (code === 100 || code === 101 || code === 102 || code === 105) return 'str';
  if (code >= 110 && code <= 149) return 'f64';
  if (code >= 160 && code <= 169) return 'i64';
  if (code >= 170 && code <= 179) return 'i16';
  if (code >= 210 && code <= 239) return 'f64';
  if (code >= 270 && code <= 289) return 'i16';
  if (code >= 290 && code <= 299) return 'bool';
  if (code >= 300 && code <= 309) return 'str';
  if (code >= 310 && code <= 319) return 'bin';
  if (code >= 320 && code <= 369) return 'str';
  if (code >= 370 && code <= 389) return 'i16';
  if (code >= 390 && code <= 399) return 'str';
  if (code >= 400 && code <= 409) return 'i16';
  if (code >= 410 && code <= 419) return 'str';
  if (code >= 420 && code <= 429) return 'i32';
  if (code >= 430 && code <= 439) return 'str';
  if (code >= 440 && code <= 449) return 'i32';
  if (code >= 450 && code <= 459) return 'i32';
  if (code >= 460 && code <= 469) return 'f64';
  if (code >= 470 && code <= 479) return 'str';
  if (code >= 480 && code <= 481) return 'str';
  if (code === 999) return 'str';
  if (code >= 1000 && code <= 1009) return 'str';
  if (code >= 1010 && code <= 1059) return 'f64';
  if (code >= 1060 && code <= 1070) return 'i16';
  if (code === 1071) return 'i32';
  if (code === 1004) return 'bin';
  return 'str';
}

function tokenizeBinary(bytes: Uint8Array): GroupStream {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let pos = 22;
  // R13+ používá 2bajtové kódy; R12 1bajtové (kód 255 = následuje 2bajtový).
  const twoByte = bytes[22] === 0 && bytes[23] === 0;
  const codes: number[] = [];
  const values: string[] = [];
  // Binární DXF ≥ R2007 je v UTF-8; starší v ANSI – pro jednoduchost zkusíme UTF-8 s fallbackem.
  const utf8 = new TextDecoder('utf-8', { fatal: true });
  const ansi = new TextDecoder('windows-1250');
  const readStr = (): string => {
    const s = pos;
    while (pos < bytes.length && bytes[pos] !== 0) pos++;
    const slice = bytes.subarray(s, pos);
    pos++;
    try {
      return utf8.decode(slice);
    } catch {
      return ansi.decode(slice);
    }
  };
  try {
    while (pos < bytes.length) {
      let code: number;
      if (twoByte) {
        code = dv.getUint16(pos, true);
        pos += 2;
      } else {
        code = bytes[pos++];
        if (code === 255) {
          code = dv.getUint16(pos, true);
          pos += 2;
        }
      }
      let v: string;
      switch (valueKind(code)) {
        case 'str':
          v = readStr();
          break;
        case 'f64':
          v = String(dv.getFloat64(pos, true));
          pos += 8;
          break;
        case 'i16':
          v = String(dv.getInt16(pos, true));
          pos += 2;
          break;
        case 'i32':
          v = String(dv.getInt32(pos, true));
          pos += 4;
          break;
        case 'i64':
          v = String(dv.getBigInt64(pos, true));
          pos += 8;
          break;
        case 'bool':
          v = String(bytes[pos]);
          pos += 1;
          break;
        case 'bin': {
          const len = bytes[pos++];
          let hex = '';
          for (let k = 0; k < len; k++) hex += bytes[pos + k].toString(16).padStart(2, '0');
          pos += len;
          v = hex;
          break;
        }
      }
      codes.push(code);
      values.push(decodeUnicodeEscapes(v));
      if (code === 0 && v === 'EOF') break;
    }
  } catch (e) {
    if (codes.length === 0) throw new LoadError('corrupted', 'binární DXF nelze přečíst');
    // Jinak zpracujeme to, co se načíst podařilo.
  }
  return { codes: Int32Array.from(codes), values, length: codes.length, encoding: 'binary' };
}
