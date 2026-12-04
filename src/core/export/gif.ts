// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 CAD prohlížeč contributors
//
// Export GIF: kvantizace na paletu 256 barev a kódování (knihovna gifenc, MIT).
// Výkresy mají málo barev, takže paleta obvykle stačí beze ztráty.

import { GIFEncoder, applyPalette, quantize } from 'gifenc';

export function encodeGif(rgba: Uint8Array | Uint8ClampedArray, width: number, height: number): Uint8Array {
  const palette = quantize(rgba, 256, { format: 'rgb444' });
  const index = applyPalette(rgba, palette, 'rgb444');
  const gif = GIFEncoder();
  gif.writeFrame(index, width, height, { palette });
  gif.finish();
  return gif.bytes();
}
