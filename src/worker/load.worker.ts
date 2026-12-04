// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 CAD prohlížeč contributors
//
// Web Worker: načtení, parsování a stavba scény mimo UI vlákno.

import { LoadError } from '../core/errors';
import { loadDrawing } from '../core/loader';
import { buildScene } from '../core/scene/builder';
import type { SceneData } from '../core/scene/types';
import { StrokeFont } from '../core/text/strokeFont';
import { convertDwg } from './dwg';
import type { WorkerRequest, WorkerResponse } from './protocol';

let fontPromise: Promise<StrokeFont | null> | null = null;

function loadFont(url: string): Promise<StrokeFont | null> {
  fontPromise ??= fetch(url)
    .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
    .then((t) => new StrokeFont(t))
    .catch(() => null);
  return fontPromise;
}

function post(msg: WorkerResponse, transfer: Transferable[] = []): void {
  (self as unknown as Worker).postMessage(msg, transfer);
}

function transferables(scene: SceneData): Transferable[] {
  const t: Transferable[] = [];
  for (const l of scene.layouts)
    for (const b of l.batches)
      t.push(
        b.lines.buffer,
        b.lineColors.buffer,
        b.wide.buffer,
        b.wideColors.buffer,
        b.wideWidths.buffer,
        b.fills.buffer,
        b.fillColors.buffer,
      );
  return t;
}

self.onmessage = async (ev: MessageEvent<WorkerRequest>) => {
  const req = ev.data;
  if (req.type !== 'load') return;
  const id = req.id;
  try {
    const font = await loadFont(req.fontUrl);
    post({ type: 'progress', id, stage: 'parse', fraction: 0 });
    const t0 = performance.now();
    const drawing = await loadDrawing(
      new Uint8Array(req.bytes),
      req.fileName,
      (f, stage) => post({ type: 'progress', id, stage: stage ?? 'parse', fraction: f }),
      convertDwg,
    );
    const parseMs = performance.now() - t0;
    post({ type: 'progress', id, stage: 'build', fraction: 0 });
    const scene = buildScene(drawing, { font }, parseMs);
    if (!font) scene.warnings.push('Nepodařilo se načíst font – texty nebudou vykresleny.');
    post({ type: 'result', id, scene }, transferables(scene));
  } catch (e) {
    if (e instanceof LoadError) post({ type: 'error', id, code: e.code, detail: e.detail });
    else post({ type: 'error', id, code: 'internal', detail: (e as Error)?.message ?? String(e) });
  }
};
