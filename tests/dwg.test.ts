// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 CAD prohlížeč contributors
//
// Testy načítání DWG přes GNU LibreDWG (WASM). Skutečné výkresy DWG se hledají
// v testdata/ a testdata/dwg/; když žádné nejsou, testy s nimi se přeskočí.

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import createModule from '@libredwg/libredwg-web.js';
import { type LibreDwgModule, dwgToDxf } from '../src/core/dwg/convert';
import { LoadError } from '../src/core/errors';
import { detectFormat, loadDrawing } from '../src/core/loader';
import { buildScene } from '../src/core/scene/builder';
import { searchTexts } from '../src/core/search';

const root = join(import.meta.dirname, '..');
const dirs = [join(root, 'testdata'), join(root, 'testdata', 'dwg')];
const dwgFiles = dirs.flatMap((d) =>
  existsSync(d) ? readdirSync(d).filter((f) => /\.dwg$/i.test(f)).map((f) => join(d, f)) : [],
);

let lib: LibreDwgModule;
const convert = async (b: Uint8Array) => dwgToDxf(lib, b);

beforeAll(async () => {
  lib = await createModule();
}, 60000);

describe('DWG – chybové stavy', () => {
  it('nepodporovaná verze a poškozený soubor', async () => {
    const r12 = new TextEncoder().encode('AC1009' + '\0'.repeat(200));
    await expect(loadDrawing(r12, 'stary.dwg', undefined, convert)).rejects.toThrow(/unsupportedDwgVersion/);
    const broken = new Uint8Array(4000);
    broken.set(new TextEncoder().encode('AC1027'));
    await expect(loadDrawing(broken, 'rozbity.dwg', undefined, convert)).rejects.toThrow(LoadError);
    expect(detectFormat(broken)).toBe('DWG');
  });

  it('bez převodníku hlásí nedostupnost', async () => {
    const dwg = new TextEncoder().encode('AC1027' + '\0'.repeat(100));
    await expect(loadDrawing(dwg, 'x.dwg')).rejects.toThrow(/dwgNotAvailable/);
  });
});

describe.runIf(dwgFiles.length > 0)('DWG – skutečné výkresy', () => {
  for (const file of dwgFiles) {
    it(`načte ${file.split(/[\\/]/).pop()}`, async () => {
      const bytes = new Uint8Array(readFileSync(file));
      const t0 = performance.now();
      const d = await loadDrawing(bytes, file, undefined, convert);
      const t1 = performance.now();
      const scene = buildScene(d, { font: null });
      expect(d.format).toBe('DWG');
      expect(scene.stats.entities).toBeGreaterThan(0);
      expect(scene.layers.length).toBeGreaterThan(0);
      const model = scene.layouts[0];
      expect(model.bounds).not.toBeNull();
      // České texty musí projít převodem bez poškození
      const all = scene.texts.map((x) => x.text).join('\n');
      const czech = /[ěščřžýáíéůúťďňĚŠČŘŽÝÁÍÉŮÚŤĎŇ]/.test(all);
      console.info(
        `[DWG] ${file.split(/[\\/]/).pop()}: verze ${d.header.version}, ${scene.stats.entities} entit, ` +
          `${scene.layers.length} hladin, rozvržení ${scene.layouts.map((l) => `${l.name}:${l.entityCount}/${l.viewports.length}vp`).join(' ')}, ${scene.texts.length} textů, ` +
          `čeština: ${czech ? 'ano' : 'ne'}, převod+parsování ${(t1 - t0).toFixed(0)} ms, ` +
          `nepodporováno: ${JSON.stringify(d.unsupported)}, varování: ${d.warnings.slice(0, 3).join(' | ')}`,
      );
      expect(all).not.toMatch(/�/);
      if (scene.texts.length) expect(searchTexts(scene.texts, scene.texts[0].text.slice(0, 3)).hits.length).toBeGreaterThan(0);
    }, 120000);
  }
});
