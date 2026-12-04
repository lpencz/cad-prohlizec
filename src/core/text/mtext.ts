// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 CAD prohlížeč contributors
//
// Odstranění formátovacích kódů MTEXT. Výsledkem jsou řádky prostého textu
// (pro vykreslení i pro vyhledávání).

import { decodeSpecialCodes } from '../dxf/encoding';

/** Odstraní formátování MTEXT a vrátí odstavce oddělené '\n'. */
export function stripMText(raw: string): string {
  let out = '';
  const s = raw;
  const n = s.length;
  for (let i = 0; i < n; i++) {
    const ch = s[i];
    if (ch === '{' || ch === '}') continue;
    if (ch !== '\\') {
      out += ch;
      continue;
    }
    const c = s[i + 1];
    if (c === undefined) break;
    switch (c) {
      case 'P':
      case 'X':
        out += '\n';
        i++;
        break;
      case 'N':
        out += '\n';
        i++;
        break;
      case '~':
        out += ' ';
        i++;
        break;
      case '\\':
      case '{':
      case '}':
        out += c;
        i++;
        break;
      case 'L':
      case 'l':
      case 'O':
      case 'o':
      case 'K':
      case 'k':
        i++;
        break;
      case 'S': {
        // Zlomky: \S1^2; \S1/2; \S1#2;
        const end = s.indexOf(';', i + 2);
        if (end < 0) {
          i++;
          break;
        }
        const body = s.slice(i + 2, end);
        const m = /^(.*?)([\^/#])(.*)$/.exec(body);
        if (m) out += m[2] === '^' ? `${m[1]}${m[3] ? ' ' + m[3] : ''}`.trim() : `${m[1]}/${m[3]}`;
        else out += body;
        i = end;
        break;
      }
      case 'U':
        if (s[i + 2] === '+') {
          const hex = s.slice(i + 3, i + 7);
          if (/^[0-9A-Fa-f]{4}$/.test(hex)) {
            out += String.fromCharCode(parseInt(hex, 16));
            i += 6;
            break;
          }
        }
        i++;
        break;
      case 'f':
      case 'F':
      case 'H':
      case 'h':
      case 'C':
      case 'c':
      case 'T':
      case 't':
      case 'Q':
      case 'q':
      case 'W':
      case 'w':
      case 'A':
      case 'a':
      case 'p': {
        // Parametr až po středník
        const end = s.indexOf(';', i + 2);
        i = end < 0 ? n : end;
        break;
      }
      default:
        // Neznámý kód – ponecháme znak bez zpětného lomítka
        out += c;
        i++;
    }
  }
  return decodeSpecialCodes(out);
}
