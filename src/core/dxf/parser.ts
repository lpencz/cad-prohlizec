// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 CAD prohlížeč contributors
//
// Parser DXF → společný datový model (Drawing).

import { LoadError } from '../errors';
import {
  type Block,
  type DimensionEntity,
  type Drawing,
  type Entity,
  type EntityBase,
  type FaceEntity,
  type HAlign,
  type HatchEdge,
  type HatchEntity,
  type HatchLoop,
  type HatchPatternLine,
  type InsertEntity,
  type Layout,
  type MLeaderEntity,
  type PolyVertex,
  type TextEntity,
  type VAlign,
  type Vec2,
  type Vec3,
  COLOR_BYLAYER,
  LW_BYLAYER,
  defaultLayer,
  emptyDrawing,
} from '../model/types';
import { decodeSpecialCodes } from './encoding';
import { type GroupStream, tokenize } from './tokenizer';

/** Jeden záznam DXF (od kódu 0 po další kód 0). */
class Rec {
  constructor(
    public type: string,
    public codes: number[],
    public vals: string[],
  ) {}

  has(code: number): boolean {
    return this.codes.indexOf(code) >= 0;
  }
  str(code: number, def = ''): string {
    const i = this.codes.indexOf(code);
    return i >= 0 ? this.vals[i] : def;
  }
  num(code: number, def = 0): number {
    const i = this.codes.indexOf(code);
    if (i < 0) return def;
    const v = parseFloat(this.vals[i]);
    return Number.isFinite(v) ? v : def;
  }
  int(code: number, def = 0): number {
    const i = this.codes.indexOf(code);
    if (i < 0) return def;
    const v = parseInt(this.vals[i], 10);
    return Number.isFinite(v) ? v : def;
  }
  vec(code: number, def?: Vec3): Vec3 {
    const i = this.codes.indexOf(code);
    if (i < 0) return def ?? { x: 0, y: 0, z: 0 };
    return {
      x: this.num(code),
      y: this.num(code + 10),
      z: this.num(code + 20),
    };
  }
  /** Hodnota kódu, který následuje po určitém indexu. */
  numAfter(start: number, code: number, def = 0): number {
    for (let i = start; i < this.codes.length; i++) {
      if (this.codes[i] === code) {
        const v = parseFloat(this.vals[i]);
        return Number.isFinite(v) ? v : def;
      }
    }
    return def;
  }
}

class Reader {
  i = 0;
  constructor(public s: GroupStream) {}
  get done(): boolean {
    return this.i >= this.s.length;
  }
  code(): number {
    return this.s.codes[this.i];
  }
  value(): string {
    return this.s.values[this.i];
  }
  /** Přečte záznam začínající aktuálním kódem 0. */
  record(): Rec {
    const type = this.value();
    this.i++;
    const codes: number[] = [];
    const vals: string[] = [];
    while (this.i < this.s.length && this.s.codes[this.i] !== 0) {
      codes.push(this.s.codes[this.i]);
      vals.push(this.s.values[this.i]);
      this.i++;
    }
    return new Rec(type, codes, vals);
  }
  /** Přeskočí na další kód 0. */
  skipToNext(): void {
    this.i++;
    while (this.i < this.s.length && this.s.codes[this.i] !== 0) this.i++;
  }
  atZero(value: string): boolean {
    return this.s.codes[this.i] === 0 && this.s.values[this.i] === value;
  }
}

export interface ParseProgress {
  (fraction: number, stage: 'tokenize' | 'parse'): void;
}

export function parseDxf(bytes: Uint8Array, onProgress?: ParseProgress): Drawing {
  const stream = tokenize(bytes, (f) => onProgress?.(f, 'tokenize'));
  return parseStream(stream, onProgress);
}

interface LayoutObj {
  name: string;
  tabOrder: number;
  blockRecord: string;
  limMin: Vec2;
  limMax: Vec2;
}

export function parseStream(stream: GroupStream, onProgress?: ParseProgress): Drawing {
  const d = emptyDrawing('DXF');
  const r = new Reader(stream);
  const blockRecordNames = new Map<string, string>(); // handle → název
  const layoutObjs: LayoutObj[] = [];
  const entitiesSection: Entity[] = [];
  let sawSection = false;
  const progressStep = Math.max(1, Math.floor(stream.length / 100));
  let lastReport = 0;
  const report = () => {
    if (onProgress && r.i - lastReport > progressStep) {
      lastReport = r.i;
      onProgress(r.i / stream.length, 'parse');
    }
  };

  while (!r.done) {
    if (r.code() !== 0) {
      r.i++;
      continue;
    }
    const v = r.value();
    if (v === 'EOF') break;
    if (v !== 'SECTION') {
      r.skipToNext();
      continue;
    }
    sawSection = true;
    r.i++;
    // Název sekce (kód 2)
    const name = r.code() === 2 ? r.value() : '';
    r.i++;
    switch (name) {
      case 'HEADER':
        parseHeader(r, d);
        break;
      case 'TABLES':
        parseTables(r, d, blockRecordNames);
        break;
      case 'BLOCKS':
        parseBlocks(r, d, report);
        break;
      case 'ENTITIES':
        readEntities(r, entitiesSection, d, 'ENDSEC', report);
        break;
      case 'OBJECTS':
        parseObjects(r, layoutObjs);
        break;
      default:
        while (!r.done && !r.atZero('ENDSEC')) r.i++;
    }
    if (r.atZero('ENDSEC')) r.i++;
  }

  if (!sawSection) throw new LoadError('unknownFormat');

  buildLayouts(d, entitiesSection, layoutObjs, blockRecordNames);
  ensureLayers(d);
  return d;
}

