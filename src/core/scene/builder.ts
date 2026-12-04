// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 CAD prohlížeč contributors
//
// Stavba scény: projde entity výkresu (včetně rozbalení bloků), převede je
// na dávky čar/výplní po kombinacích hladin a sestaví index textů.

import {
  type Affine,
  IDENTITY,
  apply,
  mul,
  ocsMatrix,
  rotate,
  scale,
  scaleOf,
  shearX,
  translate,
} from '../geometry/affine';
import {
  arcPoints,
  arcSweep,
  bulgePoints,
  catmullRomPoints,
  ellipsePoints,
  nurbsPoints,
  polylinePoints,
} from '../geometry/curves';
import { defaultPattern, hatchPatternLines, loopToPolygon, triangulateLoops } from '../geometry/hatch';
import { applyPattern } from '../geometry/linetype';
import { aciToRgb } from '../model/aci';
import type {
  Drawing,
  Entity,
  HatchEntity,
  InsertEntity,
  Layer,
  Layout,
  MTextEntity,
  PolylineEntity,
  TextEntity,
  Vec3,
} from '../model/types';
import { stripMText } from '../text/mtext';
import { LFF_CAP_HEIGHT, type StrokeFont } from '../text/strokeFont';
import { GrowF64, GrowU8 } from './buffers';
import type {
  BatchData,
  Bounds,
  LayerInfo,
  LayoutScene,
  SceneData,
  TextIndexEntry,
  TextKind,
  ViewportData,
} from './types';

const FOREGROUND = -1;
/** Tloušťky ≥ této hodnoty (setiny mm) se kreslí jako silné čáry. */
const WIDE_THRESHOLD = 30;
const MAX_DEPTH = 32;

interface Ctx {
  m: Affine;
  chain: string[];
  blockLayer: string | null;
  blockColor: number;
  blockLinetype: string;
  blockLineweight: number;
  blocks: string[];
  depth: number;
  textKind?: TextKind;
}

interface Style {
  layer: string;
  key: string;
  layers: string[];
  color: number;
  pattern: number[] | null;
  ltName: string;
  /** Tloušťka v setinách mm (vyřešená). */
  lw: number;
}

class Batch {
  lines = new GrowF64();
  lineColors = new GrowU8();
  wide = new GrowF64();
  wideColors = new GrowU8();
  wideWidths: number[] = [];
  fills = new GrowF64();
  fillColors = new GrowU8();
  constructor(
    public key: string,
    public layers: string[],
  ) {}
}

export interface BuildOptions {
  font: StrokeFont | null;
}

export function buildScene(d: Drawing, opts: BuildOptions, parseMs = 0): SceneData {
  const t0 = performance.now();
  const b = new SceneBuilder(d, opts);
  const layouts: LayoutScene[] = d.layouts.map((l, i) => b.buildLayout(l, i));
  const layers: LayerInfo[] = [...d.layers.values()]
    .map((l) => ({
      name: l.name,
      color: layerColor(l),
      aci: l.color,
      off: l.off,
      frozen: l.frozen,
      locked: l.locked,
      linetype: l.linetype,
      lineweight: l.lineweight,
      entityCount: b.layerCounts.get(l.name) ?? 0,
    }))
    .sort((a, b2) => a.name.localeCompare(b2.name, 'cs', { numeric: true }));
  return {
    format: d.format,
    version: d.header.version,
    layouts,
    layers,
    texts: b.texts,
    warnings: [...new Set([...d.warnings, ...b.warnings])],
    unsupported: d.unsupported,
    insUnits: d.header.insUnits,
    stats: {
      entities: b.entityCount,
      segments: b.segmentCount,
      triangles: b.triangleCount,
      buildMs: performance.now() - t0,
      parseMs,
    },
  };
}

function layerColor(l: Layer): number {
  if (l.trueColor !== undefined) return l.trueColor === 0xffffff ? FOREGROUND : l.trueColor;
  if (l.color === 7) return FOREGROUND;
  return aciToRgb(l.color);
}

class SceneBuilder {
  texts: TextIndexEntry[] = [];
  warnings: string[] = [];
  layerCounts = new Map<string, number>();
  entityCount = 0;
  segmentCount = 0;
  triangleCount = 0;

  private batches = new Map<string, Batch>();
  private minX = Infinity;
  private minY = Infinity;
  private maxX = -Infinity;
  private maxY = -Infinity;
  private tol = 0.01;
  private layoutIndex = 0;
  private viewports: ViewportData[] = [];
  private boundsStack: Bounds[] = [];
  private missingBlocks = new Set<string>();
  private ltscale: number;

  constructor(
    private d: Drawing,
    private opts: BuildOptions,
  ) {
    this.ltscale = d.header.ltscale || 1;
  }

