// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 CAD prohlížeč contributors
//
// Seznam nedávno otevřených výkresů (čisté funkce bez úložiště a UI).

export type RecentSource =
  /** Cesta v souborovém systému (Windows). */
  | 'path'
  /** URI obsahu (Android SAF, content://) s trvalým oprávněním. */
  | 'uri'
  /** URL (web – ukázkové výkresy, ?file=). */
  | 'url';

export interface RecentEntry {
  /** Normalizovaný klíč pro odstranění duplicit. */
  key: string;
  name: string;
  /** Cesta / URI / URL, podle které se soubor znovu otevře. */
  path: string;
  source: RecentSource;
  size: number;
  format?: 'DXF' | 'DWG';
  /** Čas posledního otevření (ms od epochy). */
  openedAt: number;
  /** Miniatura (data URL JPEG). */
  thumb?: string;
}

export const RECENT_MAX = 15;

export function recentSource(path: string): RecentSource {
  if (/^content:\/\//i.test(path)) return 'uri';
  if (/^(https?:|blob:|\/(?!\/))/i.test(path) && !/^[a-z]:[\\/]/i.test(path)) {
    // Absolutní URL nebo cesta na webovém serveru (/samples/…). Unixové cesty
    // se v aplikaci nevyskytují (Windows/Android), web je dostává jako URL.
    return 'url';
  }
  return 'path';
}

/** Klíč: Windows cesty bez ohledu na velikost písmen a typ lomítek. */
export function recentKey(path: string): string {
  const src = recentSource(path);
  if (src === 'path') return path.replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase();
  return path;
}

/** Přidá/obnoví položku na začátek seznamu; miniaturu zachová, pokud nová chybí. */
export function addRecent(list: RecentEntry[], entry: Omit<RecentEntry, 'key'>, max = RECENT_MAX): RecentEntry[] {
  const key = recentKey(entry.path);
  const prev = list.find((e) => e.key === key);
  const next: RecentEntry = { ...prev, ...entry, key, thumb: entry.thumb ?? prev?.thumb };
  return [next, ...list.filter((e) => e.key !== key)].slice(0, max);
}

export function updateRecent(list: RecentEntry[], path: string, patch: Partial<RecentEntry>): RecentEntry[] {
  const key = recentKey(path);
  return list.map((e) => (e.key === key ? { ...e, ...patch, key } : e));
}

export function removeRecent(list: RecentEntry[], path: string): RecentEntry[] {
  const key = recentKey(path);
  return list.filter((e) => e.key !== key);
}

/** Ověří a vyčistí data z úložiště (poškozený JSON, staré verze). */
export function sanitizeRecent(data: unknown, max = RECENT_MAX): RecentEntry[] {
  if (!Array.isArray(data)) return [];
  const out: RecentEntry[] = [];
  const seen = new Set<string>();
  for (const d of data) {
    if (!d || typeof d !== 'object') continue;
    const e = d as Partial<RecentEntry>;
    if (typeof e.path !== 'string' || !e.path || typeof e.name !== 'string') continue;
    const key = recentKey(e.path);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      key,
      name: e.name,
      path: e.path,
      source: recentSource(e.path),
      size: typeof e.size === 'number' ? e.size : 0,
      format: e.format === 'DWG' || e.format === 'DXF' ? e.format : undefined,
      openedAt: typeof e.openedAt === 'number' ? e.openedAt : 0,
      thumb: typeof e.thumb === 'string' && e.thumb.startsWith('data:image/') ? e.thumb : undefined,
    });
    if (out.length >= max) break;
  }
  return out;
}

/** Složka souboru pro zobrazení (Windows cesta), u URI/URL prázdné. */
export function displayFolder(e: RecentEntry): string {
  if (e.source !== 'path') return '';
  const i = Math.max(e.path.lastIndexOf('\\'), e.path.lastIndexOf('/'));
  return i > 0 ? e.path.slice(0, i) : '';
}

/** Zkrácení dlouhé cesty uprostřed: „D:\Projekty\…\Výkresy“. */
export function shortenPath(p: string, max = 48): string {
  if (p.length <= max) return p;
  const parts = p.split(/[\\/]/);
  const sep = p.includes('\\') ? '\\' : '/';
  if (parts.length <= 2) return '…' + p.slice(p.length - max + 1);
  let head = parts[0];
  let tail = parts[parts.length - 1];
  for (let i = parts.length - 2; i > 0; i--) {
    const cand = parts[i] + sep + tail;
    if (head.length + cand.length + 3 > max) break;
    tail = cand;
  }
  const res = `${head}${sep}…${sep}${tail}`;
  return res.length <= max + 2 ? res : '…' + p.slice(p.length - max + 1);
}

/**
 * Relativní čas otevření: druh (pro překlad v UI) a formátovaný čas/datum.
 * Např. {kind:'today', value:'14:05'} → „dnes 14:05“.
 */
export function whenOpened(
  ts: number,
  now = Date.now(),
  locale = 'cs-CZ',
): { kind: 'now' | 'today' | 'yesterday' | 'date'; value: string } {
  const d = new Date(ts);
  const n = new Date(now);
  const time = d.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' });
  const dayStart = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diffDays = Math.round((dayStart(n) - dayStart(d)) / 86400000);
  if (now >= ts && now - ts < 60000) return { kind: 'now', value: time };
  if (diffDays === 0) return { kind: 'today', value: time };
  if (diffDays === 1) return { kind: 'yesterday', value: time };
  return { kind: 'date', value: d.toLocaleDateString(locale, { day: 'numeric', month: 'numeric', year: 'numeric' }) };
}
