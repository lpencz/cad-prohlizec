// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 CAD prohlížeč contributors
//
// Výstup stavby scény (z workeru do UI). Pole jsou typovaná, aby šla
// předat bez kopírování (transferable).

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/**
 * Dávka geometrie, jejíž viditelnost závisí na sadě hladin
 * (hladina entity + hladiny všech nadřazených vložení bloků).
 */
export interface BatchData {
  key: string;
  layers: string[];
  /** Tenké čáry: dvojice bodů pro GL_LINES, [x,y] relativně k počátku rozvržení. */
  lines: Float32Array;
  /** RGBA na vrchol; A = 0 znamená „barva popředí“ (ACI 7). */
  lineColors: Uint8Array;
  /** Silné čáry: na úsečku [ax, ay, bx, by]. */
  wide: Float32Array;
  /** RGBA na úsečku. */
  wideColors: Uint8Array;
  /** Tloušťka v mm na úsečku. */
  wideWidths: Float32Array;
  /** Výplně: trojúhelníky [x,y]. */
  fills: Float32Array;
  /** RGBA na vrchol. */
  fillColors: Uint8Array;
}

export interface ViewportData {
  /** Střed a rozměr výřezu v souřadnicích papíru (relativně k počátku rozvržení). */
  cx: number;
  cy: number;
  width: number;
  height: number;
  /** Střed pohledu v modelu (absolutní WCS). */
  viewX: number;
  viewY: number;
  viewHeight: number;
  /** Radiány. */
  twist: number;
  frozenLayers: string[];
}

export type TextKind = 'TEXT' | 'MTEXT' | 'ATTRIB' | 'DIM' | 'MLEADER' | 'BLOCK';

export interface TextIndexEntry {
  /** Prostý text (bez formátování). */
  text: string;
  kind: TextKind;
  /** Hladina entity (efektivní). */
  layer: string;
  /** Všechny hladiny, které musí být viditelné. */
  layers: string[];
  layoutIndex: number;
  /** Čtyřúhelník textu v absolutních souřadnicích [x0,y0,…,x3,y3]. */
  quad: number[];
  /** Názvy bloků, ve kterých je text vnořen (od nejvyššího). */
  blocks: string[];
  /** Tag atributu. */
  tag?: string;
}

export interface LayoutScene {
  name: string;
  isModel: boolean;
  /** Počátek – odečítá se od všech souřadnic kvůli přesnosti float32. */
  originX: number;
  originY: number;
  /** Rozsah geometrie v absolutních souřadnicích (null = prázdné). */
  bounds: Bounds | null;
  /** List papíru (jen rozvržení). */
  paper?: Bounds;
  batches: BatchData[];
  viewports: ViewportData[];
  entityCount: number;
}

export interface LayerInfo {
  name: string;
  /** 0xRRGGBB, -1 = barva popředí (bílá/černá). */
  color: number;
  aci: number;
  off: boolean;
  frozen: boolean;
  locked: boolean;
  linetype: string;
  lineweight: number;
  /** Počet entit na hladině (včetně vnořených). */
  entityCount: number;
}

export interface SceneData {
  format: 'DXF' | 'DWG';
  version: string;
  layouts: LayoutScene[];
  layers: LayerInfo[];
  texts: TextIndexEntry[];
  warnings: string[];
  unsupported: Record<string, number>;
  insUnits: number;
  stats: { entities: number; segments: number; triangles: number; buildMs: number; parseMs: number };
}
