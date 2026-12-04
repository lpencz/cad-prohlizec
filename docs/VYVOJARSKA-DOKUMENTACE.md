# CAD prohlížeč – vývojářská dokumentace

Tento dokument popisuje aplikaci tak podrobně, aby ji šlo **znovu vytvořit od nuly** nebo bez
předchozí znalosti převzít a dál rozvíjet. Doplňuje:

- [README.md](../README.md) – funkce z pohledu uživatele, známá omezení, klávesové zkratky,
- [BUILD.md](../BUILD.md) – instalace nástrojů a sestavení instalátorů, APK a webu,
- [ARCHITEKTURA.md](ARCHITEKTURA.md) – stručný přehled vrstev a klíčových rozhodnutí,
- [Uživatelský manuál (PDF)](manual/CAD-prohlizec-manual.pdf).

---

## 1. Zadání

| Požadavek | Řešení |
|---|---|
| Prohlížeč výkresů **DWG a DXF**, jen zobrazení (žádná editace) | vlastní parser DXF + převod DWG → DXF knihovnou GNU LibreDWG (WebAssembly) |
| **Windows, Android a web** z jednoho kódu | TypeScript + WebGL + Svelte v obalu **Tauri 2** (Rust); web je tentýž frontend bez Tauri |
| Rychlost i u velkých výkresů (desítky až stovky tisíc objektů) | parsování a stavba geometrie ve Web Workeru, dávkování geometrie podle hladin, vykreslení na vyžádání |
| Česká lokalizace, české texty ve výkresech | i18next (`src/i18n/cs.json`), kódové stránky DXF (CP1250…), čárový font s diakritikou |
| Hladiny, vyhledávání textu, rozvržení (paper space), nedávné soubory, export, tisk, celá obrazovka | etapy a–h, viz kapitola 6 |
| Otevírání ze systému | Windows: asociace přípon + jediná instance; Android: „Otevřít v…“ a „Sdílet“ (intenty) |
| Licence | **GPL-3.0-or-later** (vynuceno licencí LibreDWG); vydavatel **Lpen.cz** |

Identifikátor aplikace: **`cz.lpen.cadprohlizec`** – po vydání ho nelze měnit (Android by novou verzi
považoval za jinou aplikaci).

---

## 2. Technologie

| Oblast | Technologie (verze při vzniku) | Poznámka |
|---|---|---|
| Jazyk | TypeScript 5.9 (`strict`), cíl ES2022 | |
| Sestavení | Vite 8, `@sveltejs/vite-plugin-svelte` 7 | worker ve formátu ES |
| UI | Svelte 5 (runes: `$state`, `$derived`, `$effect`, `$props`) | bez routeru, jedna obrazovka |
| Ikony | `@lucide/svelte` | |
| Vykreslování | three.js 0.187 – `OrthographicCamera`, vlastní `RawShaderMaterial` | WebGL 2 |
| Triangulace výplní | earcut 3 | |
| Překlady | i18next 27 | jen čeština, připraveno pro další jazyky |
| DWG | `@mlightcad/libredwg-web` 0.9.8 (GNU LibreDWG v WASM, 7,9 MB) | načítá se líně |
| GIF | gifenc 1.0.3 | PDF i PNG/JPG bez knihoven |
| Nativní obal | Tauri 2 (Rust 2021, MSVC), pluginy `dialog`, `fs`, `single-instance` | |
| Android | Kotlin, vlastní plugin `tauri-plugin-cadhost`, minSdk 24, target/compileSdk 37 | |
| Testy | Vitest 5 (prostředí `node`) | |
| Kontrola typů | `svelte-check` | |
| Pomocné skripty | `tsx` | generátor testovacích DXF, sestavení webu |

---

## 3. Struktura repozitáře

