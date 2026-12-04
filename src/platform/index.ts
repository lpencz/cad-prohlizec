// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 CAD prohlížeč contributors
//
// Platformní vrstva: jednotné rozhraní pro otevírání souborů, drag & drop
// a další nativní funkce. Implementace: Tauri (Windows/Android) a web.

import { tauriPlatform } from './tauri';
import { webPlatform } from './web';

export interface OpenedFile {
  name: string;
  /** Cesta nebo URI (pokud je známá) – pro nedávné soubory. */
  path?: string;
  bytes: ArrayBuffer;
}

export type DragState = 'enter' | 'leave' | 'drop';

export interface Platform {
  readonly kind: 'tauri-desktop' | 'tauri-android' | 'web';
  /** Systémový dialog pro výběr souboru. null = zrušeno. */
  openFileDialog(): Promise<OpenedFile | null>;
  /** Načte soubor podle cesty/URI. */
  readFile(path: string): Promise<OpenedFile>;
  /**
   * Registrace drag & drop souborů. Handler dostává stav (pro zvýraznění)
   * a při 'drop' i soubory.
   */
  onFileDrop(handler: (state: DragState, files?: Promise<OpenedFile[]>) => void): () => void;
  /** Soubory předané při spuštění (asociace přípon / „Otevřít v…“). */
  startupFiles(): Promise<string[]>;
  /**
   * Za běhu přišly další soubory k otevření (dvojklik v průzkumníku při běžící
   * aplikaci, „Otevřít v…“ na Androidu). Handler si je vyzvedne přes startupFiles().
   */
  onOpenRequest(handler: () => void): () => void;
  /** Soubor byl odebrán ze seznamu nedávných (Android: uvolnit trvalé oprávnění). */
  forget(path: string): Promise<void>;
  /**
   * Uloží exportovaný soubor (dialog „Uložit jako“; na webu stažení).
   * nearPath: cesta otevřeného výkresu – výchozí složka dialogu.
   * Vrací název/cestu uloženého souboru, null = zrušeno.
   */
  saveFile(name: string, mime: string, bytes: Uint8Array, nearPath?: string): Promise<string | null>;
  /**
   * Systémový tisk PDF (jen Android – WebView neumí window.print).
   * Ostatní platformy tisknou obrázek přes window.print.
   */
  printPdf?: (name: string, bytes: Uint8Array, media: { paper: string; landscape: boolean }) => Promise<void>;
  setFullscreen(on: boolean): Promise<void>;
  isFullscreen(): Promise<boolean>;
}

export const isTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

export const platform: Platform = isTauri ? tauriPlatform() : webPlatform();

export const isMobile =
  typeof navigator !== 'undefined' && (/Android|iPhone|iPad/i.test(navigator.userAgent) || platform.kind === 'tauri-android');
