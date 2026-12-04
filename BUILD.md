# Sestavení CAD prohlížeče

Návod k sestavení instalátorů pro **Windows** (MSI, EXE) a balíčků pro **Android** (APK, AAB).
Všechny příkazy jsou pro PowerShell a spouštějí se v kořenové složce projektu.

## Společné požadavky

| Nástroj | Verze | Poznámka |
|---|---|---|
| Node.js | 20+ (testováno 26) | `npm install` stáhne závislosti frontendu |
| Rust | stable | [rustup](https://rustup.rs), na Windows toolchain **MSVC** |
| Visual Studio Build Tools | 2022 | úloha „Vývoj desktopových aplikací v C++“ (linker MSVC, Windows SDK) |

```powershell
npm install
npm test          # jednotkové testy
npm run check     # kontrola typů (svelte-check)
```

> Po instalaci nástrojů otevřete nové okno terminálu (nebo obnovte `PATH`), jinak se `cargo` a další
> nástroje nenajdou.

## Windows – MSI a EXE

Další požadavky: **WebView2** (ve Windows 10/11 je předinstalovaný; instalátor ho případně doinstaluje).

```powershell
npm run tauri build
```

Výsledek:

- `src-tauri/target/release/bundle/msi/CAD prohlížeč_0.1.0_x64_cs-CZ.msi` – instalátor MSI (WiX)
- `src-tauri/target/release/bundle/nsis/CAD prohlížeč_0.1.0_x64-setup.exe` – instalátor EXE (NSIS)
- `src-tauri/target/release/cad-prohlizec.exe` – samotný program (bez instalace)

Nástroje WiX a NSIS si Tauri při prvním sestavení stáhne samo. Oba instalátory registrují přípony
`.dwg` a `.dxf` („Otevřít v…“). Verze se mění v `src-tauri/tauri.conf.json` a `package.json`.

Vývojová verze s automatickým obnovováním: `npm run tauri dev`.

### Podepsání (volitelné)

Nepodepsané instalátory Windows SmartScreen označí jako „neznámý vydavatel“. Pro distribuci nastavte
certifikát pro podepisování kódu v `bundle.windows.certificateThumbprint` (viz
[dokumentace Tauri](https://v2.tauri.app/distribute/sign/windows/)).

## Android – APK a AAB

### Požadavky

1. **JDK 17** (např. Microsoft Build of OpenJDK).
2. **Android SDK** – stačí nástroje příkazové řádky (Android Studio není nutné). Nainstalujte:
   `platform-tools`, `platforms;android-36`, `build-tools;36.0.0` a **NDK 29**
   (`ndk;29.0.14206865`). Novější platformu, kterou projekt vyžaduje, si Gradle stáhne sám.
   Licenční podmínky SDK odsouhlasuje uživatel při instalaci.
3. Proměnné prostředí (cesty upravte podle sebe):

   ```powershell
   $env:JAVA_HOME = 'C:\Program Files\Microsoft\jdk-17.0.21.103-hotspot'
   $env:ANDROID_HOME = 'D:\Android\Sdk'
   $env:NDK_HOME = 'D:\Android\Sdk\ndk\29.0.14206865'
   ```

4. Cíle Rustu pro Android:

   ```powershell
   rustup target add aarch64-linux-android armv7-linux-androidabi i686-linux-android x86_64-linux-android
   ```

### Projekt Android

Složka `src-tauri/gen/android` je součástí repozitáře, protože obsahuje vlastní úpravy:

- `app/src/main/AndroidManifest.xml` – filtry intentů pro „Otevřít v…“ a „Sdílet“ (typy DWG/DXF,
  schémata `content:` a `file:`).
- `gradle.properties` – `kotlin.compiler.execution.strategy=in-process` a `kotlin.incremental=false`;
  bez nich kompilace Kotlinu selhává („Daemon compilation failed“), pokud jsou projekt a mezipaměť
  Gradle na různých discích.

Pokud složku smažete a vytvoříte znovu (`npx tauri android init`), úpravy je nutné vrátit.
Nativní část pro Android (výběr souborů přes SAF, uložení exportu, tisk, celá obrazovka) je v pluginu
`src-tauri/plugins/tauri-plugin-cadhost` (Kotlin).

### Ladicí APK

```powershell
npx tauri android build --debug --apk --target aarch64
```

Výsledek: `src-tauri/gen/android/app/build/outputs/apk/universal/debug/app-universal-debug.apk`.
`--target aarch64` stačí pro současné telefony; bez něj vznikne balíček pro všechny čtyři architektury.

Instalace do telefonu s povoleným laděním USB: `adb install -r <cesta k APK>`. Jinak APK zkopírujte
do telefonu a nainstalujte ze správce souborů (je třeba povolit instalaci z neznámých zdrojů).

Vývoj s automatickým obnovováním na připojeném telefonu: `npx tauri android dev`.

### Vydání – podepsané APK a AAB

1. Úložiště klíčů se vytváří jednou (heslo se zadává interaktivně). Soubor `.jks` patří mimo projekt
   a nikdy do repozitáře:

   ```powershell
   keytool -genkeypair -v -keystore C:\Users\<uživatel>\cadprohlizec-release.jks -storetype PKCS12 -alias cadprohlizec -keyalg RSA -keysize 4096 -validity 10000 -dname "CN=Lpen.cz, O=Lpen.cz, C=CZ"
   ```

   **Soubor `.jks` a heslo bezpečně zálohujte** (správce hesel, druhý disk). Bez nich nelze vydat
   aktualizaci – Android přijme novou verzi jen se stejným podpisem.

2. `src-tauri/gen/android/keystore.properties` (v `.gitignore`, nikomu neposílat):

   ```properties
   storeFile=C:/Users/<uživatel>/cadprohlizec-release.jks
   keyAlias=cadprohlizec
   storePassword=<heslo>
   keyPassword=<heslo>
   ```

   `app/build.gradle.kts` soubor načte do `signingConfigs` a použije pro `release`. Když soubor chybí,
   release se sestaví nepodepsané (ladicí sestavení podpis nepotřebuje).

3. Sestavení:

   ```powershell
   npx tauri android build --apk --target aarch64     # podepsané APK (64bit ARM – současné telefony)
   npx tauri android build --aab                      # AAB pro Google Play (všechny architektury)
   ```

   Výstupy: `app/build/outputs/apk/universal/release/` a `app/build/outputs/bundle/universalRelease/`.
   Podpis ověří `apksigner verify --print-certs <apk>` (Android SDK, `build-tools`).

Identifikátor aplikace je `cz.lpen.cadprohlizec` (`src-tauri/tauri.conf.json`, v projektu Android
`namespace` a `applicationId` v `app/build.gradle.kts` a balíček `MainActivity.kt`). Po prvním vydání
APK se už nesmí měnit – Android by novou verzi považoval za jinou aplikaci.

## Webové stránky (cad.lpen.cz)

Úvodní stránka se stažením všech verzí a webová verze aplikace:

```powershell
npm run tauri build                                   # instalátory Windows
npx tauri android build --apk                         # APK (podepsané release; jinak se použije ladicí)
npm run build:site                                    # vše poskládá do složky site/
```

Výsledná složka `site/`:

| Cesta | Obsah |
|---|---|
| `index.html` | úvodní stránka (šablona `web/index.html`, verzi, datum a velikosti doplní skript) |
| `app/` | webová verze aplikace (sestavená s `base: /app/`) |
| `download/` | `cad-prohlizec-<verze>-windows-x64-setup.exe`, `…-windows-x64.msi`, `…-windows-x64-portable.zip`, `…-android.apk`, `SHA256SUMS.txt` |

Obsah složky `site/` nahrajte do kořene webu (FTP, SFTP…). Server musí posílat soubory `.wasm`
s typem `application/wasm` (běžné servery to dělají; u Apache případně do `.htaccess`
`AddType application/wasm .wasm`). Lokální náhled: `npx vite preview --outDir site --base / --port 4173`.

Samotnou webovou aplikaci do kořene webu sestaví `npm run build` (výstup `dist/`). Webová verze nemá
asociace souborů a nepamatuje si soubory z disku (viz „Známá omezení“ v README).

## Přenosná verze pro Windows

`npm run build:site` vytvoří i ZIP s `cad-prohlizec.exe` (z `src-tauri/target/release/`), licencí
a krátkým návodem. Program běží bez instalace, potřebuje jen WebView2 (součást Windows 10/11);
neregistruje přípony .dwg/.dxf a nastavení ukládá do `%LOCALAPPDATA%\<identifikátor aplikace>`.

## Časté potíže

| Potíž | Řešení |
|---|---|
| `cargo` / `rustc` nenalezen | Otevřete nový terminál po instalaci Rustu. |
| `Blocking waiting for file lock` | Neběží současně dvě sestavení (Windows a Android sdílí složku `target`). |
| `NDK_HOME` není nastaveno | Nastavte proměnnou (viz výše), případně i trvale v uživatelských proměnných. |
| Kotlin „Daemon compilation failed: null“ | Zkontrolujte úpravu `gradle.properties` (viz výše). |
| `adb devices` telefon nevidí | Povolte ladění USB, potvrďte otisk počítače v telefonu; u Samsungu vypněte „Auto Blocker“. |
