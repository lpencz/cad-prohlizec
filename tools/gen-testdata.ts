// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 CAD prohlížeč contributors
//
// Generátor testovacích DXF výkresů (české texty, bloky, atributy, šrafy,
// kóty, rozvržení, velký výkres). Spuštění: npm run gen:testdata

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DxfWriter, encodeCp1250 } from './dxfWriter';

const ROOT = join(import.meta.dirname, '..');
const OUT_DIRS = [join(ROOT, 'testdata'), join(ROOT, 'public', 'samples')];

interface LayerDef {
  name: string;
  color: number;
  linetype?: string;
  lineweight?: number;
  flags?: number;
  trueColor?: number;
}

const LAYERS: LayerDef[] = [
  { name: '0', color: 7 },
  { name: 'Stěny', color: 7, lineweight: 50 },
  { name: 'Osy', color: 1, linetype: 'CENTER' },
  { name: 'Potrubí', color: 5, lineweight: 35 },
  { name: 'Skryté hrany', color: 8, linetype: 'DASHED' },
  { name: 'Texty', color: 3 },
  { name: 'Kóty', color: 2 },
  { name: 'Šrafy', color: 9 },
  { name: 'Zařízení', color: 6 },
  { name: 'Razítko', color: 7 },
  { name: 'Výřezy', color: 4 },
  { name: 'Vypnutá', color: -30 },
  { name: 'Zmrazená', color: 140, flags: 1 },
  { name: 'Oranžová', color: 30, trueColor: 0xff8800 },
];

function header(w: DxfWriter, version: string, codepage: string, extMax: [number, number]): void {
  w.g(0, 'SECTION').g(2, 'HEADER');
  w.g(9, '$ACADVER').g(1, version);
  w.g(9, '$DWGCODEPAGE').g(3, codepage);
  w.g(9, '$INSUNITS').g(70, 4);
  w.g(9, '$MEASUREMENT').g(70, 1);
  w.g(9, '$LTSCALE').g(40, 1);
  w.g(9, '$PDMODE').g(70, 0);
  w.g(9, '$EXTMIN').g(10, 0).g(20, 0).g(30, 0);
  w.g(9, '$EXTMAX').g(10, extMax[0]).g(20, extMax[1]).g(30, 0);
  w.g(0, 'ENDSEC');
}

function tables(w: DxfWriter, layers: LayerDef[], blockRecords: Array<[string, string]>): void {
  w.g(0, 'SECTION').g(2, 'TABLES');
  // LTYPE
  w.g(0, 'TABLE').g(2, 'LTYPE').g(70, 3);
  const lts: Array<[string, string, number[]]> = [
    ['CONTINUOUS', 'Solid line', []],
    ['DASHED', '__ __ __', [6, -3]],
    ['CENTER', '____ _ ____ _', [12, -3, 3, -3]],
  ];
  for (const [name, desc, pat] of lts) {
    w.g(0, 'LTYPE');
    if (!w.r12) w.g(5, w.nextHandle()).g(100, 'AcDbSymbolTableRecord').g(100, 'AcDbLinetypeTableRecord');
    w.g(2, name).g(70, 0).g(3, desc).g(72, 65).g(73, pat.length).g(40, pat.reduce((a, b) => a + Math.abs(b), 0));
    for (const p of pat) {
      w.g(49, p);
      if (!w.r12) w.g(74, 0);
    }
  }
  w.g(0, 'ENDTAB');
  // LAYER
  w.g(0, 'TABLE').g(2, 'LAYER').g(70, layers.length);
  for (const l of layers) {
    w.g(0, 'LAYER');
    if (!w.r12) w.g(5, w.nextHandle()).g(100, 'AcDbSymbolTableRecord').g(100, 'AcDbLayerTableRecord');
    w.g(2, l.name).g(70, l.flags ?? 0).g(62, l.color).g(6, l.linetype ?? 'CONTINUOUS');
    if (!w.r12) {
      if (l.lineweight !== undefined) w.g(370, l.lineweight);
      if (l.trueColor !== undefined) w.g(420, l.trueColor);
    }
  }
  w.g(0, 'ENDTAB');
  // STYLE
  w.g(0, 'TABLE').g(2, 'STYLE').g(70, 2);
  w.g(0, 'STYLE');
  if (!w.r12) w.g(5, w.nextHandle()).g(100, 'AcDbSymbolTableRecord').g(100, 'AcDbTextStyleTableRecord');
  w.g(2, 'STANDARD').g(70, 0).g(40, 0).g(41, 1).g(50, 0).g(71, 0).g(42, 2.5).g(3, 'txt').g(4, '');
  w.g(0, 'STYLE');
  if (!w.r12) w.g(5, w.nextHandle()).g(100, 'AcDbSymbolTableRecord').g(100, 'AcDbTextStyleTableRecord');
  w.g(2, 'ISOCP').g(70, 0).g(40, 0).g(41, 0.8).g(50, 15).g(71, 0).g(42, 2.5).g(3, 'isocp.shx').g(4, '');
  w.g(0, 'ENDTAB');
  // BLOCK_RECORD
  if (!w.r12) {
    w.g(0, 'TABLE').g(2, 'BLOCK_RECORD').g(70, blockRecords.length);
    for (const [handle, name] of blockRecords) {
      w.g(0, 'BLOCK_RECORD').g(5, handle).g(100, 'AcDbSymbolTableRecord').g(100, 'AcDbBlockTableRecord').g(2, name);
    }
    w.g(0, 'ENDTAB');
  }
  w.g(0, 'ENDSEC');
}