// ---------------------------------------------------------------------------
// HEADER

function parseHeader(r: Reader, d: Drawing): void {
  let varName = '';
  const point: Record<string, Vec3> = {};
  while (!r.done && !r.atZero('ENDSEC')) {
    const c = r.code();
    const v = r.value();
    if (c === 9) {
      varName = v;
    } else {
      switch (varName) {
        case '$ACADVER':
          if (c === 1) d.header.version = v;
          break;
        case '$DWGCODEPAGE':
          if (c === 3) d.header.codepage = v;
          break;
        case '$INSUNITS':
          d.header.insUnits = parseInt(v, 10) || 0;
          break;
        case '$LTSCALE':
          d.header.ltscale = parseFloat(v) || 1;
          break;
        case '$PDMODE':
          d.header.pdmode = parseInt(v, 10) || 0;
          break;
        case '$PDSIZE':
          d.header.pdsize = parseFloat(v) || 0;
          break;
        case '$MEASUREMENT':
          d.header.measurement = parseInt(v, 10);
          break;
        case '$DIMSCALE':
          d.header.dimScale = parseFloat(v) || 1;
          break;
        case '$EXTMIN':
        case '$EXTMAX': {
          const p = (point[varName] ??= { x: 0, y: 0, z: 0 });
          if (c === 10) p.x = parseFloat(v);
          if (c === 20) p.y = parseFloat(v);
          if (c === 30) p.z = parseFloat(v);
          break;
        }
      }
    }
    r.i++;
  }
  if (point.$EXTMIN && point.$EXTMAX) {
    d.header.extMin = point.$EXTMIN;
    d.header.extMax = point.$EXTMAX;
  }
}

// ---------------------------------------------------------------------------
// TABLES

function parseTables(r: Reader, d: Drawing, blockRecordNames: Map<string, string>): void {
  while (!r.done && !r.atZero('ENDSEC')) {
    if (r.code() !== 0) {
      r.i++;
      continue;
    }
    const rec = r.record();
    switch (rec.type) {
      case 'LAYER': {
        const name = rec.str(2);
        if (!name) break;
        const color = rec.int(62, 7);
        const flags = rec.int(70, 0);
        d.layers.set(name, {
          name,
          handle: rec.str(5) || undefined,
          color: Math.abs(color) || 7,
          trueColor: rec.has(420) ? rec.int(420) & 0xffffff : undefined,
          linetype: (rec.str(6) || 'CONTINUOUS').toUpperCase(),
          lineweight: rec.int(370, -3),
          off: color < 0,
          frozen: (flags & 1) !== 0,
          locked: (flags & 4) !== 0,
          plot: rec.int(290, 1) !== 0,
        });
        break;
      }
      case 'LTYPE': {
        const name = rec.str(2).toUpperCase();
        if (!name) break;
        const pattern: number[] = [];
        for (let i = 0; i < rec.codes.length; i++) if (rec.codes[i] === 49) pattern.push(parseFloat(rec.vals[i]) || 0);
        d.linetypes.set(name, {
          name,
          description: rec.str(3),
          pattern,
          totalLength: rec.num(40, pattern.reduce((a, b) => a + Math.abs(b), 0)),
        });
        break;
      }
      case 'STYLE': {
        const name = rec.str(2);
        if (!name) break;
        const font = rec.str(3);
        // TrueType font může být uveden i v rozšířených datech (1000) – stačí přípona.
        const xFont = rec.str(1000);
        d.styles.set(name.toUpperCase(), {
          name,
          font: font || xFont,
          bigFont: rec.str(4),
          fixedHeight: rec.num(40, 0),
          widthFactor: rec.num(41, 1) || 1,
          oblique: rec.num(50, 0),
          isTrueType: /\.(ttf|otf|ttc)$/i.test(font) || (!font && !!xFont),
        });
        break;
      }
      case 'BLOCK_RECORD': {
        const handle = rec.str(5);
        const name = rec.str(2);
        if (handle && name) blockRecordNames.set(handle.toUpperCase(), name);
        break;
      }
    }
  }
}

