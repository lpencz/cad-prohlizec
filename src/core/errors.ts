// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 CAD prohlížeč contributors

/** Kódy chyb načítání – UI je převádí na srozumitelné hlášky (i18n klíče errors.<code>). */
export type LoadErrorCode =
  | 'unknownFormat'
  | 'emptyFile'
  | 'corrupted'
  | 'unsupportedDwgVersion'
  | 'dwgNotAvailable'
  | 'tooLarge'
  | 'readFailed'
  | 'fileMissing'
  | 'accessDenied'
  | 'internal';

/**
 * Rozliší chybu čtení souboru podle hlášky platformy (Tauri fs na Windows/Androidu,
 * fetch na webu): chybějící soubor, odepřený přístup, nebo obecná chyba.
 */
export function classifyReadError(err: unknown): 'fileMissing' | 'accessDenied' | 'readFailed' {
  const msg = String((err as Error)?.message ?? err);
  if (/os error [23]\b|not found|no such file|cannot find|FileNotFound|ENOENT|HTTP 404/i.test(msg)) return 'fileMissing';
  if (/os error 5\b|denied|permission|SecurityException|not allowed|forbidden|HTTP 403/i.test(msg)) return 'accessDenied';
  return 'readFailed';
}

export class LoadError extends Error {
  constructor(
    public code: LoadErrorCode,
    public detail?: string,
  ) {
    super(detail ? `${code}: ${detail}` : code);
    this.name = 'LoadError';
  }
}
