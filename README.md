# CAD prohlížeč

Rychlý a jednoduchý open-source prohlížeč výkresů **DXF** a **DWG** pro **Windows** a **Android**
z jednoho sdíleného kódu. Výkresy pouze zobrazuje, needituje je.

Licence: **GPL-3.0-or-later** (viz [LICENSE](LICENSE) a [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md)).
Vydavatel: [Lpen.cz](https://lpen.cz).

**Stažení a webová verze:** [cad.lpen.cz](https://cad.lpen.cz) · **Zdrojový kód:**
[github.com/lpencz/cad-prohlizec](https://github.com/lpencz/cad-prohlizec)

## Stav vývoje

| Etapa | Obsah | Stav |
|---|---|---|
| a | DXF, zobrazení, zoom a posun, rozvržení | ✅ hotovo |
| b | Panel hladin | ✅ hotovo |
| c | Vyhledávání textu | ✅ hotovo |
| d | DWG přes LibreDWG (WASM) | ✅ hotovo |
| e | Nedávné soubory, otevírání (Android SAF, asociace) | ✅ hotovo (Android ověřen na zařízení) |
| f | Export PDF / PNG / JPG / GIF | ✅ hotovo |
| g | Tisk | ✅ hotovo |
| h | Celoobrazovkový režim, doladění | ✅ hotovo |

## Funkce (etapa a)

- Načítání DXF: ASCII i binární, verze R12–R2018+, kódové stránky starších výkresů
  (`$DWGCODEPAGE`, např. ANSI_1250) i UTF-8, escape sekvence `\U+XXXX`, kódy `%%c %%d %%p`.
- Entity: LINE, LWPOLYLINE/POLYLINE (bulge, šířky, polyface/mesh), CIRCLE, ARC, ELLIPSE, SPLINE
  (NURBS i fit body), TEXT, MTEXT (bez formátování, zalamování), ATTRIB/ATTDEF, INSERT (vnořené bloky,
  pole), DIMENSION (anonymní bloky), HATCH (plné i vzorové, ostrovy), SOLID/TRACE, 3DFACE (průmět),
  POINT (PDMODE), LEADER, MULTILEADER, VIEWPORT.
- Barvy ACI i true color, ByLayer/ByBlock, typy čar (vzory), tloušťky čar (přepínatelné).
- Tmavé/světlé pozadí – bílé (ACI 7) čáry se automaticky invertují.
- Model a rozvržení (paper space) s výřezy, včetně hladin zmrazených ve výřezu.
- Texty kreslené čárovým fontem (náhrada SHX) s plnou podporou češtiny.
- Parsování a stavba geometrie ve Web Workeru, geometrie dávkovaná po hladinách
  (desítky tisíc entit plynule).
- Zoom kolečkem ke kurzoru, posun levým/prostředním tlačítkem, dvojklik prostředním = zoom na vše,
  zoom oknem; na dotyku pinch, posun jedním prstem, dvojité klepnutí (přiblížit), dvojité klepnutí
  dvěma prsty (oddálit). Klávesy `+`, `−`, `F`, `F11`, `Ctrl+O`, `Esc`.
- Drag & drop souboru do okna se zvýrazněním, průběh načítání, srozumitelné chybové hlášky.
- Stavový řádek se souřadnicemi kurzoru, názvem souboru a rozvržením. Obrazovka „O aplikaci“.

## Funkce (etapa b – hladiny)

- Boční panel hladin (`Ctrl+L`): barva, název, počet objektů, ikona oka; na mobilu vysouvací panel.
- Výchozí viditelnost převzatá z výkresu (vypnuté a zmrazené hladiny jsou skryté).
- Hledání v názvech hladin bez ohledu na diakritiku a velikost písmen.
- „Zobrazit vše“ / „Skrýt vše“ (při hledání jen pro nalezené), tlačítko s terčem u řádku
  zobrazí jen danou hladinu (dvojklik to záměrně nedělá – rychlé přepínání by hladinu omylem izolovalo).
- Skrytí hladiny bloku skryje i jeho obsah (včetně vnořených bloků).
- Výkres bez hladin panel srozumitelně oznámí.

## Funkce (etapa c – vyhledávání textu)

- Hledání (`Ctrl+F`) v textech, odstavcích (MTEXT), atributech, kótách, odkazech a názvech bloků,
  včetně textů vnořených v blocích a textů v rozvrženích.
- Ve výchozím stavu ignoruje velikost písmen a diakritiku („cerpadlo“ najde „Čerpadlo“);
  volby „Aa“ (přesná shoda) a „Slovo“ (jen celá slova).
- Seznam výsledků seskupený podle rozvržení s úryvkem textu, typem, hladinou a blokem.
- Přechod mezi výsledky `Enter` / `Shift+Enter`, `F3` / `Shift+F3`, šipkami nebo klepnutím;
  pohled se přiblíží na nalezený text a v případě potřeby přepne rozvržení.
- Zvýraznění všech nálezů přímo ve výkresu, aktivní nález výrazněji; malé texty se značkou.
- Nález na skryté hladině je v seznamu označen; po jeho výběru se hladina zobrazí.
- Na mobilu se panel zobrazí jako horní list přes výkres.

## Funkce (etapa d – DWG)

- Otevírání DWG verzí R13 až 2018+ pomocí GNU LibreDWG (WebAssembly) ve Web Workeru.
- DWG se převede na DXF a zpracuje stejným parserem – hladiny, rozvržení, bloky, vyhledávání
  i vykreslování fungují pro DWG i DXF stejně. Knihovna (7,9 MB) se načte až při otevření prvního DWG.
- České texty (kódové stránky i Unicode u DWG 2007+) se převádějí bez ztráty.
- Srozumitelné hlášky: nepodporovaná verze DWG, poškozený soubor, nedostatek paměti.

## Funkce (etapa e – nedávné soubory a otevírání)

- Úvodní obrazovka ukazuje až 15 naposledy otevřených výkresů s náhledem, složkou, velikostí
  a časem otevření; tlačítko s hodinami v liště nabízí totéž jako rozbalovací nabídku.
- Položku lze odebrat (s možností vrátit zpět) nebo vymazat celý seznam. Pokud soubor mezitím
  zmizel nebo k němu chybí přístup, aplikace to srozumitelně oznámí a nabídne odebrání ze seznamu.
- **Windows:** instalátor registruje přípony `.dwg` a `.dxf` („Otevřít v…“, dvojklik).
  Aplikace běží v jediné instanci – další otevřený soubor se předá do už spuštěného okna.
- **Android:** výběr souboru přes systémový výběr dokumentů (SAF) s trvalým oprávněním,
  takže nedávné soubory jdou znovu otevřít i po restartu. Aplikace se nabízí v „Otevřít v…“
  a „Sdílet“ pro výkresy DWG/DXF. Po odebrání ze seznamu se oprávnění uvolní.

## Funkce (etapa f – export)

- Tlačítko Export v liště: **PDF** (vektorový), **PNG**, **JPG** a **GIF**.
- Rozsah: celý výkres / celý list rozvržení, nebo právě zobrazený pohled.
- PDF: papír A4–A0 s automatickou nebo zvolenou orientací (výkres se vycentruje s okrajem 10 mm),
  u rozvržení také „Podle rozvržení (1:1)“ – stránka má přesně velikost listu.
  Výřezy rozvržení jsou oříznuté jako na obrazovce, tloušťky čar mají skutečnou velikost v mm.
- Obrázky: delší strana 1920, 4000 nebo 8000 px (GIF nejvýše 4000 px), bílé nebo tmavé pozadí.
- Volby Barevně / Černobíle a Tloušťky čar; exportují se jen hladiny, které jsou zobrazené.
- Export běží mimo vlákno rozhraní (PDF, GIF) nebo po dlaždicích (obrázky) s ukazatelem průběhu;
  výkres s 65 000 objekty se do PDF uloží zhruba za sekundu.
- Uložení: Windows – dialog „Uložit jako“ (výchozí je složka výkresu), Android – systémový dialog
  pro uložení dokumentu, web – stažení souboru. Dialog si pamatuje poslední volby.

## Funkce (etapa g – tisk)

- Tlačítko Tisk v liště nebo `Ctrl+P`: celý výkres / list rozvržení, nebo aktuální pohled.
- Papír A4–A0 s orientací, u rozvržení „Podle rozvržení (1:1)“; barevně / černobíle, tloušťky čar.
- **Windows a web:** výkres se připraví jako obrázek v rozlišení 200 DPI (A1/A0 úměrně méně) přesně
  na velikost stránky a otevře se systémový dialog tisku (výběr tiskárny, kopie, náhled).
- **Android:** vytvoří se vektorové PDF a předá systémovému tisku (tiskárny, „Uložit jako PDF“)
  s předvoleným formátem papíru a orientací.

## Funkce (etapa h – celá obrazovka a doladění)

- Celá obrazovka (`F11`, na mobilu v nabídce „⋯“) skryje lištu, panely i stavový řádek; zůstanou jen
  plovoucí tlačítka „Zoom na vše“ a „Ukončit celou obrazovku“ (nebo `Esc`). Na Androidu se skryje
  i stavový a navigační pruh systému (přejetím od okraje se dočasně ukážou).
- Na úzkém displeji (do 720 px) zůstanou v liště jen hlavní tlačítka (Otevřít, Nedávné, Hladiny,
  Hledat, Zoom na vše); ostatní příkazy jsou v nabídce „⋯“ s popisky.
- Na dotykovém displeji podržení prstu na tlačítku zobrazí jeho popisek – tlačítko se přitom nespustí.
- Zoom oknem funguje i prstem (tažením vyberte oblast; druhý prst výběr zruší).
- Tlačítko pro odebrání nedávného souboru je na dotykovém displeji vždy viditelné.

## Rychlý start (vývoj)

Požadavky: Node.js 20+ (testováno s 26), pro desktop Rust (stable, MSVC) a WebView2.

```powershell
npm install
npm run dev          # webová verze na http://localhost:1420
npm run tauri dev    # desktopová aplikace (Windows)
npm test             # jednotkové testy
npm run gen:testdata # znovu vygeneruje testovací DXF do testdata/ a public/samples/
```

Sestavení instalátorů pro Windows (MSI, EXE, přenosná verze ZIP), balíčků pro Android (APK, AAB)
a webových stránek s možností stažení (`npm run build:site`) popisuje [BUILD.md](BUILD.md).

## Klávesové zkratky

| Zkratka | Akce |
|---|---|
| `Ctrl+O` | Otevřít výkres |
| `Ctrl+F`, `F3` / `Shift+F3` | Hledat text, další / předchozí nález |
| `Ctrl+L` | Panel hladin |
| `Ctrl+P` | Tisk |
| `+` / `−` / `F` | Přiblížit / oddálit / zoom na vše |
| `F11` | Celá obrazovka |
| `Esc` | Zavřít nabídku, dialog, hledání nebo celou obrazovku |

## Testovací výkresy

Složka [testdata/](testdata/) (stejné soubory jsou v aplikaci jako „Ukázkové výkresy“):

- `ukazka-cz-r2000.dxf` – AutoCAD 2000, kódová stránka 1250: české texty, vnořené bloky s atributy,
  kóta, šrafy, typy a tloušťky čar, vypnutá/zmrazená hladina, dvě rozvržení s výřezy.
- `ukazka-cz-r2018-utf8.dxf` – totéž ve formátu 2018 (UTF-8).
- `jednoduchy-r12.dxf` – R12 (POLYLINE/VERTEX, `\U+` escape).
- `velky-vykres.dxf` – ~65 000 entit pro test výkonu.

Testy DWG (`tests/dwg.test.ts`) načtou všechny soubory `*.dwg` ze složky `testdata/` (a `testdata/dwg/`).
Vlastní výkresy sem můžete nakopírovat – `testdata/*.dwg` je v `.gitignore`, takže se neveřejné výkresy
nedostanou do repozitáře. Bez nich se testy skutečných DWG přeskočí (chybové stavy se testují vždy).

## Dokumentace

- [Uživatelská příručka (PDF)](docs/manual/CAD-prohlizec-manual.pdf) – instalace a ovládání pro uživatele.
- [Vývojářská dokumentace](docs/VYVOJARSKA-DOKUMENTACE.md) – podrobný popis aplikace pro její znovuvytvoření
  a další vývoj (zadání, moduly, rozhraní, postup, úskalí).
- [Architektura](docs/ARCHITEKTURA.md) – stručný přehled vrstev a klíčových rozhodnutí.
- [Sestavení](BUILD.md) – instalátory Windows, APK pro Android, webové stránky.

## Známá omezení

- DWG se čte knihovnou GNU LibreDWG: podporovány jsou verze R13 až 2018+ (AC1012–AC1032).
  Starší DWG (R12 a dříve) aplikace odmítne se srozumitelnou hláškou – uložte je jako DXF.
  Kvalita čtení některých objektů závisí na LibreDWG (dynamické bloky se zobrazí ve výchozím stavu).
- Velké DWG (~10–15 MB, 150 tis. objektů) se načítají několik sekund; převod běží ve Web Workeru,
  rozhraní nezamrzá, ale průběh převodu nelze zobrazit po procentech.
- Formátování uvnitř MTEXT (barvy, fonty, výšky jednotlivých částí) se ignoruje.
- TrueType fonty se nahrazují čárovým fontem; vzhled textu se proto může lišit od originálu.
- 3D tělesa (3DSOLID, REGION, BODY), OLE objekty a WIPEOUT se nezobrazují; rastrové obrázky (IMAGE)
  jsou vyznačeny jen rámečkem. Tabulky (ACAD_TABLE) se zobrazují i prohledávají.
- Výřezy rozvržení jsou ořezané obdélníkem (nepravoúhlé ořezy zatím ne), 3D pohledy se kreslí
  jako půdorys.
- Webová verze si mezi nedávné ukládá jen výkresy otevřené z adresy (ukázky); soubory vybrané
  z disku prohlížeč z bezpečnostních důvodů znovu otevřít nedovolí.
- Android: soubor otevřený přes „Otevřít v…“ / „Sdílet“ z jiné aplikace obvykle nemá trvalé
  oprávnění – po restartu ho ze seznamu nedávných nemusí jít otevřít (aplikace pak nabídne odebrání).
- Texty se do PDF exportují jako čáry (stejný čárový font jako na obrazovce), proto v PDF nejdou
  vyhledávat ani kopírovat. PDF má vždy bílý papír; tenké čáry mají tloušťku 0,18 mm.
- Tisk na Windows je rastrový (200 DPI) – pro nejvyšší kvalitu velkých formátů exportujte PDF
  a vytiskněte ho z prohlížeče PDF. Tenké čáry mají při tisku tloušťku 1 px (≈ 0,13 mm).
- Android: mnoho správců souborů nezná typ DWG/DXF a posílá obecný binární typ, proto se aplikace
  v „Otevřít v…“ nabízí i u jiných neznámých souborů; takový soubor pak odmítne s hláškou.

## Přispívání

Viz [CONTRIBUTING.md](CONTRIBUTING.md). Texty rozhraní jsou v `src/i18n/cs.json` – překlad do dalšího
jazyka = nový JSON soubor.