// ---------------------------------------------------------------------------
// BLOCKS

function parseBlocks(r: Reader, d: Drawing, report: () => void): void {
  while (!r.done && !r.atZero('ENDSEC')) {
    if (!r.atZero('BLOCK')) {
      r.i++;
      continue;
    }
    const rec = r.record();
    const name = rec.str(2) || rec.str(3);
    const flags = rec.int(70, 0);
    const block: Block = {
      name,
      base: rec.vec(10),
      flags,
      entities: [],
      isXref: (flags & 4) !== 0 || (flags & 8) !== 0,
    };
    readEntities(r, block.entities, d, 'ENDBLK', report);
    if (r.atZero('ENDBLK')) r.skipToNext();
    if (name) d.blocks.set(name.toUpperCase(), block);
  }
}

// ---------------------------------------------------------------------------
// OBJECTS (rozvržení)

function parseObjects(r: Reader, layouts: LayoutObj[]): void {
  while (!r.done && !r.atZero('ENDSEC')) {
    if (!r.atZero('LAYOUT')) {
      r.skipToNext();
      continue;
    }
    const rec = r.record();
    // 330 za subtřídou AcDbLayout ukazuje na BLOCK_RECORD rozvržení.
    let blockRecord = '';
    let inLayout = false;
    const limMin = { x: 0, y: 0 };
    const limMax = { x: 0, y: 0 };
    let name = '';
    let tabOrder = 0;
    for (let i = 0; i < rec.codes.length; i++) {
      const c = rec.codes[i];
      const v = rec.vals[i];
      if (c === 100 && v === 'AcDbLayout') inLayout = true;
      if (!inLayout) continue;
      if (c === 1) name = v;
      else if (c === 71) tabOrder = parseInt(v, 10) || 0;
      else if (c === 330) blockRecord = v.toUpperCase();
      else if (c === 10) limMin.x = parseFloat(v);
      else if (c === 20) limMin.y = parseFloat(v);
      else if (c === 11) limMax.x = parseFloat(v);
      else if (c === 21) limMax.y = parseFloat(v);
    }
    if (name) layouts.push({ name, tabOrder, blockRecord, limMin, limMax });
  }
}

function buildLayouts(
  d: Drawing,
  entitiesSection: Entity[],
  layoutObjs: LayoutObj[],
  blockRecordNames: Map<string, string>,
): void {
  const model = d.layouts[0];
  const activePaper: Entity[] = [];
  for (const e of entitiesSection) (e.paperSpace ? activePaper : model.entities).push(e);
  // Entity v bloku *Model_Space (některé exportéry je tam ukládají).
  const ms = d.blocks.get('*MODEL_SPACE');
  if (ms && ms.entities.length && model.entities.length === 0) model.entities.push(...ms.entities);

  const papers: Layout[] = [];
  for (const lo of layoutObjs) {
    if (lo.name.toUpperCase() === 'MODEL') continue;
    const blockName = (blockRecordNames.get(lo.blockRecord) ?? '').toUpperCase();
    let entities: Entity[];
    if (blockName === '*PAPER_SPACE' || (!blockName && papers.length === 0)) entities = activePaper;
    else entities = d.blocks.get(blockName)?.entities ?? [];
    papers.push({
      name: lo.name,
      tabOrder: lo.tabOrder || papers.length + 1,
      isModel: false,
      entities,
      limMin: lo.limMin,
      limMax: lo.limMax,
    });
  }
  if (papers.length === 0 && activePaper.length > 0) {
    papers.push({ name: 'Layout1', tabOrder: 1, isModel: false, entities: activePaper });
  }
  papers.sort((a, b) => a.tabOrder - b.tabOrder);
  d.layouts.push(...papers);
}

function ensureLayers(d: Drawing): void {
  const visit = (list: Entity[]) => {
    for (const e of list) {
      if (!d.layers.has(e.layer)) d.layers.set(e.layer, defaultLayer(e.layer));
      if (e.type === 'INSERT') for (const a of e.attribs) if (!d.layers.has(a.layer)) d.layers.set(a.layer, defaultLayer(a.layer));
    }
  };
  for (const l of d.layouts) visit(l.entities);
  for (const b of d.blocks.values()) visit(b.entities);
}

// ---------------------------------------------------------------------------
// ENTITIES

