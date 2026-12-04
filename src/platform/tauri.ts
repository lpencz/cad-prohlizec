// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 CAD prohlížeč contributors
//
// Implementace platformy pro Tauri 2 (Windows, Android).
// Windows: dialog + fs (cesty). Android: vlastní plugin cadhost – výběr přes
// SAF s trvalým oprávněním, content:// URI se kopíruje do mezipaměti a čte
// binárně přes fs (rychlé i pro desítky MB).

import { addPluginListener, invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { open, save } from '@tauri-apps/plugin-dialog';
import { readFile, writeFile } from '@tauri-apps/plugin-fs';
import type { DragState, OpenedFile, Platform } from './index';

function baseName(p: string): string {
  const clean = decodeURIComponent(p.split('?')[0]);
  return clean.split(/[\\/]/).pop() || clean;
}

function toBuffer(data: Uint8Array): ArrayBuffer {
  return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
}

async function readPath(path: string): Promise<OpenedFile> {
  return { name: baseName(path), path, bytes: toBuffer(await readFile(path)) };
}

/** Android: content:// → kopie v mezipaměti → bajty. path zůstává URI (pro nedávné). */
async function readUri(uri: string): Promise<OpenedFile> {
  const copy = await invoke<{ path: string; name: string; size: number }>('plugin:cadhost|copy_to_cache', { uri });
  return { name: copy.name, path: uri, bytes: toBuffer(await readFile(copy.path)) };
}

export function tauriPlatform(): Platform {
  const android = /Android/i.test(navigator.userAgent);
  // Android: content:// (SAF, „Otevřít v…“) i file:// (starší správci souborů) jdou přes plugin cadhost
  const read = (p: string) => (android && /^(content|file):\/\//i.test(p) ? readUri(p) : readPath(p));
  const printPdf = async (name: string, bytes: Uint8Array, media: { paper: string; landscape: boolean }) => {
    const tmp = await invoke<{ path: string }>('plugin:cadhost|prepare_export', { name });
    await writeFile(tmp.path, bytes);
    await invoke('plugin:cadhost|print_pdf', { path: tmp.path, name, paper: media.paper, landscape: media.landscape });
  };
  return {
    kind: android ? 'tauri-android' : 'tauri-desktop',
    printPdf: android ? printPdf : undefined,
    async openFileDialog() {
      if (android) {
        const picked = await invoke<{ uri: string | null }>('plugin:cadhost|open_document');
        return picked.uri ? readUri(picked.uri) : null;
      }
      const selected = await open({
        multiple: false,
        directory: false,
        filters: [{ name: 'Výkresy CAD', extensions: ['dwg', 'dxf', 'DWG', 'DXF'] }],
      });
      if (!selected || Array.isArray(selected)) return null;
      return readPath(selected);
    },
    readFile: read,
    onFileDrop(handler: (state: DragState, files?: Promise<OpenedFile[]>) => void) {
      let unlisten: (() => void) | null = null;
      let disposed = false;
      getCurrentWebview()
        .onDragDropEvent((ev) => {
          const p = ev.payload;
          if (p.type === 'enter') handler('enter');
          else if (p.type === 'leave') handler('leave');
          else if (p.type === 'drop') handler('drop', Promise.all(p.paths.map(read)));
        })
        .then((u) => {
          if (disposed) u();
          else unlisten = u;
        });
      return () => {
        disposed = true;
        unlisten?.();
      };
    },
    async startupFiles() {
      const files: string[] = [];
      try {
        files.push(...(await invoke<string[]>('startup_files')));
      } catch {
        /* ignorovat */
      }
      if (android) {
        try {
          files.push(...(await invoke<{ uris: string[] }>('plugin:cadhost|take_pending_uris')).uris);
        } catch {
          /* ignorovat */
        }
      }
      return files;
    },
    onOpenRequest(handler: () => void) {
      const disposers: (() => void)[] = [];
      let disposed = false;
      const keep = (u: () => void) => {
        if (disposed) u();
        else disposers.push(u);
      };
      listen('files-opened', () => handler()).then(keep);
      if (android) {
        addPluginListener('cadhost', 'opened', () => handler())
          .then((l) => keep(() => void l.unregister()))
          .catch(() => {});
      }
      return () => {
        disposed = true;
        for (const d of disposers) d();
      };
    },
    async forget(path: string) {
      if (android && /^content:\/\//i.test(path)) {
        await invoke('plugin:cadhost|release_uri', { uri: path }).catch(() => {});
      }
    },
    async saveFile(name: string, mime: string, bytes: Uint8Array, nearPath?: string) {
      if (android) {
        // Bajty do mezipaměti (fs), plugin je pak zkopíruje do dokumentu vybraného přes SAF
        const tmp = await invoke<{ path: string }>('plugin:cadhost|prepare_export', { name });
        await writeFile(tmp.path, bytes);
        const res = await invoke<{ uri: string | null; name?: string }>('plugin:cadhost|save_document', {
          path: tmp.path,
          name,
          mime,
        });
        return res.uri ? (res.name ?? name) : null;
      }
      const ext = name.split('.').pop() ?? '';
      // Výchozí složka = složka výkresu (jen skutečná cesta, ne URL)
      const dir = nearPath && /^([a-z]:[\\/]|\\\\|\/)/i.test(nearPath) ? nearPath.replace(/[\\/][^\\/]*$/, '') : '';
      const target = await save({
        defaultPath: dir ? `${dir}\\${name}` : name,
        filters: [{ name: ext.toUpperCase(), extensions: [ext] }],
      });
      if (!target) return null;
      await writeFile(target, bytes);
      return target;
    },
    async setFullscreen(on: boolean) {
      // Android: okno je vždy přes celý displej, skrýt se musí systémové pruhy
      if (android) await invoke('plugin:cadhost|set_immersive', { on });
      else await getCurrentWindow().setFullscreen(on);
    },
    async isFullscreen() {
      return getCurrentWindow().isFullscreen();
    },
  };
}
