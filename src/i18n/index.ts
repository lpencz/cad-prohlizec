// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 CAD prohlížeč contributors
//
// Překlady (i18next). Všechny texty UI jsou v src/i18n/<jazyk>.json;
// nový jazyk = nový JSON soubor + položka v `resources`.

import i18next from 'i18next';
import cs from './cs.json';

const resources = {
  cs: { translation: cs },
};

i18next.init({
  lng: 'cs',
  fallbackLng: 'cs',
  resources,
  initAsync: false,
  interpolation: { escapeValue: false },
  returnNull: false,
});

export function t(key: string, options?: Record<string, unknown>): string {
  return String(i18next.t(key, (options ?? {}) as never));
}

export const locale = 'cs-CZ';

export function formatNumber(v: number, digits = 3): string {
  return v.toLocaleString(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: false });
}
