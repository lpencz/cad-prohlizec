// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 CAD prohlížeč contributors
//
// 2D afinní transformace: x' = a·x + c·y + e, y' = b·x + d·y + f

import type { Vec3 } from '../model/types';

export type Affine = [number, number, number, number, number, number];

export const IDENTITY: Affine = [1, 0, 0, 1, 0, 0];

/** Složení m1 ∘ m2 (nejdřív m2, potom m1). */
export function mul(m1: Affine, m2: Affine): Affine {
  const [a1, b1, c1, d1, e1, f1] = m1;
  const [a2, b2, c2, d2, e2, f2] = m2;
  return [
    a1 * a2 + c1 * b2,
    b1 * a2 + d1 * b2,
    a1 * c2 + c1 * d2,
    b1 * c2 + d1 * d2,
    a1 * e2 + c1 * f2 + e1,
    b1 * e2 + d1 * f2 + f1,
  ];
}

export function translate(x: number, y: number): Affine {
  return [1, 0, 0, 1, x, y];
}

export function rotate(rad: number): Affine {
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return [c, s, -s, c, 0, 0];
}

export function scale(sx: number, sy: number): Affine {
  return [sx, 0, 0, sy, 0, 0];
}

/** Zkosení textu (oblique): x' = x + y·tan(α). */
export function shearX(rad: number): Affine {
  return [1, 0, Math.tan(rad), 1, 0, 0];
}

export function apply(m: Affine, x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

/** Průměrné měřítko transformace (pro toleranci teselace). */
export function scaleOf(m: Affine): number {
  return Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 1;
}

/** Determinant < 0 → transformace zrcadlí. */
export function isMirrored(m: Affine): boolean {
  return m[0] * m[3] - m[1] * m[2] < 0;
}

/**
 * Matice OCS → WCS (průmět do XY) podle „arbitrary axis algorithm“ z DXF reference.
 * `elevation` je Z souřadnice v OCS.
 */
export function ocsMatrix(n: Vec3 | undefined, elevation = 0): Affine | null {
  if (!n) return elevation ? null : null;
  const len = Math.hypot(n.x, n.y, n.z) || 1;
  const nx = n.x / len;
  const ny = n.y / len;
  const nz = n.z / len;
  if (Math.abs(nx) < 1e-12 && Math.abs(ny) < 1e-12 && nz > 0) return null;
  let ax: number, ay: number, az: number;
  if (Math.abs(nx) < 1 / 64 && Math.abs(ny) < 1 / 64) {
    // Wy × N
    ax = nz;
    ay = 0;
    az = -nx;
  } else {
    // Wz × N
    ax = -ny;
    ay = nx;
    az = 0;
  }
  const al = Math.hypot(ax, ay, az) || 1;
  ax /= al;
  ay /= al;
  az /= al;
  // Ay = N × Ax
  const bx = ny * az - nz * ay;
  const by = nz * ax - nx * az;
  return [ax, ay, bx, by, elevation * nx, elevation * ny];
}