function beginBlock(w: DxfWriter, name: string, base: [number, number] = [0, 0], flags = 0, layer = '0'): void {
  w.g(0, 'BLOCK');
  if (!w.r12) w.g(5, w.nextHandle()).g(100, 'AcDbEntity');
  w.g(8, layer);
  if (!w.r12) w.g(100, 'AcDbBlockBegin');
  w.g(2, name).g(70, flags).g(10, base[0]).g(20, base[1]).g(30, 0).g(3, name).g(1, '');
}

function endBlock(w: DxfWriter, layer = '0'): void {
  w.g(0, 'ENDBLK');
  if (!w.r12) w.g(5, w.nextHandle()).g(100, 'AcDbEntity');
  w.g(8, layer);
  if (!w.r12) w.g(100, 'AcDbBlockEnd');
}

/** Bloky: CERPADLO (s atributy), VENTIL, SESTAVA (vnořené), *D1 (kóta). */
function blocks(w: DxfWriter, withLayouts: boolean): void {
  w.g(0, 'SECTION').g(2, 'BLOCKS');
  if (withLayouts) {
    beginBlock(w, '*Model_Space');
    endBlock(w);
    beginBlock(w, '*Paper_Space');
    endBlock(w);
    // Druhé rozvržení „Detail“
    beginBlock(w, '*Paper_Space0');
    w.lwpolyline([[0, 0], [297, 0], [297, 210], [0, 210]], true, { layer: 'Razítko' });
    w.viewport([148.5, 105], 280, 190, 1, [148.5, 105], 190, { layer: 'Výřezy' }, false);
    w.viewport([148.5, 115], 260, 160, 2, [90, 100], 70, { layer: 'Výřezy' }, false);
    w.text([20, 15], 5, 'DETAIL A – čerpací stanice 1:2', { layer: 'Razítko' });
    endBlock(w);
  }

  // CERPADLO: kružnice + trojúhelník + atributy
  beginBlock(w, 'CERPADLO', [0, 0]);
  w.circle([0, 0], 5, { layer: '0' });
  w.lwpolyline([[-3, -4], [3, -4], [0, 5]], true, { layer: '0' });
  w.line([-7, 0], [-5, 0]);
  w.line([5, 0], [7, 0]);
  w.attdef('OZNACENI', 'Označení čerpadla', 'P?', [-5, 7], 2.5, { layer: '0' });
  w.attdef('VYKON', 'Výkon', '0 kW', [-5, -9], 1.8, { layer: '0' });
  endBlock(w);

  // VENTIL: motýlek, barva ByBlock
  beginBlock(w, 'VENTIL', [0, 0]);
  w.lwpolyline([[-4, -2.5], [4, 2.5], [4, -2.5], [-4, 2.5]], true, { layer: '0', color: 0 });
  w.line([0, 0], [0, 5], { layer: '0', color: 0 });
  w.line([-2, 5], [2, 5], { layer: '0', color: 0 });
  endBlock(w);

  // SESTAVA: obsahuje CERPADLO, VENTIL a text (vnořené bloky)
  beginBlock(w, 'SESTAVA', [0, 0]);
  w.lwpolyline([[-12, -14], [40, -14], [40, 14], [-12, 14]], true, { layer: 'Zařízení', linetype: 'DASHED' });
  w.insert('CERPADLO', [0, 0], {
    layer: 'Zařízení',
    attribs: [
      { tag: 'OZNACENI', value: 'Čerpadlo oběhové', p: [-5, 7], h: 2.5 },
      { tag: 'VYKON', value: '1,1 kW', p: [-5, -9], h: 1.8 },
    ],
  });
  w.line([7, 0], [20, 0], { layer: 'Potrubí' });
  w.insert('VENTIL', [24, 0], { layer: 'Potrubí', color: 1 });
  w.line([28, 0], [38, 0], { layer: 'Potrubí' });
  w.text([14, 8], 2, 'Šoupátko DN100', { layer: 'Texty' });
  w.text([14, -11], 1.8, 'Zpětná klapka – vnořený text', { layer: '0' });
  endBlock(w);

  // Anonymní blok kóty
  beginBlock(w, '*D1', [0, 0], 1);
  w.line([20, 20], [20, -12], { layer: '0', color: 0 });
  w.line([380, 20], [380, -12], { layer: '0', color: 0 });
  w.line([20, -10], [380, -10], { layer: '0', color: 0 });
  w.solid([20, -10], [25, -9], [25, -11], [25, -11], { layer: '0', color: 0 });
  w.solid([380, -10], [375, -9], [375, -11], [375, -11], { layer: '0', color: 0 });
  w.mtext([200, -8], 3.5, '360', { layer: '0', color: 0, attach: 8 });
  endBlock(w);

  w.g(0, 'ENDSEC');
}