function readEntities(r: Reader, out: Entity[], d: Drawing, endMarker: string, report: () => void): void {
  while (!r.done) {
    if (r.code() !== 0) {
      r.i++;
      continue;
    }
    const t = r.value();
    if (t === endMarker || t === 'ENDSEC' || t === 'EOF') return;
    report();
    const rec = r.record();
    try {
      if (rec.type === 'POLYLINE') {
        const vertices: Rec[] = [];
        while (r.atZero('VERTEX')) vertices.push(r.record());
        if (r.atZero('SEQEND')) r.skipToNext();
        const e = convertPolyline(rec, vertices);
        if (e) out.push(e);
        continue;
      }
      if (rec.type === 'INSERT') {
        const attribs: TextEntity[] = [];
        if (rec.int(66, 0) === 1) {
          while (r.atZero('ATTRIB') || r.atZero('ATTDEF')) {
            const a = convertText(r.record());
            if (a) attribs.push(a);
          }
          if (r.atZero('SEQEND')) r.skipToNext();
        }
        out.push(convertInsert(rec, attribs));
        continue;
      }
      const e = convertEntity(rec, d);
      if (e) out.push(e);
    } catch (err) {
      d.warnings.push(`Entitu ${rec.type} se nepodařilo načíst: ${(err as Error).message}`);
    }
  }
}

function base(rec: Rec): EntityBase {
  const b: EntityBase = {
    layer: rec.str(8, '0') || '0',
    color: rec.int(62, COLOR_BYLAYER),
    linetype: (rec.str(6) || 'BYLAYER').toUpperCase(),
    lineweight: rec.int(370, LW_BYLAYER),
    ltscale: rec.num(48, 1) || 1,
  };
  const h = rec.str(5);
  if (h) b.handle = h;
  if (rec.has(420)) b.trueColor = rec.int(420) & 0xffffff;
  if (rec.int(67, 0) === 1) b.paperSpace = true;
  if (rec.int(60, 0) === 1) b.invisible = true;
  if (rec.has(210) || rec.has(230)) {
    const ex = { x: rec.num(210), y: rec.num(220), z: rec.num(230, 1) };
    if (Math.abs(ex.x) > 1e-12 || Math.abs(ex.y) > 1e-12 || ex.z < 0) b.extrusion = ex;
  }
  return b;
}

function cleanText(s: string): string {
  return decodeSpecialCodes(s);
}

function convertEntity(rec: Rec, d: Drawing): Entity | null {
  switch (rec.type) {
    case 'LINE':
      return { ...base(rec), type: 'LINE', p1: rec.vec(10), p2: rec.vec(11) };
    case 'POINT':
      return { ...base(rec), type: 'POINT', p: rec.vec(10) };
    case 'CIRCLE':
      return { ...base(rec), type: 'CIRCLE', center: rec.vec(10), radius: rec.num(40) };
    case 'ARC':
      return {
        ...base(rec),
        type: 'ARC',
        center: rec.vec(10),
        radius: rec.num(40),
        startAngle: rec.num(50),
        endAngle: rec.num(51, 360),
      };
    case 'ELLIPSE':
      return {
        ...base(rec),
        type: 'ELLIPSE',
        center: rec.vec(10),
        majorAxis: rec.vec(11),
        ratio: rec.num(40, 1),
        startParam: rec.num(41, 0),
        endParam: rec.num(42, Math.PI * 2),
      };
    case 'LWPOLYLINE':
      return convertLwPolyline(rec);
    case 'SPLINE':
      return convertSpline(rec);
    case 'TEXT':
    case 'ATTDEF':
      return convertText(rec);
    case 'MTEXT':
      return convertMText(rec);
    case 'DIMENSION':
      return convertDimension(rec);
    case 'HATCH':
      return convertHatch(rec);
    case 'SOLID':
    case 'TRACE':
    case '3DFACE': {
      const p1 = rec.vec(10);
      const p2 = rec.vec(11, p1);
      const p3 = rec.vec(12, p2);
      const p4 = rec.vec(13, p3);
      const f: FaceEntity = { ...base(rec), type: rec.type, points: [p1, p2, p3, p4] };
      if (rec.type === '3DFACE') {
        f.edgeFlags = rec.int(70, 0);
        delete f.extrusion; // 3DFACE je ve WCS
      }
      return f;
    }
    case 'LEADER': {
      const vertices: Vec3[] = [];
      for (let i = 0; i < rec.codes.length; i++) {
        if (rec.codes[i] === 10) {
          vertices.push({ x: parseFloat(rec.vals[i]), y: rec.numAfter(i, 20), z: rec.numAfter(i, 30) });
        }
      }
      const b = base(rec);
      delete b.extrusion;
      return { ...b, type: 'LEADER', vertices, arrow: rec.int(71, 1) === 1 };
    }
    case 'MULTILEADER':
    case 'MLEADER':
      return convertMLeader(rec);
    case 'VIEWPORT': {
      const frozen: string[] = [];
      for (let i = 0; i < rec.codes.length; i++) if (rec.codes[i] === 331) frozen.push(rec.vals[i].toUpperCase());
      return {
        ...base(rec),
        type: 'VIEWPORT',
        center: rec.vec(10),
        width: rec.num(40),
        height: rec.num(41),
        id: rec.int(69, 2),
        status: rec.int(68, 1),
        viewCenter: { x: rec.num(12), y: rec.num(22) },
        viewTarget: rec.vec(17),
        viewHeight: rec.num(45, 1),
        twist: rec.num(51, 0),
        frozenLayerHandles: frozen,
        flags: rec.int(90, 0),
      };
    }
    case 'ACAD_TABLE': {
      // Tabulka je vykreslená v anonymním bloku (*T…) – zobrazí se jako jeho vložení
      const block = rec.str(2);
      if (!block) {
        d.unsupported[rec.type] = (d.unsupported[rec.type] ?? 0) + 1;
        return null;
      }
      const dir = rec.has(11) ? rec.vec(11) : { x: 1, y: 0, z: 0 };
      return {
        ...base(rec),
        type: 'INSERT',
        block,
        position: rec.vec(10),
        scale: { x: 1, y: 1, z: 1 },
        rotation: (Math.atan2(dir.y, dir.x) * 180) / Math.PI,
        columns: 1,
        rows: 1,
        columnSpacing: 0,
        rowSpacing: 0,
        attribs: [],
      };
    }
    case 'IMAGE': {
      // Rastrové obrázky se nenačítají (externí soubory) – vykreslí se jejich rámeček
      d.unsupported[rec.type] = (d.unsupported[rec.type] ?? 0) + 1;
      const p = rec.vec(10);
      const u = rec.vec(11);
      const v = rec.vec(12);
      const w = rec.num(13, 0);
      const h = rec.num(23, 0);
      if (!(w > 0 && h > 0)) return null;
      const ux = u.x * w,
        uy = u.y * w,
        vx = v.x * h,
        vy = v.y * h;
      const b = base(rec);
      delete b.extrusion;
      return {
        ...b,
        type: 'POLYLINE',
        vertices: [
          { x: p.x, y: p.y, bulge: 0 },
          { x: p.x + ux, y: p.y + uy, bulge: 0 },
          { x: p.x + ux + vx, y: p.y + uy + vy, bulge: 0 },
          { x: p.x + vx, y: p.y + vy, bulge: 0 },
        ],
        closed: true,
        elevation: p.z,
      };
    }
    case 'SEQEND':
    case 'VERTEX':
    case 'ATTRIB':
      return null;
    default:
      d.unsupported[rec.type] = (d.unsupported[rec.type] ?? 0) + 1;
      return null;
  }
}

