// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 CAD prohlížeč contributors

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseDxf } from '../src/core/dxf/parser';
import {
  defaultHidden,
  filterLayers,
  hasMeaningfulLayers,
  isolateLayer,
  setLayersVisible,
  toggleLayer,
} from '../src/core/layers';
import { buildScene } from '../src/core/scene/builder';
import type { LayerInfo } from '../src/core/scene/types';

const root = join(import.meta.dirname, '..');
const scene = buildScene(parseDxf(new Uint8Array(readFileSync(join(root, 'testdata', 'ukazka-cz-r2000.dxf')))), {
  font: null,
});

const layer = (name: string, entityCount = 1): LayerInfo => ({
  name,
  color: -1,
  aci: 7,
  off: false,
  frozen: false,
  locked: false,
  linetype: 'CONTINUOUS',
  lineweight: -3,
  entityCount,
});

describe('hladiny', () => {
  it('výchozí stav převezme vypnuté a zmrazené hladiny z výkresu', () => {
    const h = defaultHidden(scene.layers);
    expect([...h].sort()).toEqual(['Vypnutá', 'Zmrazená']);
  });

  it('seznam hladin je seřazený a obsahuje počty entit', () => {
    const names = scene.layers.map((l) => l.name);
    expect(names[0]).toBe('0');
    expect(scene.layers.find((l) => l.name === 'Texty')!.entityCount).toBeGreaterThan(5);
    expect(scene.layers.find((l) => l.name === 'Oranžová')!.color).toBe(0xff8800);
  });

  it('hledání ignoruje velikost písmen a diakritiku', () => {
    expect(filterLayers(scene.layers, 'potrubi').map((l) => l.name)).toEqual(['Potrubí']);
    expect(filterLayers(scene.layers, 'STĚ').map((l) => l.name)).toEqual(['Stěny']);
    expect(filterLayers(scene.layers, '').length).toBe(scene.layers.length);
  });

  it('přepnutí, hromadné zobrazení/skrytí a izolace', () => {
    let h = new Set<string>();
    h = toggleLayer(h, 'A');
    expect(h.has('A')).toBe(true);
    h = toggleLayer(h, 'A');
    expect(h.has('A')).toBe(false);
    h = setLayersVisible(h, ['A', 'B'], false);
    expect([...h].sort()).toEqual(['A', 'B']);
    h = setLayersVisible(h, ['A'], true);
    expect([...h]).toEqual(['B']);
    const iso = isolateLayer([layer('A'), layer('B'), layer('C')], 'B');
    expect([...iso].sort()).toEqual(['A', 'C']);
  });

  it('výkres jen s prázdnou hladinou 0 nemá hladiny', () => {
    expect(hasMeaningfulLayers([layer('0', 0)])).toBe(false);
    expect(hasMeaningfulLayers([layer('0', 5)])).toBe(true);
    expect(hasMeaningfulLayers(scene.layers)).toBe(true);
  });

  it('dávky geometrie nesou hladiny vložení (skrytí hladiny bloku skryje obsah)', () => {
    const model = scene.layouts[0];
    const nested = model.batches.find((b) => b.layers.includes('Zařízení') && b.layers.includes('Potrubí'));
    expect(nested).toBeDefined();
  });
});
