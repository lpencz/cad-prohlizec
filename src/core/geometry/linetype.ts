// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 CAD prohlížeč contributors
//
// Rozložení lomené čáry na čárky podle vzoru typu čáry.

/** Maximální počet čárek na jednu entitu; při překročení se kreslí plnou čarou. */
const MAX_DASHES = 20000;

export interface DashResult {
  /** Jednotlivé čárky jako lomené čáry. */
  dashes: number[][];
  /** Tečky (body). */
  dots: number[];
}

/**
 * @param pts body [x0,y0,x1,y1,...]
 * @param pattern délky prvků (kladné čárka, záporné mezera, 0 tečka), již v měřítku
 * @returns null, pokud se má kreslit plná čára
 */
export function applyPattern(pts: number[], pattern: number[]): DashResult | null {
  if (pattern.length < 2) return null;
  const total = pattern.reduce((s, v) => s + Math.abs(v), 0);
  if (!(total > 0)) return null;
  let length = 0;
  for (let i = 2; i < pts.length; i += 2) length += Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]);
  if (length <= 0) return null;
  if ((length / total) * pattern.length > MAX_DASHES) return null;

  const dashes: number[][] = [];
  const dots: number[] = [];
  let pi = 0; // index ve vzoru
  let remain = Math.abs(pattern[0]); // zbývající délka aktuálního prvku
  let current: number[] | null = pattern[0] > 0 ? [pts[0], pts[1]] : null;
  if (pattern[0] === 0) dots.push(pts[0], pts[1]);

  const nextElement = (x: number, y: number) => {
    pi = (pi + 1) % pattern.length;
    const v = pattern[pi];
    remain = Math.abs(v);
    if (v > 0) current = [x, y];
    else {
      current = null;
      if (v === 0) dots.push(x, y);
    }
  };

  for (let i = 2; i < pts.length; i += 2) {
    let x0 = pts[i - 2];
    let y0 = pts[i - 1];
    const x1 = pts[i];
    const y1 = pts[i + 1];
    let segLen = Math.hypot(x1 - x0, y1 - y0);
    if (segLen === 0) continue;
    const ux = (x1 - x0) / segLen;
    const uy = (y1 - y0) / segLen;
    let guard = 0;
    while (segLen > 0 && guard++ < MAX_DASHES) {
      if (remain > segLen) {
        remain -= segLen;
        if (current) current.push(x1, y1);
        segLen = 0;
      } else {
        x0 += ux * remain;
        y0 += uy * remain;
        segLen -= remain;
        if (current) {
          current.push(x0, y0);
          dashes.push(current);
        }
        nextElement(x0, y0);
        // Nulové prvky (tečky) zpracovat okamžitě
        let z = 0;
        while (remain === 0 && z++ < pattern.length) {
          if (current) {
            current = null;
          }
          nextElement(x0, y0);
        }
      }
    }
  }
  if (current && (current as number[]).length >= 4) dashes.push(current);
  return { dashes, dots };
}