```
├─ index.html                 vstup webové aplikace (div#app, načte src/main.ts)
├─ package.json               skripty: dev, build, check, test, gen:testdata, build:site, tauri
├─ vite.config.ts             alias @libredwg, define __APP_VERSION__/__BUILD_TIME__, worker.plugins
├─ svelte.config.js, tsconfig.json
├─ public/
│  ├─ icon.svg                ikona (web, úvodní obrazovka, O aplikaci)
│  ├─ fonts/unicode.lff       čárový font LibreCAD (GPL-2.0+), ~2 800 znaků
│  └─ samples/                ukázkové výkresy + index.json (seznam pro úvodní obrazovku)
├─ src/
│  ├─ main.ts                 mount(App), inicializace i18n
│  ├─ app.css                 proměnné motivu (světlý/tmavý), základní styly
│  ├─ settings.ts             uživatelská nastavení v localStorage
│  ├─ recentStore.ts          trvalé uložení seznamu nedávných
│  ├─ exportRunner.ts         orchestrace exportu (PDF ve workeru, rastr po dlaždicích, GIF)
│  ├─ printRunner.ts          orchestrace tisku (obrázek + window.print, Android PDF → PrintManager)
│  ├─ core/                   čistá logika bez DOM (testovatelná v Node)
│  │  ├─ model/               types.ts (Drawing, entity, hladiny…), aci.ts (paleta 256 barev)
│  │  ├─ dxf/                 tokenizer.ts (ASCII/binární), encoding.ts (kódové stránky), parser.ts
│  │  ├─ dwg/convert.ts       volání LibreDWG, chybové příznaky, podporované verze
│  │  ├─ loader.ts            rozpoznání formátu, větvení DWG/DXF
│  │  ├─ geometry/            affine.ts, curves.ts (oblouky, bulge, elipsy, NURBS), hatch.ts, linetype.ts
│  │  ├─ text/                mtext.ts (odstranění formátování), strokeFont.ts (LFF)
│  │  ├─ scene/               builder.ts (stavba dávek a indexu textů), buffers.ts, types.ts
│  │  ├─ export/              options.ts (rozměry, papír), pdf.ts (zápis PDF), gif.ts
│  │  ├─ layers.ts            logika viditelnosti hladin
│  │  ├─ search.ts            vyhledávání v indexu textů
│  │  ├─ recent.ts            logika seznamu nedávných
│  │  └─ errors.ts            LoadError + kódy chyb, třídění chyb čtení
│  ├─ worker/                 load.worker.ts, dwg.ts, client.ts, protocol.ts, export.worker.ts, exportClient.ts
│  ├─ render/                 Viewer.ts (three.js), controls.ts (myš/dotyk), materials.ts (shadery)
│  ├─ platform/               index.ts (rozhraní Platform), tauri.ts, web.ts
│  ├─ ui/                     Svelte komponenty (kapitola 5.8)
│  ├─ i18n/                   cs.json, index.ts
│  └─ types/                  deklarace pro gifenc a libredwg-web
├─ src-tauri/
│  ├─ tauri.conf.json         identifikátor, okno, CSP, balíčky MSI/NSIS, asociace přípon
│  ├─ capabilities/default.json  oprávnění okna
│  ├─ src/lib.rs, main.rs     registrace pluginů, fronta souborů k otevření
│  ├─ plugins/tauri-plugin-cadhost/  vlastní plugin (Rust + Kotlin) pro Android
│  ├─ gen/android/            projekt Android (v gitu kvůli vlastním úpravám)
│  └─ icons/                  ikony aplikace (generuje `npx tauri icon`)
├─ tests/                     *.test.ts (Vitest)
├─ testdata/                  testovací DXF (+ vlastní *.dwg, které jsou v .gitignore)
├─ tools/                     gen-testdata.ts, dxfWriter.ts, build-site.ts, vite-plugin-embind-noeval.ts
├─ web/                       šablona úvodní stránky cad.lpen.cz + snímek obrazovky
└─ docs/                      ARCHITEKTURA.md, tento dokument, manual/
```

Pravidlo vrstev: `core/` nesmí importovat nic z `ui/`, `render/`, `platform/` ani DOM API – díky tomu
běží ve workeru i v testech v Node. Všechny zdrojové soubory začínají hlavičkou
`// SPDX-License-Identifier: GPL-3.0-or-later`.

---

## 4. Tok dat

```
 soubor (cesta / content:// URI / URL / drag & drop)
   │  platform.readFile / openFileDialog  → { name, path, bytes: ArrayBuffer }
   ▼
 WorkerClient.load(bytes)  ──postMessage (transfer)──▶  load.worker.ts
                                                         │ detectFormat()
                                                         │ DWG: checkDwgVersion → LibreDWG dwg_write_dxf → bajty DXF
                                                         │ parseDxf(): tokenize → sekce HEADER/TABLES/BLOCKS/ENTITIES/OBJECTS
                                                         │            → Drawing (společný model)
                                                         │ buildScene(): bloky, styly, teselace, texty → SceneData
   ◀──────────── { type:'result', scene } (typovaná pole jako transferable) ─┘
   ▼
 App.svelte: scene, hiddenLayers, layoutIndex
   ├─▶ Viewer.setScene() → three.js objekty po dávkách, render na vyžádání
   ├─▶ LayersPanel, SearchPanel (index textů), LayoutTabs, StatusBar
   ├─▶ nedávné soubory (náhled z Viewer.snapshot())
   └─▶ export / tisk (z hotové SceneData, ne z původního souboru)
```

Průběh posílá worker zprávami `progress` s fází `read | convert | parse | build | render`
a podílem 0–1; UI je zobrazuje v `Overlays.svelte`.

---

## 5. Moduly podrobně

### 5.1 Rozpoznání formátu (`core/loader.ts`)

- DWG: prvních 6 bajtů `AC10xx` nebo `MC0…`. Tabulka `DWG_VERSIONS` převádí kód na název
  (AC1015 = AutoCAD 2000 … AC1032 = AutoCAD 2018).
- Binární DXF: sentinel `AutoCAD Binary DXF\r\n\x1a\0`.
- ASCII DXF: na začátku skupinový kód `0` nebo `999` a v prvních 2 kB `SECTION`/`EOF`; jinak rozhodne
  přípona. Prázdný soubor → `emptyFile`, nic z toho → `unknownFormat`.