function convertLwPolyline(rec: Rec): Entity {
  const vertices: PolyVertex[] = [];
  let cur: PolyVertex | null = null;
  for (let i = 0; i < rec.codes.length; i++) {
    const c = rec.codes[i];
    const v = parseFloat(rec.vals[i]);
    if (c === 10) {
      cur = { x: v, y: 0, bulge: 0 };
      vertices.push(cur);
    } else if (cur) {
      if (c === 20) cur.y = v;
      else if (c === 42) cur.bulge = v || 0;
      else if (c === 40) cur.startWidth = v;
      else if (c === 41) cur.endWidth = v;
    }
  }
  return {
    ...base(rec),
    type: 'POLYLINE',
    vertices,
    closed: (rec.int(70, 0) & 1) !== 0,
    constantWidth: rec.num(43, 0) || undefined,
    elevation: rec.num(38, 0),
  };
}

function convertPolyline(rec: Rec, vertexRecs: Rec[]): Entity | null {
  const flags = rec.int(70, 0);
  const b = base(rec);
  // Polyface mesh
  if (flags & 64) {
    const pts: Vec3[] = [];
    const edges: number[] = [];
    // Vrcholy mají příznak 64 (+128), záznamy ploch jen 128.
    for (const v of vertexRecs) if (v.int(70, 0) & 64) pts.push(v.vec(10));
    for (const v of vertexRecs) {
      const vf = v.int(70, 0);
      if (vf & 128 && !(vf & 64)) {
        const idx = [v.int(71), v.int(72), v.int(73), v.int(74)].filter((n) => n !== 0);
        for (let k = 0; k < idx.length; k++) {
          const a = idx[k];
          const c = idx[(k + 1) % idx.length];
          if (a < 0) continue; // neviditelná hrana
          const pa = pts[Math.abs(a) - 1];
          const pc = pts[Math.abs(c) - 1];
          if (pa && pc) edges.push(pa.x, pa.y, pc.x, pc.y);
        }
      }
    }
    delete b.extrusion;
    return { ...b, type: 'MESH', edges };
  }
  // Polygon mesh M×N
  if (flags & 16) {
    const m = rec.int(71, 0);
    const n = rec.int(72, 0);
    const pts = vertexRecs.map((v) => v.vec(10));
    const edges: number[] = [];
    if (m > 0 && n > 0 && pts.length >= m * n) {
      for (let i = 0; i < m; i++)
        for (let j = 0; j < n; j++) {
          const p = pts[i * n + j];
          if (j + 1 < n || flags & 32) {
            const q = pts[i * n + ((j + 1) % n)];
            edges.push(p.x, p.y, q.x, q.y);
          }
          if (i + 1 < m || flags & 1) {
            const q = pts[((i + 1) % m) * n + j];
            edges.push(p.x, p.y, q.x, q.y);
          }
        }
    }
    delete b.extrusion;
    return { ...b, type: 'MESH', edges };
  }
  const is3d = (flags & 8) !== 0;
  const vertices: PolyVertex[] = [];
  for (const v of vertexRecs) {
    const vf = v.int(70, 0);
    if (vf & 16) continue; // řídicí bod spline – nekreslí se
    const p = v.vec(10);
    vertices.push({
      x: p.x,
      y: p.y,
      z: p.z,
      bulge: v.num(42, 0),
      startWidth: v.has(40) ? v.num(40) : undefined,
      endWidth: v.has(41) ? v.num(41) : undefined,
    });
  }
  if (is3d) delete b.extrusion;
  return {
    ...b,
    type: 'POLYLINE',
    vertices,
    closed: (flags & 1) !== 0,
    is3d,
    constantWidth: rec.num(40, 0) && rec.num(40) === rec.num(41) ? rec.num(40) : undefined,
    elevation: rec.vec(10).z,
  };
}

