// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 CAD prohlížeč contributors
//
// Paleta AutoCAD Color Index (ACI) 0–255.

function hsv(h: number, s: number, v: number): number {
  const c = v * s;
  const hp = h / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  let r = 0,
    g = 0,
    b = 0;
  if (hp < 1) [r, g, b] = [c, x, 0];
  else if (hp < 2) [r, g, b] = [x, c, 0];
  else if (hp < 3) [r, g, b] = [0, c, x];
  else if (hp < 4) [r, g, b] = [0, x, c];
  else if (hp < 5) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const m = v - c;
  // AutoCAD hodnoty zaokrouhluje dolů (např. ACI 11 = FF7F7F, ACI 20 = FF3F00)
  const to = (u: number) => Math.floor((u + m) * 255 + 1e-6);
  return (to(r) << 16) | (to(g) << 8) | to(b);
}

const LEVELS = [1, 165 / 255, 127 / 255, 76 / 255, 38 / 255];

function buildPalette(): Uint32Array {
  const p = new Uint32Array(256);
  const fixed = [0x000000, 0xff0000, 0xffff00, 0x00ff00, 0x00ffff, 0x0000ff, 0xff00ff, 0xffffff, 0x808080, 0xc0c0c0];
  for (let i = 0; i < 10; i++) p[i] = fixed[i];
  for (let i = 10; i < 250; i++) {
    const hue = Math.floor((i - 10) / 10) * 15;
    const k = (i - 10) % 10;
    const v = LEVELS[k >> 1];
    const s = k & 1 ? 0.5 : 1;
    p[i] = hsv(hue, s, v);
  }
  const grays = [0x33, 0x50, 0x69, 0x82, 0xbe, 0xff];
  for (let i = 0; i < 6; i++) p[250 + i] = (grays[i] << 16) | (grays[i] << 8) | grays[i];
  return p;
}

export const ACI_PALETTE = buildPalette();

export function aciToRgb(aci: number): number {
  return ACI_PALETTE[Math.abs(aci) & 255];
}

export function rgbToCss(rgb: number): string {
  return '#' + (rgb & 0xffffff).toString(16).padStart(6, '0');
}
