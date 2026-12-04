// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 CAD prohlížeč contributors

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { encodeGif } from '../src/core/export/gif';
import {
  exportFileName,
  padBounds,
  pdfPage,
  printImageLayout,
  printMedia,
  rasterFrame,
} from '../src/core/export/options';
import { type PdfInput, buildPdf, num, pdfString, viewportTransform } from '../src/core/export/pdf';
import { parseDxf } from '../src/core/dxf/parser';
import { buildScene } from '../src/core/scene/builder';
import type { BatchData, LayoutScene } from '../src/core/scene/types';
import { StrokeFont } from '../src/core/text/strokeFont';

const root = join(import.meta.dirname, '..');
const font = new StrokeFont(readFileSync(join(root, 'public', 'fonts', 'unicode.lff'), 'utf8'));

function batch(layers: string[], lines: number[], color = [255, 0, 0, 255], extra: Partial<BatchData> = {}): BatchData {
  const n = lines.length / 2;
  const lineColors = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) lineColors.set(color, i * 4);
  return {
    key: layers.join('|'),
    layers,
    lines: new Float32Array(lines),
    lineColors,
    wide: new Float32Array(),
    wideColors: new Uint8Array(),
    wideWidths: new Float32Array(),
    fills: new Float32Array(),
    fillColors: new Uint8Array(),
    ...extra,
  };
}

function layout(batches: BatchData[], extra: Partial<LayoutScene> = {}): LayoutScene {
  return {
    name: 'Model',
    isModel: true,
    originX: 0,
    originY: 0,
    bounds: { minX: 0, minY: 0, maxX: 100, maxY: 50 },
    batches,
    viewports: [],
    entityCount: batches.length,
    ...extra,
  };
}

/** Rozbalí PDF: hlavička, xref a obsah stránky (FlateDecode). */
function parsePdf(bytes: Uint8Array): { text: string; content: string; xrefOk: boolean } {
  const text = Buffer.from(bytes).toString('latin1');
  const start = text.indexOf('stream\n') + 7;
  const len = Number(/\/Length (\d+)/.exec(text)![1]);
  const content = inflateSync(Buffer.from(bytes.subarray(start, start + len))).toString('latin1');
  // Každý offset v xref musí ukazovat na „n 0 obj“
  const xrefPos = Number(/startxref\n(\d+)/.exec(text)![1]);
  const rows = text.slice(xrefPos).split('\n').slice(3, 8);
  const xrefOk =
    text.startsWith('xref', xrefPos) && rows.every((r, i) => text.startsWith(`${i + 1} 0 obj`, Number(r.slice(0, 10))));
  return { text, content, xrefOk };
}

const baseInput = (ls: LayoutScene, extra: Partial<PdfInput> = {}): PdfInput => ({
  title: 'Zkouška – výkres',
  page: pdfPage(ls.bounds!, 'A4', 'auto'),
  range: ls.bounds!,
  layout: ls,
  hidden: [],
  mono: false,
  lineweights: true,
  ...extra,
});