function dimension(w: DxfWriter): void {
  w.common('DIMENSION', { layer: 'Kóty' }, 'AcDbDimension').g(2, '*D1').g(10, 380).g(20, -10).g(30, 0).g(11, 200).g(21, -8).g(31, 0).g(70, 32).g(1, '').g(42, 360);
  if (!w.r12) w.g(100, 'AcDbAlignedDimension');
  w.g(13, 20).g(23, 20).g(33, 0).g(14, 380).g(24, 20).g(34, 0);
}

/** Obsah modelového prostoru (společný pro R2000 a R2018). */
function modelContent(w: DxfWriter): void {
  // Obvodové zdi (polyline s šířkou) a vnitřní příčky
  w.lwpolyline([[0, 0], [400, 0], [400, 250], [0, 250]], true, { layer: 'Stěny' });
  w.lwpolyline([[10, 10], [390, 10], [390, 240], [10, 240]], true, { layer: 'Stěny' });
  w.line([200, 10], [200, 120], { layer: 'Stěny' });
  w.line([200, 150], [200, 240], { layer: 'Stěny' });
  w.lwpolyline([[10, 130], [120, 130], [120, 140], [10, 140]], true, { layer: 'Stěny' }, 0.5);

  // Osy
  w.line([-10, 125], [410, 125], { layer: 'Osy' });
  w.line([100, -10], [100, 260], { layer: 'Osy' });
  w.line([300, -10], [300, 260], { layer: 'Osy' });

  // Křivky
  w.circle([300, 190], 30, { layer: 'Potrubí' });
  w.circle([300, 190], 5, { layer: 'Potrubí', color: 1 });
  w.arc([300, 190], 40, 30, 150, { layer: 'Potrubí' });
  w.ellipse([300, 60], [40, 10], 0.5, 0, Math.PI * 2, { layer: 'Potrubí', color: 140 });
  w.ellipse([300, 60], [25, 0], 0.4, 0, Math.PI, { layer: 'Potrubí', color: 30 });
  w.spline([[220, 30], [240, 90], [270, 20], [320, 100], [360, 40], [380, 110]], 3, { layer: 'Potrubí', color: 6 });
  // Polyline s obloukem (bulge)
  w.lwpolyline([[220, 140, 0], [260, 140, 1], [260, 170, 0], [220, 170, -0.4]], true, { layer: 'Skryté hrany' });

  // Šrafy: plná výplň s otvorem a vzor ANSI31
  w.hatch([[[20, 20], [90, 20], [90, 70], [20, 70]]], { layer: 'Šrafy', color: 253 }, 'SOLID', [], { c: [55, 45], r: 12 });
  w.hatch([[[20, 80], [90, 80], [90, 120], [20, 120]]], { layer: 'Šrafy' }, 'ANSI31', [
    { angle: 45, base: [0, 0], offset: [-2.2450640303, 2.2450640303], dashes: [] },
  ]);
  w.hatch([[[110, 80], [180, 80], [180, 120], [110, 120]]], { layer: 'Šrafy', color: 30 }, 'ANSI37', [
    { angle: 45, base: [0, 0], offset: [-2.2450640303, 2.2450640303], dashes: [] },
    { angle: 135, base: [0, 0], offset: [-2.2450640303, -2.2450640303], dashes: [] },
  ]);
  w.hatch([[[110, 20], [180, 20], [180, 70], [110, 70]]], { layer: 'Šrafy', color: 5 }, 'DASH', [
    { angle: 0, base: [0, 0], offset: [1.5, 3], dashes: [4, -2] },
  ]);

  // Solid, 3DFACE, body, true color
  w.solid([130, 150], [170, 150], [130, 180], [170, 180], { layer: 'Zařízení', color: 4 });
  w.face3d([130, 190], [180, 190], [180, 230], [130, 230], { layer: 'Zařízení' });
  for (let i = 0; i < 5; i++) w.point([140 + i * 8, 210], { layer: 'Zařízení', color: 2 });
  w.line([20, 240], [180, 150], { layer: 'Oranžová', trueColor: 0x00aaff, lineweight: 70 });

  // Texty – české znaky, zarovnání, rotace, styly, speciální kódy
  w.text([20, 225], 6, 'Čerpací stanice – půdorys', { layer: 'Texty' });
  w.text([20, 215], 3.5, 'Příliš žluťoučký kůň úpěl ďábelské ódy', { layer: 'Texty' });
  w.text([20, 208], 3.5, 'PŘÍLIŠ ŽLUŤOUČKÝ KŮŇ ÚPĚL ĎÁBELSKÉ ÓDY', { layer: 'Texty', color: 1 });
  w.text([100, 195], 3, 'Střed (zarovnání na střed)', { layer: 'Texty', hAlign: 1, align: [100, 195] });
  w.text([190, 185], 3, 'Vpravo nahoře', { layer: 'Texty', hAlign: 2, vAlign: 3, align: [190, 185] });
  w.text([60, 150], 3, 'Potrubí %%c100 mm, sklon 2%%d, tol. %%p0,5', { layer: 'Texty', rot: 30, style: 'ISOCP' });
  w.text([30, 160], 2.5, 'Text ve zkoseném stylu ISOCP', { layer: 'Texty', style: 'ISOCP' });
  w.mtext(
    [220, 235],
    3,
    '{\\fArial|b1|i0|c238|p34;Technická zpráva:}\\PVíceřádkový text MTEXT se \\C1;zalamováním\\C256; a {\\H1.5x;formátováním}. Obsahuje i zlomek \\S1/2; a znak \\U+00B0C.\\PTřetí odstavec: čerpadlo, šoupě, kulový kohout.',
    { layer: 'Texty', width: 160, attach: 1 },
  );
  w.text([20, 175], 3, 'Skrytý text na vypnuté hladině – Čerpadlo X', { layer: 'Vypnutá' });
  w.text([20, 168], 3, 'Text na zmrazené hladině', { layer: 'Zmrazená' });

  // Bloky s atributy
  const pumps: Array<[number, number, string, string]> = [
    [40, 100, 'Čerpadlo P1', '5,5 kW'],
    [70, 100, 'Čerpadlo P2', '5,5 kW'],
    [140, 100, 'Čerpadlo P3 – záloha', '7,5 kW'],
  ];
  for (const [x, y, name, kw] of pumps) {
    w.insert('CERPADLO', [x, y], {
      layer: 'Zařízení',
      attribs: [
        { tag: 'OZNACENI', value: name, p: [x - 5, y + 7], h: 2.5 },
        { tag: 'VYKON', value: kw, p: [x - 5, y - 9], h: 1.8 },
      ],
    });
  }
  // Vnořené bloky – otočené a zvětšené
  w.insert('SESTAVA', [230, 200], { layer: 'Zařízení', rot: 0 });
  w.insert('SESTAVA', [60, 50], { layer: 'Zařízení', rot: 90, sx: 0.8, sy: 0.8 });
  w.insert('VENTIL', [150, 130], { layer: 'Potrubí', color: 3 });

  // Kóta
  dimension(w);
}