  buildLayout(layout: Layout, index: number): LayoutScene {
    this.batches = new Map();
    this.minX = this.minY = Infinity;
    this.maxX = this.maxY = -Infinity;
    this.layoutIndex = index;
    this.viewports = [];
    const size = this.estimateSize(layout.entities);
    this.tol = Math.max(size * 1e-4, 1e-9);

    const ctx: Ctx = {
      m: IDENTITY,
      chain: [],
      blockLayer: null,
      blockColor: FOREGROUND,
      blockLinetype: 'CONTINUOUS',
      blockLineweight: 25,
      blocks: [],
      depth: 0,
    };
    for (const e of layout.entities) this.entity(e, ctx, layout.isModel);

    let paper: Bounds | undefined;
    if (!layout.isModel && layout.limMin && layout.limMax) {
      const w = layout.limMax.x - layout.limMin.x;
      const h = layout.limMax.y - layout.limMin.y;
      if (w > 0 && h > 0) paper = { minX: layout.limMin.x, minY: layout.limMin.y, maxX: layout.limMax.x, maxY: layout.limMax.y };
    }
    let bounds: Bounds | null = Number.isFinite(this.minX)
      ? { minX: this.minX, minY: this.minY, maxX: this.maxX, maxY: this.maxY }
      : null;
    if (paper) {
      bounds = bounds
        ? {
            minX: Math.min(bounds.minX, paper.minX),
            minY: Math.min(bounds.minY, paper.minY),
            maxX: Math.max(bounds.maxX, paper.maxX),
            maxY: Math.max(bounds.maxY, paper.maxY),
          }
        : { ...paper };
    }
    for (const vp of this.viewports) {
      const vb = { minX: vp.cx - vp.width / 2, minY: vp.cy - vp.height / 2, maxX: vp.cx + vp.width / 2, maxY: vp.cy + vp.height / 2 };
      bounds = bounds
        ? {
            minX: Math.min(bounds.minX, vb.minX),
            minY: Math.min(bounds.minY, vb.minY),
            maxX: Math.max(bounds.maxX, vb.maxX),
            maxY: Math.max(bounds.maxY, vb.maxY),
          }
        : vb;
    }
    const ox = bounds ? (bounds.minX + bounds.maxX) / 2 : 0;
    const oy = bounds ? (bounds.minY + bounds.maxY) / 2 : 0;
    const batches: BatchData[] = [];
    for (const bt of this.batches.values()) {
      batches.push({
        key: bt.key,
        layers: bt.layers,
        lines: bt.lines.toF32Offset(ox, oy),
        lineColors: bt.lineColors.toArray(),
        wide: bt.wide.toF32Offset(ox, oy),
        wideColors: bt.wideColors.toArray(),
        wideWidths: Float32Array.from(bt.wideWidths),
        fills: bt.fills.toF32Offset(ox, oy),
        fillColors: bt.fillColors.toArray(),
      });
    }
    for (const vp of this.viewports) {
      vp.cx -= ox;
      vp.cy -= oy;
    }
    return {
      name: layout.name,
      isModel: layout.isModel,
      originX: ox,
      originY: oy,
      bounds,
      paper,
      batches,
      viewports: this.viewports,
      entityCount: layout.entities.length,
    };
  }

