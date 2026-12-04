// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 CAD prohlížeč contributors
//
// Ovládání pohledu myší a dotykem:
//  - kolečko: zoom ke kurzoru; levé/prostřední tlačítko: posun;
//    dvojklik prostředním: zoom na vše; režim „zoom oknem“ (tažení levým).
//  - dotyk: posun jedním prstem, pinch zoom, dvojité klepnutí = přiblížit,
//    dvojité klepnutí dvěma prsty = oddálit.

import type { Viewer } from './Viewer';

const DOUBLE_TAP_MS = 320;
const TAP_MOVE_PX = 12;

export interface ControlsCallbacks {
  onCursor?: (x: number, y: number) => void;
  onCursorLeave?: () => void;
  onZoomWindowEnd?: () => void;
}

export class ViewControls {
  zoomWindowMode = false;
  private pointers = new Map<number, { x: number; y: number; startX: number; startY: number; t: number }>();
  private lastMiddleDown = 0;
  private lastTap = { t: 0, x: 0, y: 0 };
  private lastTwoFingerTap = 0;
  private twoFingerCandidate = false;
  private pinch: { dist: number; mx: number; my: number } | null = null;
  private windowRect: HTMLDivElement;
  private windowStart: { x: number; y: number } | null = null;
  /** Ukazatel (myš, prst, pero), kterým se táhne okno zoomu. */
  private windowPointer = -1;
  private el: HTMLElement;
  private abort = new AbortController();

  constructor(
    private viewer: Viewer,
    private cb: ControlsCallbacks = {},
  ) {
    this.el = viewer.canvas;
    this.el.style.touchAction = 'none';
    this.windowRect = document.createElement('div');
    this.windowRect.className = 'zoom-window-rect';
    this.windowRect.hidden = true;
    this.el.parentElement?.appendChild(this.windowRect);
    const o = { signal: this.abort.signal };
    this.el.addEventListener('wheel', (e) => this.onWheel(e), { ...o, passive: false });
    this.el.addEventListener('pointerdown', (e) => this.onDown(e), o);
    this.el.addEventListener('pointermove', (e) => this.onMove(e), o);
    this.el.addEventListener('pointerup', (e) => this.onUp(e), o);
    this.el.addEventListener('pointercancel', (e) => this.onUp(e), o);
    this.el.addEventListener('pointerleave', () => this.cb.onCursorLeave?.(), o);
    this.el.addEventListener('contextmenu', (e) => e.preventDefault(), o);
    // Zabraň výchozímu auto-scrollu prostředním tlačítkem
    this.el.addEventListener('mousedown', (e) => e.button === 1 && e.preventDefault(), o);
  }

  dispose(): void {
    this.abort.abort();
    this.windowRect.remove();
  }

  private local(e: { clientX: number; clientY: number }): [number, number] {
    const r = this.el.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  }

  private onWheel(e: WheelEvent): void {
    e.preventDefault();
    const [x, y] = this.local(e);
    let dy = e.deltaY;
    if (e.deltaMode === 1) dy *= 16;
    else if (e.deltaMode === 2) dy *= 400;
    // Touchpad pinch v Chromiu posílá wheel s ctrlKey
    const factor = Math.pow(e.ctrlKey ? 1.01 : 1.0015, -dy);
    this.viewer.zoomAt(factor, x, y);
  }

  private onDown(e: PointerEvent): void {
    const [x, y] = this.local(e);
    this.el.setPointerCapture(e.pointerId);
    this.pointers.set(e.pointerId, { x, y, startX: x, startY: y, t: performance.now() });

    // Zoom oknem: levé tlačítko myši, nebo jeden prst / pero
    const primary = e.pointerType === 'mouse' ? e.button === 0 : this.pointers.size === 1;
    if (this.zoomWindowMode && primary && !this.windowStart) {
      this.windowStart = { x, y };
      this.windowPointer = e.pointerId;
      this.updateWindowRect(x, y);
      this.windowRect.hidden = false;
      return;
    }
    // Druhý prst během tažení okna → zrušit okno a pokračovat gestem (pinch); režim zůstává
    if (this.windowStart && e.pointerType !== 'mouse') {
      this.windowStart = null;
      this.windowRect.hidden = true;
    }

    if (e.pointerType === 'mouse') {
      if (e.button === 1) {
        e.preventDefault();
        const now = performance.now();
        if (now - this.lastMiddleDown < 400) {
          this.viewer.zoomExtents();
          this.lastMiddleDown = 0;
        } else this.lastMiddleDown = now;
      }
      return;
    }
    // Dotyk / pero
    if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      this.pinch = { dist: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
      this.twoFingerCandidate = true;
    } else if (this.pointers.size > 2) {
      this.pinch = null;
      this.twoFingerCandidate = false;
    }
  }

