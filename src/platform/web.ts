// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 CAD prohlížeč contributors
//
// Webová implementace platformy (prohlížeč / vývoj).

import type { DragState, OpenedFile, Platform } from './index';

export const ACCEPT = '.dwg,.dxf,application/acad,image/vnd.dwg,image/vnd.dxf,application/dxf';

function pickFile(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = ACCEPT;
    input.style.display = 'none';
    let done = false;
    input.addEventListener('change', () => {
      done = true;
      resolve(input.files?.[0] ?? null);
      input.remove();
    });
    // Zrušení dialogu (podporované prohlížeče)
    input.addEventListener('cancel', () => {
      if (!done) resolve(null);
      input.remove();
    });
    document.body.appendChild(input);
    input.click();
  });
}

export async function fileToOpened(f: File): Promise<OpenedFile> {
  return { name: f.name, bytes: await f.arrayBuffer() };
}

export function webPlatform(): Platform {
  return {
    kind: 'web',
    async openFileDialog() {
      const f = await pickFile();
      return f ? fileToOpened(f) : null;
    },
    async readFile(path: string) {
      const r = await fetch(path);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return { name: decodeURIComponent(path.split('/').pop() ?? path), path, bytes: await r.arrayBuffer() };
    },
    onFileDrop(handler: (state: DragState, files?: Promise<OpenedFile[]>) => void) {
      let depth = 0;
      const hasFiles = (e: DragEvent) => !!e.dataTransfer && [...e.dataTransfer.types].includes('Files');
      const enter = (e: DragEvent) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        if (depth++ === 0) handler('enter');
      };
      const over = (e: DragEvent) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
      };
      const leave = (e: DragEvent) => {
        if (!hasFiles(e)) return;
        if (--depth <= 0) {
          depth = 0;
          handler('leave');
        }
      };
      const drop = (e: DragEvent) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        depth = 0;
        const files = [...(e.dataTransfer?.files ?? [])];
        handler('drop', Promise.all(files.map(fileToOpened)));
      };
      window.addEventListener('dragenter', enter);
      window.addEventListener('dragover', over);
      window.addEventListener('dragleave', leave);
      window.addEventListener('drop', drop);
      return () => {
        window.removeEventListener('dragenter', enter);
        window.removeEventListener('dragover', over);
        window.removeEventListener('dragleave', leave);
        window.removeEventListener('drop', drop);
      };
    },
    async startupFiles() {
      const p = new URLSearchParams(location.search).get('file');
      return p ? [p] : [];
    },
    onOpenRequest() {
      return () => {};
    },
    async forget() {},
    async saveFile(name: string, mime: string, bytes: Uint8Array) {
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime }));
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      return name;
    },
    async setFullscreen(on: boolean) {
      try {
        if (on && !document.fullscreenElement) await document.documentElement.requestFullscreen();
        else if (!on && document.fullscreenElement) await document.exitFullscreen();
      } catch {
        /* nepodporováno */
      }
    },
    async isFullscreen() {
      return !!document.fullscreenElement;
    },
  };
}