### 5.2 DXF (`core/dxf/`)

**Tokenizér** vrací proud dvojic *(skupinový kód, hodnota)*. Typ hodnoty určuje rozsah kódu
(`valueKind`: řetězec, f64, i16, i32, i64, bool, binární data). Pro ASCII nejdřív „očichá“ hlavičku
(`$ACADVER`, `$DWGCODEPAGE`) a zvolí dekódování:

- od AC1021 (2007) je DXF v UTF-8,
- starší podle `$DWGCODEPAGE` (`ANSI_1250` → windows-1250 atd., tabulka v `encoding.ts`),
- pokud bajty vypadají jako platné UTF-8, použije se UTF-8 (`looksLikeUtf8`),
- v textech se dekódují `\U+XXXX` a `%%c %%d %%p` (Ø, °, ±).

**Parser** (`parser.ts`) čte sekce:

| Sekce | Co se načte |
|---|---|
| HEADER | `$ACADVER`, `$DWGCODEPAGE`, `$INSUNITS`, `$LTSCALE`, `$PDMODE`, `$PDSIZE`, `$EXTMIN/MAX`, `$MEASUREMENT`, `$DIMSCALE` |
| TABLES | LAYER (barva, záporná = vypnutá, příznak 1 = zmrazená, 4 = zamčená, true color, typ a tloušťka čáry), LTYPE (vzor), STYLE (font, TrueType), BLOCK_RECORD (handle → název, vazba na rozvržení) |
| BLOCKS | definice bloků s entitami; `*Model_Space` / `*Paper_Space*` jsou entity rozvržení |
| ENTITIES | entity modelu a aktivního rozvržení (kód 67 = paper space) |
| OBJECTS | LAYOUT (název, pořadí záložky, vazba na blok) |

Entity se převádějí do typů z `core/model/types.ts`: LINE, POINT, CIRCLE, ARC, ELLIPSE,
LWPOLYLINE/POLYLINE (včetně VERTEX, bulge, šířek, 3D, polyface/mesh → hrany), SPLINE, TEXT, ATTRIB,
ATTDEF, MTEXT, INSERT (s atributy a polem řádků/sloupců), DIMENSION (anonymní blok `*D…`), HATCH
(smyčky z polyline nebo hran line/arc/ellipse/spline, vzorové čáry), SOLID, TRACE, 3DFACE, LEADER,
MULTILEADER, VIEWPORT (střed, rozměr, střed pohledu, výška pohledu, natočení, zmrazené hladiny).
Nepodporované typy se počítají v `Drawing.unsupported` a UI o nich informuje.

### 5.3 DWG (`core/dwg/convert.ts`, `worker/dwg.ts`)

- Podporované verze: AC1012–AC1032 (R13 až 2018+). Jiné verze se odmítnou chybou
  `unsupportedDwgVersion` ještě před načtením knihovny.
- Modul LibreDWG se načte **líně** dynamickým importem až při prvním DWG (`@libredwg/libredwg-web.js`
  + `.wasm?url`); alias `@libredwg` ve `vite.config.ts` míří do `node_modules/@mlightcad/libredwg-web/wasm`.
- Převod: zápis vstupu do virtuálního FS Emscriptenu (`/vstup.dwg`), `dwg_write_dxf()`, přečtení
  `/vystup.dxf`, smazání obou souborů. Návratový kód je bitová maska `DWG_ERR`; od
  `CLASSESNOTFOUND` (128) výš je chyba kritická (→ `corrupted`), `OUTOFMEM` → `tooLarge`,
  nižší příznaky jsou jen varování („DWG načteno s výhradami…“).
- Pokud knihovna spadne (`WebAssembly.RuntimeError`), modul se zahodí a příště vytvoří znovu.
- Výsledné DXF zpracuje **tentýž parser** – DWG a DXF se pak chovají stejně.

**CSP a embind:** glue kód Emscriptenu vytváří funkce přes `new Function`, což CSP aplikace (bez
`unsafe-eval`) zakazuje. Vite plugin `tools/vite-plugin-embind-noeval.ts` při sestavení nahradí
`createJsInvoker` ekvivalentním uzávěrem. Pokud po aktualizaci balíčku vzor nenajde, sestavení
**záměrně selže**. Worker má ve Vite vlastní seznam pluginů – plugin musí být i v `worker.plugins`.

### 5.4 Stavba scény (`core/scene/builder.ts`)

Vstup `Drawing`, výstup `SceneData` (typy v `core/scene/types.ts`). Pro každé rozvržení:

1. **Počátek** (`originX/Y`) = střed odhadnutého rozsahu. Všechny souřadnice se počítají ve float64
   a do float32 se ukládají **relativně k počátku** – výkresy v S-JTSK (souřadnice ~10⁶ m) se
   nechvějí.
2. **Procházení entit** s kontextem `Ctx`: afinní matice (vnořené bloky, OCS/extruze), řetězec
   hladin nadřazených vložení, vlastnosti bloku pro ByBlock, hloubka (max. 32 – ochrana proti
   cyklům).
