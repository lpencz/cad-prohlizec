// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 CAD prohlížeč contributors
//
// Společný interní datový model výkresu. Do tohoto modelu převádí soubory
// jak DXF parser, tak adaptér LibreDWG. Nad modelem pracuje stavba geometrie,
// hladiny i index textů.

export interface Vec2 {
  x: number;
  y: number;
}

export interface Vec3 extends Vec2 {
  z: number;
}

/** Barva ACI: 0 = ByBlock, 256 = ByLayer, 1–255 = index palety. */
export const COLOR_BYBLOCK = 0;
export const COLOR_BYLAYER = 256;

/** Tloušťka čáry v setinách mm; záporné hodnoty jsou speciální. */
export const LW_BYLAYER = -1;
export const LW_BYBLOCK = -2;
export const LW_DEFAULT = -3;

export interface EntityBase {
  handle?: string;
  layer: string;
  /** ACI index (0 ByBlock, 256 ByLayer). */
  color: number;
  /** True color 0xRRGGBB, pokud je nastavena (má přednost před ACI). */
  trueColor?: number;
  /** Název typu čáry, BYLAYER/BYBLOCK/CONTINUOUS… (velkými písmeny). */
  linetype: string;
  lineweight: number;
  ltscale: number;
  /** Normála OCS (výchozí 0,0,1). */
  extrusion?: Vec3;
  /** Entita je v paper space (DXF kód 67). */
  paperSpace?: boolean;
  invisible?: boolean;
}

export interface LineEntity extends EntityBase {
  type: 'LINE';
  p1: Vec3;
  p2: Vec3;
}

export interface PointEntity extends EntityBase {
  type: 'POINT';
  p: Vec3;
}

export interface CircleEntity extends EntityBase {
  type: 'CIRCLE';
  center: Vec3;
  radius: number;
}

export interface ArcEntity extends EntityBase {
  type: 'ARC';
  center: Vec3;
  radius: number;
  /** Úhly ve stupních. */
  startAngle: number;
  endAngle: number;
}

export interface EllipseEntity extends EntityBase {
  type: 'ELLIPSE';
  center: Vec3;
  /** Koncový bod hlavní poloosy relativně ke středu (WCS). */
  majorAxis: Vec3;
  ratio: number;
  /** Parametry v radiánech. */
  startParam: number;
  endParam: number;
}

export interface PolyVertex {
  x: number;
  y: number;
  z?: number;
  bulge: number;
  startWidth?: number;
  endWidth?: number;
}

export interface PolylineEntity extends EntityBase {
  type: 'POLYLINE';
  vertices: PolyVertex[];
  closed: boolean;
  /** 3D polyline – vrcholy jsou ve WCS, ne v OCS. */
  is3d?: boolean;
  constantWidth?: number;
  elevation?: number;
}

/** Polyface/polygon mesh – kreslí se jen hrany jako 2D průmět. */
export interface MeshEntity extends EntityBase {
  type: 'MESH';
  /** Seznam úseček [x1,y1,x2,y2,...] ve WCS. */
  edges: number[];
}

export interface SplineEntity extends EntityBase {
  type: 'SPLINE';
  degree: number;
  closed: boolean;
  knots: number[];
  controlPoints: Vec3[];
  weights?: number[];
  fitPoints: Vec3[];
}

export type HAlign = 0 | 1 | 2 | 3 | 4 | 5;
export type VAlign = 0 | 1 | 2 | 3;

export interface TextEntity extends EntityBase {
  type: 'TEXT' | 'ATTRIB' | 'ATTDEF';
  text: string;
  position: Vec3;
  alignPoint?: Vec3;
  height: number;
  /** Stupně. */
  rotation: number;
  widthFactor: number;
  /** Úhel zkosení ve stupních. */
  oblique: number;
  style: string;
  hAlign: HAlign;
  vAlign: VAlign;
  /** Bit 2 = zrcadlit v X, bit 4 = zrcadlit v Y. */
  generation: number;
  /** Jen ATTRIB/ATTDEF. */
  tag?: string;
}

export interface MTextEntity extends EntityBase {
  type: 'MTEXT';
  /** Text včetně formátovacích kódů. */
  text: string;
  position: Vec3;
  height: number;
  /** Šířka referenčního obdélníku (0 = bez zalamování). */
  width: number;
  /** Stupně. */
  rotation: number;
  /** 1–9: TL, TC, TR, ML, MC, MR, BL, BC, BR */
  attachment: number;
  lineSpacing: number;
  style: string;
}

export interface InsertEntity extends EntityBase {
  type: 'INSERT';
  block: string;
  position: Vec3;
  scale: Vec3;
  /** Stupně. */
  rotation: number;
  columns: number;
  rows: number;
  columnSpacing: number;
  rowSpacing: number;
  attribs: TextEntity[];
}

export interface DimensionEntity extends EntityBase {
  type: 'DIMENSION';
  /** Anonymní blok (*D…) s geometrií kóty. */
  block: string;
  /** Přepsaný text kóty ("<>" = naměřená hodnota). */
  text: string;
  measurement?: number;
  textPosition?: Vec3;
  /** Definiční body pro případ, že blok chybí. */
  defPoints: Vec3[];
  dimType: number;
}

export type HatchEdge =
  | { type: 'line'; x1: number; y1: number; x2: number; y2: number }
  | { type: 'arc'; cx: number; cy: number; r: number; start: number; end: number; ccw: boolean }
  | {
      type: 'ellipse';
      cx: number;
      cy: number;
      mx: number;
      my: number;
      ratio: number;
      start: number;
      end: number;
      ccw: boolean;
    }
  | {
      type: 'spline';
      degree: number;
      knots: number[];
      controlPoints: Vec2[];
      weights?: number[];
      fitPoints?: Vec2[];
    };

