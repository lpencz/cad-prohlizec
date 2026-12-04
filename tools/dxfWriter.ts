// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 CAD prohlížeč contributors
//
// Jednoduchý zapisovač DXF pro generování testovacích výkresů.

const CP1250: Record<string, number> = {
  'Š': 0x8a, 'Ť': 0x8d, 'Ž': 0x8e, 'š': 0x9a, 'ť': 0x9d, 'ž': 0x9e,
  'Á': 0xc1, 'Č': 0xc8, 'É': 0xc9, 'Ě': 0xcc, 'Í': 0xcd, 'Ď': 0xcf,
  'Ň': 0xd2, 'Ó': 0xd3, 'Ř': 0xd8, 'Ů': 0xd9, 'Ú': 0xda, 'Ý': 0xdd,
  'á': 0xe1, 'č': 0xe8, 'é': 0xe9, 'ě': 0xec, 'í': 0xed, 'ď': 0xef,
  'ň': 0xf2, 'ó': 0xf3, 'ř': 0xf8, 'ů': 0xf9, 'ú': 0xfa, 'ý': 0xfd,
  '°': 0xb0, '±': 0xb1, 'ä': 0xe4, 'ô': 0xf4, 'Ľ': 0xbc, 'ľ': 0xbe, 'ĺ': 0xe5, 'ŕ': 0xe0,
  '§': 0xa7, '×': 0xd7, '„': 0x84, '“': 0x93, '–': 0x96,
};

export function encodeCp1250(s: string): Uint8Array {
  const out = new Uint8Array(s.length);
  let n = 0;
  for (const ch of s) {
    const c = ch.charCodeAt(0);
    if (c < 0x80) out[n++] = c;
    else out[n++] = CP1250[ch] ?? 0x3f;
  }
  return out.subarray(0, n);
}

type Pt = [number, number];

export interface Common {
  layer?: string;
  color?: number;
  trueColor?: number;
  linetype?: string;
  lineweight?: number;
}

export class DxfWriter {
  private parts: string[] = [];
  private handle = 0x100;

  constructor(public r12 = false) {}

  g(code: number, value: string | number): this {
    this.parts.push(String(code).padStart(3, ' '), typeof value === 'number' ? fmtNum(value) : value);
    return this;
  }

  nextHandle(): string {
    return (this.handle++).toString(16).toUpperCase();
  }

  common(type: string, c: Common, subclass?: string, paper = false): this {
    this.g(0, type);
    if (!this.r12) this.g(5, this.nextHandle());
    if (!this.r12) this.g(100, 'AcDbEntity');
    if (paper) this.g(67, 1);
    this.g(8, c.layer ?? '0');
    if (c.linetype) this.g(6, c.linetype);
    if (c.color !== undefined) this.g(62, c.color);
    if (c.lineweight !== undefined && !this.r12) this.g(370, c.lineweight);
    if (c.trueColor !== undefined && !this.r12) this.g(420, c.trueColor);
    if (subclass && !this.r12) this.g(100, subclass);
    return this;
  }

  line(a: Pt, b: Pt, c: Common = {}, paper = false): this {
    return this.common('LINE', c, 'AcDbLine', paper).g(10, a[0]).g(20, a[1]).g(30, 0).g(11, b[0]).g(21, b[1]).g(31, 0);
  }

  circle(center: Pt, r: number, c: Common = {}): this {
    return this.common('CIRCLE', c, 'AcDbCircle').g(10, center[0]).g(20, center[1]).g(30, 0).g(40, r);
  }

  arc(center: Pt, r: number, a0: number, a1: number, c: Common = {}): this {
    this.common('ARC', c, 'AcDbCircle').g(10, center[0]).g(20, center[1]).g(30, 0).g(40, r);
    if (!this.r12) this.g(100, 'AcDbArc');
    return this.g(50, a0).g(51, a1);
  }

  ellipse(center: Pt, major: Pt, ratio: number, p0 = 0, p1 = Math.PI * 2, c: Common = {}): this {
    return this.common('ELLIPSE', c, 'AcDbEllipse')
      .g(10, center[0]).g(20, center[1]).g(30, 0)
      .g(11, major[0]).g(21, major[1]).g(31, 0)
      .g(40, ratio).g(41, p0).g(42, p1);
  }

