// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 CAD prohlížeč contributors
//
// Šrafy: převod hranic na polygony, triangulace plných výplní a generování
// šrafovacích čar ořezaných hranicí (pravidlo sudá/lichá).

import earcut from 'earcut';
import type { HatchEntity, HatchLoop, HatchPatternLine } from '../model/types';
import { arcPoints, catmullRomPoints, ellipsePoints, nurbsPoints, polylinePoints } from './curves';
import { applyPattern } from './linetype';

/** Max. počet šrafovacích řádků na jednu šrafu (ochrana výkonu). */
const MAX_HATCH_ROWS = 4000;

export function loopToPolygon(loop: HatchLoop, tol: number): number[] {
  if (loop.polyline) return dedupe(polylinePoints(loop.polyline, true, tol));
  const out: number[] = [];
  for (const e of loop.edges ?? []) {
    const pts: number[] = [];
    switch (e.type) {
      case 'line':
        pts.push(e.x1, e.y1, e.x2, e.y2);
        break;
      case 'arc': {
        let s = e.start;
        let en = e.end;
        if (!e.ccw) {
          s = -s;
          en = -en;
        }
        let sweep = (((e.ccw ? en - s : s - en) % 360) + 360) % 360;
        if (sweep === 0) sweep = 360;
        const rad = (sweep * Math.PI) / 180;
        arcPoints(pts, e.cx, e.cy, e.r, (s * Math.PI) / 180, e.ccw ? rad : -rad, tol);
        break;
      }
      case 'ellipse': {
        let s = (e.start * Math.PI) / 180;
        let en = (e.end * Math.PI) / 180;
        if (!e.ccw) {
          const t = s;
          s = -en;
          en = -t;
        }
        const p = ellipsePoints(e.cx, e.cy, e.mx, e.my, e.ratio, s, en, tol);
        if (!e.ccw) {
          for (let i = p.length - 2; i >= 0; i -= 2) pts.push(p[i], p[i + 1]);
        } else pts.push(...p);
        break;
      }
      case 'spline': {
        const samples = Math.min(1000, Math.max(16, e.controlPoints.length * 8));
        const p = nurbsPoints(e.degree, e.knots, e.controlPoints, e.weights, samples);
        if (p) pts.push(...p);
        else if (e.fitPoints) pts.push(...catmullRomPoints(e.fitPoints, false));
        else for (const c of e.controlPoints) pts.push(c.x, c.y);
        break;
      }
    }
    // Napojení hran: pokud je hrana obráceně, otočíme ji
    if (out.length >= 2 && pts.length >= 4) {
      const lx = out[out.length - 2];
      const ly = out[out.length - 1];
      const dStart = Math.hypot(pts[0] - lx, pts[1] - ly);
      const dEnd = Math.hypot(pts[pts.length - 2] - lx, pts[pts.length - 1] - ly);
      if (dEnd < dStart * 0.5) {
        const rev: number[] = [];
        for (let i = pts.length - 2; i >= 0; i -= 2) rev.push(pts[i], pts[i + 1]);
        out.push(...rev);
        continue;
      }
    }
    out.push(...pts);
  }
  return dedupe(out);
}

function dedupe(pts: number[]): number[] {
  const out: number[] = [];
  for (let i = 0; i < pts.length; i += 2) {
    const n = out.length;
    if (n >= 2 && Math.abs(out[n - 2] - pts[i]) < 1e-12 && Math.abs(out[n - 1] - pts[i + 1]) < 1e-12) continue;
    out.push(pts[i], pts[i + 1]);
  }
  // Odstraň uzavírací bod shodný s prvním
  const n = out.length;
  if (n >= 6 && Math.abs(out[0] - out[n - 2]) < 1e-12 && Math.abs(out[1] - out[n - 1]) < 1e-12) out.length = n - 2;
  return out;
}

function signedArea(p: number[]): number {
  let a = 0;
  for (let i = 0, n = p.length; i < n; i += 2) {
    const j = (i + 2) % n;
    a += p[i] * p[j + 1] - p[j] * p[i + 1];
  }
  return a / 2;
}