describe('volby exportu', () => {
  it('stránka A: orientace podle poměru stran a vycentrování s okrajem', () => {
    const p = pdfPage({ minX: 0, minY: 0, maxX: 200, maxY: 100 }, 'A4', 'auto');
    expect([p.width, p.height]).toEqual([297, 210]);
    expect(p.k).toBeCloseTo(277 / 200);
    expect(p.offX).toBeCloseTo(10);
    expect(p.offY).toBeCloseTo((210 - 100 * p.k) / 2);
    const portrait = pdfPage({ minX: 0, minY: 0, maxX: 200, maxY: 100 }, 'A4', 'portrait');
    expect([portrait.width, portrait.height]).toEqual([210, 297]);
  });

  it('stránka podle rozvržení = list 1:1', () => {
    const p = pdfPage({ minX: -5, minY: -5, maxX: 415, maxY: 292 }, 'layout', 'auto');
    expect(p).toEqual({ width: 420, height: 297, k: 1, offX: 0, offY: 0 });
  });

  it('rozměr rastru a strop velikosti', () => {
    const f = rasterFrame({ minX: 0, minY: 0, maxX: 400, maxY: 100 }, 4000);
    expect([f.width, f.height]).toEqual([4000, 1000]);
    expect(f.scale).toBe(10);
    expect(rasterFrame({ minX: 0, minY: 0, maxX: 1, maxY: 1 }, 50000).width).toBe(8192);
    // List rozvržení 420 mm na 4000 px → ~9,5 px/mm
    expect(rasterFrame({ minX: 0, minY: 0, maxX: 420, maxY: 297 }, 4000, 420).pxPerMm).toBeCloseTo(4000 / 420);
  });

  it('okraj rozsahu a název souboru', () => {
    expect(padBounds({ minX: 0, minY: 0, maxX: 100, maxY: 50 }, 0.02)).toEqual({ minX: -2, minY: -2, maxX: 102, maxY: 52 });
    expect(exportFileName('Půdorys 1.NP.dwg', null, 'pdf')).toBe('Půdorys 1.NP.pdf');
    expect(exportFileName('a.dxf', 'List: A3/1', 'png')).toBe('a - List_ A3_1.png');
  });

  it('tisk: obrázek 200 DPI umístěný na stránce (osa y shora)', () => {
    const range = { minX: 0, minY: 0, maxX: 200, maxY: 100 };
    const page = pdfPage(range, 'A4', 'auto');
    const l = printImageLayout(range, page);
    expect(l.widthMm).toBeCloseTo(277);
    expect(l.leftMm).toBeCloseTo(10);
    expect(l.topMm).toBeCloseTo(page.height - page.offY - l.heightMm);
    expect(l.width).toBe(Math.round((277 * 200) / 25.4));
    // A0 se omezí na 8192 px
    const a0 = printImageLayout(range, pdfPage(range, 'A0', 'auto'));
    expect(a0.width).toBeLessThanOrEqual(8192);
  });

  it('tisk na Androidu: formát a orientace papíru', () => {
    expect(printMedia(pdfPage({ minX: 0, minY: 0, maxX: 2, maxY: 1 }, 'A3', 'auto'))).toEqual({ paper: 'A3', landscape: true });
    // List 420 × 297 mm (rozvržení) → A3 na šířku; nestandardní list → nejbližší větší A
    expect(printMedia(pdfPage({ minX: 0, minY: 0, maxX: 420, maxY: 297 }, 'layout', 'auto'))).toEqual({ paper: 'A3', landscape: true });
    expect(printMedia(pdfPage({ minX: 0, minY: 0, maxX: 300, maxY: 500 }, 'layout', 'auto'))).toEqual({ paper: 'A2', landscape: false });
  });

  it('čísla a texty PDF', () => {
    expect(num(1.23456)).toBe('1.23');
    expect(num(-0.001)).toBe('0');
    expect(num(100)).toBe('100');
    expect(pdfString('Č')).toBe('<FEFF010C>');
  });
});

