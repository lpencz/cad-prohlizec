// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 CAD prohlížeč contributors

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LoadError } from '../src/core/errors';
import { detectFormat, loadDrawing } from '../src/core/loader';
import { parseDxf } from '../src/core/dxf/parser';
import { decodeSpecialCodes } from '../src/core/dxf/encoding';
import { stripMText } from '../src/core/text/mtext';
import { StrokeFont } from '../src/core/text/strokeFont';
import { buildScene } from '../src/core/scene/builder';
import type { InsertEntity, TextEntity } from '../src/core/model/types';

const root = join(import.meta.dirname, '..');
const read = (f: string) => new Uint8Array(readFileSync(join(root, 'testdata', f)));
const font = new StrokeFont(readFileSync(join(root, 'public', 'fonts', 'unicode.lff'), 'utf8'));

describe('DXF parser', () => {
  it('načte R2000 v kódové stránce 1250 s českými texty', () => {
    const d = parseDxf(read('ukazka-cz-r2000.dxf'));
    expect(d.header.version).toBe('AC1015');
    expect(d.layers.has('Stěny')).toBe(true);
    expect(d.layers.has('Potrubí')).toBe(true);
    const texts = d.layouts[0].entities.filter((e): e is TextEntity => e.type === 'TEXT').map((e) => e.text);
    expect(texts).toContain('Příliš žluťoučký kůň úpěl ďábelské ódy');
    expect(texts.some((t) => t.includes('Ø100') && t.includes('2°') && t.includes('±0,5'))).toBe(true);
  });

  it('R2018 v UTF-8 dává stejný obsah jako R2000', () => {
    const a = parseDxf(read('ukazka-cz-r2000.dxf'));
    const b = parseDxf(read('ukazka-cz-r2018-utf8.dxf'));
    expect([...b.layers.keys()].sort()).toEqual([...a.layers.keys()].sort());
    expect(b.layouts[0].entities.length).toBe(a.layouts[0].entities.length);
  });

  it('stav hladin: vypnutá, zmrazená, true color', () => {
    const d = parseDxf(read('ukazka-cz-r2000.dxf'));
    expect(d.layers.get('Vypnutá')!.off).toBe(true);
    expect(d.layers.get('Zmrazená')!.frozen).toBe(true);
    expect(d.layers.get('Oranžová')!.trueColor).toBe(0xff8800);
  });

  it('rozvržení: Model, Výkres A3, Detail s výřezy', () => {
    const d = parseDxf(read('ukazka-cz-r2000.dxf'));
    expect(d.layouts.map((l) => l.name)).toEqual(['Model', 'Výkres A3', 'Detail']);
    expect(d.layouts[1].entities.some((e) => e.type === 'VIEWPORT')).toBe(true);
    expect(d.layouts[2].entities.some((e) => e.type === 'VIEWPORT')).toBe(true);
  });

  it('bloky s atributy a vnořené bloky', () => {
    const d = parseDxf(read('ukazka-cz-r2000.dxf'));
    const inserts = d.layouts[0].entities.filter((e): e is InsertEntity => e.type === 'INSERT');
    const pump = inserts.find((i) => i.block === 'CERPADLO')!;
    expect(pump.attribs.map((a) => a.text)).toContain('Čerpadlo P1');
    const sestava = d.blocks.get('SESTAVA')!;
    expect(sestava.entities.some((e) => e.type === 'INSERT' && (e as InsertEntity).block === 'CERPADLO')).toBe(true);
  });

  it('šrafy: smyčky a vzorové čáry', () => {
    const d = parseDxf(read('ukazka-cz-r2000.dxf'));
    const hatches = d.layouts[0].entities.filter((e) => e.type === 'HATCH');
    expect(hatches.length).toBe(4);
    const solid = hatches[0] as Extract<(typeof hatches)[number], { type: 'HATCH' }>;
    expect(solid.solid).toBe(true);
    expect(solid.loops.length).toBe(2);
    expect(solid.loops[1].edges?.[0].type).toBe('arc');
  });

  it('R12 s POLYLINE/VERTEX a \\U+ escape', () => {
    const d = parseDxf(read('jednoduchy-r12.dxf'));
    const texts = d.layouts[0].entities.filter((e): e is TextEntity => e.type === 'TEXT').map((e) => e.text);
    expect(texts.some((t) => t.includes('Česko') && t.includes('Žluťoučký'))).toBe(true);
    expect(texts).toContain('Dvířka, šňůra, ťuhýk, ďolíček, Ůvaly');
    expect(d.layouts[0].entities.some((e) => e.type === 'POLYLINE' && e.vertices.length === 4)).toBe(true);
  });

  it('rozpozná formát a hlásí srozumitelné chyby', async () => {
    expect(detectFormat(read('jednoduchy-r12.dxf'))).toBe('DXF');
    await expect(loadDrawing(new Uint8Array(0), 'x.dxf')).rejects.toThrowError(LoadError);
    await expect(loadDrawing(new TextEncoder().encode('ahoj světe'), 'x.txt')).rejects.toThrowError(/unknownFormat/);
  });
});

