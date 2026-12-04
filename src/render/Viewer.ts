// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 CAD prohlížeč contributors
//
// Vykreslování scény pomocí three.js (WebGL). Pohled je 2D: střed + měřítko
// (pixely na jednotku výkresu). Kreslí se jen při změně (render on demand).

import * as THREE from 'three';
import type { BatchData, Bounds, LayoutScene, SceneData } from '../core/scene/types';
import { type SharedUniforms, createBasicMaterial, createUniforms, createWideMaterial, wideQuad } from './materials';

interface BatchObjects {
  layers: string[];
  objects: THREE.Object3D[];
}

interface LayoutObjects {
  group: THREE.Group;
  batches: BatchObjects[];
  paperSheet?: THREE.Mesh;
}

export interface ViewState {
  /** Střed pohledu v lokálních souřadnicích rozvržení. */
  cx: number;
  cy: number;
  /** Pixely (CSS) na jednotku výkresu. */
  scale: number;
}

export interface ThemeColors {
  background: string;
  foreground: string;
  paper: string;
  pageBackground: string;
}

/** Parametry jednoho vykreslení (obrazovka nebo dlaždice exportu). */
interface Frame {
  /** Rozměr v CSS px (u exportu = px obrázku). */
  width: number;
  height: number;
  pr: number;
  view: ViewState;
  pxPerMm: number;
}

const EMPTY_SPHERE = new THREE.Sphere(new THREE.Vector3(), Infinity);

