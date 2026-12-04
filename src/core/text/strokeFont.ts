// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 CAD prohlížeč contributors
//
// Čárový (jednotahový) font ve formátu LibreCAD LFF. Slouží jako náhrada
// SHX fontů: texty se kreslí jako úsečky, takže se dají dávkovat spolu
// s ostatní geometrií a vykreslení je rychlé i pro desítky tisíc textů.

export interface Glyph {
  /** Lomené čáry v jednotkách fontu, každá jako [x0,y0,x1,y1,...]. */
  strokes: number[][];
  /** Šířka glyfu (maximum x). */
  width: number;
}

/** Výška velkých písmen v jednotkách fontu LFF. */
export const LFF_CAP_HEIGHT = 9;

/** Náhrady typografických znaků, které font neobsahuje. */
const SUBSTITUTES: Record<number, number> = {
  0x2010: 0x2d,
  0x2011: 0x2d,
  0x2012: 0x2d,
  0x2013: 0x2d,
  0x2014: 0x2d,
  0x2212: 0x2d,
  0x2018: 0x27,
  0x2019: 0x27,
  0x201a: 0x2c,
  0x201c: 0x22,
  0x201d: 0x22,
  0x201e: 0x22,
  0x2022: 0xb7,
  0x2026: 0x2e,
  0x00d8: 0x2205,
  0x2300: 0x2205,
};

export class StrokeFont {
  letterSpacing = 3;
  wordSpacing = 6.75;
  lineSpacingFactor = 1;
  private raw = new Map<number, string[]>();
  private cache = new Map<number, Glyph | null>();

  constructor(source: string) {
    const lines = source.split(/\r?\n/);
    let current: string[] | null = null;
    for (const line of lines) {
      if (line.startsWith('#')) {
        const m = /^#\s*(\w+):\s*(.*)$/.exec(line);
        if (m) {
          const v = parseFloat(m[2]);
          if (m[1] === 'LetterSpacing' && Number.isFinite(v)) this.letterSpacing = v;
          if (m[1] === 'WordSpacing' && Number.isFinite(v)) this.wordSpacing = v;
          if (m[1] === 'LineSpacingFactor' && Number.isFinite(v)) this.lineSpacingFactor = v;
        }
        continue;
      }
      const g = /^\[#?([0-9A-Fa-f]{1,6})\]/.exec(line);
      if (g) {
        current = [];
        this.raw.set(parseInt(g[1], 16), current);
        continue;
      }
      if (current && line.trim()) current.push(line.trim());
    }
  }

  has(code: number): boolean {
    return this.raw.has(code) || (SUBSTITUTES[code] !== undefined && this.raw.has(SUBSTITUTES[code]));
  }

  glyph(code: number): Glyph | null {
    let g = this.cache.get(code);
    if (g !== undefined) return g;
    g = this.build(code, 0);
    if (!g && SUBSTITUTES[code] !== undefined) g = this.build(SUBSTITUTES[code], 0);
    this.cache.set(code, g);
    return g;
  }

  private build(code: number, depth: number): Glyph | null {
    const def = this.raw.get(code);
    if (!def || depth > 4) return null;
    const strokes: number[][] = [];
    let width = 0;
    for (const line of def) {
      if (line[0] === 'C') {
        const ref = this.build(parseInt(line.slice(1), 16), depth + 1);
        if (ref) {
          strokes.push(...ref.strokes);
          width = Math.max(width, ref.width);
        }
        continue;
      }
      const pts = line.split(';');
      const stroke: number[] = [];
      let px = 0;
      let py = 0;
      for (let k = 0; k < pts.length; k++) {
        const parts = pts[k].split(',');
        if (parts.length < 2) continue;
        const x = parseFloat(parts[0]);
        const y = parseFloat(parts[1]);
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        let bulge = 0;
        if (parts[2] && parts[2][0] === 'A') bulge = parseFloat(parts[2].slice(1)) || 0;
        if (stroke.length > 0 && bulge !== 0) appendBulge(stroke, px, py, x, y, bulge);
        else stroke.push(x, y);
        px = x;
        py = y;
        if (x > width) width = x;
      }
      if (stroke.length >= 4) strokes.push(stroke);
      else if (stroke.length === 2) strokes.push([stroke[0], stroke[1], stroke[0], stroke[1]]);
    }
    return { strokes, width };
  }

  /** Posun kurzoru za znakem (v jednotkách fontu). */
  advance(code: number): number {
    if (code === 0x20 || code === 0xa0) return this.wordSpacing;
    if (code === 0x09) return this.wordSpacing * 4;
    const g = this.glyph(code) ?? this.glyph(0x3f);
    return (g ? g.width : 6) + this.letterSpacing;
  }

  /** Šířka řádku textu v jednotkách fontu (bez mezery za posledním znakem). */
  measure(text: string): number {
    let w = 0;
    let last = 0;
    for (const ch of text) {
      const code = ch.codePointAt(0)!;
      w += this.advance(code);
      last = code === 0x20 ? 0 : this.letterSpacing;
    }
    return Math.max(0, w - last);
  }
}

function appendBulge(out: number[], x0: number, y0: number, x1: number, y1: number, bulge: number): void {
  const theta = 4 * Math.atan(bulge);
  const dx = x1 - x0;
  const dy = y1 - y0;
  const chord = Math.hypot(dx, dy);
  if (chord < 1e-12) {
    out.push(x1, y1);
    return;
  }
  const r = chord / (2 * Math.sin(theta / 2));
  // Střed oblouku
  const mx = (x0 + x1) / 2;
  const my = (y0 + y1) / 2;
  const h = r * Math.cos(theta / 2);
  const nx = -dy / chord;
  const ny = dx / chord;
  const cx = mx + nx * h;
  const cy = my + ny * h;
  const a0 = Math.atan2(y0 - cy, x0 - cx);
  const segs = Math.max(2, Math.ceil(Math.abs(theta) / (Math.PI / 8)));
  const rr = Math.abs(r);
  for (let i = 1; i <= segs; i++) {
    const a = a0 + (theta * i) / segs;
    out.push(cx + rr * Math.cos(a), cy + rr * Math.sin(a));
  }
}
