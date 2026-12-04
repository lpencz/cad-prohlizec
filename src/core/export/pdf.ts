// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 CAD prohlížeč contributors
//
// Vektorový export do PDF bez externí knihovny. Vstupem je hotová scéna
// (dávky čar, silných čar a výplní) – PDF tedy vypadá stejně jako obrazovka.
//  - souvislé úsečky stejné barvy se spojují do lomených čar (menší soubor),
//  - obsah stránky se komprimuje (FlateDecode přes CompressionStream),
//  - výřezy rozvržení: model se transformuje a ořízne obdélníkem výřezu,
//  - skryté hladiny (a hladiny zmrazené ve výřezu) se vynechají.
// Texty jsou čárové glyfy (jako na obrazovce), proto v PDF nejsou vyhledatelné.

import type { BatchData, Bounds, LayoutScene, ViewportData } from '../scene/types';
import type { PdfPage } from './options';

export const MM_TO_PT = 72 / 25.4;
/** Tloušťka tenkých čar (mm) – odpovídá výchozí tloušťce tisku. */
export const THIN_MM = 0.18;

export interface PdfInput {
  title: string;
  page: PdfPage;
  /** Rozsah v lokálních souřadnicích rozvržení, který se mapuje na stránku. */
  range: Bounds;
  layout: LayoutScene;
  /** Model (rozvržení 0) – jen pro výřezy rozvržení. */
  model?: LayoutScene;
  hidden: string[];
  mono: boolean;
  lineweights: boolean;
  /** Barva popředí (ACI 7) – na bílém papíře černá. */
  foreground?: [number, number, number];
}

/** Afinní transformace: X = a·x + c·y + e, Y = b·x + d·y + f. */
interface Affine {
  a: number;
  b: number;
  c: number;
  d: number;
  e: number;
  f: number;
}

function compose(outer: Affine, inner: Affine): Affine {
  return {
    a: outer.a * inner.a + outer.c * inner.b,
    b: outer.b * inner.a + outer.d * inner.b,
    c: outer.a * inner.c + outer.c * inner.d,
    d: outer.b * inner.c + outer.d * inner.d,
    e: outer.a * inner.e + outer.c * inner.f + outer.e,
    f: outer.b * inner.e + outer.d * inner.f + outer.f,
  };
}

/** Lokální souřadnice rozvržení → body PDF. */
export function pageTransform(page: PdfPage, range: Bounds): Affine {
  const s = page.k * MM_TO_PT;
  return { a: s, b: 0, c: 0, d: s, e: (page.offX - range.minX * page.k) * MM_TO_PT, f: (page.offY - range.minY * page.k) * MM_TO_PT };
}

/** Lokální souřadnice modelu → lokální souřadnice papíru ve výřezu (otočení o −twist). */
export function viewportTransform(vp: ViewportData, model: LayoutScene): Affine {
  const kv = vp.height / vp.viewHeight;
  const cos = Math.cos(vp.twist);
  const sin = Math.sin(vp.twist);
  const mcx = vp.viewX - model.originX;
  const mcy = vp.viewY - model.originY;
  return {
    a: kv * cos,
    c: kv * sin,
    e: vp.cx - kv * (cos * mcx + sin * mcy),
    b: -kv * sin,
    d: kv * cos,
    f: vp.cy - kv * (-sin * mcx + cos * mcy),
  };
}

/** Číslo pro PDF: nejvýše 2 desetinná místa (0,01 pt ≈ 0,0035 mm). */
export function num(n: number): string {
  const r = Math.round(n * 100) / 100;
  return Object.is(r, -0) ? '0' : String(r);
}

/** Text PDF v UTF-16BE (diakritika v metadatech). */
export function pdfString(s: string): string {
  let hex = 'FEFF';
  for (let i = 0; i < s.length; i++) hex += s.charCodeAt(i).toString(16).padStart(4, '0').toUpperCase();
  return `<${hex}>`;
}

interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Proud obsahu stránky komprimovaný průběžně (velké výkresy = desítky MB textu). */
class DeflateSink {
  private cs = new CompressionStream('deflate');
  private writer = this.cs.writable.getWriter();
  private out = new Response(this.cs.readable).arrayBuffer();
  private enc = new TextEncoder();
  private buf: string[] = [];
  private size = 0;
  raw = 0;