function convertSpline(rec: Rec): Entity {
  const knots: number[] = [];
  const weights: number[] = [];
  const cps: Vec3[] = [];
  const fits: Vec3[] = [];
  for (let i = 0; i < rec.codes.length; i++) {
    const c = rec.codes[i];
    if (c === 40) knots.push(parseFloat(rec.vals[i]));
    else if (c === 41) weights.push(parseFloat(rec.vals[i]));
    else if (c === 10) cps.push({ x: parseFloat(rec.vals[i]), y: rec.numAfter(i, 20), z: rec.numAfter(i, 30) });
    else if (c === 11) fits.push({ x: parseFloat(rec.vals[i]), y: rec.numAfter(i, 21), z: rec.numAfter(i, 31) });
  }
  const b = base(rec);
  delete b.extrusion; // SPLINE je ve WCS
  return {
    ...b,
    type: 'SPLINE',
    degree: rec.int(71, 3),
    closed: (rec.int(70, 0) & 1) !== 0,
    knots,
    controlPoints: cps,
    weights: weights.length === cps.length ? weights : undefined,
    fitPoints: fits,
  };
}

function convertText(rec: Rec): TextEntity {
  const isAttr = rec.type === 'ATTRIB' || rec.type === 'ATTDEF';
  const type = rec.type === 'ATTRIB' ? 'ATTRIB' : rec.type === 'ATTDEF' ? 'ATTDEF' : 'TEXT';
  const e: TextEntity = {
    ...base(rec),
    type,
    text: cleanText(rec.str(1)),
    position: rec.vec(10),
    alignPoint: rec.has(11) ? rec.vec(11) : undefined,
    height: rec.num(40, 1),
    rotation: rec.num(50, 0),
    widthFactor: rec.num(41, 1) || 1,
    oblique: rec.num(51, 0),
    style: rec.str(7, 'STANDARD'),
    hAlign: clampInt(rec.int(72, 0), 0, 5) as HAlign,
    vAlign: clampInt(rec.int(isAttr ? 74 : 73, 0), 0, 3) as VAlign,
    generation: rec.int(71, 0),
  };
  if (isAttr) {
    e.tag = rec.str(2);
    if (rec.int(70, 0) & 1) e.invisible = true;
  }
  return e;
}

function clampInt(v: number, min: number, max: number): number {
  return v < min || v > max ? min : v;
}

function convertMText(rec: Rec): Entity {
  let text = '';
  for (let i = 0; i < rec.codes.length; i++) if (rec.codes[i] === 3) text += rec.vals[i];
  text += rec.str(1);
  // U MTEXT je kód 50 v radiánech (na rozdíl od TEXT).
  let rotation = (rec.num(50, 0) * 180) / Math.PI;
  if (rec.has(11)) {
    const dx = rec.num(11);
    const dy = rec.num(21);
    if (dx !== 0 || dy !== 0) rotation = (Math.atan2(dy, dx) * 180) / Math.PI;
  }
  return {
    ...base(rec),
    type: 'MTEXT',
    text,
    position: rec.vec(10),
    height: rec.num(40, 1),
    width: rec.num(41, 0),
    rotation,
    attachment: rec.int(71, 1),
    lineSpacing: rec.num(44, 1) || 1,
    style: rec.str(7, 'STANDARD'),
  };
}

