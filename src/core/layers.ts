// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 CAD prohlížeč contributors
//
// Pomocné funkce pro stav hladin (bez závislosti na UI).

import type { LayerInfo } from './scene/types';

/** Výchozí skryté hladiny podle výkresu: vypnuté a zmrazené. */
export function defaultHidden(layers: LayerInfo[]): Set<string> {
  return new Set(layers.filter((l) => l.off || l.frozen).map((l) => l.name));
}

/** Normalizace pro hledání: malá písmena, bez diakritiky. */
export function foldText(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** Filtr hladin podle názvu (bez ohledu na velikost písmen a diakritiku). */
export function filterLayers(layers: LayerInfo[], query: string): LayerInfo[] {
  const q = foldText(query.trim());
  if (!q) return layers;
  return layers.filter((l) => foldText(l.name).includes(q));
}

/** Má výkres smysluplné hladiny? (víc než jen prázdná hladina „0“) */
export function hasMeaningfulLayers(layers: LayerInfo[]): boolean {
  return layers.some((l) => l.name !== '0' || l.entityCount > 0) && !(layers.length === 1 && layers[0].entityCount === 0);
}

export function toggleLayer(hidden: Set<string>, name: string): Set<string> {
  const next = new Set(hidden);
  if (next.has(name)) next.delete(name);
  else next.add(name);
  return next;
}

/** Zobrazí/skryje všechny hladiny z daného seznamu (např. vyfiltrované). */
export function setLayersVisible(hidden: Set<string>, names: string[], visible: boolean): Set<string> {
  const next = new Set(hidden);
  for (const n of names) {
    if (visible) next.delete(n);
    else next.add(n);
  }
  return next;
}

/** Ponechá viditelnou jen jednu hladinu. */
export function isolateLayer(layers: LayerInfo[], name: string): Set<string> {
  return new Set(layers.filter((l) => l.name !== name).map((l) => l.name));
}