3. **Styl** (`Style`): efektivní hladina (hladina `0` uvnitř bloku dědí hladinu vložení), barva
   (true color > ACI > ByLayer/ByBlock; ACI 7 a bílá = „barva popředí“ s alfou 0), typ čáry
   (vzor × `$LTSCALE` × ltscale entity × měřítko bloku), tloušťka (ByLayer/ByBlock/výchozí).
4. **Dávka** podle klíče = sada hladin (hladiny všech nadřazených INSERT + vlastní). Dávka je
   viditelná, jen když jsou viditelné **všechny** její hladiny – odpovídá zmrazení hladin v AutoCADu
   a přepnutí hladiny je jen změna `visible`, bez přepočtu.
5. **Teselace**: oblouky a kružnice s krokem podle poloměru a tolerance (`angleStep`), bulge,
   elipsy, NURBS (de Boor, váhy), fit body (Catmull-Rom). Typy čar se aplikují na lomenou čáru
   (`applyPattern`, limit 20 000 čárek na entitu).
6. **Zápis geometrie**: tenké čáry jako dvojice bodů (`lines`), čáry s tloušťkou ≥ 0,30 mm jako
   samostatné úsečky (`wide` + `wideWidths` v mm), výplně jako trojúhelníky (`fills`) – SOLID,
   TRACE, plné šrafy (earcut s ostrovy), polyline se šířkou.
7. **Šrafy**: smyčky → polygony, vzor → průsečíky rovnoběžek s polygony (`hatchPatternLines`,
   max. 4 000 řádků; chybí-li definice vzoru, použije se náhradní).
8. **Texty**: TEXT/ATTRIB (zarovnání, šířkový faktor, zkosení, zrcadlení), MTEXT (formátování se
   odstraní `stripMText`, zalamování podle šířky, ukotvení 1–9), kóty, MULTILEADER. Glyfy z fontu LFF
   se kreslí jako čáry do stejné dávky. Každý text se zapíše do **indexu textů** (prostý text, typ,
   hladiny, rozvržení, řetězec bloků, čtyřúhelník v absolutních souřadnicích); názvy bloků jdou do
   indexu také (`BLOCK`).
9. **Výřezy** (VIEWPORT v rozvržení): uloží se `ViewportData` – geometrie modelu se neduplikuje.
10. Statistiky (počty entit, úseček, trojúhelníků, časy) a počty entit na hladinu pro panel hladin.

Výstupní pole jsou typovaná (`Float32Array`, `Uint8Array`) a předávají se z workeru bez kopírování
(transferable).

### 5.5 Čárový font (`core/text/strokeFont.ts`)

Formát LibreCAD LFF: hlavička `# LetterSpacing / WordSpacing / LineSpacingFactor`, glyfy
`[XXXX] znak` s řádky lomených čar (`x,y;x,y;…`, volitelně `A` bulge) a odkazy `C` na jiné glyfy
(skládání diakritiky). Výška velkého písmene = 9 jednotek (`LFF_CAP_HEIGHT`). Glyfy se parsují líně
a cachují; typografické znaky, které font nemá, se nahrazují (`SUBSTITUTES`). Font se stahuje
z `public/fonts/unicode.lff` (URL předává UI workeru podle `import.meta.env.BASE_URL`).

### 5.6 Vykreslování (`render/`)

- **Viewer.ts** – `THREE.WebGLRenderer` + ortografická kamera. Pohled `ViewState = {cx, cy, scale,
  rotation}`; **render na vyžádání** (`requestRender` → jeden `requestAnimationFrame`).
  Pro každou dávku: `Mesh` (výplně), `LineSegments` (tenké čáry), instancovaný `Mesh` (silné čáry).
  Paper space: bílý list (`PlaneGeometry`), poté pro každý výřez znovu vykreslený model s jinou
  kamerou a `scissor` ořezem; hladiny zmrazené ve výřezu se dočasně přidají ke skrytým.
  Další metody: `zoomExtents`, `fitBounds`, `zoomAt` (zoom ke kurzoru), `panBy`, `zoomWindow`,
  převody `screenToWorld/worldToScreen`, `zoomToWorld` (na výsledek hledání), `renderImage`
  (export po dlaždicích 2 048 px samostatným rendererem), `snapshot` (náhled JPEG pro nedávné).
- **materials.ts** – dva `RawShaderMaterial` se sdílenými uniformami: barva popředí (`uFg`),
  černobílý režim (`uMono`), zobrazení tlouštěk (`uShowLw`), pixely na mm. Vrchol s alfou 0 dostane
  barvu popředí podle pozadí. Silné čáry = instancovaný obdélník (`wideQuad`), šířka v pixelech =
  tloušťka v mm × DPI, minimálně 1 px.
- **controls.ts** – Pointer Events: kolečko = zoom ke kurzoru (s Ctrl jemněji – touchpad), levé
  nebo prostřední tlačítko = posun, dvojklik prostředním = zoom na vše, zoom oknem (obdélník,
  i prstem; druhý prst výběr zruší). Dotyk: jeden prst posun, dva prsty pinch + posun, dvojité
  klepnutí (do 320 ms, pohyb do 12 px) přiblíží, dvojité klepnutí dvěma prsty oddálí.