  /** Hrubý odhad velikosti výkresu (pro toleranci teselace). */
  private estimateSize(entities: Entity[]): number {
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;
    const add = (p: { x: number; y: number }, r = 0) => {
      if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) return;
      minX = Math.min(minX, p.x - r);
      maxX = Math.max(maxX, p.x + r);
      minY = Math.min(minY, p.y - r);
      maxY = Math.max(maxY, p.y + r);
    };
    for (const e of entities) {
      switch (e.type) {
        case 'LINE':
          add(e.p1);
          add(e.p2);
          break;
        case 'CIRCLE':
        case 'ARC':
          add(e.center, e.radius);
          break;
        case 'POLYLINE':
          for (const v of e.vertices) add(v);
          break;
        case 'INSERT':
          add(e.position);
          break;
        case 'TEXT':
        case 'MTEXT':
          add(e.position);
          break;
      }
    }
    let size = Math.max(maxX - minX, maxY - minY);
    if (!Number.isFinite(size) || size <= 0) {
      const h = this.d.header;
      size = h.extMin && h.extMax ? Math.max(h.extMax.x - h.extMin.x, h.extMax.y - h.extMin.y) : 1000;
      if (!Number.isFinite(size) || size <= 0 || size > 1e12) size = 1000;
    }
    return size;
  }

  // -------------------------------------------------------------------------
  // Styl

  private style(e: Entity, ctx: Ctx): Style {
    const layerName = e.layer === '0' && ctx.blockLayer !== null ? ctx.blockLayer : e.layer;
    const layer = this.d.layers.get(layerName);
    let color: number;
    if (e.trueColor !== undefined) color = e.trueColor === 0xffffff ? FOREGROUND : e.trueColor;
    else if (e.color === 256 || e.color < 0 || e.color > 256) color = layer ? layerColor(layer) : FOREGROUND;
    else if (e.color === 0) color = ctx.blockColor;
    else if (e.color === 7) color = FOREGROUND;
    else color = aciToRgb(e.color);

    let lt = e.linetype;
    if (lt === 'BYLAYER') lt = layer?.linetype ?? 'CONTINUOUS';
    else if (lt === 'BYBLOCK') lt = ctx.blockLinetype;
    let pattern: number[] | null = null;
    if (lt !== 'CONTINUOUS' && lt !== 'BYLAYER' && lt !== 'BYBLOCK') {
      const def = this.d.linetypes.get(lt);
      if (def && def.pattern.length >= 2) {
        const s = this.ltscale * (e.ltscale || 1);
        pattern = def.pattern.map((v) => v * s);
      }
    }
    let lw = e.lineweight;
    if (lw === -1) lw = layer?.lineweight ?? -3;
    else if (lw === -2) lw = ctx.blockLineweight;
    if (lw < 0) lw = 25;

    let layers = ctx.chain;
    if (!layers.includes(layerName)) layers = [...layers, layerName];
    return { layer: layerName, key: layers.join('\u0001'), layers, color, pattern, ltName: lt, lw };
  }

  private batch(st: Style): Batch {
    let b = this.batches.get(st.key);
    if (!b) {
      b = new Batch(st.key, st.layers);
      this.batches.set(st.key, b);
    }
    return b;
  }

  private track(x: number, y: number): void {
    if (x < this.minX) this.minX = x;
    if (x > this.maxX) this.maxX = x;
    if (y < this.minY) this.minY = y;
    if (y > this.maxY) this.maxY = y;
    const top = this.boundsStack[this.boundsStack.length - 1];
    if (top) {
      if (x < top.minX) top.minX = x;
      if (x > top.maxX) top.maxX = x;
      if (y < top.minY) top.minY = y;
      if (y > top.maxY) top.maxY = y;
    }
  }

  // -------------------------------------------------------------------------
  // Emise geometrie (body v lokálních souřadnicích, transformace m)

  /** Lomená čára s aplikací typu čáry. */
  private path(pts: number[], closed: boolean, m: Affine, st: Style): void {
    if (pts.length < 4) {
      if (pts.length === 2) this.dot(pts[0], pts[1], m, st);
      return;
    }
    if (closed) pts = [...pts, pts[0], pts[1]];
    if (st.pattern) {
      const d = applyPattern(pts, st.pattern);
      if (d) {
        for (const dash of d.dashes) this.polyline(dash, m, st);
        for (let i = 0; i < d.dots.length; i += 2) this.dot(d.dots[i], d.dots[i + 1], m, st, 0);
        return;
      }
    }
    this.polyline(pts, m, st);
  }

  /** Lomená čára bez typu čáry. */
  private polyline(pts: number[], m: Affine, st: Style, forceThin = false): void {
    const b = this.batch(st);
    const wide = !forceThin && st.lw >= WIDE_THRESHOLD;
    let [px, py] = apply(m, pts[0], pts[1]);
    this.track(px, py);
    for (let i = 2; i < pts.length; i += 2) {
      const [x, y] = apply(m, pts[i], pts[i + 1]);
      this.track(x, y);
      if (wide) {
        b.wide.push2(px, py);
        b.wide.push2(x, y);
        b.wideColors.pushColor(st.color);
        b.wideWidths.push(st.lw / 100);
      } else {
        b.lines.push2(px, py);
        b.lines.push2(x, y);
        b.lineColors.pushColor(st.color);
        b.lineColors.pushColor(st.color);
      }
      this.segmentCount++;
      px = x;
      py = y;
    }
  }

  /** Bod jako krátká silná úsečka nulové délky (vykreslí se jako čtvereček). */
  private dot(x: number, y: number, m: Affine, st: Style, widthMm = 0.5): void {
    const b = this.batch(st);
    const [wx, wy] = apply(m, x, y);
    this.track(wx, wy);
    b.wide.push2(wx, wy);
    b.wide.push2(wx, wy);
    b.wideColors.pushColor(st.color);
    b.wideWidths.push(widthMm);
  }

  /** Trojúhelníky v lokálních souřadnicích. */
  private triangles(tri: number[], m: Affine, st: Style): void {
    const b = this.batch(st);
    for (let i = 0; i < tri.length; i += 2) {
      const [x, y] = apply(m, tri[i], tri[i + 1]);
      this.track(x, y);
      b.fills.push2(x, y);
      b.fillColors.pushColor(st.color);
    }
    this.triangleCount += tri.length / 6;
  }

  // -------------------------------------------------------------------------
  // Entity

  private countLayer(layer: string): void {
    this.layerCounts.set(layer, (this.layerCounts.get(layer) ?? 0) + 1);
    this.entityCount++;
  }

  private entity(e: Entity, ctx: Ctx, isModel: boolean): void {
    if (e.invisible) return;
    if (e.type === 'VIEWPORT') {
      if (!isModel && ctx.depth === 0) this.viewport(e, ctx);
      return;
    }
    const st = this.style(e, ctx);
    if (e.type !== 'INSERT') this.countLayer(st.layer);
    const tolFor = (m: Affine) => this.tol / scaleOf(m);
    switch (e.type) {
      case 'LINE':
        this.path([e.p1.x, e.p1.y, e.p2.x, e.p2.y], false, ctx.m, st);
        break;
      case 'POINT':
        this.point(e.p, ctx, st);
        break;
      case 'CIRCLE':
      case 'ARC': {
        const m = this.withOcs(ctx.m, e.extrusion, e.center.z);
        const pts: number[] = [];
        if (e.type === 'CIRCLE') arcPoints(pts, e.center.x, e.center.y, e.radius, 0, Math.PI * 2, tolFor(m));
        else
          arcPoints(
            pts,
            e.center.x,
            e.center.y,
            e.radius,
            (e.startAngle * Math.PI) / 180,
            arcSweep(e.startAngle, e.endAngle),
            tolFor(m),
          );
        this.path(pts, false, m, st);
        break;
      }
      case 'ELLIPSE': {
        // Střed a hlavní osa jsou ve WCS; normála -Z otáčí směr vedlejší osy.
        const flip = e.extrusion && e.extrusion.z < 0 ? -1 : 1;
        const pts = ellipsePoints(
          e.center.x,
          e.center.y,
          e.majorAxis.x,
          e.majorAxis.y,
          e.ratio * flip,
          e.startParam,
          e.endParam,
          tolFor(ctx.m),
        );
        this.path(pts, false, ctx.m, st);
        break;
      }
      case 'POLYLINE':
        this.polylineEntity(e, ctx, st);
        break;
      case 'MESH': {
        for (let i = 0; i < e.edges.length; i += 4) this.polyline(e.edges.slice(i, i + 4), ctx.m, st);
        break;
      }
      case 'SPLINE': {
        const cps = e.controlPoints;
        const samples = Math.min(4000, Math.max(32, cps.length * 12));
        let pts = cps.length ? nurbsPoints(e.degree, e.knots, cps, e.weights, samples) : null;
        if (!pts && e.fitPoints.length >= 2) pts = catmullRomPoints(e.fitPoints, e.closed);
        if (!pts) {
          pts = [];
          for (const c of cps) pts.push(c.x, c.y);
        }
        this.path(pts, false, ctx.m, st);
        break;
      }
      case 'TEXT':
      case 'ATTRIB':
        this.text(e, ctx, st, e.type === 'ATTRIB' ? 'ATTRIB' : (ctx.textKind ?? 'TEXT'));
        break;
      case 'ATTDEF':
        // Definice atributů se v blocích nekreslí; v modelu se zobrazí tag.
        if (ctx.depth === 0) this.text({ ...e, text: e.tag ?? e.text }, ctx, st, null);
        break;
      case 'MTEXT':
        this.mtext(e, ctx, st, ctx.textKind ?? 'MTEXT');
        break;
      case 'INSERT':
        this.insert(e, ctx, st);
        break;
      case 'DIMENSION': {
        const block = e.block ? this.d.blocks.get(e.block.toUpperCase()) : undefined;
        if (block && block.entities.length) {
          const sub = this.childCtx(ctx, ctx.m, st, '', 'DIM');
          sub.blocks = ctx.blocks;
          for (const be of block.entities) this.entity(be, sub, isModel);
        } else {
          // Záloha: spojnice definičních bodů + text
          const pts: number[] = [];
          for (const p of e.defPoints) pts.push(p.x, p.y);
          if (pts.length >= 4) this.path(pts, false, ctx.m, st);
          if (e.textPosition) {
            const txt = e.text && e.text !== '<>' ? e.text.replace('<>', fmt(e.measurement)) : fmt(e.measurement);
            if (txt)
              this.mtext(
                {
                  ...e,
                  type: 'MTEXT',
                  text: txt,
                  position: e.textPosition,
                  height: 2.5 * (this.d.header.dimScale || 1),
                  width: 0,
                  rotation: 0,
                  attachment: 5,
                  lineSpacing: 1,
                  style: 'STANDARD',
                },
                ctx,
                st,
                'DIM',
              );
          }
        }
        break;
      }
      case 'HATCH':
        this.hatch(e, ctx, st);
        break;
      case 'SOLID':
      case 'TRACE': {
        const m = this.withOcs(ctx.m, e.extrusion, e.points[0].z);
        const [p1, p2, p3, p4] = e.points;
        this.triangles([p1.x, p1.y, p2.x, p2.y, p3.x, p3.y, p2.x, p2.y, p4.x, p4.y, p3.x, p3.y], m, st);
        break;
      }
      case '3DFACE': {
        const p = e.points;
        const flags = e.edgeFlags ?? 0;
        for (let i = 0; i < 4; i++) {
          if (flags & (1 << i)) continue;
          const a = p[i];
          const b = p[(i + 1) % 4];
          if (a.x === b.x && a.y === b.y) continue;
          this.polyline([a.x, a.y, b.x, b.y], ctx.m, st);
        }
        break;
      }
      case 'LEADER': {
        const pts: number[] = [];
        for (const v of e.vertices) pts.push(v.x, v.y);
        if (pts.length >= 4) {
          this.path(pts, false, ctx.m, st);
          if (e.arrow) this.arrow(pts[2], pts[3], pts[0], pts[1], ctx.m, st);
        }
        break;
      }
      case 'MULTILEADER': {
        for (const l of e.leaders) {
          const pts: number[] = [];
          for (const v of l) pts.push(v.x, v.y);
          if (pts.length >= 4) {
            this.path(pts, false, ctx.m, st);
            this.arrow(pts[2], pts[3], pts[0], pts[1], ctx.m, st, e.arrowSize || undefined);
          }
        }
        if (e.text && e.textPosition) {
          this.mtext(
            {
              ...e,
              type: 'MTEXT',
              text: e.text,
              position: e.textPosition,
              height: e.textHeight,
              width: e.textWidth,
              rotation: e.textRotation,
              attachment: 1,
              lineSpacing: 1,
              style: 'STANDARD',
            },
            ctx,
            st,
            'MLEADER',
          );
        }
        break;
      }
    }
  }

  private withOcs(m: Affine, extrusion: Vec3 | undefined, elevation: number): Affine {
    const o = ocsMatrix(extrusion, elevation);
    return o ? mul(m, o) : m;
  }

  private childCtx(ctx: Ctx, m: Affine, st: Style, blockName: string, textKind?: TextKind): Ctx {
    return {
      m,
      chain: st.layers,
      blockLayer: st.layer,
      blockColor: st.color,
      blockLinetype: st.ltName,
      blockLineweight: st.lw,
      blocks: blockName ? [...ctx.blocks, blockName] : ctx.blocks,
      depth: ctx.depth + 1,
      textKind: textKind ?? ctx.textKind,
    };
  }

  private point(p: Vec3, ctx: Ctx, st: Style): void {
    const mode = this.d.header.pdmode;
    const base = mode & 7;
    if (base === 1 && !(mode & 96)) return;
    let size = this.d.header.pdsize;
    if (size <= 0) size = this.tol * 50; // ~0,5 % velikosti výkresu
    const h = size / 2;
    const { x, y } = p;
    if (base === 0 && !(mode & 96)) {
      this.dot(x, y, ctx.m, st);
      return;
    }
    if (base === 2) {
      this.polyline([x - h, y, x + h, y], ctx.m, st);
      this.polyline([x, y - h, x, y + h], ctx.m, st);
    } else if (base === 3) {
      this.polyline([x - h, y - h, x + h, y + h], ctx.m, st);
      this.polyline([x - h, y + h, x + h, y - h], ctx.m, st);
    } else if (base === 4) {
      this.polyline([x, y, x, y + h], ctx.m, st);
    } else if (base === 0) this.dot(x, y, ctx.m, st);
    if (mode & 32) {
      const pts: number[] = [];
      arcPoints(pts, x, y, h, 0, Math.PI * 2, this.tol);
      this.polyline(pts, ctx.m, st);
    }
    if (mode & 64) this.polyline([x - h, y - h, x + h, y - h, x + h, y + h, x - h, y + h, x - h, y - h], ctx.m, st);
  }

  private arrow(fx: number, fy: number, tx: number, ty: number, m: Affine, st: Style, size?: number): void {
    const len = Math.hypot(tx - fx, ty - fy);
    if (len <= 0) return;
    const s = Math.min(size ?? 2.5 * (this.d.header.dimScale || 1), len * 0.5);
    const ux = (tx - fx) / len;
    const uy = (ty - fy) / len;
    const bx = tx - ux * s;
    const by = ty - uy * s;
    const w = s / 6;
    this.triangles([tx, ty, bx - uy * w, by + ux * w, bx + uy * w, by - ux * w], m, st);
  }

  private polylineEntity(e: PolylineEntity, ctx: Ctx, st: Style): void {
    const m = e.is3d ? ctx.m : this.withOcs(ctx.m, e.extrusion, e.elevation ?? 0);
    const tol = this.tol / scaleOf(m);
    const hasWidth =
      (e.constantWidth ?? 0) > 0 || e.vertices.some((v) => (v.startWidth ?? 0) > 0 || (v.endWidth ?? 0) > 0);
    if (!hasWidth || e.is3d) {
      const pts = polylinePoints(e.vertices, e.closed, tol);
      this.path(pts, false, m, st);
      return;
    }
    // Polyline s šířkou → výplň pásů
    const n = e.vertices.length;
    const segs = e.closed ? n : n - 1;
    const tri: number[] = [];
    for (let i = 0; i < segs; i++) {
      const a = e.vertices[i];
      const b = e.vertices[(i + 1) % n];
      const w0 = e.constantWidth ?? a.startWidth ?? 0;
      const w1 = e.constantWidth ?? a.endWidth ?? w0;
      const pts: number[] = [a.x, a.y];
      bulgePoints(pts, a.x, a.y, b.x, b.y, a.bulge, tol);
      const cnt = pts.length / 2 - 1;
      for (let k = 0; k < cnt; k++) {
        const x0 = pts[k * 2];
        const y0 = pts[k * 2 + 1];
        const x1 = pts[k * 2 + 2];
        const y1 = pts[k * 2 + 3];
        const len = Math.hypot(x1 - x0, y1 - y0);
        if (len === 0) continue;
        const nx = -(y1 - y0) / len;
        const ny = (x1 - x0) / len;
        const ww0 = (w0 + ((w1 - w0) * k) / cnt) / 2;
        const ww1 = (w0 + ((w1 - w0) * (k + 1)) / cnt) / 2;
        const ax = x0 + nx * ww0,
          ay = y0 + ny * ww0;
        const bx = x0 - nx * ww0,
          by = y0 - ny * ww0;
        const cx = x1 + nx * ww1,
          cy = y1 + ny * ww1;
        const dx = x1 - nx * ww1,
          dy = y1 - ny * ww1;
        tri.push(ax, ay, bx, by, cx, cy, bx, by, dx, dy, cx, cy);
      }
    }
    this.triangles(tri, m, st);
  }

  private insert(e: InsertEntity, ctx: Ctx, st: Style): void {
    const name = e.block.toUpperCase();
    const block = this.d.blocks.get(name);
    if (!block) {
      if (!this.missingBlocks.has(name)) {
        this.missingBlocks.add(name);
        this.warnings.push(`Chybí definice bloku „${e.block}“.`);
      }
    } else if (block.isXref) {
      if (!this.missingBlocks.has(name)) {
        this.missingBlocks.add(name);
        this.warnings.push(`Externí reference „${e.block}“ není k dispozici.`);
      }
    } else if (ctx.depth < MAX_DEPTH && !ctx.blocks.includes(block.name)) {
      const base = this.withOcs(ctx.m, e.extrusion, e.position.z);
      const rot = rotate((e.rotation * Math.PI) / 180);
      const sx = e.scale.x || 1;
      const sy = e.scale.y || 1;
      const trackBounds = !block.name.startsWith('*');
      const cells = Math.min(e.columns * e.rows, 10000);
      for (let r = 0; r < e.rows; r++) {
        for (let c = 0; c < e.columns; c++) {
          if (r * e.columns + c >= cells) break;
          const m = mul(
            base,
            mul(
              translate(e.position.x, e.position.y),
              mul(
                rot,
                mul(
                  translate(c * e.columnSpacing, r * e.rowSpacing),
                  mul(scale(sx, sy), translate(-block.base.x, -block.base.y)),
                ),
              ),
            ),
          );
          const sub = this.childCtx(ctx, m, st, block.name);
          if (trackBounds) this.boundsStack.push({ minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity });
          for (const be of block.entities) this.entity(be, sub, true);
          if (trackBounds) {
            const bb = this.boundsStack.pop()!;
            this.mergeBounds(bb);
            if (Number.isFinite(bb.minX)) {
              this.texts.push({
                text: block.name,
                kind: 'BLOCK',
                layer: st.layer,
                layers: st.layers,
                layoutIndex: this.layoutIndex,
                quad: [bb.minX, bb.minY, bb.maxX, bb.minY, bb.maxX, bb.maxY, bb.minX, bb.maxY],
                blocks: ctx.blocks,
              });
            }
          }
        }
      }
    }
    // Atributy jsou ve WCS/OCS vložení, ne v souřadnicích bloku
    if (e.attribs.length) {
      const sub = this.childCtx(ctx, ctx.m, st, block?.name ?? e.block);
      sub.depth = ctx.depth + 1;
      for (const a of e.attribs) {
        if (a.invisible) continue;
        const ast = this.style(a, sub);
        this.countLayer(ast.layer);
        this.text(a, sub, ast, 'ATTRIB');
      }
    }
  }

  private mergeBounds(bb: Bounds): void {
    const top = this.boundsStack[this.boundsStack.length - 1];
    if (!top || !Number.isFinite(bb.minX)) return;
    top.minX = Math.min(top.minX, bb.minX);
    top.minY = Math.min(top.minY, bb.minY);
    top.maxX = Math.max(top.maxX, bb.maxX);
    top.maxY = Math.max(top.maxY, bb.maxY);
  }

  private hatch(e: HatchEntity, ctx: Ctx, st: Style): void {
    const m = this.withOcs(ctx.m, e.extrusion, e.elevation);
    const tol = this.tol / scaleOf(m);
    const polys = e.loops.map((l) => loopToPolygon(l, tol)).filter((p) => p.length >= 6);
    if (!polys.length) return;
    if (e.solid) {
      this.triangles(triangulateLoops(polys), m, st);
      return;
    }
    let lines = e.patternLines;
    if (!lines.length || lines.every((l) => l.offset.x === 0 && l.offset.y === 0)) {
      let minX = Infinity,
        maxX = -Infinity,
        minY = Infinity,
        maxY = -Infinity;
      for (const p of polys)
        for (let i = 0; i < p.length; i += 2) {
          minX = Math.min(minX, p[i]);
          maxX = Math.max(maxX, p[i]);
          minY = Math.min(minY, p[i + 1]);
          maxY = Math.max(maxY, p[i + 1]);
        }
      lines = defaultPattern(e, Math.max(maxX - minX, maxY - minY));
    }
    const res = hatchPatternLines(polys, lines);
    if (res.tooDense) {
      this.triangles(triangulateLoops(polys), m, st);
      return;
    }
    const thin: Style = { ...st, pattern: null };
    for (const l of res.lines) this.polyline(l, m, thin, true);
    for (let i = 0; i < res.dots.length; i += 2) this.dot(res.dots[i], res.dots[i + 1], m, thin, 0);
  }

  private viewport(e: Extract<Entity, { type: 'VIEWPORT' }>, ctx: Ctx): void {
    if (e.id === 1 || e.status === 0 || e.width <= 0 || e.height <= 0) return;
    const st = this.style(e, ctx);
    const hw = e.width / 2;
    const hh = e.height / 2;
    const { x, y } = e.center;
    // Rámeček výřezu
    this.polyline([x - hw, y - hh, x + hw, y - hh, x + hw, y + hh, x - hw, y + hh, x - hw, y - hh], ctx.m, st, true);
    const twist = (e.twist * Math.PI) / 180;
    // Střed pohledu v DCS → WCS (otočení o twist kolem cíle)
    const c = Math.cos(-twist);
    const s = Math.sin(-twist);
    const vx = e.viewCenter.x * c - e.viewCenter.y * s;
    const vy = e.viewCenter.x * s + e.viewCenter.y * c;
    const frozen: string[] = [];
    if (e.frozenLayerHandles.length) {
      for (const l of this.d.layers.values())
        if (l.handle && e.frozenLayerHandles.includes(l.handle.toUpperCase())) frozen.push(l.name);
    }
    this.viewports.push({
      cx: x,
      cy: y,
      width: e.width,
      height: e.height,
      viewX: e.viewTarget.x + vx,
      viewY: e.viewTarget.y + vy,
      viewHeight: e.viewHeight > 0 ? e.viewHeight : e.height,
      twist,
      frozenLayers: frozen,
    });
  }

  // -------------------------------------------------------------------------
  // Texty

  private get font(): StrokeFont | null {
    return this.opts.font;
  }

  /** Vykreslí řádek textu ve fontových jednotkách s transformací tm (font → lokální). */
  private textLine(text: string, tm: Affine, st: Style): number {
    const font = this.font;
    if (!font) return 0;
    let cursor = 0;
    for (const ch of text) {
      const code = ch.codePointAt(0)!;
      if (code === 0x20 || code === 0xa0 || code === 0x09) {
        cursor += font.advance(code);
        continue;
      }
      const g = font.glyph(code) ?? font.glyph(0xfffd) ?? font.glyph(0x3f);
      if (g) {
        const gm = mul(tm, translate(cursor, 0));
        for (const s of g.strokes) this.polyline(s, gm, st, true);
      }
      cursor += font.advance(font.has(code) ? code : 0x3f);
    }
    return cursor;
  }

  private measure(text: string): number {
    return this.font ? this.font.measure(text) : text.length * 9;
  }

  private addTextIndex(text: string, kind: TextKind | null, st: Style, ctx: Ctx, m: Affine, box: [number, number, number, number], tag?: string): void {
    if (!kind || !text.trim()) return;
    const [x0, y0, x1, y1] = box;
    const p = [apply(m, x0, y0), apply(m, x1, y0), apply(m, x1, y1), apply(m, x0, y1)];
    this.texts.push({
      text,
      kind,
      layer: st.layer,
      layers: st.layers,
      layoutIndex: this.layoutIndex,
      quad: [p[0][0], p[0][1], p[1][0], p[1][1], p[2][0], p[2][1], p[3][0], p[3][1]],
      blocks: ctx.blocks,
      tag,
    });
  }

  private text(e: TextEntity, ctx: Ctx, st: Style, kind: TextKind | null): void {
    const text = e.text;
    if (!text) return;
    const styleDef = this.d.styles.get((e.style || 'STANDARD').toUpperCase());
    let height = e.height > 0 ? e.height : styleDef?.fixedHeight || 2.5;
    let widthFactor = e.widthFactor || styleDef?.widthFactor || 1;
    const w = this.measure(text); // fontové jednotky
    const s = height / LFF_CAP_HEIGHT;
    let rotation = (e.rotation * Math.PI) / 180;
    let anchor = e.position;
    let offX = 0;
    let offY = 0;
    const h = e.hAlign;
    const v = e.vAlign;
    const useAlign = (h !== 0 || v !== 0) && e.alignPoint;
    if ((h === 3 || h === 5) && e.alignPoint) {
      // Zarovnat / Přizpůsobit mezi dvěma body
      const dx = e.alignPoint.x - e.position.x;
      const dy = e.alignPoint.y - e.position.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 0 && w > 0) {
        rotation = Math.atan2(dy, dx);
        const sxNeeded = dist / (w * s);
        if (h === 3) {
          height = height * (sxNeeded / widthFactor);
          widthFactor = 1;
          // u Aligned se mění výška úměrně
          const s2 = dist / w;
          this.drawText(text, e, ctx, st, kind, e.position, rotation, s2, s2, 0, 0, w);
          return;
        }
        widthFactor = sxNeeded;
      }
    } else if (useAlign) {
      anchor = e.alignPoint!;
      if (h === 1 || h === 4) offX = -w / 2;
      else if (h === 2) offX = -w;
      if (h === 4) offY = -LFF_CAP_HEIGHT / 2;
      else if (v === 1) offY = 3;
      else if (v === 2) offY = -LFF_CAP_HEIGHT / 2;
      else if (v === 3) offY = -LFF_CAP_HEIGHT;
    }
    this.drawText(text, e, ctx, st, kind, anchor, rotation, s * widthFactor, s, offX, offY, w);
  }

  private drawText(
    text: string,
    e: TextEntity,
    ctx: Ctx,
    st: Style,
    kind: TextKind | null,
    anchor: Vec3,
    rotation: number,
    sx: number,
    sy: number,
    offX: number,
    offY: number,
    w: number,
  ): void {
    const styleDef = this.d.styles.get((e.style || 'STANDARD').toUpperCase());
    const oblique = ((e.oblique || styleDef?.oblique || 0) * Math.PI) / 180;
    const mirrorX = e.generation & 2 ? -1 : 1;
    const mirrorY = e.generation & 4 ? -1 : 1;
    const base = this.withOcs(ctx.m, e.extrusion, anchor.z);
    const tm = mul(
      base,
      mul(
        translate(anchor.x, anchor.y),
        mul(rotate(rotation), mul(scale(mirrorX, mirrorY), mul(shearX(oblique), mul(scale(sx, sy), translate(offX, offY))))),
      ),
    );
    this.textLine(text, tm, st);
    this.addTextIndex(text, kind, st, ctx, tm, [0, -2, w, LFF_CAP_HEIGHT + 1], e.tag);
  }

  private mtext(e: MTextEntity, ctx: Ctx, st: Style, kind: TextKind | null): void {
    const plain = stripMText(e.text);
    if (!plain.trim()) return;
    const height = e.height > 0 ? e.height : 2.5;
    const s = height / LFF_CAP_HEIGHT;
    const paragraphs = plain.split('\n');
    const lines: string[] = [];
    const maxW = e.width > 0 ? e.width / s : Infinity;
    for (const p of paragraphs) {
      if (maxW === Infinity || this.measure(p) <= maxW * 1.001) {
        lines.push(p);
        continue;
      }
      // Zalamování po slovech
      const words = p.split(/(\s+)/);
      let cur = '';
      for (const wd of words) {
        const next = cur + wd;
        if (cur.trim() && this.measure(next.trimEnd()) > maxW) {
          lines.push(cur.trimEnd());
          cur = wd.trimStart();
        } else cur = next;
      }
      lines.push(cur.trimEnd());
    }
    const lineStep = LFF_CAP_HEIGHT * (5 / 3) * (e.lineSpacing || 1);
    const totalH = LFF_CAP_HEIGHT + (lines.length - 1) * lineStep;
    const att = e.attachment >= 1 && e.attachment <= 9 ? e.attachment : 1;
    const col = (att - 1) % 3;
    const row = Math.floor((att - 1) / 3);
    const yShift = row === 0 ? 0 : row === 1 ? totalH / 2 : totalH;
    const base = this.withOcs(ctx.m, undefined, 0);
    const tmBase = mul(
      base,
      mul(translate(e.position.x, e.position.y), mul(rotate((e.rotation * Math.PI) / 180), scale(s, s))),
    );
    let minX = Infinity;
    let maxX = -Infinity;
    for (let i = 0; i < lines.length; i++) {
      const lw = this.measure(lines[i]);
      const x0 = col === 0 ? 0 : col === 1 ? -lw / 2 : -lw;
      const y0 = -LFF_CAP_HEIGHT - i * lineStep + yShift;
      this.textLine(lines[i], mul(tmBase, translate(x0, y0)), st);
      minX = Math.min(minX, x0);
      maxX = Math.max(maxX, x0 + lw);
    }
    const top = yShift + 1;
    const bottom = yShift - totalH - 2;
    this.addTextIndex(lines.join(' ').replace(/\s+/g, ' ').trim(), kind, st, ctx, tmBase, [minX, bottom, maxX, top]);
  }
}

function fmt(v: number | undefined): string {
  if (v === undefined || !Number.isFinite(v)) return '';
  return (Math.round(v * 100) / 100).toString().replace('.', ',');
}
