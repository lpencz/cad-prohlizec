<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright (C) 2026 CAD prohlížeč contributors -->
<script lang="ts">
  import { Minimize2, Scan } from '@lucide/svelte';
  import { onDestroy, onMount, tick } from 'svelte';
  import { LoadError, classifyReadError } from '../core/errors';
  import { type RecentEntry, addRecent, recentKey, recentSource, removeRecent, updateRecent } from '../core/recent';
  import { loadRecent, saveRecent } from '../recentStore';
  import { defaultHidden, isolateLayer, setLayersVisible, toggleLayer } from '../core/layers';
  import type { SceneData } from '../core/scene/types';
  import { type SearchHit, type SearchResult, isHitHidden, quadBounds, searchTexts } from '../core/search';
  import { t } from '../i18n';
  import { type OpenedFile, platform } from '../platform';
  import { ViewControls } from '../render/controls';
  import { Viewer } from '../render/Viewer';
  import { loadSettings, saveSettings } from '../settings';
  import { loadInWorker } from '../worker/client';
  import type { LoadStage } from '../worker/protocol';
  import type { ExportOptions } from '../core/export/options';
  import { ExportError, type ExportStage, exportDrawing } from '../exportRunner';
  import { printDrawing } from '../printRunner';
  import AboutDialog from './AboutDialog.svelte';
  import ErrorDialog from './ErrorDialog.svelte';
  import ExportDialog from './ExportDialog.svelte';
  import { DARK_THEME, LIGHT_THEME } from './themes';
  import LayersPanel from './LayersPanel.svelte';
  import LayoutTabs from './LayoutTabs.svelte';
  import Overlays from './Overlays.svelte';
  import TouchTooltip from './TouchTooltip.svelte';
  import RecentMenu from './RecentMenu.svelte';
  import SearchHighlights from './SearchHighlights.svelte';
  import SearchPanel from './SearchPanel.svelte';
  import StartScreen from './StartScreen.svelte';
  import StatusBar from './StatusBar.svelte';
  import Toolbar from './Toolbar.svelte';

  let viewerEl: HTMLDivElement;
  let viewer = $state.raw<Viewer | null>(null);
  let controls: ViewControls | null = null;

  let scene = $state<SceneData | null>(null);
  let fileName = $state('');
  let layoutIndex = $state(0);
  let loading = $state<{ stage: LoadStage; fraction: number; name: string } | null>(null);
  /** recentPath: soubor ze seznamu nedávných, který nejde otevřít (nabídne odebrání). */
  let error = $state<{ code: string; detail?: string; name: string; recentPath?: string } | null>(null);
  let recent = $state.raw<RecentEntry[]>(loadRecent());
  let currentKey = $state<string | null>(null);
  let recentMenu = $state<{ left: number } | null>(null);
  let toastAction = $state.raw<{ label: string; run: () => void } | null>(null);
  let cursor = $state<[number, number] | null>(null);
  let dragging = $state(false);
  let fullscreen = $state(false);
  let showAbout = $state(false);
  let zoomWindowActive = $state(false);
  /** Otevřený dialog exportu / tisku. */
  let showExport = $state<'export' | 'print' | null>(null);
  let exportBusy = $state<{ stage: ExportStage; fraction: number } | null>(null);
  /** Cesta / URI otevřeného výkresu (výchozí složka pro uložení exportu). */
  let currentPath: string | undefined;
  let toast = $state('');
  let settings = $state(loadSettings());
  let systemDark = $state(window.matchMedia('(prefers-color-scheme: dark)').matches);
  let hiddenLayers = $state<Set<string>>(new Set());
  // Na mobilu / úzkém okně je panel hladin výsuvný (drawer) a na začátku zavřený.
  const compactMq = window.matchMedia('(max-width: 768px), (pointer: coarse)');
  let compact = $state(compactMq.matches);
  let drawerOpen = $state(false);
  const layersOpen = $derived(compact ? drawerOpen : settings.layersPanelOpen);

  function toggleLayersPanel(): void {
    if (compact) drawerOpen = !drawerOpen;
    else settings.layersPanelOpen = !settings.layersPanelOpen;
  }

  function closeLayersPanel(): void {
    if (compact) drawerOpen = false;
    else settings.layersPanelOpen = false;
  }

  function applyHidden(next: Set<string>): void {
    hiddenLayers = next;
    viewer?.setHiddenLayers(next);
  }

  // ---------------------------------------------------------------------------
  // Vyhledávání textu

  const EMPTY_RESULT: SearchResult = { hits: [], truncated: false };
  let searchOpen = $state(false);
  let searchQuery = $state('');
  let searchExact = $state(false);
  let searchWhole = $state(false);
  let searchResult = $state.raw<SearchResult>(EMPTY_RESULT);
  let searchActive = $state(-1);
  let searchFocus = $state(0);
  let viewTick = $state(0);

  // Hledání s krátkým zpožděním, aby psaní ve velkých výkresech nezadrhávalo
  $effect(() => {
    const s = scene;
    const q = searchQuery;
    const opts = { exact: searchExact, wholeWord: searchWhole };
    if (!s || !searchOpen || !q.trim()) {
      searchResult = EMPTY_RESULT;
      searchActive = -1;
      return;
    }
    const timer = setTimeout(() => {
      searchResult = searchTexts(s.texts, q, opts);
      searchActive = -1;
    }, 120);
    return () => clearTimeout(timer);
  });

  const layoutHits = $derived(searchResult.hits.filter((h) => h.entry.layoutIndex === layoutIndex));
  const activeHit = $derived<SearchHit | null>(searchResult.hits[searchActive] ?? null);
  const layoutNames = $derived(scene ? scene.layouts.map((l) => (l.isModel ? t('layouts.model') : l.name)) : []);

  function openSearch(): void {
    if (!scene) return;
    if (searchOpen) searchFocus++;
    else {
      searchOpen = true;
      if (compact) drawerOpen = false;
    }
  }

  function closeSearch(): void {
    searchOpen = false;
    searchActive = -1;
  }

  function selectHit(i: number): void {
    const hit = searchResult.hits[i];
    if (!hit || !viewer || !scene) return;
    searchActive = i;
    if (isHitHidden(hit, hiddenLayers)) {
      const shown = hit.entry.layers.filter((l) => hiddenLayers.has(l));
      applyHidden(setLayersVisible(hiddenLayers, shown, true));
      showToast(t('search.layerShown', { list: shown.join(', ') }));
    }
    if (hit.entry.layoutIndex !== layoutIndex) selectLayout(hit.entry.layoutIndex);
    const singleLine = hit.entry.kind === 'TEXT' || hit.entry.kind === 'ATTRIB' || hit.entry.kind === 'DIM';
    viewer.zoomToWorld(quadBounds(hit.entry.quad), singleLine ? 60 : 300);
    // Na mobilu panel překrývá horní část výkresu – nález vystředit ve zbylé ploše
    if (compact) {
      const panel = viewerEl.parentElement?.querySelector<HTMLElement>('.panel.compact');
      if (panel) viewer.panBy(0, panel.offsetHeight / 2);
    }
  }

  function stepHit(dir: 1 | -1): void {
    const n = searchResult.hits.length;
    if (!n) return;
    selectHit(searchActive < 0 ? (dir > 0 ? 0 : n - 1) : (searchActive + dir + n) % n);
  }

  const darkBackground = $derived(settings.background === 'auto' ? systemDark : settings.background === 'dark');
  const layouts = $derived(scene ? scene.layouts.map((l) => ({ name: l.name, isModel: l.isModel })) : []);
  const layoutName = $derived(
    scene ? (scene.layouts[layoutIndex]?.isModel ? t('layouts.model') : scene.layouts[layoutIndex]?.name ?? '') : '',
  );

  let toastTimer = 0;
  function showToast(msg: string, ms = 3500, action: { label: string; run: () => void } | null = null): void {
    toast = msg;
    toastAction = action;
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      toast = '';
      toastAction = null;
    }, ms);
  }

  // ---------------------------------------------------------------------------
  // Nedávné výkresy

  function setRecent(list: RecentEntry[]): void {
    recent = list;
    saveRecent(list);
  }

  function rememberOpened(file: OpenedFile, size: number, s: SceneData): void {
    if (!file.path) return;
    const path = file.path;
    currentKey = recentKey(path);
    setRecent(
      addRecent(recent, { name: file.name, path, source: recentSource(path), size, format: s.format, openedAt: Date.now() }),
    );
    // Miniatura až po vykreslení (pohled „zoom na vše“)
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (!viewer || currentKey !== recentKey(path)) return;
        try {
          setRecent(updateRecent(recent, path, { thumb: viewer.snapshot(320) }));
        } catch {
          /* bez miniatury */
        }
      }),
    );
  }

  function openRecent(e: RecentEntry): void {
    if (e.source === 'url') openSample(e.path, e.name, true);
    else openPath(e.path, true);
  }

  const UNDO_MS = 6000;

  /** Po uplynutí lhůty pro „Vrátit“ uvolnit oprávnění k souborům, které v seznamu nezůstaly. */
  function forgetLater(removed: RecentEntry[]): void {
    setTimeout(() => {
      for (const e of removed) if (!recent.some((r) => r.key === e.key)) void platform.forget(e.path);
    }, UNDO_MS + 500);
  }

  function removeFromRecent(e: RecentEntry): void {
    const before = recent;
    setRecent(removeRecent(recent, e.path));
    showToast(t('recent.removed', { name: e.name }), UNDO_MS, { label: t('recent.undo'), run: () => undoRecent(before) });
    forgetLater([e]);
  }

  function clearRecent(): void {
    const before = recent;
    setRecent([]);
    showToast(t('recent.cleared'), UNDO_MS, { label: t('recent.undo'), run: () => undoRecent(before) });
    forgetLater(before);
  }

  function undoRecent(list: RecentEntry[]): void {
    setRecent(list);
    toast = '';
    toastAction = null;
  }

  // ---------------------------------------------------------------------------
  // Otevírání souborů

  let loadSeq = 0;
  async function openOpened(file: OpenedFile): Promise<void> {
    const seq = ++loadSeq;
    error = null;
    loading = { stage: 'parse', fraction: 0, name: file.name };
    // Bajty se předávají workeru bez kopie (buffer se odpojí) – velikost zjistit předem
    const size = file.bytes.byteLength;
    try {
      const s = await loadInWorker(file.bytes, file.name, (stage, fraction) => {
        if (seq === loadSeq) loading = { stage, fraction, name: file.name };
      });
      if (seq !== loadSeq) return;
      loading = { stage: 'render', fraction: 0.5, name: file.name };
      await new Promise((r) => requestAnimationFrame(r));
      const hidden = defaultHidden(s.layers);
      hiddenLayers = hidden;
      scene = s;
      // Počkat, až se vykreslí panel hladin, aby „zoom na vše“ počítal se skutečnou šířkou
      await tick();
      viewer?.resizeNow();
      viewer?.setScene(s, hidden, 0);
      fileName = file.name;
      currentPath = file.path;
      layoutIndex = 0;
      rememberOpened(file, size, s);
      const { IMAGE: images = 0, ...rest } = s.unsupported;
      const unsupported = Object.entries(rest);
      const notes: string[] = [];
      if (unsupported.length) {
        notes.push(t('errors.unsupportedEntities', { list: unsupported.map(([k, v]) => `${k} (${v})`).join(', ') }));
      }
      if (images) notes.push(t('errors.images', { count: images }));
      if (notes.length) showToast(notes.join(' '), 6000);
      console.info(
        `[CAD] ${file.name}: ${s.stats.entities} entit, ${s.stats.segments} úseček, ${s.stats.triangles} trojúhelníků, ` +
          `parsování ${s.stats.parseMs.toFixed(0)} ms, geometrie ${s.stats.buildMs.toFixed(0)} ms`,
      );
      if (s.warnings.length) console.warn('[CAD] Upozornění:', s.warnings);
    } catch (e) {
      if (seq !== loadSeq) return;
      if (e instanceof LoadError) error = { code: e.code, detail: e.detail, name: file.name };
      else error = { code: 'internal', detail: String(e), name: file.name };
    } finally {
      if (seq === loadSeq) loading = null;
    }
  }

  async function openDialog(): Promise<void> {
    try {
      const f = await platform.openFileDialog();
      if (f) await openOpened(f);
    } catch (e) {
      error = { code: classifyReadError(e), detail: String(e), name: '' };
    }
  }

  function displayName(path: string): string {
    const entry = recent.find((r) => r.key === recentKey(path));
    return entry?.name ?? decodeURIComponent(path.split(/[\\/]/).pop() ?? path);
  }

  /** fromRecent: chyba čtení nabídne odebrání ze seznamu nedávných. */
  async function openPath(path: string, fromRecent = false): Promise<void> {
    const name = displayName(path);
    loading = { stage: 'read', fraction: 0, name };
    let file: OpenedFile;
    try {
      file = await platform.readFile(path);
    } catch (e) {
      loading = null;
      error = { code: classifyReadError(e), detail: String(e), name, recentPath: fromRecent ? path : undefined };
      return;
    }
    // Android: název z URI bývá jen číselné ID – použít známý název
    if (/^content:/i.test(path) && !/\.(dwg|dxf)$/i.test(file.name)) file.name = name;
    await openOpened(file);
  }

  async function openSample(url: string, name: string, fromRecent = false): Promise<void> {
    loading = { stage: 'read', fraction: 0, name };
    try {
      const r = await fetch(url);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      await openOpened({ name, path: url, bytes: await r.arrayBuffer() });
    } catch (e) {
      loading = null;
      error = { code: classifyReadError(e), detail: String(e), name, recentPath: fromRecent ? url : undefined };
    }
  }

  // ---------------------------------------------------------------------------
  // Pohled, motiv

  function applyTheme(): void {
    const dark = darkBackground;
    viewer?.setTheme(dark ? DARK_THEME : LIGHT_THEME);
  }

  $effect(() => {
    void darkBackground;
    applyTheme();
  });

  $effect(() => {
    viewer?.setShowLineweights(settings.showLineweights);
  });

  $effect(() => {
    saveSettings($state.snapshot(settings));
  });

  function toggleBackground(): void {
    settings.background = darkBackground ? 'light' : 'dark';
  }

  function selectLayout(i: number): void {
    layoutIndex = i;
    viewer?.setLayout(i);
  }

  function toggleZoomWindow(): void {
    if (!controls) return;
    zoomWindowActive = !zoomWindowActive;
    controls.zoomWindowMode = zoomWindowActive;
  }

  async function setFullscreen(on: boolean): Promise<void> {
    fullscreen = on;
    try {
      await platform.setFullscreen(on);
    } catch {
      /* ignorovat */
    }
  }

  // ---------------------------------------------------------------------------
  // Export

  function openExport(mode: 'export' | 'print' = 'export'): void {
    if (!scene || loading || exportBusy) return;
    if (zoomWindowActive) toggleZoomWindow();
    showExport = mode;
  }

  async function runExportDialog(o: ExportOptions): Promise<void> {
    if (!viewer || exportBusy) return;
    const printing = showExport === 'print';
    if (printing) settings.print = o;
    else settings.export = o;
    exportBusy = { stage: 'render', fraction: 0 };
    const progress = (stage: ExportStage, fraction: number) => (exportBusy = { stage, fraction });
    try {
      if (printing) {
        await printDrawing(viewer, fileName, o, progress);
        showExport = null;
      } else {
        const res = await exportDrawing(viewer, fileName, o, progress);
        exportBusy = { stage: 'encode', fraction: 1 };
        const saved = await platform.saveFile(res.name, res.mime, res.bytes, currentPath);
        // Zrušené „Uložit jako“ → dialog zůstane otevřený
        if (saved) {
          showExport = null;
          showToast(t('export.saved', { name: saved.split(/[\\/]/).pop() ?? saved }));
        }
      }
    } catch (e) {
      const detail = e instanceof Error ? e.message : String(e);
      const msg =
        e instanceof ExportError && e.code === 'empty'
          ? t('export.empty')
          : t(printing ? 'print.failed' : 'export.failed', { detail });
      showToast(msg, 7000);
      console.error(printing ? '[CAD] Tisk:' : '[CAD] Export:', e);
    } finally {
      exportBusy = null;
    }
  }

  // ---------------------------------------------------------------------------
  // Klávesové zkratky

  function onKey(e: KeyboardEvent): void {
    const target = e.target as HTMLElement | null;
    const typing = !!target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
    const ctrl = e.ctrlKey || e.metaKey;
    if (ctrl && e.key.toLowerCase() === 'o') {
      e.preventDefault();
      openDialog();
      return;
    }
    if (ctrl && e.key.toLowerCase() === 'f') {
      e.preventDefault();
      openSearch();
      return;
    }
    if (e.key === 'F3') {
      e.preventDefault();
      if (scene && searchOpen) stepHit(e.shiftKey ? -1 : 1);
      else openSearch();
      return;
    }
    if (ctrl && e.key.toLowerCase() === 'l') {
      e.preventDefault();
      if (scene) toggleLayersPanel();
      return;
    }
    if (ctrl && e.key.toLowerCase() === 'p') {
      e.preventDefault();
      if (scene) openExport('print');
      return;
    }
    if (e.key === 'F11') {
      e.preventDefault();
      setFullscreen(!fullscreen);
      return;
    }
    if (e.key === 'Escape') {
      if (recentMenu) recentMenu = null;
      else if (zoomWindowActive) toggleZoomWindow();
      else if (showExport) {
        if (!exportBusy) showExport = null;
      } else if (showAbout) showAbout = false;
      else if (error) error = null;
      else if (compact && drawerOpen) drawerOpen = false;
      else if (searchOpen) closeSearch();
      else if (fullscreen) setFullscreen(false);
      return;
    }
    if (typing || ctrl || e.altKey || !viewer || !scene) return;
    if (e.key === '+' || e.key === '=' || e.code === 'NumpadAdd') viewer.zoomAt(1.5);
    else if (e.key === '-' || e.key === '−' || e.code === 'NumpadSubtract') viewer.zoomAt(1 / 1.5);
    else if (e.key === 'f' || e.key === 'F') viewer.zoomExtents();
  }

  // ---------------------------------------------------------------------------

  let disposeDrop: (() => void) | null = null;
  let disposeOpenRequest: (() => void) | null = null;
  const mq = window.matchMedia('(prefers-color-scheme: dark)');
  const onScheme = (e: MediaQueryListEvent) => (systemDark = e.matches);
  const onCompact = (e: MediaQueryListEvent) => {
    compact = e.matches;
    drawerOpen = false;
  };
  const onFsChange = () => {
    if (!document.fullscreenElement && fullscreen && platform.kind === 'web') fullscreen = false;
  };

  onMount(() => {
    viewer = new Viewer(viewerEl);
    viewer.onViewChange = () => viewTick++;
    controls = new ViewControls(viewer, {
      onCursor: (x, y) => {
        if (scene && viewer) cursor = viewer.screenToWorld(x, y);
      },
      onCursorLeave: () => (cursor = null),
      onZoomWindowEnd: () => (zoomWindowActive = false),
    });
    applyTheme();
    viewer.setShowLineweights(settings.showLineweights);
    mq.addEventListener('change', onScheme);
    compactMq.addEventListener('change', onCompact);
    document.addEventListener('fullscreenchange', onFsChange);
    disposeDrop = platform.onFileDrop(async (state, files) => {
      if (state === 'enter') dragging = true;
      else if (state === 'leave') dragging = false;
      else {
        dragging = false;
        try {
          const list = (await files) ?? [];
          const f = list.find((x) => /\.(dxf|dwg)$/i.test(x.name)) ?? list[0];
          if (f) await openOpened(f);
        } catch (e) {
          error = { code: 'readFailed', detail: String(e), name: '' };
        }
      }
    });
    // Soubory z příkazové řádky / asociace; za běhu pak přes událost (druhá instance, Android)
    const takePending = () =>
      platform.startupFiles().then((files) => {
        const last = files[files.length - 1];
        if (last) {
          error = null;
          recentMenu = null;
          openPath(last);
        }
      });
    disposeOpenRequest = platform.onOpenRequest(takePending);
    takePending();
  });

  onDestroy(() => {
    disposeDrop?.();
    disposeOpenRequest?.();
    controls?.dispose();
    viewer?.dispose();
    mq.removeEventListener('change', onScheme);
    compactMq.removeEventListener('change', onCompact);
    document.removeEventListener('fullscreenchange', onFsChange);
  });