export interface HatchLoop {
  flags: number;
  /** Buď polyline (s bulge), nebo hrany. */
  polyline?: PolyVertex[];
  closed?: boolean;
  edges?: HatchEdge[];
}

export interface HatchPatternLine {
  /** Stupně. */
  angle: number;
  base: Vec2;
  offset: Vec2;
  dashes: number[];
}

export interface HatchEntity extends EntityBase {
  type: 'HATCH';
  pattern: string;
  solid: boolean;
  loops: HatchLoop[];
  patternLines: HatchPatternLine[];
  patternAngle: number;
  patternScale: number;
  elevation: number;
}

/** SOLID, TRACE (vyplněné) a 3DFACE (jen hrany). */
export interface FaceEntity extends EntityBase {
  type: 'SOLID' | 'TRACE' | '3DFACE';
  points: [Vec3, Vec3, Vec3, Vec3];
  /** 3DFACE: bitová maska neviditelných hran. */
  edgeFlags?: number;
}

export interface LeaderEntity extends EntityBase {
  type: 'LEADER';
  vertices: Vec3[];
  arrow: boolean;
}

export interface MLeaderEntity extends EntityBase {
  type: 'MULTILEADER';
  text: string;
  textPosition?: Vec3;
  textHeight: number;
  textAttachment: number;
  textWidth: number;
  textRotation: number;
  /** Jednotlivé lomené vodicí čáry. */
  leaders: Vec3[][];
  arrowSize: number;
}

export interface ViewportEntity extends EntityBase {
  type: 'VIEWPORT';
  center: Vec3;
  width: number;
  height: number;
  /** ID výřezu; 1 = samotný papír (nekreslí se). */
  id: number;
  viewCenter: Vec2;
  viewTarget: Vec3;
  viewHeight: number;
  /** Stupně. */
  twist: number;
  /** Handly hladin zmrazených v tomto výřezu. */
  frozenLayerHandles: string[];
  status: number;
  flags: number;
}

export type Entity =
  | LineEntity
  | PointEntity
  | CircleEntity
  | ArcEntity
  | EllipseEntity
  | PolylineEntity
  | MeshEntity
  | SplineEntity
  | TextEntity
  | MTextEntity
  | InsertEntity
  | DimensionEntity
  | HatchEntity
  | FaceEntity
  | LeaderEntity
  | MLeaderEntity
  | ViewportEntity;

export interface Layer {
  name: string;
  handle?: string;
  /** ACI 1–255 (absolutní hodnota; vypnutí je ve `off`). */
  color: number;
  trueColor?: number;
  linetype: string;
  lineweight: number;
  off: boolean;
  frozen: boolean;
  locked: boolean;
  plot: boolean;
}

export interface Linetype {
  name: string;
  description: string;
  /** Délky prvků vzoru: kladné = čárka, záporné = mezera, 0 = tečka. */
  pattern: number[];
  totalLength: number;
}

export interface TextStyle {
  name: string;
  font: string;
  bigFont: string;
  fixedHeight: number;
  widthFactor: number;
  oblique: number;
  /** Styl používá TrueType font. */
  isTrueType: boolean;
}

export interface Block {
  name: string;
  base: Vec3;
  flags: number;
  entities: Entity[];
  /** Externí reference (xref) – obsah není k dispozici. */
  isXref: boolean;
}

export interface Layout {
  name: string;
  /** Pořadí záložky; model má 0. */
  tabOrder: number;
  isModel: boolean;
  entities: Entity[];
  /** Mez papíru (pokud je známá). */
  limMin?: Vec2;
  limMax?: Vec2;
}

export interface DrawingHeader {
  version: string;
  codepage: string;
  insUnits: number;
  ltscale: number;
  pdmode: number;
  pdsize: number;
  extMin?: Vec3;
  extMax?: Vec3;
  /** 0 = imperiální, 1 = metrické. */
  measurement: number;
  dimScale?: number;
}

export interface Drawing {
  format: 'DXF' | 'DWG';
  header: DrawingHeader;
  layers: Map<string, Layer>;
  linetypes: Map<string, Linetype>;
  styles: Map<string, TextStyle>;
  blocks: Map<string, Block>;
  /** Model je vždy první. */
  layouts: Layout[];
  /** Varování z načítání (nepodporované entity apod.). */
  warnings: string[];
  /** Počty nepodporovaných entit podle typu. */
  unsupported: Record<string, number>;
}

export function defaultLayer(name: string): Layer {
  return {
    name,
    color: 7,
    linetype: 'CONTINUOUS',
    lineweight: LW_DEFAULT,
    off: false,
    frozen: false,
    locked: false,
    plot: true,
  };
}

export function emptyDrawing(format: 'DXF' | 'DWG'): Drawing {
  const layers = new Map<string, Layer>();
  layers.set('0', defaultLayer('0'));
  return {
    format,
    header: { version: '', codepage: '', insUnits: 0, ltscale: 1, pdmode: 0, pdsize: 0, measurement: 1 },
    layers,
    linetypes: new Map(),
    styles: new Map(),
    blocks: new Map(),
    layouts: [{ name: 'Model', tabOrder: 0, isModel: true, entities: [] }],
    warnings: [],
    unsupported: {},
  };
}
