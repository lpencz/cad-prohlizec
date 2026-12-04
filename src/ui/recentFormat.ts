// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 CAD prohlížeč contributors
//
// Formátování položek nedávných výkresů pro UI (sdílí úvodní obrazovka a nabídka).

import { type RecentEntry, displayFolder, shortenPath, whenOpened } from '../core/recent';
import { t } from '../i18n';

export function fmtSize(n: number): string {
  if (!n) return '';
  return n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.ceil(n / 1024))} kB`;
}

export function fmtWhen(e: RecentEntry): string {
  const w = whenOpened(e.openedAt);
  return t(`recent.${w.kind}`, { value: w.value });
}

/** Druhý řádek: složka (zkrácená), u Androidu/webu popis zdroje. */
export function fmtLocation(e: RecentEntry, max = 48): string {
  if (e.source === 'uri') return t('recent.android');
  if (e.source === 'url') return t('recent.web');
  return shortenPath(displayFolder(e), max);
}