function pointInPolygon(x: number, y: number, p: number[]): boolean {
  let inside = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    const xi = p[i];
    const yi = p[i + 1];
    const xj = p[j];
    const yj = p[j + 1];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Triangulace sady smyček (sudá/lichá) → trojúhelníky [x,y,...]. */
export function triangulateLoops(polys: number[][]): number[] {
  const items = polys
    .filter((p) => p.length >= 6)
    .map((p) => ({ p, area: Math.abs(signedArea(p)), parent: -1, depth: 0 }))
    .sort((a, b) => b.area - a.area);
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    // Nejmenší (tj. poslední v pořadí) obsahující smyčka
    for (let j = i - 1; j >= 0; j--) {
      if (pointInPolygon(it.p[0], it.p[1], items[j].p) || pointInPolygon(midX(it.p), midY(it.p), items[j].p)) {
        it.parent = j;
        it.depth = items[j].depth + 1;
        break;
      }
    }
  }
  const out: number[] = [];
  for (let i = 0; i < items.length; i++) {
    if (items[i].depth % 2 !== 0) continue;
    const coords = items[i].p.slice();
    const holes: number[] = [];
    for (let j = 0; j < items.length; j++) {
      if (items[j].parent === i && items[j].depth % 2 === 1) {
        holes.push(coords.length / 2);
        coords.push(...items[j].p);
      }
    }
    const idx = earcut(coords, holes, 2);
    for (const k of idx) out.push(coords[k * 2], coords[k * 2 + 1]);
  }
  return out;
}

function midX(p: number[]): number {
  return p.length >= 4 ? (p[0] + p[2]) / 2 : p[0];
}
function midY(p: number[]): number {
  return p.length >= 4 ? (p[1] + p[3]) / 2 : p[1];
}

export interface HatchLinesResult {
  /** Lomené čáry (úsečky) šrafování. */
  lines: number[][];
  dots: number[];
  /** Šrafa je tak hustá, že se vykreslí jako plná. */
  tooDense: boolean;
}