  lwpolyline(pts: Array<[number, number, number?]>, closed: boolean, c: Common = {}, width?: number, paper = false): this {
    if (this.r12) return this.polyline2d(pts, closed, c);
    this.common('LWPOLYLINE', c, 'AcDbPolyline', paper).g(90, pts.length).g(70, closed ? 1 : 0);
    if (width !== undefined) this.g(43, width);
    for (const p of pts) {
      this.g(10, p[0]).g(20, p[1]);
      if (p[2]) this.g(42, p[2]);
    }
    return this;
  }

  polyline2d(pts: Array<[number, number, number?]>, closed: boolean, c: Common = {}): this {
    this.common('POLYLINE', c, 'AcDb2dPolyline').g(66, 1).g(10, 0).g(20, 0).g(30, 0).g(70, closed ? 1 : 0);
    for (const p of pts) {
      this.common('VERTEX', { layer: c.layer }, 'AcDbVertex');
      if (!this.r12) this.g(100, 'AcDb2dVertex');
      this.g(10, p[0]).g(20, p[1]).g(30, 0);
      if (p[2]) this.g(42, p[2]);
    }
    return this.g(0, 'SEQEND').g(8, c.layer ?? '0');
  }

  spline(ctrl: Pt[], degree: number, c: Common = {}): this {
    const n = ctrl.length;
    const knots: number[] = [];
    for (let i = 0; i <= degree; i++) knots.push(0);
    for (let i = 1; i < n - degree; i++) knots.push(i);
    for (let i = 0; i <= degree; i++) knots.push(n - degree);
    this.common('SPLINE', c, 'AcDbSpline').g(70, 8).g(71, degree).g(72, knots.length).g(73, n).g(74, 0);
    for (const k of knots) this.g(40, k);
    for (const p of ctrl) this.g(10, p[0]).g(20, p[1]).g(30, 0);
    return this;
  }

  text(
    p: Pt,
    h: number,
    s: string,
    opts: { rot?: number; hAlign?: number; vAlign?: number; align?: Pt; style?: string; widthFactor?: number } & Common = {},
    paper = false,
  ): this {
    this.common('TEXT', opts, 'AcDbText', paper).g(10, p[0]).g(20, p[1]).g(30, 0).g(40, h).g(1, s);
    if (opts.rot) this.g(50, opts.rot);
    if (opts.widthFactor) this.g(41, opts.widthFactor);
    if (opts.style) this.g(7, opts.style);
    if (opts.hAlign) this.g(72, opts.hAlign);
    if (opts.align) this.g(11, opts.align[0]).g(21, opts.align[1]).g(31, 0);
    if (!this.r12) this.g(100, 'AcDbText');
    if (opts.vAlign) this.g(73, opts.vAlign);
    return this;
  }

  mtext(p: Pt, h: number, s: string, opts: { width?: number; attach?: number; rotRad?: number } & Common = {}, paper = false): this {
    this.common('MTEXT', opts, 'AcDbMText', paper).g(10, p[0]).g(20, p[1]).g(30, 0).g(40, h);
    if (opts.width) this.g(41, opts.width);
    this.g(71, opts.attach ?? 1).g(72, 1);
    // Dlouhé texty se dělí po 250 znacích do kódu 3
    let rest = s;
    while (rest.length > 250) {
      this.g(3, rest.slice(0, 250));
      rest = rest.slice(250);
    }
    this.g(1, rest);
    if (opts.rotRad) this.g(50, opts.rotRad);
    return this;
  }

  point(p: Pt, c: Common = {}): this {
    return this.common('POINT', c, 'AcDbPoint').g(10, p[0]).g(20, p[1]).g(30, 0);
  }

  solid(p1: Pt, p2: Pt, p3: Pt, p4: Pt, c: Common = {}): this {
    return this.common('SOLID', c, 'AcDbTrace')
      .g(10, p1[0]).g(20, p1[1]).g(30, 0)
      .g(11, p2[0]).g(21, p2[1]).g(31, 0)
      .g(12, p3[0]).g(22, p3[1]).g(32, 0)
      .g(13, p4[0]).g(23, p4[1]).g(33, 0);
  }

  face3d(p1: Pt, p2: Pt, p3: Pt, p4: Pt, c: Common = {}): this {
    return this.common('3DFACE', c, 'AcDbFace')
      .g(10, p1[0]).g(20, p1[1]).g(30, 0)
      .g(11, p2[0]).g(21, p2[1]).g(31, 5)
      .g(12, p3[0]).g(22, p3[1]).g(32, 10)
      .g(13, p4[0]).g(23, p4[1]).g(33, 5);
  }

