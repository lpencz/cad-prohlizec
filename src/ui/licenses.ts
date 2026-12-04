// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 CAD prohlížeč contributors
//
// Seznam použitých knihoven pro obrazovku „O aplikaci“.
// Při přidání závislosti doplňte i THIRD_PARTY_LICENSES.md.

declare const __APP_VERSION__: string;
declare const __BUILD_TIME__: string;

/** Verze z package.json (vkládá Vite při sestavení). */
export const APP_VERSION = __APP_VERSION__;
/** Okamžik sestavení (ISO 8601, UTC). */
export const BUILD_TIME = new Date(__BUILD_TIME__);
/** Zástupná adresa repozitáře – nahraďte skutečnou. */
export const SOURCE_URL = 'https://github.com/OWNER/cad-prohlizec';
export const LICENSE_URL = 'https://www.gnu.org/licenses/gpl-3.0.html';

export interface LibraryInfo {
  name: string;
  purpose: string;
  license: string;
  url: string;
}

export const LIBRARIES: LibraryInfo[] = [
  { name: 'Tauri 2', purpose: 'Nativní obal pro Windows a Android (pluginy dialog, fs, single-instance)',license: 'MIT / Apache-2.0', url: 'https://tauri.app' },
  { name: 'three.js', purpose: 'Vykreslování přes WebGL', license: 'MIT', url: 'https://threejs.org' },
  { name: 'Svelte', purpose: 'Uživatelské rozhraní', license: 'MIT', url: 'https://svelte.dev' },
  { name: 'earcut', purpose: 'Triangulace výplní a šraf', license: 'ISC', url: 'https://github.com/mapbox/earcut' },
  { name: 'i18next', purpose: 'Překlady rozhraní', license: 'MIT', url: 'https://www.i18next.com' },
  { name: 'Lucide', purpose: 'Ikony', license: 'ISC', url: 'https://lucide.dev' },
  {
    name: 'LibreCAD fonts (unicode.lff)',
    purpose: 'Čárový font jako náhrada SHX',
    license: 'GPL-2.0-or-later',
    url: 'https://github.com/LibreCAD/LibreCAD',
  },
  {
    name: 'GNU LibreDWG (WebAssembly, @mlightcad/libredwg-web)',
    purpose: 'Načítání výkresů DWG',
    license: 'GPL-3.0-or-later',
    url: 'https://www.gnu.org/software/libredwg/',
  },
  { name: 'gifenc', purpose: 'Export do GIF', license: 'MIT', url: 'https://github.com/mattdesl/gifenc' },
  { name: 'Vite', purpose: 'Sestavení aplikace', license: 'MIT', url: 'https://vite.dev' },
];
