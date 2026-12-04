// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 CAD prohlížeč contributors
//
// Průběh exportu: rozsah → PDF (worker) nebo rastr (dlaždice WebGL) → bajty souboru.
// Exportuje se aktuální rozvržení s hladinami viditelnými na obrazovce.

import {
  type ExportOptions,
  GIF_MAX,
  MIME,
  exportFileName,
  padBounds,
  pdfPage,
  rasterFrame,
} from './core/export/options';
import type { PdfInput } from './core/export/pdf';
import type { SceneData } from './core/scene/types';
import type { Viewer } from './render/Viewer';
import { DARK_THEME, LIGHT_THEME } from './ui/themes';
import { runExport } from './worker/exportClient';

export interface ExportResult {
  name: string;
  mime: string;
  bytes: Uint8Array;
}

/** Fáze pro zobrazení průběhu. */
export type ExportStage = 'render' | 'encode';

export class ExportError extends Error {
  constructor(public code: 'empty' | 'failed', detail?: string) {
    super(detail ?? code);
  }
}

function canvasBlob(canvas: HTMLCanvasElement, mime: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new ExportError('failed', 'toBlob'))), mime, quality),
  );
}

/** Společný základ exportu a tisku: aktuální rozvržení a rozsah. */
export function exportContext(viewer: Viewer, opts: ExportOptions) {
  // Surová scéna z Vieweru (ne reaktivní proxy) – jde předat workeru
  const scene: SceneData | null = viewer.scene;
  if (!scene) throw new ExportError('empty');
  const li = viewer.currentLayout;
  const ls = scene.layouts[li];
  const isPaper = !ls.isModel;
  const full = viewer.localBounds(li);
  const range = opts.range === 'view' ? viewer.visibleBounds() : full;
  if (!range || !full || (!ls.batches.length && !ls.viewports.length)) throw new ExportError('empty');
  // Model nemá „velikost listu“ – použije se A3
  const paper = !isPaper && opts.paper === 'layout' ? 'A3' : opts.paper;
  return { scene, ls, isPaper, range, paper } as const;
}

export async function exportDrawing(
  viewer: Viewer,
  drawingName: string,
  opts: ExportOptions,
  onProgress: (stage: ExportStage, fraction: number) => void,
): Promise<ExportResult> {
  const { scene, ls, isPaper, range, paper } = exportContext(viewer, opts);
  const name = exportFileName(drawingName, isPaper ? ls.name : null, opts.format);
  const mime = MIME[opts.format];

  if (opts.format === 'pdf') {
    const input: PdfInput = {
      title: name.replace(/\.pdf$/i, ''),
      page: pdfPage(range, paper, opts.orientation),
      range,
      layout: ls,
      model: isPaper && ls.viewports.length ? scene.layouts[0] : undefined,
      hidden: viewer.hiddenLayers,
      mono: opts.mono,
      lineweights: opts.lineweights,
      foreground: [0, 0, 0],
    };
    const bytes = await runExport({ type: 'pdf', input }, (f) => onProgress('render', f));
    return { name, mime, bytes };
  }

  // Rastr: u celého modelu malý okraj, list rozvržení přesně
  const r = opts.range === 'extents' && !isPaper ? padBounds(range, 0.02) : range;
  const longSide = opts.format === 'gif' ? Math.min(opts.longSide, GIF_MAX) : opts.longSide;
  // Rozvržení je v mm → tloušťky čar odpovídají skutečnému listu
  const paperLong = isPaper ? Math.max(r.maxX - r.minX, r.maxY - r.minY) : undefined;
  const frame = rasterFrame(r, longSide, paperLong);
  const theme = opts.darkBackground ? DARK_THEME : LIGHT_THEME;
  const canvas = await viewer.renderImage({
    range: r,
    width: frame.width,
    height: frame.height,
    pxPerMm: frame.pxPerMm,
    theme,
    mono: opts.mono,
    lineweights: opts.lineweights,
    onProgress: (f) => onProgress('render', f),
  });
  onProgress('encode', 0);
  try {
    if (opts.format === 'gif') {
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new ExportError('failed', 'canvas 2d');
      const img = ctx.getImageData(0, 0, frame.width, frame.height);
      const rgba = img.data;
      const bytes = await runExport({ type: 'gif', width: frame.width, height: frame.height, rgba }, undefined, [
        rgba.buffer as ArrayBuffer,
      ]);
      return { name, mime, bytes };
    }
    const blob = await canvasBlob(canvas, mime, opts.format === 'jpg' ? 0.92 : undefined);
    return { name, mime, bytes: new Uint8Array(await blob.arrayBuffer()) };
  } finally {
    // Uvolnit paměť velkého canvasu
    canvas.width = 0;
    canvas.height = 0;
  }
}