  push(s: string): void {
    this.buf.push(s);
    this.size += s.length;
  }

  async maybeFlush(): Promise<void> {
    if (this.size > 1 << 20) await this.flush();
  }

  private async flush(): Promise<void> {
    if (!this.buf.length) return;
    const data = this.enc.encode(this.buf.join(''));
    this.raw += data.length;
    this.buf = [];
    this.size = 0;
    await this.writer.write(data);
  }

  async finish(): Promise<Uint8Array> {
    await this.flush();
    await this.writer.close();
    return new Uint8Array(await this.out);
  }
}

class ContentWriter {
  private stroke = '';
  private fill = '';
  private width = -1;

  constructor(
    private sink: DeflateSink,
    private fg: [number, number, number],
    private mono: boolean,
  ) {}

  private color(c: Uint8Array, i: number): string {
    if (this.mono || c[i + 3] === 0) return `${num(this.fg[0] / 255)} ${num(this.fg[1] / 255)} ${num(this.fg[2] / 255)}`;
    return `${num(c[i] / 255)} ${num(c[i + 1] / 255)} ${num(c[i + 2] / 255)}`;
  }

  private setStroke(col: string): void {
    if (col !== this.stroke) {
      this.sink.push(`${col} RG\n`);
      this.stroke = col;
    }
  }

  private setFill(col: string): void {
    if (col !== this.fill) {
      this.sink.push(`${col} rg\n`);
      this.fill = col;
    }
  }

  private setWidth(pt: number): void {
    const w = Math.round(pt * 100) / 100;
    if (w !== this.width) {
      this.sink.push(`${num(w)} w\n`);
      this.width = w;
    }
  }

  /** Reset stavu po Q (stav grafiky se vrací). */
  resetState(): void {
    this.stroke = '';
    this.fill = '';
    this.width = -1;
  }

  /** Výplně: trojúhelníky; vyplní se i obtáhnou (bez světlých spár mezi trojúhelníky). */
  fills(b: BatchData, t: Affine, clip: Rect | null): void {
    const p = b.fills;
    const col = b.fillColors;
    let open = 0;
    let cur = '';
    const close = () => {
      if (open) this.sink.push('B\n');
      open = 0;
    };
    for (let i = 0; i + 5 < p.length; i += 6) {
      const xs = [0, 2, 4].map((o) => t.a * p[i + o] + t.c * p[i + o + 1] + t.e);
      const ys = [0, 2, 4].map((o) => t.b * p[i + o] + t.d * p[i + o + 1] + t.f);
      if (clip && outside(xs, ys, clip)) continue;
      const c = this.color(col, (i / 2) * 4);
      if (c !== cur || open >= 400) {
        close();
        if (c !== cur) {
          this.setFill(c);
          this.setStroke(c);
          cur = c;
        }
        this.setWidth(0.1);
      }
      this.sink.push(`${num(xs[0])} ${num(ys[0])} m ${num(xs[1])} ${num(ys[1])} l ${num(xs[2])} ${num(ys[2])} l h\n`);
      open++;
    }
    close();
  }

  /** Tenké čáry: dvojice bodů; navazující úsečky stejné barvy → jedna lomená čára. */
  lines(b: BatchData, t: Affine, clip: Rect | null): void {
    const p = b.lines;
    const col = b.lineColors;
    let open = false;
    let lastX = NaN;
    let lastY = NaN;
    let cur = '';
    let count = 0;
    this.setWidth(THIN_MM * MM_TO_PT);
    for (let i = 0; i + 3 < p.length; i += 4) {
      const ax = p[i];
      const ay = p[i + 1];
      const bx = p[i + 2];
      const by = p[i + 3];
      const X0 = t.a * ax + t.c * ay + t.e;
      const Y0 = t.b * ax + t.d * ay + t.f;
      const X1 = t.a * bx + t.c * by + t.e;
      const Y1 = t.b * bx + t.d * by + t.f;
      if (clip && outside([X0, X1], [Y0, Y1], clip)) {
        if (open) {
          this.sink.push('S\n');
          open = false;
        }
        continue;
      }
      const c = this.color(col, (i / 2) * 4);
      const joins = open && c === cur && ax === lastX && ay === lastY && count < 1000;
      if (!joins) {
        if (open) this.sink.push('S\n');
        if (c !== cur) {
          this.setStroke(c);
          cur = c;
        }
        this.sink.push(`${num(X0)} ${num(Y0)} m `);
        open = true;
        count = 0;
      }
      this.sink.push(`${num(X1)} ${num(Y1)} l\n`);
      count++;
      lastX = bx;
      lastY = by;
    }
    if (open) this.sink.push('S\n');
  }

