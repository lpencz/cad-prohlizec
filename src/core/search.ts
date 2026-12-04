// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 CAD prohlížeč contributors
//
// Vyhledávání v indexu textů výkresu (bez závislosti na UI).

import type { Bounds, TextIndexEntry } from './scene/types';

export interface SearchOptions {
  /** Rozlišovat velikost písmen a diakritiku. */
  exact?: boolean;
  /** Jen celá slova. */
  wholeWord?: boolean;
  /** Maximální počet výsledků (ochrana před obřími výkresy). */
  limit?: number;
}

export interface SearchHit {
  /** Index do SceneData.texts. */
  index: number;
  entry: TextIndexEntry;
  /** Pozice nálezu v původním textu (code units), pro zvýraznění. */
  start: number;
  end: number;
}

export interface SearchResult {
  hits: SearchHit[];
  /** Výsledků bylo víc, než povoluje limit. */
  truncated: boolean;
}

const MARKS = /[̀-ͯ]/g;

/**
 * Normalizuje text pro porovnání a vrací i mapu z pozic normalizovaného
 * textu na pozice v původním textu.
 */
export function foldWithMap(s: string, exact = false): { text: string; map: number[] } {
  if (exact) return { text: s, map: Array.from({ length: s.length + 1 }, (_, i) => i) };
  let out = '';
  const map: number[] = [];
  let i = 0;
  for (const ch of s) {
    const f = ch.normalize('NFD').replace(MARKS, '').toLowerCase();
    for (let k = 0; k < f.length; k++) map.push(i);
    out += f;
    i += ch.length;
  }
  map.push(s.length);
  return { text: out, map };
}

/** Normalizované texty se počítají jednou na výkres. */
const foldCache = new WeakMap<TextIndexEntry[], { text: string; map: number[] }[]>();

const WORD =/[\p{L}\p{N}_]/u;

function isWordBoundary(s: string, pos: number): boolean {
  if (pos <= 0 || pos >= s.length) return true;
  return !(WORD.test(s[pos - 1]) && WORD.test(s[pos]));
}

/** Řazení: rozvržení (model první), pak shora dolů a zleva doprava. */
function compareHits(a: SearchHit, b: SearchHit): number {
  if (a.entry.layoutIndex !== b.entry.layoutIndex) return a.entry.layoutIndex - b.entry.layoutIndex;
  const ay = Math.max(a.entry.quad[1], a.entry.quad[3], a.entry.quad[5], a.entry.quad[7]);
  const by = Math.max(b.entry.quad[1], b.entry.quad[3], b.entry.quad[5], b.entry.quad[7]);
  const ah = textHeight(a.entry);
  // Texty na stejném „řádku“ (rozdíl menší než polovina výšky) řadit zleva
  if (Math.abs(ay - by) > ah / 2) return by - ay;
  return Math.min(a.entry.quad[0], a.entry.quad[6]) - Math.min(b.entry.quad[0], b.entry.quad[6]);
}

function textHeight(e: TextIndexEntry): number {
  const b = quadBounds(e.quad);
  return Math.max(b.maxY - b.minY, 1e-9);
}

export function searchTexts(texts: TextIndexEntry[], query: string, opts: SearchOptions = {}): SearchResult {
  const exact = !!opts.exact;
  const q = foldWithMap(query.trim(), exact).text;
  const limit = opts.limit ?? 5000;
  if (!q) return { hits: [], truncated: false };
  const hits: SearchHit[] = [];
  let truncated = false;
  let folded = exact ? null : foldCache.get(texts);
  if (!exact && !folded) {
    folded = texts.map((e) => foldWithMap(e.text));
    foldCache.set(texts, folded);
  }
  for (let i = 0; i < texts.length; i++) {
    const entry = texts[i];
    const { text, map } = folded ? folded[i] : foldWithMap(entry.text, true);
    let from = 0;
    let pos = -1;
    while ((pos = text.indexOf(q, from)) >= 0) {
      if (!opts.wholeWord || (isWordBoundary(text, pos) && isWordBoundary(text, pos + q.length))) break;
      from = pos + 1;
    }
    if (pos < 0) continue;
    if (hits.length >= limit) {
      truncated = true;
      break;
    }
    hits.push({ index: i, entry, start: map[pos], end: map[pos + q.length] });
  }
  hits.sort(compareHits);
  return { hits, truncated };
}

export function quadBounds(q: number[]): Bounds {
  return {
    minX: Math.min(q[0], q[2], q[4], q[6]),
    minY: Math.min(q[1], q[3], q[5], q[7]),
    maxX: Math.max(q[0], q[2], q[4], q[6]),
    maxY: Math.max(q[1], q[3], q[5], q[7]),
  };
}

/** Úryvek textu kolem nálezu (jednořádkový) pro seznam výsledků. */
export function snippet(hit: SearchHit, context = 30): { before: string; match: string; after: string } {
  const s = hit.entry.text;
  const flat = (x: string) => x.replace(/\s+/g, ' ');
  let a = Math.max(0, hit.start - context);
  let b = Math.min(s.length, hit.end + context);
  // Nerozdělovat náhradní páry
  if (a > 0 && /[\uDC00-\uDFFF]/.test(s[a])) a--;
  if (b < s.length && /[\uDC00-\uDFFF]/.test(s[b])) b++;
  return {
    before: (a > 0 ? '…' : '') + flat(s.slice(a, hit.start)).trimStart(),
    match: flat(s.slice(hit.start, hit.end)),
    after: flat(s.slice(hit.end, b)).trimEnd() + (b < s.length ? '…' : ''),
  };
}

/** Je nález na skryté hladině? */
export function isHitHidden(hit: SearchHit, hidden: Set<string>): boolean {
  return hit.entry.layers.some((l) => hidden.has(l));
}