describe('PDF', () => {
  it('platná struktura (xref) a metadata s diakritikou', async () => {
    const bytes = await buildPdf(baseInput(layout([batch(['0'], [0, 0, 100, 50])])));
    const { text, xrefOk } = parsePdf(bytes);
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true);
    expect(xrefOk).toBe(true);
    expect(text).toContain('/MediaBox [0 0 841.89 595.28]');
    expect(text).toContain(pdfString('Zkouška – výkres'));
  });

  it('navazující úsečky → jedna lomená čára, barva jen jednou', async () => {
    const ls = layout([batch(['0'], [0, 0, 10, 0, 10, 0, 10, 10, 10, 10, 0, 10])]);
    const { content } = parsePdf(await buildPdf(baseInput(ls)));
    expect(content.match(/ m /g)?.length).toBe(1);
    expect(content.match(/ l\n/g)?.length).toBe(3);
    expect(content.match(/ RG\n/g)?.length).toBe(1);
    expect(content).toContain('1 0 0 RG');
  });

  it('skryté hladiny se nevykreslí, černobíle a barva popředí', async () => {
    const ls = layout([batch(['A'], [0, 0, 100, 0]), batch(['B'], [0, 50, 100, 50], [0, 0, 255, 255])]);
    const { content } = parsePdf(await buildPdf(baseInput(ls, { hidden: ['B'] })));
    expect(content.match(/ m /g)?.length).toBe(1);
    expect(content).not.toContain('0 0 1 RG');
    const mono = parsePdf(await buildPdf(baseInput(ls, { mono: true }))).content;
    expect(mono).toContain('0 0 0 RG');
    expect(mono).not.toContain('1 0 0 RG');
    // Alfa 0 = barva popředí (černá na papíře)
    const fg = parsePdf(await buildPdf(baseInput(layout([batch(['0'], [0, 0, 1, 1], [255, 255, 255, 0])])))).content;
    expect(fg).toContain('0 0 0 RG');
  });

  it('silné čáry mají fyzickou tloušťku v mm, bez tlouštěk tenké', async () => {
    const wide = {
      wide: new Float32Array([0, 0, 100, 0]),
      wideColors: new Uint8Array([0, 0, 0, 0]),
      wideWidths: new Float32Array([0.5]),
    };
    const ls = layout([batch(['0'], [], undefined, wide)]);
    expect(parsePdf(await buildPdf(baseInput(ls))).content).toContain(`${num(0.5 * (72 / 25.4))} w`);
    expect(parsePdf(await buildPdf(baseInput(ls, { lineweights: false }))).content).not.toContain(`${num(0.5 * (72 / 25.4))} w`);
  });

  it('aktuální pohled: úsečky mimo rozsah se vynechají a obsah se ořízne', async () => {
    const ls = layout([batch(['0'], [0, 0, 10, 0, 500, 500, 600, 500])]);
    const range = { minX: -5, minY: -5, maxX: 20, maxY: 20 };
    const { content } = parsePdf(await buildPdf(baseInput(ls, { range, page: pdfPage(range, 'A4', 'auto') })));
    expect(content.match(/ m /g)?.length).toBe(1);
    expect(content).toMatch(/re W n/);
  });

  it('výřez rozvržení: transformace modelu na papír (měřítko i otočení)', () => {
    const model = layout([], { originX: 1000, originY: 2000 });
    const vp = { cx: 100, cy: 50, width: 80, height: 40, viewX: 1010, viewY: 2005, viewHeight: 20, twist: 0, frozenLayers: [] };
    const t = viewportTransform(vp, model);
    // Střed pohledu v modelu (lokálně 10, 5) → střed výřezu na papíře; měřítko 2
    expect(t.a * 10 + t.c * 5 + t.e).toBeCloseTo(100);
    expect(t.b * 10 + t.d * 5 + t.f).toBeCloseTo(50);
    expect(t.a).toBeCloseTo(2);
    const r = viewportTransform({ ...vp, twist: Math.PI / 2 }, model);
    // Bod vpravo od středu modelu se při twist 90° zobrazí pod středem výřezu
    expect(r.a * 11 + r.c * 5 + r.e).toBeCloseTo(100);
    expect(r.b * 11 + r.d * 5 + r.f).toBeCloseTo(48);
  });

  it('ukázkový výkres: model i rozvržení s výřezy', async () => {
    const d = parseDxf(new Uint8Array(readFileSync(join(root, 'testdata', 'ukazka-cz-r2000.dxf'))));
    const s = buildScene(d, { font });
    const model = s.layouts[0];
    const mb = model.bounds!;
    const local = { minX: mb.minX - model.originX, minY: mb.minY - model.originY, maxX: mb.maxX - model.originX, maxY: mb.maxY - model.originY };
    const pm = parsePdf(await buildPdf(baseInput(model, { range: local, page: pdfPage(local, 'A3', 'auto') })));
    expect(pm.xrefOk).toBe(true);
    expect(pm.content.length).toBeGreaterThan(2000);

    const paper = s.layouts.find((l) => !l.isModel && l.viewports.length)!;
    expect(paper).toBeDefined();
    const pb = paper.paper!;
    const pl = { minX: pb.minX - paper.originX, minY: pb.minY - paper.originY, maxX: pb.maxX - paper.originX, maxY: pb.maxY - paper.originY };
    let progress = 0;
    const pp = parsePdf(
      await buildPdf(baseInput(paper, { range: pl, page: pdfPage(pl, 'layout', 'auto'), model }), (f) => (progress = f)),
    );
    expect(progress).toBe(1);
    // Každý výřez = vlastní ořez (q … re W n … Q)
    expect(pp.content.match(/re W n/g)!.length).toBe(1 + paper.viewports.length);
  });
});

describe('GIF', () => {
  it('kóduje obrázek s paletou', () => {
    const w = 8;
    const h = 4;
    const rgba = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) rgba.set(i % 2 ? [255, 0, 0, 255] : [255, 255, 255, 255], i * 4);
    const gif = encodeGif(rgba, w, h);
    expect(Buffer.from(gif.subarray(0, 6)).toString('ascii')).toBe('GIF89a');
    expect(gif[6] | (gif[7] << 8)).toBe(w);
    expect(gif[8] | (gif[9] << 8)).toBe(h);
    expect(gif[gif.length - 1]).toBe(0x3b);
  });
});
