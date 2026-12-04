// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 CAD prohlížeč contributors
//
// Teselace křivek (oblouky, bulge, elipsy, NURBS spline) na lomené čáry.
// Výstupem jsou ploché pole [x0, y0, x1, y1, ...].

import type { PolyVertex, Vec2 } from '../model/types';

const TWO_PI = Math.PI * 2;

/** Úhlový krok tak, aby odchylka tětivy od oblouku nepřekročila `tol`. */
export function angleStep(radius: number, tol: number): number {
  if (radius <= 0 || !Number.isFinite(radius)) return Math.PI / 4;
  const ratio = Math.min(1, tol / radius);
  let step = 2 * Math.acos(1 - ratio);
  if (!Number.isFinite(step) || step <= 0) step = Math.PI / 4;
  return Math.min(Math.PI / 8, Math.max(TWO_PI / 1024, step));
}

/** Oblouk od úhlu a0 se sweepem (radiány, kladný = CCW). Bez počátečního bodu, pokud skipFirst. */
export function arcPoints(
  out: number[],
  cx: number,
  cy: number,
  r: number,
  a0: number,
  sweep: number,
  tol: number,
  skipFirst = false,
): void {
  const n = Math.max(1, Math.ceil(Math.abs(sweep) / angleStep(r, tol)));
  for (let i = skipFirst ? 1 : 0; i <= n; i++) {
    const a = a0 + (sweep * i) / n;
    out.push(cx + r * Math.cos(a), cy + r * Math.sin(a));
  }
}

/** Sweep oblouku DXF (stupně, CCW) normalizovaný do (0, 2π]. */
export function arcSweep(startDeg: number, endDeg: number): number {
  let s = ((endDeg - startDeg) * Math.PI) / 180;
  while (s <= 1e-12) s += TWO_PI;
  while (s > TWO_PI + 1e-9) s -= TWO_PI;
  return s;
}

/** Přidá segment s bulge z (x0,y0) do (x1,y1) – bez počátečního bodu. */
export function bulgePoints(out: number[], x0: number, y0: number, x1: number, y1: number, bulge: number, tol: number): void {
  if (Math.abs(bulge) < 1e-12) {
    out.push(x1, y1);
    return;
  }
  const dx = x1 - x0;
  const dy = y1 - y0;
  const chord = Math.hypot(dx, dy);
  if (chord < 1e-12) {
    out.push(x1, y1);
    return;
  }
  const theta = 4 * Math.atan(bulge);
  const r = chord / (2 * Math.sin(theta / 2));
  const h = r * Math.cos(theta / 2);
  const cx = (x0 + x1) / 2 - (dy / chord) * h;
  const cy = (y0 + y1) / 2 + (dx / chord) * h;
  const a0 = Math.atan2(y0 - cy, x0 - cx);
  arcPoints(out, cx, cy, Math.abs(r), a0, theta, tol, true);
  // Přesný koncový bod (eliminuje numerickou chybu)
  out[out.length - 2] = x1;
  out[out.length - 1] = y1;
}

/** Body polyline s bulge. */
export function polylinePoints(vertices: PolyVertex[], closed: boolean, tol: number): number[] {
  const out: number[] = [];
  const n = vertices.length;
  if (n === 0) return out;
  out.push(vertices[0].x, vertices[0].y);
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const a = vertices[i];
    const b = vertices[(i + 1) % n];
    bulgePoints(out, a.x, a.y, b.x, b.y, a.bulge, tol);
  }
  return out;
}

/** Elipsa: střed, hlavní poloosa (vektor), poměr, parametry v radiánech. */
export function ellipsePoints(
  cx: number,
  cy: number,
  mx: number,
  my: number,
  ratio: number,
  p0: number,
  p1: number,
  tol: number,
): number[] {
  let sweep = p1 - p0;
  while (sweep <= 1e-12) sweep += TWO_PI;
  if (sweep > TWO_PI + 1e-9) sweep = TWO_PI;
  const major = Math.hypot(mx, my);
  const n = Math.max(4, Math.ceil(sweep / angleStep(major, tol)));
  // Vedlejší poloosa = N × hlavní (v rovině XY rotace o +90°)
  const nx = -my * ratio;
  const ny = mx * ratio;
  const out: number[] = [];
  for (let i = 0; i <= n; i++) {
    const t = p0 + (sweep * i) / n;
    const c = Math.cos(t);
    const s = Math.sin(t);
    out.push(cx + mx * c + nx * s, cy + my * c + ny * s);
  }
  return out;
}

/** Vyhodnocení NURBS (de Boor). Vrací null při nekonzistentních datech. */
export function nurbsPoints(
  degree: number,
  knots: number[],
  cps: Vec2[],
  weights: number[] | undefined,
  samples: number,
): number[] | null {
  const n = cps.length;
  const p = degree;
  if (n < 2 || p < 1 || knots.length !== n + p + 1) return null;
  const w = weights && weights.length === n ? weights : null;
  const u0 = knots[p];
  const u1 = knots[n];
  if (!(u1 > u0)) return null;
  const out: number[] = [];
  const dx = new Float64Array(p + 1);
  const dy = new Float64Array(p + 1);
  const dw = new Float64Array(p + 1);
  for (let si = 0; si <= samples; si++) {
    const u = si === samples ? u1 : u0 + ((u1 - u0) * si) / samples;
    // Najdi interval k: knots[k] <= u < knots[k+1]
    let k = p;
    while (k < n - 1 && u >= knots[k + 1]) k++;
    for (let j = 0; j <= p; j++) {
      const cp = cps[k - p + j];
      const ww = w ? w[k - p + j] : 1;
      dx[j] = cp.x * ww;
      dy[j] = cp.y * ww;
      dw[j] = ww;
    }
    for (let r = 1; r <= p; r++) {
      for (let j = p; j >= r; j--) {
        const i = k - p + j;
        const denom = knots[i + p - r + 1] - knots[i];
        const alpha = denom === 0 ? 0 : (u - knots[i]) / denom;
        dx[j] = (1 - alpha) * dx[j - 1] + alpha * dx[j];
        dy[j] = (1 - alpha) * dy[j - 1] + alpha * dy[j];
        dw[j] = (1 - alpha) * dw[j - 1] + alpha * dw[j];
      }
    }
    const ww = dw[p] || 1;
    out.push(dx[p] / ww, dy[p] / ww);
  }
  return out;
}

/** Catmull-Rom křivka přes body (náhrada pro spline zadané jen fit body). */
export function catmullRomPoints(pts: Vec2[], closed: boolean, perSeg = 12): number[] {
  const out: number[] = [];
  const n = pts.length;
  if (n === 0) return out;
  if (n < 3) {
    for (const p of pts) out.push(p.x, p.y);
    return out;
  }
  const get = (i: number): Vec2 => {
    if (closed) return pts[(i + n) % n];
    return pts[Math.max(0, Math.min(n - 1, i))];
  };
  const segs = closed ? n : n - 1;
  out.push(pts[0].x, pts[0].y);
  for (let i = 0; i < segs; i++) {
    const p0 = get(i - 1);
    const p1 = get(i);
    const p2 = get(i + 1);
    const p3 = get(i + 2);
    for (let s = 1; s <= perSeg; s++) {
      const t = s / perSeg;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
      const y =
        0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3);
      out.push(x, y);
    }
  }
  return out;
}
