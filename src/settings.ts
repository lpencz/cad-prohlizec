// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 CAD prohlížeč contributors
//
// Uživatelská nastavení v localStorage WebView (v Tauri je v datové složce
// aplikace, takže přežije restart i aktualizaci).

import { DEFAULT_EXPORT, type ExportOptions } from './core/export/options';

export interface Settings {
  /** Poslední volby exportu. */
  export: ExportOptions;
  /** Poslední volby tisku (formát se nepoužívá). */
  print: ExportOptions;
  /** Pozadí výkresu: auto = podle motivu systému. */
  background: 'auto' | 'dark' | 'light';
  showLineweights: boolean;
  /** Panel hladin otevřený (na PC). */
  layersPanelOpen: boolean;
}

const KEY = 'cad-prohlizec.settings';
const DEFAULT_PRINT: ExportOptions = { ...DEFAULT_EXPORT, format: 'pdf', paper: 'A4' };
const DEFAULTS: Settings = {
  background: 'auto',
  showLineweights: true,
  layersPanelOpen: true,
  export: DEFAULT_EXPORT,
  print: DEFAULT_PRINT,
};

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw);
      return {
        ...DEFAULTS,
        ...s,
        export: { ...DEFAULT_EXPORT, ...(s.export ?? {}) },
        print: { ...DEFAULT_PRINT, ...(s.print ?? {}) },
      };
    }
  } catch {
    /* nedostupné úložiště */
  }
  return { ...DEFAULTS, export: { ...DEFAULT_EXPORT }, print: { ...DEFAULT_PRINT } };
}

export function saveSettings(s: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* ignorovat */
  }
}
