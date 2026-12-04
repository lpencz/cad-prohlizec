// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 CAD prohlížeč contributors

import { describe, expect, it } from 'vitest';
import { aciToRgb } from '../src/core/model/aci';
import { apply, mul, ocsMatrix, rotate, translate } from '../src/core/geometry/affine';
import { arcSweep, bulgePoints, nurbsPoints } from '../src/core/geometry/curves';
import { hatchPatternLines, triangulateLoops } from '../src/core/geometry/hatch';
import { applyPattern } from '../src/core/geometry/linetype';

describe('paleta ACI', () => {
  it('odpovídá známým hodnotám AutoCADu', () => {
    expect(aciToRgb(1)).toBe(0xff0000);
    expect(aciToRgb(7)).toBe(0xffffff);
    expect(aciToRgb(10)).toBe(0xff0000);
    expect(aciToRgb(11)).toBe(0xff7f7f);
    expect(aciToRgb(30)).toBe(0xff7f00);
    expect(aciToRgb(250)).toBe(0x333333);
  });
});

describe('transformace', () => {
  it('skládá posun a rotaci', () => {
    const m = mul(translate(10, 0), rotate(Math.PI / 2));
    const [x, y] = apply(m, 1, 0);
    expect(x).toBeCloseTo(10);
    expect(y).toBeCloseTo(1);
  });
  it('OCS s normálou -Z zrcadlí osu X', () => {
    const m = ocsMatrix({ x: 0, y: 0, z: -1 })!;
    const [x, y] = apply(m, 5, 3);
    expect(x).toBeCloseTo(-5);
    expect(y).toBeCloseTo(3);
  });
});

describe('křivky', () => {
  it('bulge 1 = půlkruh', () => {
    const pts: number[] = [0, 0];
    bulgePoints(pts, 0, 0, 2, 0, 1, 0.001);
    // Kladný bulge = oblouk proti směru hodinových ručiček → pod spojnicí
    const mid = pts[Math.floor(pts.length / 4) * 2 + 1];
    expect(Math.min(...pts.filter((_, i) => i % 2 === 1))).toBeCloseTo(-1, 2);
    expect(mid).toBeLessThan(0);
    expect(pts[pts.length - 2]).toBe(2);
  });
  it('sweep oblouku přes 0°', () => {
    expect(arcSweep(350, 10)).toBeCloseTo((20 * Math.PI) / 180);
    expect(arcSweep(0, 360)).toBeCloseTo(Math.PI * 2);
  });
  it('NURBS prochází krajními body', () => {
    const pts = nurbsPoints(
      2,
      [0, 0, 0, 1, 1, 1],
      [
        { x: 0, y: 0 },
        { x: 1, y: 2 },
        { x: 2, y: 0 },
      ],
      undefined,
      10,
    )!;
    expect(pts[0]).toBeCloseTo(0);
    expect(pts[pts.length - 2]).toBeCloseTo(2);
    expect(pts[11]).toBeCloseTo(1); // vrchol paraboly v polovině
  });
});

describe('typy čar a šrafy', () => {
  it('rozloží úsečku na čárky', () => {
    const d = applyPattern([0, 0, 10, 0], [2, -1])!;
    expect(d.dashes.length).toBe(4);
    expect(d.dashes[0]).toEqual([0, 0, 2, 0]);
  });
  it('trianguluje čtverec s otvorem', () => {
    const outer = [0, 0, 10, 0, 10, 10, 0, 10];
    const hole = [4, 4, 6, 4, 6, 6, 4, 6];
    const tri = triangulateLoops([outer, hole]);
    let area = 0;
    for (let i = 0; i < tri.length; i += 6) {
      area += Math.abs((tri[i + 2] - tri[i]) * (tri[i + 5] - tri[i + 1]) - (tri[i + 4] - tri[i]) * (tri[i + 3] - tri[i + 1])) / 2;
    }
    expect(area).toBeCloseTo(96);
  });
  it('generuje šrafovací čáry uvnitř hranice', () => {
    const square = [0, 0, 10, 0, 10, 10, 0, 10];
    const r = hatchPatternLines([square], [{ angle: 0, base: { x: 0, y: 0 }, offset: { x: 0, y: 1 }, dashes: [] }]);
    expect(r.lines.length).toBeGreaterThanOrEqual(9);
    for (const l of r.lines) {
      expect(l[0]).toBeCloseTo(0);
      expect(l[2]).toBeCloseTo(10);
    }
  });
});