  insert(
    name: string,
    p: Pt,
    opts: { sx?: number; sy?: number; rot?: number; attribs?: Array<{ tag: string; value: string; p: Pt; h: number; layer?: string }> } & Common = {},
    paper = false,
  ): this {
    this.common('INSERT', opts, 'AcDbBlockReference', paper);
    if (opts.attribs?.length) this.g(66, 1);
    this.g(2, name).g(10, p[0]).g(20, p[1]).g(30, 0);
    if (opts.sx !== undefined) this.g(41, opts.sx);
    if (opts.sy !== undefined) this.g(42, opts.sy);
    if (opts.rot) this.g(50, opts.rot);
    if (opts.attribs?.length) {
      for (const a of opts.attribs) {
        this.common('ATTRIB', { layer: a.layer ?? opts.layer }, 'AcDbText')
          .g(10, a.p[0]).g(20, a.p[1]).g(30, 0).g(40, a.h).g(1, a.value);
        if (!this.r12) this.g(100, 'AcDbAttribute');
        this.g(2, a.tag).g(70, 0);
      }
      this.g(0, 'SEQEND').g(8, opts.layer ?? '0');
    }
    return this;
  }

  attdef(tag: string, prompt: string, def: string, p: Pt, h: number, c: Common = {}): this {
    this.common('ATTDEF', c, 'AcDbText').g(10, p[0]).g(20, p[1]).g(30, 0).g(40, h).g(1, def);
    if (!this.r12) this.g(100, 'AcDbAttributeDefinition');
    return this.g(3, prompt).g(2, tag).g(70, 0);
  }

  hatchSolid(loops: Pt[][], c: Common = {}): this {
    return this.hatch(loops, c, 'SOLID', []);
  }

  hatch(
    loops: Pt[][],
    c: Common,
    pattern: string,
    lines: Array<{ angle: number; base: Pt; offset: Pt; dashes: number[] }>,
    circleHole?: { c: Pt; r: number },
  ): this {
    this.common('HATCH', c, 'AcDbHatch').g(10, 0).g(20, 0).g(30, 0).g(210, 0).g(220, 0).g(230, 1);
    this.g(2, pattern).g(70, pattern === 'SOLID' ? 1 : 0).g(71, 0);
    this.g(91, loops.length + (circleHole ? 1 : 0));
    for (const loop of loops) {
      this.g(92, 3).g(72, 0).g(73, 1).g(93, loop.length);
      for (const p of loop) this.g(10, p[0]).g(20, p[1]);
      this.g(97, 0);
    }
    if (circleHole) {
      // Smyčka z hran: jeden oblouk 0–360°
      this.g(92, 16).g(93, 1).g(72, 2).g(10, circleHole.c[0]).g(20, circleHole.c[1]).g(40, circleHole.r).g(50, 0).g(51, 360).g(73, 1);
      this.g(97, 0);
    }
    this.g(75, 0).g(76, 1);
    if (pattern !== 'SOLID') {
      this.g(52, 0).g(41, 1).g(77, 0).g(78, lines.length);
      for (const l of lines) {
        this.g(53, l.angle).g(43, l.base[0]).g(44, l.base[1]).g(45, l.offset[0]).g(46, l.offset[1]).g(79, l.dashes.length);
        for (const d of l.dashes) this.g(49, d);
      }
    }
    return this.g(98, 0);
  }

  viewport(center: Pt, w: number, h: number, id: number, viewCenter: Pt, viewHeight: number, c: Common = {}, paper = true): this {
    this.common('VIEWPORT', c, 'AcDbViewport', paper)
      .g(10, center[0]).g(20, center[1]).g(30, 0)
      .g(40, w).g(41, h).g(68, id === 1 ? 1 : 2).g(69, id)
      .g(12, viewCenter[0]).g(22, viewCenter[1])
      .g(17, 0).g(27, 0).g(37, 0)
      .g(16, 0).g(26, 0).g(36, 1)
      .g(45, viewHeight).g(51, 0).g(90, 0);
    return this;
  }

  raw(): string {
    return this.parts.join('\r\n') + '\r\n';
  }
}

function fmtNum(v: number): string {
  if (Number.isInteger(v)) return String(v);
  return String(Math.round(v * 1e9) / 1e9);
}