### 5.7 Platformní vrstva (`platform/`)

Rozhraní `Platform` (`platform/index.ts`) odděluje UI od prostředí:

| Metoda | Windows (Tauri) | Android (Tauri) | Web |
|---|---|---|---|
| `openFileDialog` | `plugin-dialog` `open` + `plugin-fs` `readFile` | `cadhost|open_document` (SAF) → `copy_to_cache` → `readFile` | `<input type=file>` |
| `readFile(path)` | `readFile(cesta)` | `content://` → kopie v mezipaměti | `fetch(url)` |
| `onFileDrop` | `onDragDropEvent` webview | – | HTML5 drag & drop |
| `startupFiles` / `onOpenRequest` | příkaz `startup_files` + událost `files-opened` | navíc `cadhost|take_pending_uris` + událost pluginu `opened` | – |
| `forget(path)` | – | `cadhost|release_uri` (uvolní trvalé oprávnění) | – |
| `saveFile` | `plugin-dialog` `save` (výchozí složka výkresu) + `writeFile` | `prepare_export` → `writeFile` → `save_document` (SAF) | stažení přes `<a download>` |
| `printPdf` | – (tiskne se obrázek) | `prepare_export` → `print_pdf` (PrintManager) | – |
| `setFullscreen` | `window.setFullscreen` | `cadhost|set_immersive` | Fullscreen API |

### 5.8 Uživatelské rozhraní (`ui/`)

| Komponenta | Úloha |
|---|---|
| `App.svelte` | kořen: stav aplikace (scéna, skryté hladiny, rozvržení, hledání, nedávné, dialogy, celá obrazovka), klávesové zkratky, propojení s Viewerem a platformou |
| `Toolbar.svelte` | horní lišta; pod 720 px jen hlavní tlačítka a zbytek v `MoreMenu.svelte` („⋯“) |
| `StartScreen.svelte` + `RecentList.svelte` | úvodní obrazovka: Otevřít soubor, nedávné výkresy s náhledy, ukázkové výkresy (`public/samples/index.json`) |
| `RecentMenu.svelte` | rozbalovací seznam nedávných z lišty |
| `LayersPanel.svelte` | panel hladin (na PC boční, na mobilu vysouvací): hledání, zobrazit/skrýt vše, izolace hladiny tlačítkem s terčem |
| `SearchPanel.svelte` + `SearchHighlights.svelte` | hledání textu, seznam výsledků, zvýraznění nálezů nad výkresem |
| `LayoutTabs.svelte` | záložky Model / rozvržení |
| `StatusBar.svelte` | souřadnice kurzoru, jednotky, název souboru, rozvržení |
| `ExportDialog.svelte` | dialog exportu i tisku (režim `export` / `print`) |
| `Overlays.svelte` | průběh načítání a exportu, zvýraznění při přetahování, oznámení (toast) s akcí „Vrátit“ |
| `ErrorDialog.svelte` | srozumitelné chyby načítání (+ „Odebrat ze seznamu“ u nedávných) |
| `AboutDialog.svelte` + `licenses.ts` | verze, datum sestavení, licence, odkaz na zdrojový kód, tabulka knihoven |
| `TouchTooltip.svelte` | dlouhý stisk prstu na prvku s `title` / `data-tip` ukáže popisek a spolkne následný klik |
| `themes.ts` | barvy pozadí a popředí pro tmavý/světlý výkres |

Pozadí výkresu: `auto` (podle motivu systému), `dark`, `light`. Na mobilu se dbá na
`env(safe-area-inset-*)` (stavový řádek nad navigačním pruhem Androidu).

### 5.9 Hladiny a vyhledávání (`core/layers.ts`, `core/search.ts`)

- Výchozí skryté hladiny = vypnuté nebo zmrazené ve výkresu (`defaultHidden`). Stav je `Set<string>`
  skrytých názvů; Viewer jen přepíná `visible` dávek.
- Hledání hladin i textu ignoruje diakritiku a velikost písmen (`foldText`, NFD + odstranění
  kombinujících znaků). Pro texty `foldWithMap` udržuje mapu pozic, aby šlo zvýraznit úryvek
  v původním textu. Volby: přesná shoda, celá slova (hranice podle `\p{L}\p{N}_`). Výsledky se řadí
  podle rozvržení a polohy; zobrazí se nejvýše omezený počet. Nález na skryté hladině se po výběru
  zviditelní.

### 5.10 Nedávné soubory (`core/recent.ts`, `recentStore.ts`)

Až 15 položek v `localStorage`: klíč, název, zdroj (`path` Windows / `content://` Android / `url`
web), složka, velikost, čas, formát, náhled (JPEG data URL ≤ 256 px). `sanitizeRecent` validuje
načtená data. Chyby opětovného otevření se třídí (`classifyReadError`) na *soubor chybí* / *bez
přístupu* / *nelze přečíst*. Odebrání má „Vrátit“; trvalé oprávnění na Androidu se uvolní až po
vypršení možnosti vrátit.