  /** Silné čáry: tloušťka v mm (fyzická, nezávislá na měřítku). */
  wide(b: BatchData, t: Affine, clip: Rect | null, lineweights: boolean): void {
    const p = b.wide;
    const col = b.wideColors;
    const widths = b.wideWidths;
    let open = false;
    let lastX = NaN;
    let lastY = NaN;
    let cur = '';
    let curW = -1;
    for (let s = 0, i = 0; i + 3 < p.length; s++, i += 4) {
      const ax = p[i];
      const ay = p[i + 1];
      const bx = p[i + 2];
      const by = p[i + 3];
      const X0 = t.a * ax + t.c * ay + t.e;
      const Y0 = t.b * ax + t.d * ay + t.f;
      const X1 = t.a * bx + t.c * by + t.e;
      const Y1 = t.b * bx + t.d * by + t.f;
      if (clip && outside([X0, X1], [Y0, Y1], clip)) {
        if (open) {
          this.sink.push('S\n');
          open = false;
        }
        continue;
      }
      const isPoint = ax === bx && ay === by;
      let wMm = lineweights ? Math.max(THIN_MM, widths[s]) : THIN_MM;
      if (isPoint) wMm = Math.max(wMm, 0.5);
      const c = this.color(col, s * 4);
      const joins = open && c === cur && wMm === curW && ax === lastX && ay === lastY && !isPoint;
      if (!joins) {
        if (open) this.sink.push('S\n');
        if (c !== cur) {
          this.setStroke(c);
          cur = c;
        }
        if (wMm !== curW) {
          this.setWidth(wMm * MM_TO_PT);
          curW = wMm;
        }
        this.sink.push(`${num(X0)} ${num(Y0)} m `);
        open = true;
      }
      this.sink.push(`${num(X1)} ${num(Y1)} l\n`);
      lastX = bx;
      lastY = by;
    }
    if (open) this.sink.push('S\n');
  }
}

function outside(xs: number[], ys: number[], r: Rect): boolean {
  return (
    xs.every((x) => x < r.x0) || xs.every((x) => x > r.x1) || ys.every((y) => y < r.y0) || ys.every((y) => y > r.y1)
  );
}

function visible(b: BatchData, hidden: Set<string>): boolean {
  return !b.layers.some((l) => hidden.has(l));
}

/** Vykreslí dávky ve stejném pořadí jako obrazovka: výplně → tenké čáry → silné čáry. */
async function drawBatches(
  w: ContentWriter,
  sink: DeflateSink,
  batches: BatchData[],
  hidden: Set<string>,
  t: Affine,
  clip: Rect | null,
  lineweights: boolean,
  tick: () => void,
): Promise<void> {
  const vis = batches.filter((b) => visible(b, hidden));
  for (const b of vis) if (b.fills.length) {
    w.fills(b, t, clip);
    await sink.maybeFlush();
  }
  for (const b of vis) if (b.lines.length) {
    w.lines(b, t, clip);
    await sink.maybeFlush();
    tick();
  }
  for (const b of vis) if (b.wide.length) {
    w.wide(b, t, clip, lineweights);
    await sink.maybeFlush();
  }
}

/** Celkový počet „jednotek práce“ pro průběh. */
function workUnits(input: PdfInput): number {
  const vps = input.layout.isModel ? 0 : input.layout.viewports.length;
  return input.layout.batches.length + vps * (input.model?.batches.length ?? 0);
}

function pdfDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `D:${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}Z`;
}

/** Sestaví PDF (jedna stránka). onProgress: 0..1. */
export async function buildPdf(input: PdfInput, onProgress?: (f: number) => void): Promise<Uint8Array> {
  const { page, range, layout } = input;
  const W = page.width * MM_TO_PT;
  const H = page.height * MM_TO_PT;
  const sink = new DeflateSink();
  const w = new ContentWriter(sink, input.foreground ?? [0, 0, 0], input.mono);
  const total = Math.max(1, workUnits(input));
  let done = 0;
  const tick = () => {
    done++;
    onProgress?.(Math.min(1, done / total));
  };

  const pt = pageTransform(page, range);
  // Ořez na rozsah (aktuální pohled nebo list)
  const x0 = pt.a * range.minX + pt.e;
  const y0 = pt.d * range.minY + pt.f;
  const x1 = pt.a * range.maxX + pt.e;
  const y1 = pt.d * range.maxY + pt.f;
  const clip: Rect = { x0, y0, x1, y1 };
  sink.push('1 J 1 j\n');
  sink.push(`q ${num(x0)} ${num(y0)} ${num(x1 - x0)} ${num(y1 - y0)} re W n\n`);

  const hidden = new Set(input.hidden);
  await drawBatches(w, sink, layout.batches, hidden, pt, clip, input.lineweights, tick);

  // Výřezy rozvržení
  if (!layout.isModel && input.model) {
    const model = input.model;
    for (const vp of layout.viewports) {
      const vx0 = pt.a * (vp.cx - vp.width / 2) + pt.e;
      const vy0 = pt.d * (vp.cy - vp.height / 2) + pt.f;
      const vx1 = pt.a * (vp.cx + vp.width / 2) + pt.e;
      const vy1 = pt.d * (vp.cy + vp.height / 2) + pt.f;
      const vclip: Rect = { x0: Math.max(vx0, x0), y0: Math.max(vy0, y0), x1: Math.min(vx1, x1), y1: Math.min(vy1, y1) };
      if (vclip.x1 <= vclip.x0 || vclip.y1 <= vclip.y0) continue;
      sink.push(`q ${num(vx0)} ${num(vy0)} ${num(vx1 - vx0)} ${num(vy1 - vy0)} re W n\n`);
      w.resetState();
      const vh = new Set(hidden);
      for (const l of vp.frozenLayers) vh.add(l);
      const t = compose(pt, viewportTransform(vp, model));
      await drawBatches(w, sink, model.batches, vh, t, vclip, input.lineweights, tick);
      sink.push('Q\n');
      w.resetState();
    }
  }
  sink.push('Q\n');
  const content = await sink.finish();
  onProgress?.(1);
  return assemble(content, W, H, input.title);
}

/** Složí objekty PDF a tabulku xref (offsety v bajtech). */
function assemble(content: Uint8Array, W: number, H: number, title: string): Uint8Array {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let pos = 0;
  const add = (data: Uint8Array | string) => {
    const bytes = typeof data === 'string' ? enc.encode(data) : data;
    parts.push(bytes);
    pos += bytes.length;
  };
  const obj = (n: number, body: string) => {
    offsets[n] = pos;
    add(`${n} 0 obj\n${body}\nendobj\n`);
  };
  // Hlavička + binární značka (4 bajty > 127)
  add('%PDF-1.4\n');
  add(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  obj(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(W)} ${num(H)}] /Contents 4 0 R /Resources << >> >>`);
  offsets[4] = pos;
  add(`4 0 obj\n<< /Length ${content.length} /Filter /FlateDecode >>\nstream\n`);
  add(content);
  add('\nendstream\nendobj\n');
  obj(5, `<< /Title ${pdfString(title)} /Producer ${pdfString('CAD prohlížeč')} /CreationDate (${pdfDate(new Date())}) >>`);
  const xref = pos;
  let table = `xref\n0 6\n0000000000 65535 f \n`;
  for (let i = 1; i <= 5; i++) table += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  add(table);
  add(`trailer\n<< /Size 6 /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  const out = new Uint8Array(pos);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}
