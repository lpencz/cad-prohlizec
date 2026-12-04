# Architektura

```
soubor ─▶ [Web Worker] loader ─▶ (DWG: LibreDWG WASM ─▶ DXF) ─▶ DXF parser ─▶ Drawing (společný model)
                                     └▶ SceneBuilder ─▶ dávky geometrie + index textů
       ─▶ [UI vlákno] Viewer (three.js) · panely (Svelte) · export · tisk
```

## Vrstvy

| Složka | Obsah |
|---|---|
| `src/core/model` | Společný datový model (`Drawing`, entity, hladiny, bloky, rozvržení), paleta ACI |
| `src/core/dxf` | Tokenizér (ASCII/binární DXF, kódové stránky) a parser do modelu |
| `src/core/dwg` | Převod DWG → DXF přes LibreDWG (kontrola verze, chybové kódy) |
| `src/core/export` | Export: volby a rozměry (`options.ts`), vlastní zápis PDF (`pdf.ts`), GIF (`gif.ts`) |
| `src/core/search.ts` | Vyhledávání v indexu textů (bez diakritiky, celá slova, řazení) |
| `src/core/geometry` | Afinní transformace, OCS, teselace křivek, typy čar, šrafy |
| `src/core/text` | MTEXT bez formátování, čárový font LFF |
| `src/core/scene` | Stavba scény: rozbalení bloků, styly (ByLayer/ByBlock), dávky, index textů |
| `src/worker` | Web Worker a protokol zpráv |
| `src/render` | three.js Viewer (render on demand, výřezy se scissorem), ovládání myší a dotykem |
| `src/platform` | Rozhraní pro nativní funkce – implementace Tauri a web |
| `src/ui` | Svelte komponenty |
| `src/i18n` | Texty rozhraní (i18next) |
| `src-tauri` | Rust obal Tauri 2, konfigurace, oprávnění |
| `src-tauri/plugins/tauri-plugin-cadhost` | Vlastní plugin pro Android (Kotlin): SAF, trvalá oprávnění, intenty „Otevřít v…“, uložení exportu, tisk, celá obrazovka (immersive) |
| `tools` | Generátor testovacích DXF, Vite plugin `embind-noeval` |

## Klíčová rozhodnutí

- **Dávkování podle sady hladin.** Každá entita patří do dávky podle klíče „hladiny všech nadřazených
  vložení + vlastní hladina“. Dávka je viditelná, jen když jsou viditelné všechny její hladiny – to
  odpovídá chování zmrazení hladin v AutoCADu a přepnutí hladiny je jen změna `visible` (bez přepočtu).
- **Přesnost.** Souřadnice se ve workeru počítají ve float64 a do float32 se převádí až relativně
  k počátku rozvržení (střed rozsahu) – výkresy v S-JTSK (souřadnice ~10⁶) se nechvějí.
- **Barva popředí.** ACI 7 a bílá true color mají v bufferu alfu 0; shader je nahradí barvou popředí
  podle pozadí (bílá/černá).
- **Silné čáry** se kreslí instancovanými obdélníky v pixelech (tloušťka v mm × DPI), tenké jako
  `GL_LINES`.
- **Texty** jsou vektorové čárové glyfy (font LibreCAD `unicode.lff`, ~2800 znaků) – kreslí se ve
  stejných dávkách jako čáry. Index textů obsahuje prostý text, hladiny, rozvržení, řetězec bloků
  a čtyřúhelník v souřadnicích výkresu (pro vyhledávání a zoom na výsledek).
