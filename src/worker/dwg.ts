// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 CAD prohlížeč contributors
//
// Líné načtení LibreDWG (WASM) ve workeru – stahuje/kompiluje se až při
// otevření prvního DWG, DXF soubory jej nepotřebují.

import { type DwgConversion, type LibreDwgModule, dwgToDxf } from '../core/dwg/convert';
import { LoadError } from '../core/errors';

let modulePromise: Promise<LibreDwgModule> | null = null;

function getModule(): Promise<LibreDwgModule> {
  modulePromise ??= (async () => {
    const [{ default: createModule }, { default: wasmUrl }] = await Promise.all([
      import('@libredwg/libredwg-web.js'),
      import('@libredwg/libredwg-web.wasm?url'),
    ]);
    return createModule({ locateFile: () => wasmUrl });
  })();
  modulePromise.catch(() => (modulePromise = null));
  return modulePromise;
}

export async function convertDwg(bytes: Uint8Array): Promise<DwgConversion> {
  let m: LibreDwgModule;
  try {
    m = await getModule();
  } catch (e) {
    throw new LoadError('internal', `LibreDWG se nepodařilo načíst: ${(e as Error)?.message ?? e}`);
  }
  try {
    return dwgToDxf(m, bytes);
  } catch (e) {
    if (e instanceof LoadError) throw e;
    // Pád uvnitř knihovny (abort/RuntimeError) – modul je nepoužitelný, příště vytvořit nový
    modulePromise = null;
    throw new LoadError('corrupted', `LibreDWG: ${(e as Error)?.message ?? e}`);
  }
}
