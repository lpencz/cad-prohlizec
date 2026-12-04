// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 CAD prohlížeč contributors

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseDxf } from '../src/core/dxf/parser';
import { buildScene } from '../src/core/scene/builder';
import type { TextIndexEntry } from '../src/core/scene/types';
import { foldWithMap, isHitHidden, searchTexts, snippet } from '../src/core/search';

const root = join(import.meta.dirname, '..');
const scene = buildScene(parseDxf(new Uint8Array(readFileSync(join(root, 'testdata', 'ukazka-cz-r2000.dxf')))), {
  font: null,
});

const entry = (text: string, x = 0, y = 0, layoutIndex = 0): TextIndexEntry => ({
  text,
  kind: 'TEXT',
  layer: '0',
  layers: ['0'],
  layoutIndex,
  quad: [x, y, x + 10, y, x + 10, y + 2, x, y + 2],
  blocks: [],
});

describe('vyhledávání textu', () => {
  it('ignoruje diakritiku a velikost písmen', () => {
    const r = searchTexts(scene.texts, 'soupatko');
    expect(r.hits.map((h) => h.entry.text)).toContain('Šoupátko DN100');
  });

  it('najde text vnořený v bloku a atribut', () => {
    const nested = searchTexts(scene.texts, 'zpětná klapka').hits;
    expect(nested.length).toBeGreaterThan(0);
    expect(nested[0].entry.blocks.length).toBeGreaterThan(0);
    const attr = searchTexts(scene.texts, 'oběhové').hits.find((h) => h.entry.kind === 'ATTRIB');
    expect(attr?.entry.tag).toBe('OZNACENI');
  });

  it('najde texty v rozvržení', () => {
    const hits = searchTexts(scene.texts, 'čerpací stanice').hits;
    expect(hits.some((h) => h.entry.layoutIndex > 0)).toBe(true);
  });

  it('přesná shoda rozlišuje diakritiku', () => {
    const texts = [entry('Čerpadlo'), entry('cerpadlo')];
    expect(searchTexts(texts, 'čerpadlo').hits.length).toBe(2);
    expect(searchTexts(texts, 'Čerpadlo', { exact: true }).hits.length).toBe(1);
  });

  it('celá slova', () => {
    const texts = [entry('DN100'), entry('DN 100 mm'), entry('P1')];
    expect(searchTexts(texts, '100', { wholeWord: true }).hits.map((h) => h.entry.text)).toEqual(['DN 100 mm']);
    expect(searchTexts(texts, 'p1', { wholeWord: true }).hits.length).toBe(1);
  });

  it('pozice nálezu odpovídají původnímu textu i po odstranění diakritiky', () => {
    const { map } = foldWithMap('Žluťoučký kůň');
    expect(map.length).toBe('Žluťoučký kůň'.length + 1);
    const hit = searchTexts([entry('Žluťoučký kůň úpěl')], 'kun').hits[0];
    expect(hit.entry.text.slice(hit.start, hit.end)).toBe('kůň');
    const s = snippet(hit);
    expect(s.match).toBe('kůň');
    expect(s.before).toBe('Žluťoučký ');
  });

  it('řadí shora dolů, zleva doprava, model první', () => {
    const texts = [entry('a3', 0, 0), entry('a2', 20, 10), entry('a1', 0, 10), entry('a0', 0, 50, 1)];
    expect(searchTexts(texts, 'a').hits.map((h) => h.entry.text)).toEqual(['a1', 'a2', 'a3', 'a0']);
  });

  it('limit výsledků a skryté hladiny', () => {
    const texts = Array.from({ length: 20 }, (_, i) => entry(`x${i}`));
    const r = searchTexts(texts, 'x', { limit: 5 });
    expect(r.hits.length).toBe(5);
    expect(r.truncated).toBe(true);
    expect(isHitHidden(r.hits[0], new Set(['0']))).toBe(true);
    expect(searchTexts(texts, '   ').hits.length).toBe(0);
  });
});