function objects(w: DxfWriter, layouts: Array<{ name: string; tab: number; record: string; size?: [number, number] }>): void {
  w.g(0, 'SECTION').g(2, 'OBJECTS');
  w.g(0, 'DICTIONARY').g(5, 'C').g(100, 'AcDbDictionary').g(281, 1);
  for (const l of layouts) {
    w.g(0, 'LAYOUT').g(5, w.nextHandle()).g(330, '1A').g(100, 'AcDbPlotSettings').g(1, '').g(4, 'ISO_A3').g(6, '')
      .g(40, 0).g(41, 0).g(42, 0).g(43, 0).g(44, 420).g(45, 297).g(70, 0).g(72, 1).g(73, 0).g(74, 5)
      .g(100, 'AcDbLayout').g(1, l.name).g(70, 1).g(71, l.tab)
      .g(10, 0).g(20, 0).g(11, l.size?.[0] ?? 420).g(21, l.size?.[1] ?? 297)
      .g(330, l.record);
  }
  w.g(0, 'ENDSEC');
}

function paperSpaceContent(w: DxfWriter): void {
  const P = true;
  // List A3 s rámečkem a razítkem
  w.viewport([210, 148.5], 420, 297, 1, [210, 148.5], 297, { layer: 'Výřezy' });
  w.lwpolyline([[0, 0], [420, 0], [420, 297], [0, 297]], true, { layer: 'Razítko' }, undefined, P);
  w.lwpolyline([[10, 10], [410, 10], [410, 287], [10, 287]], true, { layer: 'Razítko', lineweight: 50 }, undefined, P);
  w.viewport([200, 170], 360, 220, 2, [200, 125], 270, { layer: 'Výřezy' });
  // Razítko
  w.lwpolyline([[250, 10], [410, 10], [410, 50], [250, 50]], true, { layer: 'Razítko' }, undefined, P);
  w.line([250, 30], [410, 30], { layer: 'Razítko' }, P);
  w.text([255, 38], 5, 'Ukázkový výkres – čerpací stanice', { layer: 'Razítko' }, P);
  w.text([255, 18], 3, 'Kreslil: CAD prohlížeč   Měřítko: 1:1   Formát: A3', { layer: 'Razítko' }, P);
  w.mtext([20, 40], 3, 'Poznámky:\\P1. Rozměry jsou v milimetrech.\\P2. Zařízení dle technické zprávy.', { layer: 'Razítko', width: 200 }, P);
}

