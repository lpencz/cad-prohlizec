# Uživatelská příručka

- [CAD-prohlizec-manual.pdf](CAD-prohlizec-manual.pdf) – hotová příručka pro uživatele (A4, 19 stran).
- [manual.html](manual.html) – zdroj příručky; text upravujte zde (ikony z lišty jsou vložené jako SVG).
- [img/](img/) – snímky obrazovky (ukázkový výkres `ukazka-cz-r2000.dxf`, světlý motiv, desktop 1280×800
  a telefon 390×844, dvojnásobné rozlišení).

## Vytvoření PDF

PDF vytiskne Microsoft Edge (nebo Chrome) bez záhlaví a zápatí prohlížeče; čísla stránek doplní CSS `@page`:

```powershell
& 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe' --headless=new --disable-gpu --no-pdf-header-footer "--print-to-pdf=$PWD\docs\manual\CAD-prohlizec-manual.pdf" "file:///$($PWD -replace '\\','/')/docs/manual/manual.html"
```

Při nové verzi aplikace upravte na titulní straně verzi a datum a případně obnovte snímky obrazovky
(spusťte `npm run dev`, otevřete ukázkový výkres a nasnímejte stejné pohledy). Do snímků nepatří
neveřejné výkresy – používejte jen ukázkové výkresy z `public/samples/`.