### 5.11 Export (`core/export/`, `exportRunner.ts`, `worker/export.worker.ts`)

- Volby `ExportOptions`: formát (pdf/png/jpg/gif), rozsah (celý výkres či list / aktuální pohled),
  papír (A4–A0 nebo „podle rozvržení 1:1“), orientace, černobíle, tloušťky čar, delší strana rastru
  (1 920 / 4 000 / 8 000 px, GIF max 4 000), tmavé pozadí rastru. Poslední volby se pamatují.
- **PDF** (`pdf.ts`, bez knihovny): stránka v bodech (72/25,4 na mm), okraj 10 mm na formátu A,
  transformace výkres → stránka; výřezy rozvržení se vykreslí transformací modelu
  (`viewportTransform`) s ořezovou cestou. Navazující úsečky stejné barvy a tloušťky se spojují do
  lomených čar, úsečky mimo stránku se vynechávají, obsah se průběžně komprimuje
  `CompressionStream('deflate')` (`FlateDecode`). Tenké čáry 0,18 mm. Běží v samostatném workeru,
  který se po exportu ukončí.
- **PNG/JPG**: `Viewer.renderImage` po dlaždicích do 2D canvasu → `toBlob`. **GIF**: totéž +
  `gifenc` (kvantizace na 256 barev).
- Název souboru: `<výkres>[-<rozvržení>].<přípona>` (`exportFileName`).

### 5.12 Tisk (`printRunner.ts`)

Stejný výpočet stránky jako PDF. Windows a web: výkres se vykreslí jako obrázek 200 DPI
(`printImageLayout`, u A1/A0 úměrně méně kvůli limitu canvasu), vloží do skrytého `#print-root`,
`@page { size: … }` nastaví přesný papír, `@media print` skryje zbytek aplikace, pak
`window.print()`. Android WebView `window.print()` nepodporuje – vytvoří se vektorové PDF a předá
`PrintManager` (plugin `cadhost`, `PrintDocumentAdapter` jen kopíruje hotový soubor; předvolí formát
papíru a orientaci).

### 5.13 Nastavení (`settings.ts`)

`localStorage` klíč `cad-prohlizec.settings`: pozadí, zobrazení tlouštěk, otevřený panel hladin,
poslední volby exportu a tisku. V Tauri leží `localStorage` v datové složce aplikace
(`%LOCALAPPDATA%\cz.lpen.cadprohlizec` na Windows), takže přežije aktualizaci.

---

## 6. Nativní část (Tauri)

### 6.1 Rust (`src-tauri/src/lib.rs`)

- `tauri-plugin-single-instance` (jen desktop, **musí být registrován první**): druhé spuštění předá
  argumenty běžící instanci, okno se obnoví a zaměří.
- Fronta `PendingFiles` (Mutex<Vec<String>>): argumenty z příkazové řádky (filtr `.dwg`, `.dxf`,
  `content://`) a soubory z `RunEvent::Opened` (Android/macOS). Při přidání se vyšle událost
  `files-opened`; frontend si frontu vyzvedne příkazem `startup_files` (vyprázdní ji). Díky tomu se
  neztratí soubory předané dřív, než se frontend načte.
- Pluginy: `dialog`, `fs`, `cadhost`.

### 6.2 Konfigurace

- `tauri.conf.json`: `productName` „CAD prohlížeč“, `mainBinaryName` `cad-prohlizec`, okno
  1280×800 (min. 480×360), `dragDropEnabled`, balíčky `msi` (WiX, `cs-CZ`) a `nsis` (čeština,
  angličtina), `fileAssociations` pro `dwg` a `dxf` (role Viewer), vydavatel a copyright.
- **CSP**: `default-src 'self' ipc: http://ipc.localhost; script-src 'self' 'wasm-unsafe-eval';
  img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; worker-src 'self' blob:;
  connect-src 'self' ipc: http://ipc.localhost`.
- `capabilities/default.json`: `core:default`, fullscreen okna, `dialog:allow-open/save`,
  `fs:allow-read-file/write-file` se scope `**` (uživatel může otevřít výkres odkudkoli),
  `cadhost:default`.
- `Cargo.toml` release profil: `lto`, `opt-level = "s"`, `codegen-units = 1`, `panic = "abort"`,
  `strip` → instalátory ~3–4 MB.

### 6.3 Plugin `tauri-plugin-cadhost` (Android)

Rust část (`src/lib.rs`) jen předává příkazy do Kotlinu (`register_android_plugin(
"cz.cadprohlizec.cadhost", "CadHostPlugin")`); na desktopu vrací „nepodporováno“. Seznam příkazů je
v `build.rs` (generuje oprávnění) a `permissions/default.toml` je všechny povoluje.