function makeFull(version: 'AC1015' | 'AC1032'): Uint8Array {
  const w = new DxfWriter();
  header(w, version, 'ANSI_1250', [400, 250]);
  tables(w, LAYERS, [
    ['1F', '*Model_Space'],
    ['1B', '*Paper_Space'],
    ['1C', '*Paper_Space0'],
  ]);
  blocks(w, true);
  w.g(0, 'SECTION').g(2, 'ENTITIES');
  modelContent(w);
  paperSpaceContent(w);
  w.g(0, 'ENDSEC');
  objects(w, [
    { name: 'Model', tab: 0, record: '1F' },
    { name: 'Výkres A3', tab: 1, record: '1B' },
    { name: 'Detail', tab: 2, record: '1C', size: [297, 210] },
  ]);
  w.g(0, 'EOF');
  const text = w.raw();
  return version === 'AC1015' ? encodeCp1250(text) : new TextEncoder().encode(text);
}

function makeR12(): Uint8Array {
  const w = new DxfWriter(true);
  header(w, 'AC1009', 'ANSI_1250', [200, 120]);
  tables(w, LAYERS.slice(0, 8), []);
  w.g(0, 'SECTION').g(2, 'BLOCKS');
  beginBlock(w, 'ZNACKA');
  w.circle([0, 0], 4, { layer: '0' });
  w.line([-4, 0], [4, 0], { layer: '0' });
  w.attdef('CISLO', 'Číslo', '0', [5, -1], 2, { layer: '0' });
  endBlock(w);
  w.g(0, 'ENDSEC');
  w.g(0, 'SECTION').g(2, 'ENTITIES');
  w.polyline2d([[0, 0], [200, 0], [200, 120], [0, 120]], true, { layer: 'Stěny' });
  w.polyline2d([[20, 20, 0], [60, 20, 0.5], [60, 60, 0], [20, 60, 0]], true, { layer: 'Potrubí' });
  w.text([10, 105], 6, 'Formát R12 – kódová stránka 1250', { layer: 'Texty' });
  w.text([10, 95], 4, 'Dvířka, šňůra, ťuhýk, ďolíček, Ůvaly', { layer: 'Texty' });
  w.text([10, 85], 4, 'Unicode escape: \\U+010Cesko \\U+017Dlu\\U+0165ou\\U+010Dk\\U+00FD', { layer: 'Texty' });
  for (let i = 0; i < 6; i++)
    w.insert('ZNACKA', [90 + i * 15, 40], { layer: 'Zařízení', attribs: [{ tag: 'CISLO', value: `Č.${i + 1}`, p: [95 + i * 15, 39], h: 2 }] });
  w.arc([150, 80], 20, 0, 270, { layer: 'Osy' });
  w.g(0, 'ENDSEC').g(0, 'EOF');
  return encodeCp1250(w.raw());
}