/** Vygeneruje šrafovací čáry vzoru ořezané polygony. */
export function hatchPatternLines(polys: number[][], patternLines: HatchPatternLine[]): HatchLinesResult {
  const res: HatchLinesResult = { lines: [], dots: [], tooDense: false };
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const p of polys)
    for (let i = 0; i < p.length; i += 2) {
      if (p[i] < minX) minX = p[i];
      if (p[i] > maxX) maxX = p[i];
      if (p[i + 1] < minY) minY = p[i + 1];
      if (p[i + 1] > maxY) maxY = p[i + 1];
    }
  if (!Number.isFinite(minX)) return res;
  const corners = [minX, minY, maxX, minY, maxX, maxY, minX, maxY];

  // Spočítej celkový počet řádků předem
  let totalRows = 0;
  for (const pl of patternLines) {
    const a = (pl.angle * Math.PI) / 180;
    const nx = -Math.sin(a);
    const ny = Math.cos(a);
    const spacing = pl.offset.x * nx + pl.offset.y * ny;
    if (Math.abs(spacing) < 1e-12) continue;
    let lo = Infinity,
      hi = -Infinity;
    for (let i = 0; i < 8; i += 2) {
      const d = ((corners[i] - pl.base.x) * nx + (corners[i + 1] - pl.base.y) * ny) / spacing;
      lo = Math.min(lo, d);
      hi = Math.max(hi, d);
    }
    totalRows += hi - lo;
  }
  if (totalRows > MAX_HATCH_ROWS) {
    res.tooDense = true;
    return res;
  }

  for (const pl of patternLines) {
    const a = (pl.angle * Math.PI) / 180;
    const ux = Math.cos(a);
    const uy = Math.sin(a);
    const nx = -uy;
    const ny = ux;
    const spacing = pl.offset.x * nx + pl.offset.y * ny;
    if (Math.abs(spacing) < 1e-12) continue;
    let lo = Infinity,
      hi = -Infinity;
    for (let i = 0; i < 8; i += 2) {
      const d = ((corners[i] - pl.base.x) * nx + (corners[i + 1] - pl.base.y) * ny) / spacing;
      lo = Math.min(lo, d);
      hi = Math.max(hi, d);
    }
    const kStart = Math.floor(Math.min(lo, hi)) - 1;
    const kEnd = Math.ceil(Math.max(lo, hi)) + 1;
    const patternTotal = pl.dashes.reduce((s, v) => s + Math.abs(v), 0);
    for (let k = kStart; k <= kEnd; k++) {
      // Počátek řádku
      const ox = pl.base.x + pl.offset.x * k;
      const oy = pl.base.y + pl.offset.y * k;
      // Průsečíky s hranami
      const ts: number[] = [];
      for (const p of polys) {
        const n = p.length;
        for (let i = 0; i < n; i += 2) {
          const j = (i + 2) % n;
          const ax = p[i] - ox;
          const ay = p[i + 1] - oy;
          const bx = p[j] - ox;
          const by = p[j + 1] - oy;
          const da = ax * nx + ay * ny;
          const db = bx * nx + by * ny;
          if (da > 0 === db > 0) continue;
          const t = da / (da - db);
          const ix = ax + (bx - ax) * t;
          const iy = ay + (by - ay) * t;
          ts.push(ix * ux + iy * uy);
        }
      }
      if (ts.length < 2) continue;
      ts.sort((x, y) => x - y);
      for (let i = 0; i + 1 < ts.length; i += 2) {
        const t0 = ts[i];
        const t1 = ts[i + 1];
        if (t1 - t0 < 1e-12) continue;
        if (pl.dashes.length < 2 || !(patternTotal > 0)) {
          res.lines.push([ox + ux * t0, oy + uy * t0, ox + ux * t1, oy + uy * t1]);
          continue;
        }
        // Fáze vzoru: vzor začíná v počátku řádku (base + k·offset, posun už obsahuje)
        const off = ((t0 % patternTotal) + patternTotal) % patternTotal;
        // Posuň vzor tak, aby odpovídal fázi
        const rotated = rotatePattern(pl.dashes, off);
        const d = applyPattern([ox + ux * t0, oy + uy * t0, ox + ux * t1, oy + uy * t1], rotated);
        if (d) {
          res.lines.push(...d.dashes);
          res.dots.push(...d.dots);
        } else res.lines.push([ox + ux * t0, oy + uy * t0, ox + ux * t1, oy + uy * t1]);
      }
    }
  }
  return res;
}

/** Vrátí vzor začínající v pozici `off` (rozdělí prvek, do kterého off padne). */
function rotatePattern(dashes: number[], off: number): number[] {
  if (off <= 1e-12) return dashes;
  let acc = 0;
  for (let i = 0; i < dashes.length; i++) {
    const len = Math.abs(dashes[i]);
    if (acc + len > off) {
      const into = off - acc;
      const sign = dashes[i] < 0 ? -1 : 1;
      const rest = len - into;
      const out: number[] = [];
      if (rest > 1e-12) out.push(dashes[i] === 0 ? 0 : sign * rest);
      for (let k = i + 1; k < dashes.length; k++) out.push(dashes[k]);
      for (let k = 0; k < i; k++) out.push(dashes[k]);
      if (into > 1e-12) out.push(sign * into);
      // Vzor musí mít alespoň 2 prvky
      return out.length >= 2 ? out : dashes;
    }
    acc += len;
  }
  return dashes;
}

/** Výchozí vzor, když DXF neobsahuje data vzoru (ANSI31 – 45° čáry). */
export function defaultPattern(hatch: HatchEntity, size: number): HatchPatternLine[] {
  const spacing = Math.max(size / 40, 1e-6) * (hatch.patternScale || 1);
  const a = ((45 + (hatch.patternAngle || 0)) * Math.PI) / 180;
  return [
    {
      angle: 45 + (hatch.patternAngle || 0),
      base: { x: 0, y: 0 },
      offset: { x: -Math.sin(a) * spacing, y: Math.cos(a) * spacing },
      dashes: [],
    },
  ];
}