function convertInsert(rec: Rec, attribs: TextEntity[]): InsertEntity {
  return {
    ...base(rec),
    type: 'INSERT',
    block: rec.str(2),
    position: rec.vec(10),
    scale: { x: rec.num(41, 1), y: rec.num(42, 1), z: rec.num(43, 1) },
    rotation: rec.num(50, 0),
    columns: Math.max(1, rec.int(70, 1)),
    rows: Math.max(1, rec.int(71, 1)),
    columnSpacing: rec.num(44, 0),
    rowSpacing: rec.num(45, 0),
    attribs,
  };
}

function convertDimension(rec: Rec): DimensionEntity {
  const defPoints: Vec3[] = [];
  for (const c of [10, 13, 14, 15, 16]) if (rec.has(c)) defPoints.push(rec.vec(c));
  const b = base(rec);
  return {
    ...b,
    type: 'DIMENSION',
    block: rec.str(2),
    text: cleanText(rec.str(1)),
    measurement: rec.has(42) ? rec.num(42) : undefined,
    textPosition: rec.has(11) ? rec.vec(11) : undefined,
    defPoints,
    dimType: rec.int(70, 0),
  };
}

function convertHatch(rec: Rec): HatchEntity {
  const codes = rec.codes;
  const vals = rec.vals;
  const n = codes.length;
  const f = (i: number) => parseFloat(vals[i]) || 0;
  const int = (i: number) => parseInt(vals[i], 10) || 0;
  const loops: HatchLoop[] = [];
  const patternLines: HatchPatternLine[] = [];
  let i = 0;
  // Najdi začátek dat AcDbHatch
  while (i < n && !(codes[i] === 100 && vals[i] === 'AcDbHatch')) i++;
  if (i >= n) i = 0;

  let pattern = '';
  let solid = false;
  let elevation = 0;
  let patternAngle = 0;
  let patternScale = 1;

  const expect = (code: number): boolean => i < n && codes[i] === code;

  for (; i < n; i++) {
    const c = codes[i];
    if (c === 30) elevation = f(i);
    else if (c === 2) pattern = vals[i];
    else if (c === 70) solid = int(i) === 1;
    else if (c === 91) {
      const loopCount = int(i);
      i++;
      for (let l = 0; l < loopCount && i < n; l++) {
        // Najdi 92 (typ smyčky)
        while (i < n && codes[i] !== 92) i++;
        if (i >= n) break;
        const flags = int(i);
        i++;
        const loop: HatchLoop = { flags };
        if (flags & 2) {
          // Polyline smyčka: 72 bulge?, 73 uzavřená, 93 počet
          let hasBulge = false;
          let count = 0;
          while (i < n && codes[i] !== 10) {
            if (codes[i] === 72) hasBulge = int(i) !== 0;
            else if (codes[i] === 73) loop.closed = int(i) !== 0;
            else if (codes[i] === 93) count = int(i);
            i++;
          }
          const verts: PolyVertex[] = [];
          for (let k = 0; k < count && i < n; k++) {
            const v: PolyVertex = { x: 0, y: 0, bulge: 0 };
            if (expect(10)) v.x = f(i++);
            if (expect(20)) v.y = f(i++);
            if (hasBulge && expect(42)) v.bulge = f(i++);
            verts.push(v);
          }
          loop.polyline = verts;
        } else {
          while (i < n && codes[i] !== 93) i++;
          const edgeCount = int(i);
          i++;
          const edges: HatchEdge[] = [];
          for (let k = 0; k < edgeCount && i < n; k++) {
            while (i < n && codes[i] !== 72) i++;
            const et = int(i);
            i++;
            const read = (code: number, def = 0): number => {
              if (expect(code)) return f(i++);
              return def;
            };
            if (et === 1) {
              const x1 = read(10);
              const y1 = read(20);
              const x2 = read(11);
              const y2 = read(21);
              edges.push({ type: 'line', x1, y1, x2, y2 });
            } else if (et === 2) {
              const cx = read(10);
              const cy = read(20);
              const r = read(40);
              const start = read(50);
              const end = read(51);
              const ccw = read(73, 1) !== 0;
              edges.push({ type: 'arc', cx, cy, r, start, end, ccw });
            } else if (et === 3) {
              const cx = read(10);
              const cy = read(20);
              const mx = read(11);
              const my = read(21);
              const ratio = read(40, 1);
              const start = read(50);
              const end = read(51);
              const ccw = read(73, 1) !== 0;
              edges.push({ type: 'ellipse', cx, cy, mx, my, ratio, start, end, ccw });
            } else if (et === 4) {
              const degree = read(94, 3);
              const rational = read(73, 0) !== 0;
              read(74, 0);
              const nk = read(95, 0);
              const nc = read(96, 0);
              const knots: number[] = [];
              for (let q = 0; q < nk && expect(40); q++) knots.push(read(40));
              const cps: Vec2[] = [];
              const weights: number[] = [];
              for (let q = 0; q < nc && expect(10); q++) {
                const x = read(10);
                const y = read(20);
                cps.push({ x, y });
                if (rational && expect(42)) weights.push(read(42));
              }
              const fits: Vec2[] = [];
              if (expect(97)) {
                const nf = read(97, 0);
                for (let q = 0; q < nf && expect(11); q++) {
                  const x = read(11);
                  const y = read(21);
                  fits.push({ x, y });
                }
                if (expect(12)) {
                  read(12);
                  read(22);
                }
                if (expect(13)) {
                  read(13);
                  read(23);
                }
              }
              edges.push({
                type: 'spline',
                degree,
                knots,
                controlPoints: cps,
                weights: weights.length === cps.length ? weights : undefined,
                fitPoints: fits.length ? fits : undefined,
              });
            }
          }
          loop.edges = edges;
        }
        // Zdrojové objekty hranice: 97 počet, 330 handly
        if (expect(97)) {
          const ns = int(i);
          i++;
          for (let q = 0; q < ns && expect(330); q++) i++;
        }
        loops.push(loop);
      }
      i--; // smyčka for ještě inkrementuje
    } else if (c === 52) patternAngle = f(i);
    else if (c === 41) patternScale = f(i) || 1;
    else if (c === 78) {
      const count = int(i);
      i++;
      for (let k = 0; k < count && i < n; k++) {
        const line: HatchPatternLine = { angle: 0, base: { x: 0, y: 0 }, offset: { x: 0, y: 0 }, dashes: [] };
        if (expect(53)) line.angle = f(i++);
        if (expect(43)) line.base.x = f(i++);
        if (expect(44)) line.base.y = f(i++);
        if (expect(45)) line.offset.x = f(i++);
        if (expect(46)) line.offset.y = f(i++);
        let nd = 0;
        if (expect(79)) nd = int(i++);
        for (let q = 0; q < nd && expect(49); q++) line.dashes.push(f(i++));
        patternLines.push(line);
      }
      i--;
    } else if (c === 450) {
      // Gradientová výplň – zobrazíme jako plnou
      if (int(i) !== 0) solid = true;
    }
  }
  return {
    ...base(rec),
    type: 'HATCH',
    pattern,
    solid,
    loops,
    patternLines,
    patternAngle,
    patternScale,
    elevation,
  };
}

