// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 CAD prohlížeč contributors
//
// Volby exportu a výpočty rozměrů: rozsah, velikost obrázku, rozvržení stránky PDF.

import type { Bounds } from '../scene/types';

export type ExportFormat = 'pdf' | 'png' | 'jpg' | 'gif';
/** extents = celý výkres / list rozvržení, view = aktuální pohled na obrazovce. */
export type ExportRange = 'extents' | 'view';
/** layout = velikost listu rozvržení (1:1), jinak formát ISO A. */
export type PaperSize = 'layout' | 'A4' | 'A3' | 'A2' | 'A1' | 'A0';
export type Orientation = 'auto' | 'portrait' | 'landscape';

export interface ExportOptions {
  format: ExportFormat;
  range: ExportRange;
  paper: PaperSize;
  orientation: Orientation;
  /** Vše černě (tisk/výkres ke kopírování). */
  mono: boolean;
  lineweights: boolean;
  /** Rastr: delší strana v pixelech. */
  longSide: number;
  /** Rastr: tmavé pozadí jako na obrazovce (jinak bílé). */
  darkBackground: boolean;
}

export const DEFAULT_EXPORT: ExportOptions = {
  format: 'pdf',
  range: 'extents',
  paper: 'A3',
  orientation: 'auto',
  mono: false,
  lineweights: true,
  longSide: 4000,
  darkBackground: false,
};

/** Rozměry ISO A v mm (na výšku). */
export const PAPER_MM: Record<Exclude<PaperSize, 'layout'>, [number, number]> = {
  A4: [210, 297],
  A3: [297, 420],
  A2: [420, 594],
  A1: [594, 841],
  A0: [841, 1189],
};

/** Okraj stránky PDF při umístění na formát A (mm). */
export const PAGE_MARGIN_MM = 10;
/** Délka delší strany „virtuálního papíru“ modelu pro přepočet tloušťky čar v rastru (A3). */
export const MODEL_PAPER_MM = 420;

/** Velikosti rastru (delší strana, px). GIF má kvůli paletě a paměti nižší strop. */
export const RASTER_SIZES = [1920, 4000, 8000] as const;
export const GIF_MAX = 4000;
/** Maximální rozměr obrázku (limity canvasu v prohlížečích). */
export const RASTER_MAX = 8192;

export function boundsSize(b: Bounds): [number, number] {
  return [Math.max(b.maxX - b.minX, 1e-9), Math.max(b.maxY - b.minY, 1e-9)];
}

/** Rozšíří rozsah o relativní okraj (rastr celého modelu, aby čáry nebyly na hraně). */
export function padBounds(b: Bounds, rel: number): Bounds {
  const [w, h] = boundsSize(b);
  const m = Math.max(w, h) * rel;
  return { minX: b.minX - m, minY: b.minY - m, maxX: b.maxX + m, maxY: b.maxY + m };
}

export interface RasterFrame {
  width: number;
  height: number;
  /** Pixely na jednotku výkresu. */
  scale: number;
  /** Pixely na mm (tloušťky čar). */
  pxPerMm: number;
}

/**
 * Velikost rastru: delší strana = longSide (omezeno), poměr stran podle rozsahu.
 * paperMm: skutečná delší strana listu v mm (rozvržení), jinak se bere A3.
 */
export function rasterFrame(range: Bounds, longSide: number, paperLongMm?: number): RasterFrame {
  const [w, h] = boundsSize(range);
  const ls = Math.max(16, Math.min(RASTER_MAX, Math.round(longSide)));
  const scale = ls / Math.max(w, h);
  const width = Math.max(1, Math.round(w * scale));
  const height = Math.max(1, Math.round(h * scale));
  const pxPerMm = ls / (paperLongMm && paperLongMm > 0 ? paperLongMm : MODEL_PAPER_MM);
  return { width, height, scale, pxPerMm };
}

