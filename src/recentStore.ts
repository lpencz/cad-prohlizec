// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 CAD prohlížeč contributors
//
// Úložiště seznamu nedávných výkresů (localStorage WebView – v Tauri je
// uloženo v datové složce aplikace a přežije restart i aktualizaci).

import { type RecentEntry, sanitizeRecent } from './core/recent';

const KEY = 'cad-prohlizec.recent';

export function loadRecent(): RecentEntry[] {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? sanitizeRecent(JSON.parse(raw)) : [];
  } catch {
    return [];
  }
}

export function saveRecent(list: RecentEntry[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // Plné úložiště – zkusit bez miniatur
    try {
      localStorage.setItem(KEY, JSON.stringify(list.map(({ thumb: _thumb, ...e }) => e)));
    } catch {
      /* ignorovat */
    }
  }
}
