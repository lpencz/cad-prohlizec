// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 CAD prohlížeč contributors
//
// Klient exportního workeru. Každý export má vlastní worker – po dokončení se
// ukončí a uvolní paměť (kopie geometrie u velkých výkresů).

import type { ExportRequest, ExportResponse } from './export.worker';

export function runExport(req: ExportRequest, onProgress?: (f: number) => void, transfer: Transferable[] = []): Promise<Uint8Array> {
  const w = new Worker(new URL('./export.worker.ts', import.meta.url), { type: 'module' });
  return new Promise<Uint8Array>((resolve, reject) => {
    w.onmessage = (ev: MessageEvent<ExportResponse>) => {
      const msg = ev.data;
      if (msg.type === 'progress') onProgress?.(msg.fraction);
      else {
        w.terminate();
        if (msg.type === 'result') resolve(msg.bytes);
        else reject(new Error(msg.detail));
      }
    };
    w.onerror = (ev) => {
      w.terminate();
      reject(new Error(ev.message || 'export worker'));
    };
    w.postMessage(req, transfer);
  });
}