/** Velký výkres: mřížka místností (≈ 60 000 entit) pro test výkonu. */
function makeLarge(): Uint8Array {
  const w = new DxfWriter();
  const N = 100;
  const M = 80;
  header(w, 'AC1032', 'ANSI_1250', [N * 20, M * 20]);
  tables(w, LAYERS, [['1F', '*Model_Space']]);
  w.g(0, 'SECTION').g(2, 'BLOCKS');
  beginBlock(w, 'STUL');
  w.lwpolyline([[0, 0], [4, 0], [4, 2], [0, 2]], true, { layer: '0' });
  w.circle([1, 3], 0.6, { layer: '0' });
  w.circle([3, 3], 0.6, { layer: '0' });
  endBlock(w);
  w.g(0, 'ENDSEC');
  w.g(0, 'SECTION').g(2, 'ENTITIES');
  let n = 0;
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < M; j++) {
      const x = i * 20;
      const y = j * 20;
      w.lwpolyline([[x, y], [x + 20, y], [x + 20, y + 20], [x, y + 20]], true, { layer: 'Stěny' });
      w.circle([x + 15, y + 15], 2, { layer: 'Potrubí' });
      w.arc([x + 5, y + 15], 3, 0, 90, { layer: 'Osy' });
      w.insert('STUL', [x + 3, y + 3], { layer: 'Zařízení' });
      w.line([x + 2, y + 10], [x + 18, y + 10], { layer: 'Skryté hrany' });
      w.text([x + 2, y + 17], 1.2, `Místnost ${i + 1}.${j + 1}`, { layer: 'Texty' });
      if ((i + j) % 7 === 0) w.text([x + 10, y + 6], 1, 'Čerpadlo', { layer: 'Texty', color: 1 });
      n += 6;
    }
  }
  w.g(0, 'ENDSEC').g(0, 'EOF');
  console.log(`velky-vykres: ${n} entit v modelu`);
  return new TextEncoder().encode(w.raw());
}

const files: Record<string, Uint8Array> = {
  'ukazka-cz-r2000.dxf': makeFull('AC1015'),
  'ukazka-cz-r2018-utf8.dxf': makeFull('AC1032'),
  'jednoduchy-r12.dxf': makeR12(),
  'velky-vykres.dxf': makeLarge(),
};

for (const dir of OUT_DIRS) {
  mkdirSync(dir, { recursive: true });
  for (const [name, data] of Object.entries(files)) writeFileSync(join(dir, name), data);
}
writeFileSync(
  join(ROOT, 'public', 'samples', 'index.json'),
  JSON.stringify(
    Object.keys(files).map((f) => ({ file: f, size: files[f].length })),
    null,
    2,
  ),
);
console.log('Vygenerováno:', Object.keys(files).join(', '));
