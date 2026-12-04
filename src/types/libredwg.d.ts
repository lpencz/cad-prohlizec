// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 CAD prohlížeč contributors
//
// Typ pro WebAssembly modul GNU LibreDWG (balíček @mlightcad/libredwg-web,
// alias „@libredwg“ ve vite.config.ts). Odpovídá LibreDwgModule v core/dwg/convert.ts.

declare module '@libredwg/libredwg-web.js' {
  interface Module {
    FS: {
      writeFile(path: string, data: Uint8Array): void;
      readFile(path: string): Uint8Array;
      unlink(path: string): void;
      analyzePath(path: string, dontResolveLastLink?: boolean): { exists: boolean };
    };
    dwg_write_dxf(input: string, output: string): number;
  }
  const createModule: (options?: {
    locateFile?: (file: string) => string;
    wasmBinary?: ArrayBuffer | Uint8Array;
  }) => Promise<Module>;
  export default createModule;
}