export class Viewer {
  readonly canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -10, 10);
  private vpCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, -10, 10);
  private uniforms: SharedUniforms = createUniforms();
  private basicMat: THREE.RawShaderMaterial;
  private wideMat: THREE.RawShaderMaterial;
  private sheetMat = new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, depthWrite: false });
  private quad = new THREE.BufferAttribute(wideQuad(), 2);

  private sceneData: SceneData | null = null;
  private layouts: (LayoutObjects | null)[] = [];
  private layoutIndex = 0;
  private views = new Map<number, ViewState>();
  private hidden = new Set<string>();
  private width = 1;
  private height = 1;
  private frame = 0;
  private theme: ThemeColors = { background: '#1b1d21', foreground: '#ffffff', paper: '#2a2d33', pageBackground: '#141518' };
  private resizeObs: ResizeObserver;
  private overlay = new THREE.Scene();

  /** Volá se při změně pohledu (zoom/posun). */
  onViewChange?: () => void;

  constructor(private container: HTMLElement) {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'viewer-canvas';
    container.appendChild(this.canvas);
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: false,
      powerPreference: 'high-performance',
    });
    this.renderer.autoClear = false;
    this.renderer.setPixelRatio(window.devicePixelRatio || 1);
    this.basicMat = createBasicMaterial(this.uniforms);
    this.wideMat = createWideMaterial(this.uniforms);
    this.resizeObs = new ResizeObserver(() => this.resize());
    this.resizeObs.observe(container);
    this.resize();
  }

  dispose(): void {
    cancelAnimationFrame(this.frame);
    this.resizeObs.disconnect();
    this.clearScene();
    this.basicMat.dispose();
    this.wideMat.dispose();
    this.sheetMat.dispose();
    this.renderer.dispose();
    this.canvas.remove();
  }

  // -------------------------------------------------------------------------
  // Scéna

  setScene(scene: SceneData, hidden: Set<string>, layoutIndex = 0): void {
    this.clearScene();
    this.sceneData = scene;
    this.layouts = scene.layouts.map(() => null);
    this.views.clear();
    this.hidden = new Set(hidden);
    this.layoutIndex = Math.min(layoutIndex, scene.layouts.length - 1);
    this.zoomExtents();
  }

  clearScene(): void {
    for (const lo of this.layouts) {
      if (!lo) continue;
      lo.group.traverse((o) => {
        const g = (o as THREE.Mesh).geometry;
        if (g) g.dispose();
      });
    }
    this.layouts = [];
    this.sceneData = null;
    this.requestRender();
  }

  get scene(): SceneData | null {
    return this.sceneData;
  }

  get currentLayout(): number {
    return this.layoutIndex;
  }

  setLayout(index: number): void {
    if (!this.sceneData || index === this.layoutIndex) return;
    this.views.set(this.layoutIndex, this.view);
    this.layoutIndex = index;
    if (this.views.has(index)) this.requestRender();
    else this.zoomExtents();
    this.onViewChange?.();
  }

  setHiddenLayers(hidden: Set<string>): void {
    this.hidden = new Set(hidden);
    for (const lo of this.layouts) if (lo) this.applyVisibility(lo, this.hidden);
    this.requestRender();
  }

  setTheme(theme: ThemeColors): void {
    this.theme = theme;
    this.uniforms.uFg.value.set(theme.foreground);
    this.sheetMat.color.set(theme.paper);
    this.requestRender();
  }

  setShowLineweights(show: boolean): void {
    this.uniforms.uShowLw.value = show ? 1 : 0;
    this.requestRender();
  }

  private getLayout(i: number): LayoutObjects | null {
    if (!this.sceneData) return null;
    let lo = this.layouts[i];
    if (!lo) {
      lo = this.buildLayout(this.sceneData.layouts[i]);
      this.layouts[i] = lo;
      this.applyVisibility(lo, this.hidden);
    }
    return lo;
  }

  private buildLayout(ls: LayoutScene): LayoutObjects {
    const group = new THREE.Group();
    const batches: BatchObjects[] = [];
    for (const b of ls.batches) batches.push({ layers: b.layers, objects: this.batchObjects(b, group) });
    let paperSheet: THREE.Mesh | undefined;
    if (ls.paper) {
      const p = ls.paper;
      const g = new THREE.PlaneGeometry(p.maxX - p.minX, p.maxY - p.minY);
      paperSheet = new THREE.Mesh(g, this.sheetMat);
      paperSheet.position.set((p.minX + p.maxX) / 2 - ls.originX, (p.minY + p.maxY) / 2 - ls.originY, 0);
      paperSheet.renderOrder = -1;
      paperSheet.frustumCulled = false;
    }
    return { group, batches, paperSheet };
  }

  private batchObjects(b: BatchData, group: THREE.Group): THREE.Object3D[] {
    const out: THREE.Object3D[] = [];
    if (b.fills.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(b.fills, 2));
      g.setAttribute('color', new THREE.BufferAttribute(b.fillColors, 4, true));
      g.boundingSphere = EMPTY_SPHERE;
      const m = new THREE.Mesh(g, this.basicMat);
      m.frustumCulled = false;
      m.renderOrder = 0;
      out.push(m);
    }
    if (b.lines.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(b.lines, 2));
      g.setAttribute('color', new THREE.BufferAttribute(b.lineColors, 4, true));
      g.boundingSphere = EMPTY_SPHERE;
      const l = new THREE.LineSegments(g, this.basicMat);
      l.frustumCulled = false;
      l.renderOrder = 1;
      out.push(l);
    }
    if (b.wide.length) {
      const g = new THREE.InstancedBufferGeometry();
      g.setAttribute('position', this.quad);
      const ib = new THREE.InstancedInterleavedBuffer(b.wide, 4, 1);
      g.setAttribute('aA', new THREE.InterleavedBufferAttribute(ib, 2, 0));
      g.setAttribute('aB', new THREE.InterleavedBufferAttribute(ib, 2, 2));
      g.setAttribute('aColor', new THREE.InstancedBufferAttribute(b.wideColors, 4, true));
      g.setAttribute('aWidth', new THREE.InstancedBufferAttribute(b.wideWidths, 1));
      g.instanceCount = b.wideWidths.length;
      g.boundingSphere = EMPTY_SPHERE;
      const m = new THREE.Mesh(g, this.wideMat);
      m.frustumCulled = false;
      m.renderOrder = 2;
      out.push(m);
    }
    for (const o of out) group.add(o);
    return out;
  }

  private applyVisibility(lo: LayoutObjects, hidden: Set<string>): void {
    for (const b of lo.batches) {
      const vis = !b.layers.some((l) => hidden.has(l));
      for (const o of b.objects) o.visible = vis;
    }
  }

  // -------------------------------------------------------------------------
  // Pohled

  get view(): ViewState {
    return this.views.get(this.layoutIndex) ?? { cx: 0, cy: 0, scale: 1 };
  }

  set view(v: ViewState) {
    const scale = Math.min(1e12, Math.max(1e-12, v.scale));
    this.views.set(this.layoutIndex, { cx: v.cx, cy: v.cy, scale });
    this.requestRender();
    this.onViewChange?.();
  }

  get size(): { width: number; height: number } {
    return { width: this.width, height: this.height };
  }

  /** Rozsah aktuálního rozvržení v lokálních souřadnicích. */
  localBounds(index = this.layoutIndex): Bounds | null {
    const ls = this.sceneData?.layouts[index];
    if (!ls) return null;
    const b = ls.paper ?? ls.bounds;
    if (!b) return null;
    return { minX: b.minX - ls.originX, minY: b.minY - ls.originY, maxX: b.maxX - ls.originX, maxY: b.maxY - ls.originY };
  }

  zoomExtents(): void {
    const b = this.localBounds();
    if (!b) {
      this.view = { cx: 0, cy: 0, scale: 1 };
      return;
    }
    this.fitBounds(b, 0.05);
  }

  fitBounds(b: Bounds, margin = 0.05): void {
    const w = Math.max(b.maxX - b.minX, 1e-9);
    const h = Math.max(b.maxY - b.minY, 1e-9);
    const scale = Math.min(this.width / (w * (1 + 2 * margin)), this.height / (h * (1 + 2 * margin)));
    this.view = { cx: (b.minX + b.maxX) / 2, cy: (b.minY + b.maxY) / 2, scale: Number.isFinite(scale) && scale > 0 ? scale : 1 };
  }

  /** Zoom o faktor kolem bodu obrazovky (CSS px relativně k canvasu). */
  zoomAt(factor: number, sx = this.width / 2, sy = this.height / 2): void {
    const v = this.view;
    const [wx, wy] = this.screenToLocal(sx, sy);
    const scale = Math.min(1e12, Math.max(1e-12, v.scale * factor));
    // Bod pod kurzorem zůstane na místě
    const cx = wx - (sx - this.width / 2) / scale;
    const cy = wy + (sy - this.height / 2) / scale;
    this.view = { cx, cy, scale };
  }

  panBy(dxPx: number, dyPx: number): void {
    const v = this.view;
    this.view = { cx: v.cx - dxPx / v.scale, cy: v.cy + dyPx / v.scale, scale: v.scale };
  }

  /** Zoom na obdélník v pixelech obrazovky. */
  zoomWindow(x0: number, y0: number, x1: number, y1: number): void {
    const [ax, ay] = this.screenToLocal(Math.min(x0, x1), Math.max(y0, y1));
    const [bx, by] = this.screenToLocal(Math.max(x0, x1), Math.min(y0, y1));
    this.fitBounds({ minX: ax, minY: ay, maxX: bx, maxY: by }, 0);
  }

  screenToLocal(sx: number, sy: number): [number, number] {
    const v = this.view;
    return [v.cx + (sx - this.width / 2) / v.scale, v.cy - (sy - this.height / 2) / v.scale];
  }

  localToScreen(x: number, y: number): [number, number] {
    const v = this.view;
    return [(x - v.cx) * v.scale + this.width / 2, this.height / 2 - (y - v.cy) * v.scale];
  }

  /** Absolutní souřadnice výkresu pod bodem obrazovky. */
  screenToWorld(sx: number, sy: number): [number, number] {
    const ls = this.sceneData?.layouts[this.layoutIndex];
    const [x, y] = this.screenToLocal(sx, sy);
    return ls ? [x + ls.originX, y + ls.originY] : [x, y];
  }

  /** Absolutní souřadnice aktuálního rozvržení → bod obrazovky (CSS px). */
  worldToScreen(x: number, y: number): [number, number] {
    const ls = this.sceneData?.layouts[this.layoutIndex];
    return ls ? this.localToScreen(x - ls.originX, y - ls.originY) : this.localToScreen(x, y);
  }

  /**
   * Přiblíží na obdélník v absolutních souřadnicích aktuálního rozvržení.
   * maxHeightPx omezí přiblížení, aby malý objekt (text) nezaplnil celou obrazovku
   * a zůstalo vidět jeho okolí.
   */
  zoomToWorld(b: Bounds, maxHeightPx = 0): void {
    const ls = this.sceneData?.layouts[this.layoutIndex];
    if (!ls) return;
    const lb = { minX: b.minX - ls.originX, minY: b.minY - ls.originY, maxX: b.maxX - ls.originX, maxY: b.maxY - ls.originY };
    this.fitBounds(lb, 0.5);
    const h = lb.maxY - lb.minY;
    if (maxHeightPx > 0 && h > 0 && this.view.scale * h > maxHeightPx) {
      this.view = { ...this.view, scale: maxHeightPx / h };
    }
  }

  // -------------------------------------------------------------------------
  // Vykreslení

  /** Okamžitě přepočítá velikost (např. po otevření panelu). */
  resizeNow(): void {
    this.resize();
  }

  private resize(): void {
    const r = this.container.getBoundingClientRect();
    const w = Math.max(1, Math.floor(r.width));
    const h = Math.max(1, Math.floor(r.height));
    if (w === this.width && h === this.height) return;
    // Zachovej střed pohledu
    this.width = w;
    this.height = h;
    this.renderer.setPixelRatio(window.devicePixelRatio || 1);
    this.renderer.setSize(w, h, false);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.requestRender();
    this.onViewChange?.();
  }

  requestRender(): void {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.render();
    });
  }

  private setupCamera(cam: THREE.OrthographicCamera, f: Frame, cx: number, cy: number, scale: number, rotation = 0): void {
    const hw = f.width / 2 / scale;
    const hh = f.height / 2 / scale;
    cam.left = -hw;
    cam.right = hw;
    cam.top = hh;
    cam.bottom = -hh;
    cam.position.set(cx, cy, 5);
    cam.rotation.set(0, 0, rotation);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
  }

  render(): void {
    const pr = this.renderer.getPixelRatio();
    const f: Frame = { width: this.width, height: this.height, pr, view: this.view, pxPerMm: (96 / 25.4) * pr * 0.5 };
    this.renderFrame(this.renderer, f, this.theme);
    if (this.overlay.children.length && this.sceneData?.layouts[this.layoutIndex]) {
      this.renderer.render(this.overlay, this.camera);
    }
  }

  /** Vykreslí aktuální rozvržení do daného rendereru (obrazovka nebo dlaždice exportu). */
  private renderFrame(renderer: THREE.WebGLRenderer, f: Frame, theme: ThemeColors): void {
    this.uniforms.uResolution.value.set(f.width * f.pr, f.height * f.pr);
    this.uniforms.uPxPerMm.value = f.pxPerMm;
    const ls = this.sceneData?.layouts[this.layoutIndex];
    const isPaper = !!ls && !ls.isModel;
    renderer.setScissorTest(false);
    renderer.setClearColor(isPaper ? theme.pageBackground : theme.background, 1);
    renderer.clear();
    if (!ls) return;
    const lo = this.getLayout(this.layoutIndex);
    if (!lo) return;
    const v = f.view;
    const toScreen = (x: number, y: number): [number, number] => [
      (x - v.cx) * v.scale + f.width / 2,
      f.height / 2 - (y - v.cy) * v.scale,
    ];
    this.setupCamera(this.camera, f, v.cx, v.cy, v.scale);

    const scene = new THREE.Scene();
    if (lo.paperSheet) scene.add(lo.paperSheet);
    scene.add(lo.group);
    renderer.render(scene, this.camera);
    scene.remove(lo.group);
    if (lo.paperSheet) scene.remove(lo.paperSheet);

    // Výřezy rozvržení – model vykreslený s ořezem
    if (isPaper && ls.viewports.length && this.sceneData) {
      const model = this.getLayout(0);
      const ms = this.sceneData.layouts[0];
      if (model) {
        const mScene = new THREE.Scene();
        mScene.add(model.group);
        for (const vp of ls.viewports) {
          const [sx0, sy0] = toScreen(vp.cx - vp.width / 2, vp.cy + vp.height / 2);
          const [sx1, sy1] = toScreen(vp.cx + vp.width / 2, vp.cy - vp.height / 2);
          const x = Math.max(0, Math.floor(sx0));
          const y = Math.max(0, Math.floor(f.height - sy1));
          const w = Math.min(f.width, Math.ceil(sx1)) - x;
          const h = Math.min(f.height, Math.ceil(f.height - sy0)) - y;
          if (w <= 0 || h <= 0) continue;
          const k = vp.height / vp.viewHeight; // jednotky papíru na jednotku modelu
          const mScale = v.scale * k;
          // Střed výřezu na obrazovce → střed kamery modelu
          const [vsx, vsy] = toScreen(vp.cx, vp.cy);
          const mcx = vp.viewX - ms.originX - (vsx - f.width / 2) / mScale;
          const mcy = vp.viewY - ms.originY + (vsy - f.height / 2) / mScale;
          this.setupCamera(this.vpCamera, f, mcx, mcy, mScale, vp.twist);
          // Hladiny zmrazené ve výřezu
          let changed = false;
          if (vp.frozenLayers.length) {
            const h2 = new Set(this.hidden);
            for (const l of vp.frozenLayers) h2.add(l);
            this.applyVisibility(model, h2);
            changed = true;
          }
          renderer.setScissorTest(true);
          renderer.setScissor(x, y, w, h);
          renderer.render(mScene, this.vpCamera);
          if (changed) this.applyVisibility(model, this.hidden);
        }
        renderer.setScissorTest(false);
        mScene.remove(model.group);
      }
    }
  }

  /**
   * Vykreslí rozsah (lokální souřadnice rozvržení) do obrázku width × height.
   * Kreslí se po dlaždicích samostatným rendererem – obrazovka se nemění a velikost
   * obrázku není omezena maximální velikostí kreslicí plochy WebGL.
   */
  async renderImage(opts: {
    range: Bounds;
    width: number;
    height: number;
    pxPerMm: number;
    theme: ThemeColors;
    mono: boolean;
    lineweights: boolean;
    onProgress?: (f: number) => void;
  }): Promise<HTMLCanvasElement> {
    const out = document.createElement('canvas');
    out.width = opts.width;
    out.height = opts.height;
    const ctx = out.getContext('2d');
    if (!ctx) throw new Error('canvas 2d');
    const tileCanvas = document.createElement('canvas');
    const r = new THREE.WebGLRenderer({ canvas: tileCanvas, antialias: true, alpha: false, preserveDrawingBuffer: true });
    r.autoClear = false;
    r.setPixelRatio(1);
    const tile = Math.min(2048, r.capabilities.maxTextureSize || 2048);
    const scale = opts.width / Math.max(opts.range.maxX - opts.range.minX, 1e-9);
    const cx = (opts.range.minX + opts.range.maxX) / 2;
    const cy = (opts.range.minY + opts.range.maxY) / 2;
    // Barvy exportu – po dokončení vrátit barvy obrazovky
    const prevFg = this.uniforms.uFg.value.clone();
    const prevMono = this.uniforms.uMono.value;
    const prevLw = this.uniforms.uShowLw.value;
    const prevSheet = this.sheetMat.color.clone();
    this.uniforms.uFg.value.set(opts.theme.foreground);
    this.uniforms.uMono.value = opts.mono ? 1 : 0;
    this.uniforms.uShowLw.value = opts.lineweights ? 1 : 0;
    this.sheetMat.color.set(opts.theme.paper);
    try {
      const cols = Math.ceil(opts.width / tile);
      const rows = Math.ceil(opts.height / tile);
      let n = 0;
      for (let ty = 0; ty < rows; ty++) {
        for (let tx = 0; tx < cols; tx++) {
          const x0 = tx * tile;
          const y0 = ty * tile;
          const tw = Math.min(tile, opts.width - x0);
          const th = Math.min(tile, opts.height - y0);
          r.setSize(tw, th, false);
          // Střed dlaždice v souřadnicích výkresu
          const view: ViewState = {
            cx: cx + (x0 + tw / 2 - opts.width / 2) / scale,
            cy: cy - (y0 + th / 2 - opts.height / 2) / scale,
            scale,
          };
          this.renderFrame(r, { width: tw, height: th, pr: 1, view, pxPerMm: opts.pxPerMm }, opts.theme);
          ctx.drawImage(tileCanvas, 0, 0, tw, th, x0, y0, tw, th);
          opts.onProgress?.(++n / (cols * rows));
          // Nechat rozhraní překreslit průběh
          await new Promise((res) => setTimeout(res, 0));
        }
      }
    } finally {
      this.uniforms.uFg.value.copy(prevFg);
      this.uniforms.uMono.value = prevMono;
      this.uniforms.uShowLw.value = prevLw;
      this.sheetMat.color.copy(prevSheet);
      r.dispose();
      r.forceContextLoss();
      this.requestRender();
    }
    return out;
  }

  /** Viditelný rozsah obrazovky v lokálních souřadnicích rozvržení. */
  visibleBounds(): Bounds {
    const [x0, y1] = this.screenToLocal(0, 0);
    const [x1, y0] = this.screenToLocal(this.width, this.height);
    return { minX: x0, minY: y0, maxX: x1, maxY: y1 };
  }

  /** Aktuálně skryté hladiny (pro export). */
  get hiddenLayers(): string[] {
    return [...this.hidden];
  }

  /** Vrstva pro zvýraznění (vyhledávání) – objekty v lokálních souřadnicích rozvržení. */
  get overlayScene(): THREE.Scene {
    return this.overlay;
  }

  /** Snímek aktuálního pohledu jako JPEG data URL (pro miniatury nedávných výkresů). */
  snapshot(maxSize = 256): string {
    this.render();
    const c = document.createElement('canvas');
    const ratio = this.width / this.height;
    c.width = ratio >= 1 ? maxSize : Math.round(maxSize * ratio);
    c.height = ratio >= 1 ? Math.round(maxSize / ratio) : maxSize;
    const ctx = c.getContext('2d');
    if (!ctx) return '';
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(this.canvas, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.72);
  }
}
