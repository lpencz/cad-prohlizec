# Licence použitých komponent

CAD prohlížeč je šířen pod licencí **GPL-3.0-or-later**. Všechny níže uvedené komponenty mají licence
s ní kompatibilní.

| Komponenta | Použití | Licence | Kompatibilita s GPL-3.0+ |
|---|---|---|---|
| [Tauri 2](https://tauri.app) + pluginy dialog, fs, single-instance | nativní obal Windows/Android, jediná instance aplikace | MIT nebo Apache-2.0 | ✅ |
| [three.js](https://threejs.org) | vykreslování WebGL | MIT | ✅ |
| [Svelte 5](https://svelte.dev) | uživatelské rozhraní | MIT | ✅ |
| [earcut](https://github.com/mapbox/earcut) | triangulace výplní | ISC | ✅ |
| [i18next](https://www.i18next.com) | překlady | MIT | ✅ |
| [Lucide](https://lucide.dev) (`@lucide/svelte`) | ikony | ISC | ✅ |
| [LibreCAD fonts](https://github.com/LibreCAD/LibreCAD) – `public/fonts/unicode.lff` | čárový font (náhrada SHX) | GPL-2.0-or-later | ✅ |
| [GNU LibreDWG](https://www.gnu.org/software/libredwg/) – WASM build [`@mlightcad/libredwg-web`](https://github.com/mlightcad/libredwg-web) 0.9.8 | načítání DWG (převod DWG → DXF) | GPL-3.0-or-later (LibreDWG), GPL-3.0 (balíček) | ✅ |
| [gifenc](https://github.com/mattdesl/gifenc) 1.0.3 | export GIF (paleta, kódování) | MIT | ✅ |
| [Vite](https://vite.dev), [Vitest](https://vitest.dev), TypeScript | sestavení a testy (nejsou součástí aplikace) | MIT / Apache-2.0 | ✅ |

Poznámka k LibreDWG: glue kód Emscripten/embind je při sestavení upraven pluginem
`tools/vite-plugin-embind-noeval.ts` (odstranění `new Function` kvůli bezpečnostní politice CSP).
Úprava je součástí zdrojového kódu tohoto projektu a šíří se pod stejnou licencí.

Export do PDF a PNG/JPG nepoužívá žádnou další knihovnu: PDF zapisuje vlastní kód
(`src/core/export/pdf.ts`) a kompresi zajišťuje vestavěné `CompressionStream` prohlížeče.

Transitivní závislosti Rustu (crates Tauri) jsou převážně MIT/Apache-2.0; kontrola se provádí nástrojem
`cargo-deny` (plánováno v CI).
