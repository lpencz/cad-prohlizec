# Pokyny pro přispěvatele

Díky za zájem o CAD prohlížeč!

## Licence

Příspěvky přijímáme pod licencí **GPL-3.0-or-later**. Každý nový zdrojový soubor začíná hlavičkou:

```ts
// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 CAD prohlížeč contributors
```

(v `.svelte` a `.html` jako HTML komentář). Nové závislosti musí mít licenci kompatibilní s GPL-3.0
(MIT, BSD, ISC, Apache-2.0, LGPL, GPL-2.0-or-later, GPL-3.0…) a musí být doplněny do
`THIRD_PARTY_LICENSES.md` a `src/ui/licenses.ts`.

## Vývoj

```powershell
npm install
npm run dev     # web
npm run tauri dev
npm test
npm run check   # kontrola typů
```

- Logika načítání a geometrie (`src/core`) nesmí záviset na DOM – běží ve Web Workeru i v testech (Node).
- Všechny texty UI patří do `src/i18n/cs.json`, v kódu používejte `t('klic')`.
- Ke každé opravě parseru přidejte test (`tests/`) a ideálně i testovací výkres (`tools/gen-testdata.ts`).
- Ovládání musí fungovat myší i dotykem; ikony v liště mají na dotykových zařízeních min. 46 px.

## Hlášení chyb

Přiložte, pokud můžete, problematický výkres (nebo jeho zjednodušenou verzi) a popis, co se zobrazilo
špatně. Výkresy s citlivým obsahem nesdílejte veřejně.
