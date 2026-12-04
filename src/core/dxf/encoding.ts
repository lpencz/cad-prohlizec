// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 CAD prohlížeč contributors
//
// Určení kódování DXF/DWG a dekódování textů (kódové stránky, \U+XXXX, %%-kódy).

/** Verze AutoCADu od které jsou DXF soubory v UTF-8 (AutoCAD 2007). */
const UTF8_FROM_VERSION = 'AC1021';

const CODEPAGE_MAP: Record<string, string> = {
  ANSI_874: 'windows-874',
  ANSI_932: 'shift_jis',
  ANSI_936: 'gbk',
  ANSI_949: 'euc-kr',
  ANSI_950: 'big5',
  ANSI_1250: 'windows-1250',
  ANSI_1251: 'windows-1251',
  ANSI_1252: 'windows-1252',
  ANSI_1253: 'windows-1253',
  ANSI_1254: 'windows-1254',
  ANSI_1255: 'windows-1255',
  ANSI_1256: 'windows-1256',
  ANSI_1257: 'windows-1257',
  ANSI_1258: 'windows-1258',
  DOS437: 'ibm866', // TextDecoder nezná cp437; nejbližší dostupná náhrada
  DOS850: 'windows-1252',
  DOS852: 'ibm866',
  DOS866: 'ibm866',
  ISO8859_1: 'iso-8859-1',
  ISO8859_2: 'iso-8859-2',
  ISO8859_5: 'iso-8859-5',
  ISO8859_7: 'iso-8859-7',
  UTF8: 'utf-8',
};

/** Převede název kódové stránky z hlavičky ($DWGCODEPAGE) na název pro TextDecoder. */
export function codepageToEncoding(codepage: string, version: string): string {
  if (version && version >= UTF8_FROM_VERSION) return 'utf-8';
  const key = codepage.trim().toUpperCase();
  const enc = CODEPAGE_MAP[key];
  if (enc) {
    try {
      new TextDecoder(enc);
      return enc;
    } catch {
      /* nepodporováno */
    }
  }
  // Výchozí volba: windows-1250 je pro české výkresy nejpravděpodobnější,
  // ale pokud stránka není uvedena, je bezpečnější windows-1252.
  return key ? 'windows-1250' : 'windows-1252';
}

/** Zkusí, zda jsou bajty validní UTF-8 (pro soubory bez korektní hlavičky). */
export function looksLikeUtf8(bytes: Uint8Array, limit = 1 << 20): boolean {
  const n = Math.min(bytes.length, limit);
  let hasMultibyte = false;
  for (let i = 0; i < n; i++) {
    const b = bytes[i];
    if (b < 0x80) continue;
    let extra = 0;
    if ((b & 0xe0) === 0xc0) extra = 1;
    else if ((b & 0xf0) === 0xe0) extra = 2;
    else if ((b & 0xf8) === 0xf0) extra = 3;
    else return false;
    if (i + extra >= n) break;
    for (let k = 1; k <= extra; k++) if ((bytes[i + k] & 0xc0) !== 0x80) return false;
    hasMultibyte = true;
    i += extra;
  }
  return hasMultibyte;
}

/** Nahradí escape sekvence \U+XXXX a \M+NXXXX (starší DXF). */
export function decodeUnicodeEscapes(s: string): string {
  if (s.indexOf('\\U+') < 0 && s.indexOf('\\u+') < 0 && s.indexOf('\\M+') < 0) return s;
  return s
    .replace(/\\[Uu]\+([0-9A-Fa-f]{4})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\M\+[1-5]([0-9A-Fa-f]{4})/g, (_, h: string) => {
      // Vícebajtové znaky (asijské kódové stránky) – zobrazíme aspoň náhradní znak.
      const code = parseInt(h, 16);
      return code < 0x100 ? String.fromCharCode(code) : '�';
    });
}

/**
 * Převede speciální kódy AutoCADu (%%c, %%d, %%p, %%u, %%o, %%nnn) na znaky.
 * Podtržení a nadtržení se odstraní (nevykreslují se).
 */
export function decodeSpecialCodes(s: string): string {
  if (s.indexOf('%%') < 0) return s;
  return s.replace(/%%(\d{3}|[cCdDpPuUoOkK%])/g, (_, c: string) => {
    switch (c.toLowerCase()) {
      case 'c':
        return 'Ø';
      case 'd':
        return '°';
      case 'p':
        return '±';
      case '%':
        return '%';
      case 'u':
      case 'o':
      case 'k':
        return '';
      default:
        return String.fromCharCode(parseInt(c, 10));
    }
  });
}
