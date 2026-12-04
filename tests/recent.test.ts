// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 CAD prohlížeč contributors

import { describe, expect, it } from 'vitest';
import { classifyReadError } from '../src/core/errors';
import {
  type RecentEntry,
  addRecent,
  displayFolder,
  recentKey,
  recentSource,
  removeRecent,
  sanitizeRecent,
  shortenPath,
  updateRecent,
  whenOpened,
} from '../src/core/recent';

const e = (path: string, openedAt = 1, name = path.split(/[\\/]/).pop()!) => ({
  name,
  path,
  source: recentSource(path),
  size: 100,
  openedAt,
});

describe('nedávné soubory', () => {
  it('rozpozná zdroj podle cesty', () => {
    expect(recentSource('D:\\Výkresy\\a.dwg')).toBe('path');
    expect(recentSource('\\\\server\\sdílené\\a.dxf')).toBe('path');
    expect(recentSource('content://com.android.providers/document/123')).toBe('uri');
    expect(recentSource('/samples/ukazka.dxf')).toBe('url');
    expect(recentSource('https://example.org/a.dxf')).toBe('url');
  });

  it('nové otevření přesune položku nahoru bez duplicit (Windows cesty bez ohledu na velikost)', () => {
    let list: RecentEntry[] = [];
    list = addRecent(list, e('D:\\A\\a.dwg', 1));
    list = addRecent(list, e('D:\\A\\b.dxf', 2));
    list = addRecent(list, e('d:/a/A.DWG', 3, 'A.DWG'));
    expect(list.map((x) => x.name)).toEqual(['A.DWG', 'b.dxf']);
    expect(recentKey('D:\\A\\a.dwg')).toBe(recentKey('d:/a/A.DWG'));
  });

  it('zachová miniaturu a omezí délku seznamu', () => {
    let list = addRecent([], { ...e('C:\\x.dxf'), thumb: 'data:image/jpeg;base64,AA' });
    list = addRecent(list, e('C:\\x.dxf', 5));
    expect(list[0].thumb).toBe('data:image/jpeg;base64,AA');
    for (let i = 0; i < 30; i++) list = addRecent(list, e(`C:\\v${i}.dxf`, i), 10);
    expect(list.length).toBe(10);
    expect(list[0].name).toBe('v29.dxf');
  });

  it('úprava a odebrání', () => {
    let list = addRecent(addRecent([], e('C:\\a.dxf')), e('C:\\b.dxf'));
    list = updateRecent(list, 'c:/A.dxf', { format: 'DXF' });
    expect(list.find((x) => x.name === 'a.dxf')!.format).toBe('DXF');
    list = removeRecent(list, 'C:\\B.DXF');
    expect(list.map((x) => x.name)).toEqual(['a.dxf']);
  });

  it('poškozená data z úložiště se bezpečně zahodí', () => {
    expect(sanitizeRecent(null)).toEqual([]);
    expect(sanitizeRecent('x')).toEqual([]);
    const r = sanitizeRecent([
      { name: 'a.dxf', path: 'C:\\a.dxf', size: 5, openedAt: 1, thumb: 'javascript:alert(1)' },
      { name: 'dup', path: 'c:/A.dxf' },
      { path: 42 },
      null,
      { name: 'b.dwg', path: 'content://x/1', format: 'XXX' },
    ]);
    expect(r.map((x) => x.name)).toEqual(['a.dxf', 'b.dwg']);
    expect(r[0].thumb).toBeUndefined();
    expect(r[1].source).toBe('uri');
    expect(r[1].format).toBeUndefined();
  });

  it('zobrazení složky a zkrácení cesty', () => {
    expect(displayFolder({ ...e('D:\\Projekty\\Čerpací stanice\\VO.dwg'), key: '' })).toBe('D:\\Projekty\\Čerpací stanice');
    expect(displayFolder({ ...e('content://x/1'), key: '' })).toBe('');
    const long = 'D:\\Projekty\\2026\\12345 Čerpací stanice Jih\\Elektro\\Výkresy\\Revize\\rev04';
    const s = shortenPath(long, 40);
    expect(s.length).toBeLessThanOrEqual(42);
    expect(s.startsWith('D:\\…\\')).toBe(true);
    expect(s.endsWith('rev04')).toBe(true);
    expect(shortenPath('C:\\krátká', 40)).toBe('C:\\krátká');
  });

  it('rozliší chyby čtení souboru', () => {
    expect(classifyReadError(new Error('failed to open file at path: D:\\x.dwg with error: Systém nemůže nalézt uvedený soubor. (os error 2)'))).toBe('fileMissing');
    expect(classifyReadError('java.io.FileNotFoundException: content://x')).toBe('fileMissing');
    expect(classifyReadError(new Error('Přístup byl odepřen. (os error 5)'))).toBe('accessDenied');
    expect(classifyReadError('java.lang.SecurityException: Permission Denial: opening provider')).toBe('accessDenied');
    expect(classifyReadError(new Error('HTTP 404'))).toBe('fileMissing');
    expect(classifyReadError(new Error('něco jiného'))).toBe('readFailed');
  });

  it('relativní čas otevření', () => {
    const now = new Date(2026, 11, 4, 14, 30).getTime();
    expect(whenOpened(now - 10_000, now).kind).toBe('now');
    expect(whenOpened(new Date(2026, 11, 4, 9, 5).getTime(), now)).toEqual({ kind: 'today', value: '9:05' });
    expect(whenOpened(new Date(2026, 11, 3, 22, 0).getTime(), now).kind).toBe('yesterday');
    expect(whenOpened(new Date(2026, 10, 20).getTime(), now)).toEqual({ kind: 'date', value: '20. 11. 2026' });
  });
});
