// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 CAD prohlížeč contributors
//
// Worker pro export: sestavení PDF a kódování GIF mimo vlákno rozhraní.

import { encodeGif } from '../core/export/gif';
import { type PdfInput, buildPdf } from '../core/export/pdf';

export type ExportRequest =
  | { type: 'pdf'; input: PdfInput }
  | { type: 'gif'; width: number; height: number; rgba: Uint8ClampedArray };

export type ExportResponse =
  | { type: 'progress'; fraction: number }
  | { type: 'result'; bytes: Uint8Array }
  | { type: 'error'; detail: string };

const post = (msg: ExportResponse, transfer: Transferable[] = []) => self.postMessage(msg, { transfer });

self.onmessage = async (ev: MessageEvent<ExportRequest>) => {
  const req = ev.data;
  try {
    let bytes: Uint8Array;
    if (req.type === 'pdf') {
      let last = 0;
      bytes = await buildPdf(req.input, (f) => {
        // Hlášení průběhu nejvýše po 2 %
        if (f - last >= 0.02 || f === 1) {
          last = f;
          post({ type: 'progress', fraction: f });
        }
      });
    } else {
      bytes = encodeGif(req.rgba, req.width, req.height);
    }
    post({ type: 'result', bytes }, [bytes.buffer as ArrayBuffer]);
  } catch (e) {
    post({ type: 'error', detail: e instanceof Error ? e.message : String(e) });
  }
};
