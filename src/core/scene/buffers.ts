// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 CAD prohlížeč contributors

/** Rostoucí pole Float64 (přesné souřadnice během stavby). */
export class GrowF64 {
  a: Float64Array;
  n = 0;
  constructor(cap = 256) {
    this.a = new Float64Array(cap);
  }
  private grow(need: number): void {
    let cap = this.a.length * 2;
    while (cap < need) cap *= 2;
    const b = new Float64Array(cap);
    b.set(this.a.subarray(0, this.n));
    this.a = b;
  }
  push2(x: number, y: number): void {
    if (this.n + 2 > this.a.length) this.grow(this.n + 2);
    this.a[this.n++] = x;
    this.a[this.n++] = y;
  }
  push(x: number): void {
    if (this.n + 1 > this.a.length) this.grow(this.n + 1);
    this.a[this.n++] = x;
  }
  /** Převod na Float32 s odečtením počátku (pro souřadnice x,y střídavě). */
  toF32Offset(ox: number, oy: number): Float32Array {
    const out = new Float32Array(this.n);
    for (let i = 0; i < this.n; i += 2) {
      out[i] = this.a[i] - ox;
      out[i + 1] = this.a[i + 1] - oy;
    }
    return out;
  }
  toF32(): Float32Array {
    return Float32Array.from(this.a.subarray(0, this.n));
  }
}

export class GrowU8 {
  a: Uint8Array;
  n = 0;
  constructor(cap = 256) {
    this.a = new Uint8Array(cap);
  }
  push4(r: number, g: number, b: number, a: number): void {
    if (this.n + 4 > this.a.length) {
      let cap = this.a.length * 2;
      while (cap < this.n + 4) cap *= 2;
      const nb = new Uint8Array(cap);
      nb.set(this.a.subarray(0, this.n));
      this.a = nb;
    }
    this.a[this.n++] = r;
    this.a[this.n++] = g;
    this.a[this.n++] = b;
    this.a[this.n++] = a;
  }
  /** Barva: -1 = popředí (A=0), jinak 0xRRGGBB. */
  pushColor(c: number): void {
    if (c < 0) this.push4(0, 0, 0, 0);
    else this.push4((c >> 16) & 255, (c >> 8) & 255, c & 255, 255);
  }
  toArray(): Uint8Array {
    return this.a.slice(0, this.n);
  }
}