export interface PdfPage {
  /** Rozměr stránky v mm. */
  width: number;
  height: number;
  /** mm na jednotku výkresu. */
  k: number;
  /** Poloha rohu rozsahu (minX, minY) na stránce v mm. */
  offX: number;
  offY: number;
}

/**
 * Umístění rozsahu na stránku.
 * - paper 'layout' (jen rozvržení, jednotky = mm): stránka = rozsah, měřítko 1:1.
 * - formát A: orientace podle poměru stran (auto), rozsah vycentrovaný s okrajem.
 */
export function pdfPage(range: Bounds, paper: PaperSize, orientation: Orientation): PdfPage {
  const [w, h] = boundsSize(range);
  if (paper === 'layout') return { width: w, height: h, k: 1, offX: 0, offY: 0 };
  const [pw0, ph0] = PAPER_MM[paper];
  const landscape = orientation === 'landscape' || (orientation === 'auto' && w > h);
  const pw = landscape ? ph0 : pw0;
  const ph = landscape ? pw0 : ph0;
  const aw = pw - 2 * PAGE_MARGIN_MM;
  const ah = ph - 2 * PAGE_MARGIN_MM;
  const k = Math.min(aw / w, ah / h);
  return { width: pw, height: ph, k, offX: (pw - w * k) / 2, offY: (ph - h * k) / 2 };
}

/** Rozlišení tiskového obrázku: 1 px tenké čáry ≈ 0,13 mm (dobře viditelná), text ostrý. */
export const PRINT_DPI = 200;

export interface PrintImageLayout {
  /** Rozměr obrázku na papíře (mm) a jeho levý horní roh (mm od levého horního rohu stránky). */
  widthMm: number;
  heightMm: number;
  leftMm: number;
  topMm: number;
  /** Rozměr obrázku v px a hustota (tloušťky čar). */
  width: number;
  height: number;
  pxPerMm: number;
}

/** Umístění tiskového obrázku na stránku (rozložení jako PDF, osa y shora). */
export function printImageLayout(range: Bounds, page: PdfPage, dpi = PRINT_DPI): PrintImageLayout {
  const [w, h] = boundsSize(range);
  const widthMm = w * page.k;
  const heightMm = h * page.k;
  // Velké formáty (A1, A0) – omezit velikost obrázku, rozlišení se úměrně sníží
  const pxPerMm = Math.min(dpi / 25.4, RASTER_MAX / Math.max(widthMm, heightMm));
  return {
    widthMm,
    heightMm,
    leftMm: page.offX,
    topMm: page.height - page.offY - heightMm,
    width: Math.max(1, Math.round(widthMm * pxPerMm)),
    height: Math.max(1, Math.round(heightMm * pxPerMm)),
    pxPerMm,
  };
}

/** Formát papíru pro systémový tisk (Android PrintManager) – A4…A0, rozvržení = nejbližší větší A. */
export function printMedia(page: PdfPage): { paper: Exclude<PaperSize, 'layout'>; landscape: boolean } {
  const landscape = page.width > page.height;
  const short = Math.min(page.width, page.height);
  const long = Math.max(page.width, page.height);
  const order: Exclude<PaperSize, 'layout'>[] = ['A4', 'A3', 'A2', 'A1', 'A0'];
  const paper = order.find((p) => PAPER_MM[p][0] >= short - 1 && PAPER_MM[p][1] >= long - 1) ?? 'A0';
  return { paper, landscape };
}

const EXT: Record<ExportFormat, string> = { pdf: 'pdf', png: 'png', jpg: 'jpg', gif: 'gif' };
export const MIME: Record<ExportFormat, string> = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  gif: 'image/gif',
};

/** Název souboru: výkres bez přípony + rozvržení (není-li to model) + přípona. */
export function exportFileName(drawing: string, layout: string | null, format: ExportFormat): string {
  const base = drawing.replace(/\.(dwg|dxf)$/i, '') || 'vykres';
  const part = layout ? ` - ${layout}` : '';
  const clean = `${base}${part}`.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_').trim();
  return `${clean}.${EXT[format]}`;
}