  private onMove(e: PointerEvent): void {
    const [x, y] = this.local(e);
    if (e.pointerType === 'mouse') this.cb.onCursor?.(x, y);
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    const dx = x - p.x;
    const dy = y - p.y;
    p.x = x;
    p.y = y;

    if (this.windowStart && e.pointerId === this.windowPointer) {
      this.updateWindowRect(x, y);
      return;
    }
    if (e.pointerType === 'mouse') {
      if (e.buttons & 1 || e.buttons & 4) this.viewer.panBy(dx, dy);
      return;
    }
    if (this.pointers.size === 1) {
      this.viewer.panBy(dx, dy);
    } else if (this.pointers.size === 2 && this.pinch) {
      const [a, b] = [...this.pointers.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      if (Math.hypot(a.x - a.startX, a.y - a.startY) > TAP_MOVE_PX || Math.hypot(b.x - b.startX, b.y - b.startY) > TAP_MOVE_PX)
        this.twoFingerCandidate = false;
      this.viewer.panBy(mx - this.pinch.mx, my - this.pinch.my);
      if (this.pinch.dist > 0 && dist > 0) this.viewer.zoomAt(dist / this.pinch.dist, mx, my);
      this.pinch = { dist, mx, my };
    }
  }

  private onUp(e: PointerEvent): void {
    const [x, y] = this.local(e);
    const p = this.pointers.get(e.pointerId);
    const count = this.pointers.size;
    this.pointers.delete(e.pointerId);
    if (this.windowStart && e.pointerId === this.windowPointer) {
      const s = this.windowStart;
      this.windowStart = null;
      this.windowRect.hidden = true;
      // pointercancel (systém gesto převzal) okno jen zruší
      if (e.type === 'pointerup' && Math.abs(x - s.x) > 4 && Math.abs(y - s.y) > 4) {
        this.viewer.zoomWindow(s.x, s.y, x, y);
        this.zoomWindowMode = false;
        this.cb.onZoomWindowEnd?.();
      }
      return;
    }
    if (e.pointerType === 'mouse') return;
    if (!p) return;
    const now = performance.now();
    // Dvojité klepnutí dvěma prsty → oddálit
    if (count === 2 && this.twoFingerCandidate && now - p.t < 300) {
      if (this.pointers.size === 1) {
        // první z dvojice prstů zvednut – vyhodnotíme až u druhého
        return;
      }
    }
    if (count === 1 && this.twoFingerCandidate) {
      this.twoFingerCandidate = false;
      if (now - p.t < 400) {
        if (now - this.lastTwoFingerTap < DOUBLE_TAP_MS * 1.5) {
          const r = this.el.getBoundingClientRect();
          this.viewer.zoomAt(0.5, r.width / 2, r.height / 2);
          this.lastTwoFingerTap = 0;
        } else this.lastTwoFingerTap = now;
      }
      this.pinch = null;
      return;
    }
    if (this.pointers.size < 2) this.pinch = null;
    // Jedno klepnutí
    if (count === 1 && now - p.t < 250 && Math.hypot(x - p.startX, y - p.startY) < TAP_MOVE_PX) {
      if (now - this.lastTap.t < DOUBLE_TAP_MS && Math.hypot(x - this.lastTap.x, y - this.lastTap.y) < 40) {
        this.viewer.zoomAt(2, x, y);
        this.lastTap.t = 0;
      } else this.lastTap = { t: now, x, y };
    }
  }

  private updateWindowRect(x: number, y: number): void {
    const s = this.windowStart!;
    const r = this.windowRect.style;
    r.left = `${Math.min(s.x, x)}px`;
    r.top = `${Math.min(s.y, y)}px`;
    r.width = `${Math.abs(x - s.x)}px`;
    r.height = `${Math.abs(y - s.y)}px`;
  }
}