| Příkaz | Kotlin | Účel |
|---|---|---|
| `take_pending_uris` | `takePendingUris` | vydá URI z intentů VIEW/SEND (při startu i `onNewIntent`; za běhu navíc událost `opened`) |
| `open_document` | `openDocument` | `ACTION_OPEN_DOCUMENT` + `takePersistableUriPermission` (trvalý přístup pro nedávné) |
| `copy_to_cache` | `copyToCache` | zkopíruje obsah URI do mezipaměti, vrátí cestu, název a velikost (čtení pak binárně přes `fs`, bez base64 přes most) |
| `release_uri` | `releaseUri` | uvolní trvalé oprávnění |
| `prepare_export` | `prepareExport` | cesta k dočasnému souboru v mezipaměti |
| `save_document` | `saveDocument` | `ACTION_CREATE_DOCUMENT` a zkopírování dočasného souboru |
| `print_pdf` | `printPdf` | `PrintManager` s hotovým PDF, předvolený papír a orientace |
| `set_immersive` | `setImmersive` | `WindowInsetsControllerCompat`: skrytí systémových pruhů, odkrytí přejetím |

Proč vlastní plugin: dialog Tauri na Androidu používá `ACTION_GET_CONTENT`, který trvalé oprávnění
nedává – nedávné soubory by po restartu nešly otevřít.

`consumer-rules.pro` obsahuje `-keep class cz.cadprohlizec.cadhost.** { *; }` – bez něj R8
v release sestavení plugin odstraní (volání selžou až za běhu).

### 6.4 Projekt Android (`src-tauri/gen/android`) – vlastní úpravy

Projekt vytvořený `npx tauri android init` je v gitu, protože obsahuje tyto úpravy:

1. `AndroidManifest.xml` – filtry intentů: `VIEW` a `SEND` pro schémata `content` a `file` s typy
   DWG/DXF (`image/vnd.dwg`, `application/acad`, `image/vnd.dxf`, `application/dxf` a varianty),
   `application/octet-stream` (mnoho správců souborů typ nezná) a `pathPattern` `.*\.dwg` / `.*\.dxf`.
2. `gradle.properties` – `kotlin.compiler.execution.strategy=in-process`, `kotlin.incremental=false`
   (jinak „Daemon compilation failed“, když jsou projekt a mezipaměť Gradle na různých discích).
3. `app/build.gradle.kts` – `namespace`/`applicationId` `cz.lpen.cadprohlizec`, podpis release
   z `keystore.properties` (soubor mimo git; chybí-li, release je nepodepsaný).
4. Balíček `MainActivity.kt` = `cz.lpen.cadprohlizec` (složka `java/cz/lpen/cadprohlizec/`).

---

## 7. Postup znovuvytvoření od nuly

Kroky odpovídají pořadí, v jakém aplikace vznikala (etapy a–h); po každém kroku se má dát spustit
`npm run dev`, `npm test` a `npm run check`.

1. **Kostra**: `npm create vite@latest` (Svelte + TS) → doplnit závislosti z kapitoly 2,
   `vite.config.ts` (port 1420 `strictPort`, worker `format: 'es'`, `build.target: 'es2022'`),
   `npm create tauri-app`/`npx tauri init` s `frontendDist: ../dist`, `devUrl: http://localhost:1420`.
   Licence GPL-3.0, hlavičky SPDX.
2. **Model a DXF (etapa a)**: `core/model/types.ts`, `aci.ts`, tokenizér, kódování, parser.
   Testovací DXF generuje `tools/gen-testdata.ts` (`tools/dxfWriter.ts`) – české texty v CP1250
   i UTF-8, vnořené bloky s atributy, kóta, šrafy, typy čar, vypnutá/zmrazená hladina, dvě rozvržení
   s výřezy, R12 varianta a velký výkres ~65 000 entit.
3. **Geometrie a scéna**: `geometry/*`, `text/*` (font `unicode.lff` do `public/fonts`),
   `scene/builder.ts`, worker + `WorkerClient`.
4. **Viewer a ovládání**: `render/*`, `App.svelte`, `Toolbar`, `StatusBar`, `LayoutTabs`, `Overlays`,
   `ErrorDialog`, drag & drop, `AboutDialog`.
5. **Hladiny (b)**: `core/layers.ts`, `LayersPanel.svelte`.
6. **Vyhledávání (c)**: index textů v builderu, `core/search.ts`, `SearchPanel`, `SearchHighlights`.
7. **DWG (d)**: `@mlightcad/libredwg-web`, alias `@libredwg`, `core/dwg/convert.ts`, `worker/dwg.ts`,
   plugin `embind-noeval` (do `plugins` **i** `worker.plugins`), CSP s `wasm-unsafe-eval`.
8. **Nedávné a otevírání (e)**: `core/recent.ts`, `recentStore.ts`, `StartScreen`, `RecentList`,
   `RecentMenu`; Rust fronta souborů + single-instance; asociace přípon v `tauri.conf.json`;
   `npx tauri android init`, plugin `cadhost` (Rust + Kotlin), úpravy manifestu a gradle.
9. **Export (f)**: `core/export/*`, `export.worker.ts`, `Viewer.renderImage`, `ExportDialog`,
   `platform.saveFile`.