describe('texty', () => {
  it('odstraní formátování MTEXT', () => {
    expect(stripMText('{\\fArial|b1;Tučně}\\PDruhý \\C1;řádek\\~x \\S1/2;')).toBe('Tučně\nDruhý řádek\u00a0x 1/2');
    expect(stripMText('A\\U+00B0C')).toBe('A°C');
    expect(stripMText('\\\\cesta\\{x\\}')).toBe('\\cesta{x}');
  });
  it('převede %%-kódy', () => {
    expect(decodeSpecialCodes('%%c50 %%d %%p1 %%uPodtrženo%%u %%%')).toBe('Ø50 ° ±1 Podtrženo %');
  });
  it('čárový font obsahuje české znaky', () => {
    for (const ch of 'áčďéěíňóřšťúůýžÁČĎÉĚÍŇÓŘŠŤÚŮÝŽ°±Ø') expect(font.has(ch.codePointAt(0)!), ch).toBe(true);
    expect(font.measure('ABC')).toBeGreaterThan(0);
  });
});

describe('stavba scény', () => {
  it('vytvoří dávky, výřezy a index textů', () => {
    const d = parseDxf(read('ukazka-cz-r2000.dxf'));
    const s = buildScene(d, { font });
    const model = s.layouts[0];
    expect(model.bounds).not.toBeNull();
    expect(model.batches.length).toBeGreaterThan(5);
    expect(s.layouts[1].viewports.length).toBe(1);
    expect(s.layouts[2].viewports.length).toBe(1);
    const texts = s.texts.map((t) => t.text);
    // Texty z vnořených bloků a atributů
    expect(texts).toContain('Šoupátko DN100');
    expect(texts).toContain('Čerpadlo oběhové');
    expect(texts).toContain('Čerpadlo P1');
    expect(texts).toContain('360'); // text kóty
    const nested = s.texts.find((t) => t.text === 'Šoupátko DN100')!;
    expect(nested.blocks).toContain('SESTAVA');
    const attr = s.texts.find((t) => t.text === 'Čerpadlo oběhové')!;
    expect(attr.kind).toBe('ATTRIB');
    expect(attr.blocks).toEqual(['SESTAVA', 'CERPADLO']);
    // Hladina 0 v bloku přebírá hladinu vložení
    const blockLayer = s.texts.find((t) => t.text === 'Zpětná klapka – vnořený text')!;
    expect(blockLayer.layer).toBe('Zařízení');
  });

  it('velký výkres se postaví v rozumném čase', () => {
    const t0 = performance.now();
    const d = parseDxf(read('velky-vykres.dxf'));
    const s = buildScene(d, { font });
    const ms = performance.now() - t0;
    expect(s.stats.entities).toBeGreaterThan(40000);
    expect(ms).toBeLessThan(20000);
  });
});