function convertMLeader(rec: Rec): MLeaderEntity {
  const codes = rec.codes;
  const vals = rec.vals;
  let text = '';
  let textPosition: Vec3 | undefined;
  let textHeight = 0;
  let textAttachment = 1;
  let textWidth = 0;
  let textRotation = 0;
  let arrowSize = 0;
  const leaders: Vec3[][] = [];
  let inContext = false;
  let inLeader = false;
  let inLine = false;
  let leaderLast: Vec3 | null = null;
  let line: Vec3[] = [];
  let sawHeight = false;
  for (let i = 0; i < codes.length; i++) {
    const c = codes[i];
    const v = vals[i];
    if (c === 300 && v === 'CONTEXT_DATA{') {
      inContext = true;
      continue;
    }
    if (c === 302 && v === 'LEADER{') {
      inLeader = true;
      leaderLast = null;
      continue;
    }
    if (c === 304 && v === 'LEADER_LINE{') {
      inLine = true;
      line = [];
      continue;
    }
    if (c === 305 && inLine) {
      inLine = false;
      if (leaderLast) line.push(leaderLast);
      if (line.length > 1) leaders.push(line);
      continue;
    }
    if (c === 303 && inLeader) {
      inLeader = false;
      continue;
    }
    if (c === 301) {
      inContext = false;
      continue;
    }
    if (!inContext) continue;
    if (inLine) {
      if (c === 10) line.push({ x: parseFloat(v), y: rec.numAfter(i, 20), z: 0 });
      continue;
    }
    if (inLeader) {
      if (c === 10) leaderLast = { x: parseFloat(v), y: rec.numAfter(i, 20), z: 0 };
      continue;
    }
    if (c === 41 && !sawHeight) {
      textHeight = parseFloat(v) || 0;
      sawHeight = true;
    } else if (c === 140) arrowSize = parseFloat(v) || 0;
    else if (c === 304) text = v;
    else if (c === 12) textPosition = { x: parseFloat(v), y: rec.numAfter(i, 22), z: 0 };
    else if (c === 171) textAttachment = parseInt(v, 10) || 1;
    else if (c === 43) textWidth = parseFloat(v) || 0;
    else if (c === 42) textRotation = ((parseFloat(v) || 0) * 180) / Math.PI;
  }
  const b = base(rec);
  delete b.extrusion;
  return {
    ...b,
    type: 'MULTILEADER',
    text,
    textPosition,
    textHeight: textHeight || 2.5,
    textAttachment,
    textWidth,
    textRotation,
    leaders,
    arrowSize,
  };
}