10. **Tisk (g)**: `printRunner.ts`, `#print-root` + `@media print`, Android `printPdf`.
11. **Celá obrazovka a mobil (h)**: `MoreMenu`, `TouchTooltip`, `.fs-tools`, `set_immersive`,
    safe-area.
12. **Vydání**: ikony (`npx tauri icon public/icon.svg` nebo PNG 1024 px), `define` verze a data
    sestavení, podpisový klíč Android, `tools/build-site.ts` + `web/index.html`, dokumentace.

---

## 8. Testy

`npm test` (Vitest, Node). Testy pracují nad `core/` bez prohlížeče:

| Soubor | Pokrytí |
|---|---|
| `tests/dxf.test.ts` | rozpoznání formátu, kódové stránky, entity, bloky, rozvržení, binární DXF |
| `tests/geometry.test.ts` | oblouky, bulge, NURBS, šrafy, typy čar |
| `tests/layers.test.ts` | výchozí viditelnost, přepínání, izolace, filtr |
| `tests/search.test.ts` | diakritika, celá slova, přesná shoda, úryvky |
| `tests/recent.test.ts` | přidání, odebrání, validace, formát složky a času |
| `tests/export.test.ts` | rozměry stránek a rastru, PDF (struktura, komprese, výřezy), názvy souborů |
| `tests/dwg.test.ts` | chybové stavy DWG; skutečné `testdata/*.dwg` (soukromé výkresy, nejsou v gitu) se převedou, pokud existují |

Před vydáním navíc: `npm run check`, ruční ověření v prohlížeči (`npm run dev`), na Windows
(Uložit jako, tisk, dvojklik na .dwg při běžící aplikaci) a na telefonu (`adb install`, výběr
souboru, Otevřít v…, export, tisk, celá obrazovka).

---

## 9. Vydání nové verze – kontrolní seznam

1. Zvýšit verzi v `package.json`, `src-tauri/tauri.conf.json` (a `Cargo.toml`). Android `versionCode`
   se odvozuje z verze – musí stoupat.
2. `npm test`, `npm run check`.
3. `npm run tauri build` (MSI + EXE).
4. `npx tauri android build --apk --target aarch64` (podepsané APK; nutný `keystore.properties`).
5. `npm run build:site` → složka `site/` (úvodní stránka, `app/`, `download/` se `SHA256SUMS.txt`).
6. Nahrát obsah `site/` na cad.lpen.cz; ověřit stažení a webovou verzi.
7. Commit, tag `vX.Y.Z`, push na GitHub (`lpencz/cad-prohlizec`), případně GitHub Release s binárkami.

---

## 10. Úskalí, na která se narazilo

| Problém | Řešení |
|---|---|
| `new Function` v glue kódu LibreDWG blokuje CSP | plugin `embind-noeval`; worker má vlastní `worker.plugins` |
| Chvění geometrie u souřadnic S-JTSK | float64 ve workeru, float32 až relativně k počátku rozvržení |
| Bílé čáry neviditelné na světlém pozadí | ACI 7 / bílá true color = alfa 0 → shader dosadí barvu popředí |
| Pomalé přepínání hladin | dávky podle sady hladin, přepíná se jen `visible` |
| SAF `ACTION_GET_CONTENT` nedává trvalé oprávnění | vlastní plugin s `ACTION_OPEN_DOCUMENT` |
| Čtení velkých souborů přes most Tauri (base64) je pomalé | kopie do mezipaměti + binární `fs.readFile` |
| R8 v release APK odstranil třídy pluginu | keep pravidlo v `consumer-rules.pro` |
| Kotlin daemon selhává (projekt na D:, Gradle cache na C:) | `in-process`, `kotlin.incremental=false` |
| Ladicí APK nafouknuté na 274 MB | před sestavením smazat staré APK (inkrementální balení nechá mezeru) |
| Android WebView neumí `window.print()` | PDF → `PrintManager` |
| Dvojklik v panelu hladin omylem izoloval hladinu | izolace jen tlačítkem s terčem |
| Popisky tlačítek nejsou na dotyku vidět | `TouchTooltip` (dlouhý stisk) |
| Stavový řádek pod navigačním pruhem Androidu | `padding-bottom: env(safe-area-inset-bottom)` |
| Samsung „Auto Blocker“ zašedí ladění USB | vypnout v Nastavení → Zabezpečení |

---

## 11. Tajné a soukromé údaje

- **Podpisový klíč Androidu** (`*.jks`) a `src-tauri/gen/android/keystore.properties` nikdy do gitu
  (jsou v `.gitignore`). Bez klíče nelze vydat aktualizaci APK – zálohovat klíč i heslo.
- Soukromé výkresy patří jen do `testdata/*.dwg` (ignorováno); do `public/` a testů nikdy.
- Autor commitů: `Lpen.cz` s adresou `…@users.noreply.github.com` (skutečný e-mail není v historii).
- Windows instalátory nejsou podepsané certifikátem (SmartScreen zobrazí „neznámý vydavatel“);
  integritu ověří `SHA256SUMS.txt` na webu.