- **DWG přes DXF.** LibreDWG (WASM) převede DWG na DXF v paměti workeru a dál pracuje jediný parser.
  Jedna cesta kódu = DWG i DXF se chovají stejně a opravy parseru pomáhají oběma formátům. WASM se
  načítá líně (dynamický import) až při prvním DWG. Embind glue generuje funkce přes `new Function`,
  což zakazuje CSP aplikace (bez `unsafe-eval`); plugin `tools/vite-plugin-embind-noeval.ts` je při
  sestavení nahradí ekvivalentním uzávěrem. CSP v `tauri.conf.json` povoluje jen `wasm-unsafe-eval`.
  Pozor: worker má ve Vite vlastní seznam pluginů (`worker.plugins`).
- **Nedávné soubory.** Seznam je v `localStorage` (`src/recentStore.ts`, logika v `src/core/recent.ts`)
  s náhledem JPEG z `Viewer.snapshot()`. Položka nese zdroj: cesta (Windows), `content://` URI
  (Android) nebo URL (web). Chyby čtení se třídí na „soubor chybí“ / „bez přístupu“ (`classifyReadError`).
- **Otevírání zvenku.** Windows: `tauri-plugin-single-instance` předá argumenty druhé instance běžícímu
  oknu, Rust je zařadí do fronty a pošle událost `files-opened`; frontend si frontu vyzvedne přes
  `startup_files`. Android: plugin `cadhost` sbírá intenty VIEW/SEND (fronta + událost `opened`).
- **Android a SAF.** Dialog pluginu Tauri používá `ACTION_GET_CONTENT`, který trvalé oprávnění nedává;
  proto vlastní plugin s `ACTION_OPEN_DOCUMENT` a `takePersistableUriPermission`. Obsah URI se zkopíruje
  do mezipaměti a čte binárně přes plugin `fs` (rychlé i pro desítky MB, bez base64 přes most).
- **Export.** Vychází z hotové scény (dávky), takže výsledek odpovídá obrazovce včetně skrytých hladin.
  PDF zapisuje `src/core/export/pdf.ts` bez knihovny: navazující úsečky stejné barvy spojí do lomených
  čar, nepotřebné úsečky mimo rozsah vynechá, výřezy rozvržení vykreslí transformací modelu
  (`viewportTransform`) s ořezem a obsah stránky průběžně komprimuje (`CompressionStream('deflate')`).
  Běží v samostatném workeru (`src/worker/export.worker.ts`), který se po exportu ukončí. Rastr kreslí
  `Viewer.renderImage()` po dlaždicích 2048 px samostatným WebGL rendererem (obrazovka se nemění),
  dlaždice se skládají do 2D canvasu. Ukládání zajišťuje `platform.saveFile` – na Androidu přes plugin
  `cadhost` (dočasný soubor v mezipaměti → `ACTION_CREATE_DOCUMENT`).
- **Tisk** (`src/printRunner.ts`) používá stejný rozsah a umístění na stránku jako PDF. WebView2 i prohlížeč
  tisknou stránku, proto se výkres vykreslí jako obrázek (`printImageLayout`, 200 DPI), vloží do skrytého
  prvku `#print-root` a styl `@page` nastaví přesnou velikost papíru; při tisku je skrytý zbytek aplikace.
  Android WebView `window.print()` nepodporuje – tam vznikne vektorové PDF a plugin `cadhost` ho předá
  `PrintManager` (`PrintDocumentAdapter` jen kopíruje hotové PDF).
- **Rozhraní na mobilu.** Lišta se pod 720 px zúží na hlavní tlačítka a zbytek přesune do nabídky „⋯“
  (`MoreMenu.svelte`). `TouchTooltip.svelte` globálně zachytává dlouhý stisk prstu na tlačítku s `title`,
  ukáže popisek a spolkne následující klik. Celá obrazovka na Androidu skrývá systémové pruhy
  (`WindowInsetsControllerCompat`, příkaz `cadhost|set_immersive`), na Windows je to celoobrazovkové okno,
  na webu Fullscreen API.
- **Rozvržení.** Paper space se kreslí samostatně; model se do výřezů vykresluje znovu s jinou
  kamerou a ořezem (scissor) – geometrie modelu se neduplikuje.
