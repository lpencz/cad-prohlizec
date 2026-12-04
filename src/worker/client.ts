// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 CAD prohlížeč contributors
//
// Klient pro načítací worker – vrací Promise se scénou.

import { LoadError } from '../core/errors';
import type { SceneData } from '../core/scene/types';
import type { LoadStage, WorkerRequest, WorkerResponse } from './protocol';

let worker: Worker | null = null;
let nextId = 1;

function getWorker(): Worker {
  worker ??= new Worker(new URL('./load.worker.ts', import.meta.url), { type: 'module' });
  return worker;
}

export function loadInWorker(
  bytes: ArrayBuffer,
  fileName: string,
  onProgress: (stage: LoadStage, fraction: number) => void,
): Promise<SceneData> {
  const w = getWorker();
  const id = nextId++;
  return new Promise((resolve, reject) => {
    const handler = (ev: MessageEvent<WorkerResponse>) => {
      const msg = ev.data;
      if (msg.id !== id) return;
      if (msg.type === 'progress') onProgress(msg.stage, msg.fraction);
      else {
        w.removeEventListener('message', handler);
        w.removeEventListener('error', errHandler);
        if (msg.type === 'result') resolve(msg.scene);
        else reject(new LoadError(msg.code, msg.detail));
      }
    };
    const errHandler = (ev: ErrorEvent) => {
      w.removeEventListener('message', handler);
      w.removeEventListener('error', errHandler);
      // Worker spadl (např. nedostatek paměti) – vytvoříme nový pro další pokus
      worker?.terminate();
      worker = null;
      reject(new LoadError('internal', ev.message));
    };
    w.addEventListener('message', handler);
    w.addEventListener('error', errHandler);
    const req: WorkerRequest = {
      type: 'load',
      id,
      bytes,
      fileName,
      fontUrl: new URL(`${import.meta.env.BASE_URL}fonts/unicode.lff`, location.href).href,
    };
    w.postMessage(req, [bytes]);
  });
}