</script>

<svelte:window onkeydown={onKey} />

<div class="app" class:fullscreen>
  {#if !fullscreen}
    <Toolbar
      hasDrawing={!!scene}
      {zoomWindowActive}
      showLineweights={settings.showLineweights}
      layersOpen={!!scene && layersOpen}
      searchOpen={!!scene && searchOpen}
      recentOpen={!!recentMenu}
      onRecent={(left) => (recentMenu = recentMenu ? null : { left: Math.max(4, Math.min(left, window.innerWidth - 388)) })}
      onLayers={toggleLayersPanel}
      onSearch={() => (searchOpen ? closeSearch() : openSearch())}
      onOpen={openDialog}
      onZoomIn={() => viewer?.zoomAt(1.5)}
      onZoomOut={() => viewer?.zoomAt(1 / 1.5)}
      onZoomExtents={() => viewer?.zoomExtents()}
      onZoomWindow={toggleZoomWindow}
      onFullscreen={() => setFullscreen(true)}
      onToggleBackground={toggleBackground}
      onToggleLineweights={() => (settings.showLineweights = !settings.showLineweights)}
      onAbout={() => (showAbout = true)}
      onExport={() => openExport('export')}
      onPrint={() => openExport('print')}
    />
  {/if}

  <div class="body">
  {#if scene && layersOpen && !fullscreen}
    <LayersPanel
      layers={scene.layers}
      hidden={hiddenLayers}
      darkBackground={darkBackground}
      drawer={compact}
      onToggle={(name) => applyHidden(toggleLayer(hiddenLayers, name))}
      onSetVisible={(names, visible) => applyHidden(setLayersVisible(hiddenLayers, names, visible))}
      onIsolate={(name) => applyHidden(isolateLayer(scene!.layers, name))}
      onClose={closeLayersPanel}
    />
  {/if}
  <main class="main">
    <div class="viewer" class:crosshair={zoomWindowActive} bind:this={viewerEl}></div>
    {#if scene && searchOpen && layoutHits.length}
      <SearchHighlights {viewer} hits={layoutHits} active={activeHit} {viewTick} />
    {/if}
    {#if scene && searchOpen && compact && !fullscreen}
      {@render searchPanel()}
    {/if}
    {#if !scene && !loading}
      <StartScreen
        {recent}
        onOpen={openDialog}
        onSample={(url, name) => openSample(url, name)}
        onOpenRecent={openRecent}
        onRemoveRecent={removeFromRecent}
        onClearRecent={clearRecent}
      />
    {/if}
    {#if fullscreen}
      <div class="fs-tools">
        {#if scene}
          <button class="icon-btn" title={t('toolbar.zoomExtents')} onclick={() => viewer?.zoomExtents()}>
            <Scan size={22} />
          </button>
        {/if}
        <button class="icon-btn" title={t('toolbar.exitFullscreen')} onclick={() => setFullscreen(false)}>
          <Minimize2 size={22} />
        </button>
      </div>
    {/if}
    <Overlays {loading} {dragging} {toast} {toastAction} />
  </main>
  {#if scene && searchOpen && !compact && !fullscreen}
    {@render searchPanel()}
  {/if}
  </div>

  {#snippet searchPanel()}
    <SearchPanel
      bind:query={searchQuery}
      bind:exact={searchExact}
      bind:wholeWord={searchWhole}
      result={searchResult}
      active={searchActive}
      hidden={hiddenLayers}
      {layoutNames}
      hasTexts={!!scene && scene.texts.length > 0}
      {compact}
      focusToken={searchFocus}
      onSelect={selectHit}
      onNext={() => stepHit(1)}
      onPrev={() => stepHit(-1)}
      onClose={closeSearch}
    />
  {/snippet}

  {#if !fullscreen && scene}
    <LayoutTabs {layouts} current={layoutIndex} onSelect={selectLayout} />
  {/if}
  {#if !fullscreen}
    <StatusBar
      {cursor}
      {fileName}
      {layoutName}
      units={scene?.insUnits ?? 0}
      entityCount={scene?.stats.entities ?? 0}
    />
  {/if}
</div>

{#if error}
  {@const missingPath = error.recentPath}
  <ErrorDialog
    code={error.code}
    detail={error.detail}
    fileName={error.name}
    onClose={() => (error = null)}
    onRemoveRecent={missingPath
      ? () => {
          // Cestu přečíst před zavřením dialogu ({@const} se po error = null přepočítá)
          const path = missingPath;
          error = null;
          setRecent(removeRecent(recent, path));
          void platform.forget(path);
        }
      : undefined}
  />
{/if}
{#if recentMenu}
  <RecentMenu
    items={recent}
    left={recentMenu.left}
    {currentKey}
    onOpen={openRecent}
    onOpenOther={openDialog}
    onClear={clearRecent}
    onClose={() => (recentMenu = null)}
  />
{/if}
<TouchTooltip />
{#if showAbout}
  <AboutDialog onClose={() => (showAbout = false)} />
{/if}
{#if showExport && scene}
  <ExportDialog
    mode={showExport}
    options={showExport === 'print' ? settings.print : settings.export}
    isPaper={!scene.layouts[layoutIndex]?.isModel}
    {layoutName}
    busy={exportBusy}
    onExport={runExportDialog}
    onClose={() => (showExport = null)}
  />
{/if}

<style>
  .app {
    display: flex;
    flex-direction: column;
    height: 100%;
  }
  /* Nabídka nedávných je mimo lištu (ta se na úzkém displeji posouvá) */
  :global(body) {
    position: relative;
  }
  .body {
    display: flex;
    flex: 1;
    min-height: 0;
  }
  .main {
    position: relative;
    flex: 1;
    min-width: 0;
    min-height: 0;
  }
  .viewer {
    position: absolute;
    inset: 0;
    overflow: hidden;
  }
  .viewer.crosshair {
    cursor: crosshair;
  }
  .fs-tools {
    position: absolute;
    top: calc(12px + env(safe-area-inset-top));
    right: calc(12px + env(safe-area-inset-right));
    display: flex;
    flex-direction: column;
    gap: 8px;
    z-index: 40;
  }
  .fs-tools .icon-btn {
    background: var(--surface);
    box-shadow: var(--shadow);
    opacity: 0.85;
  }
</style>
