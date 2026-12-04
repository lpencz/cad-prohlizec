// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 CAD prohlížeč contributors
//
// Tisk výkresu. Navazuje na export (etapa f):
//  - Windows (WebView2) a web: obrázek v rozlišení ~200 DPI na stránce přesné velikosti
//    (@page) a systémový dialog tisku (window.print). Tiskne se jen tiskový obrázek,
//    zbytek aplikace je při tisku skrytý.
//  - Android: WebView tisk nepodporuje – vytvoří se vektorové PDF a předá systémovému
//    tisku (PrintManager v pluginu cadhost).

import { type ExportOptions, exportFileName, pdfPage, printImageLayout, printMedia } from './core/export/options';
import { type ExportStage, exportContext, exportDrawing } from './exportRunner';
import { platform } from './platform';
import type { Viewer } from './render/Viewer';
import { LIGHT_THEME } from './ui/themes';

const ROOT_ID = 'print-root';

/** Odstraní tiskovou stránku z předchozího tisku. */
function cleanup(): void {
  const old = document.getElementById(ROOT_ID);
  if (old) {
    const img = old.querySelector('img');
    if (img?.src.startsWith('blob:')) URL.revokeObjectURL(img.src);
    old.remove();
  }
  document.getElementById(`${ROOT_ID}-style`)?.remove();
}

export async function printDrawing(
  viewer: Viewer,
  drawingName: string,
  opts: ExportOptions,
  onProgress: (stage: ExportStage, fraction: number) => void,
): Promise<void> {
  const { ls, isPaper, range, paper } = exportContext(viewer, opts);
  const page = pdfPage(range, paper, opts.orientation);

  if (platform.printPdf) {
    const pdf = await exportDrawing(viewer, drawingName, { ...opts, format: 'pdf' }, onProgress);
    await platform.printPdf(pdf.name, pdf.bytes, printMedia(page));
    return;
  }

  const lay = printImageLayout(range, page);
  const canvas = await viewer.renderImage({
    range,
    width: lay.width,
    height: lay.height,
    pxPerMm: lay.pxPerMm,
    theme: LIGHT_THEME,
    mono: opts.mono,
    lineweights: opts.lineweights,
    onProgress: (f) => onProgress('render', f),
  });
  onProgress('encode', 0);
  const blob = await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('toBlob'))), 'image/png'));
  canvas.width = 0;
  canvas.height = 0;

  cleanup();
  const style = document.createElement('style');
  style.id = `${ROOT_ID}-style`;
  // Výška stránky o kousek menší – zaokrouhlení nesmí vytvořit druhou prázdnou stránku
  style.textContent = `
    #${ROOT_ID} { display: none; }
    @page { size: ${page.width}mm ${page.height}mm; margin: 0; }
    @media print {
      html, body { height: auto !important; overflow: visible !important; background: #fff !important; margin: 0 !important; }
      body > *:not(#${ROOT_ID}) { display: none !important; }
      #${ROOT_ID} { display: block !important; position: relative; width: ${page.width}mm; height: ${page.height - 0.6}mm; overflow: hidden; }
      #${ROOT_ID} img { position: absolute; left: ${lay.leftMm}mm; top: ${lay.topMm}mm; width: ${lay.widthMm}mm; height: ${lay.heightMm}mm; }
    }`;
  const root = document.createElement('div');
  root.id = ROOT_ID;
  const img = new Image();
  img.alt = exportFileName(drawingName, isPaper ? ls.name : null, 'png');
  img.src = URL.createObjectURL(blob);
  root.appendChild(img);
  document.head.appendChild(style);
  document.body.appendChild(root);
  await img.decode();
  // Úklid po zavření dialogu tisku (u některých prohlížečů print() neblokuje)
  window.addEventListener('afterprint', () => setTimeout(cleanup, 500), { once: true });
  window.print();
}
