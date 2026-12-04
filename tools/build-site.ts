// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 CAD prohlížeč contributors
//
// Sestaví webové stránky do složky site/ (nahrát na hosting, např. cad.lpen.cz):
//   site/index.html        úvodní stránka (šablona web/index.html)
//   site/app/              webová verze aplikace (Vite, base /app/)
//   site/download/         instalátory Windows, přenosná verze ZIP, APK, uživatelská příručka PDF, SHA256SUMS.txt
//
// Instalátory musí být sestavené předem (npm run tauri build, npx tauri android build).
// Chybějící soubor se na stránce zobrazí jako nedostupný.
//
// Použití: npm run build:site

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { build } from 'vite';

const root = resolve(import.meta.dirname, '..');
const site = join(root, 'site');
const dl = join(site, 'download');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { version: string };
const v = pkg.version;
/** Adresa repozitáře – stejná jako v src/ui/licenses.ts. */
const SOURCE_URL = /SOURCE_URL = '([^']+)'/.exec(readFileSync(join(root, 'src/ui/licenses.ts'), 'utf8'))?.[1] ?? '#';

const bundle = join(root, 'src-tauri/target/release/bundle');
const apkDir = join(root, 'src-tauri/gen/android/app/build/outputs/apk/universal');

function firstMatch(dir: string, re: RegExp): string | null {
  if (!existsSync(dir)) return null;
  const f = readdirSync(dir).find((n) => re.test(n));
  return f ? join(dir, f) : null;
}

function fmtSize(bytes: number): string {
  const mb = bytes / 1024 / 1024;
  return `${mb.toLocaleString('cs-CZ', { maximumFractionDigits: mb < 10 ? 1 : 0 })} MB`;
}

console.log('1/3 Webová verze aplikace → site/app');
rmSync(site, { recursive: true, force: true });
await build({ root, base: '/app/', build: { outDir: join(site, 'app'), emptyOutDir: true }, logLevel: 'warn' });

console.log('2/3 Soubory ke stažení → site/download');
mkdirSync(dl, { recursive: true });

// Přenosná verze: exe + licence + krátký návod
const exe = join(root, 'src-tauri/target/release/cad-prohlizec.exe');
let zip: string | null = null;
if (existsSync(exe)) {
  const tmp = join(root, 'src-tauri/target/portable');
  rmSync(tmp, { recursive: true, force: true });
  mkdirSync(tmp, { recursive: true });
  copyFileSync(exe, join(tmp, 'cad-prohlizec.exe'));
  copyFileSync(join(root, 'LICENSE'), join(tmp, 'LICENSE.txt'));
  writeFileSync(
    join(tmp, 'CTIMNE.txt'),
    [
      `CAD prohlížeč ${v} – přenosná verze pro Windows 10/11 (64 bit)`,
      '',
      'Spusťte cad-prohlizec.exe, instalace není potřeba.',
      'Výkres otevřete tlačítkem Otevřít nebo přetažením souboru do okna.',
      'Potřebuje WebView2 (ve Windows 10 a 11 je předinstalovaný).',
      'Nastavení a seznam nedávných souborů se ukládají do %LOCALAPPDATA%.',
      '',
      'Licence GPL-3.0-or-later, viz LICENSE.txt. https://cad.lpen.cz',
      '',
    ].join('\r\n'),
    'utf8',
  );
  zip = join(dl, `cad-prohlizec-${v}-windows-x64-portable.zip`);
  // tar ve Windows 10/11 (bsdtar) umí ZIP
  execFileSync('tar', ['-a', '-c', '-f', zip, '-C', tmp, '.'], { stdio: 'inherit' });
}

const release = firstMatch(join(apkDir, 'release'), /\.apk$/);
const apkSrc = release ?? firstMatch(join(apkDir, 'debug'), /\.apk$/);
if (apkSrc && !release) console.warn('   Pozor: není sestavené podepsané release APK, použije se ladicí (velké) APK.');

const files: Record<string, { src: string | null; name: string }> = {
  EXE: { src: firstMatch(join(bundle, 'nsis'), new RegExp(`_${v}_x64-setup\\.exe$`)), name: `cad-prohlizec-${v}-windows-x64-setup.exe` },
  MSI: { src: firstMatch(join(bundle, 'msi'), new RegExp(`_${v}_x64_.*\\.msi$`)), name: `cad-prohlizec-${v}-windows-x64.msi` },
  ZIP: { src: zip, name: `cad-prohlizec-${v}-windows-x64-portable.zip` },
  APK: { src: apkSrc, name: `cad-prohlizec-${v}-android.apk` },
  PDF: { src: firstMatch(join(root, 'docs/manual'), /^CAD-prohlizec-manual\.pdf$/), name: `cad-prohlizec-${v}-prirucka.pdf` },
};

const sums: string[] = [];
const vars: Record<string, string> = {
  VERSION: v,
  DATE: new Date().toLocaleDateString('cs-CZ', { day: 'numeric', month: 'long', year: 'numeric' }),
  SOURCE_URL,
};
for (const [key, f] of Object.entries(files)) {
  if (!f.src) {
    console.warn(`   Chybí ${key} – na stránce bude označen jako nedostupný.`);
    Object.assign(vars, { [`HREF_${key}`]: '#stazeni', [`SIZE_${key}`]: 'připravuje se', [`CLASS_${key}`]: 'missing' });
    continue;
  }
  const target = join(dl, f.name);
  if (f.src !== target) copyFileSync(f.src, target);
  const data = readFileSync(target);
  sums.push(`${createHash('sha256').update(data).digest('hex')}  ${f.name}`);
  Object.assign(vars, {
    [`HREF_${key}`]: `download/${f.name}`,
    [`SIZE_${key}`]: fmtSize(statSync(target).size),
    [`CLASS_${key}`]: '',
  });
  console.log(`   ${f.name} (${fmtSize(data.length)})`);
}
writeFileSync(join(dl, 'SHA256SUMS.txt'), sums.join('\n') + '\n', 'utf8');

console.log('3/3 Úvodní stránka → site/index.html');
const html = readFileSync(join(root, 'web/index.html'), 'utf8').replace(/\{\{(\w+)\}\}/g, (m, k: string) => vars[k] ?? m);
const left = html.match(/\{\{\w+\}\}/g);
if (left) throw new Error(`Nevyplněné značky v šabloně: ${left.join(', ')}`);
writeFileSync(join(site, 'index.html'), html, 'utf8');
copyFileSync(join(root, 'web/screenshot-mobil.png'), join(site, 'screenshot-mobil.png'));
copyFileSync(join(root, 'public/icon.svg'), join(site, 'icon.svg'));

console.log(`Hotovo: ${site}`);
