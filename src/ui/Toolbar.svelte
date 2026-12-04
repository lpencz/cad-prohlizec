<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright (C) 2026 CAD prohlížeč contributors -->
<!-- Hlavní lišta. Na úzkém displeji zůstanou jen hlavní tlačítka, ostatní jsou v nabídce „⋯“. -->
<script lang="ts">
  import {
    Clock,
    Download,
    Ellipsis,
    Fullscreen,
    FolderOpen,
    Info,
    Layers,
    PenLine,
    Printer,
    Scan,
    Search,
    SquareDashed,
    SunMoon,
    ZoomIn,
    ZoomOut,
  } from '@lucide/svelte';
  import { onMount } from 'svelte';
  import { t } from '../i18n';
  import MoreMenu, { type MoreItem } from './MoreMenu.svelte';

  interface Props {
    hasDrawing: boolean;
    zoomWindowActive: boolean;
    showLineweights: boolean;
    layersOpen: boolean;
    searchOpen: boolean;
    recentOpen: boolean;
    /** Dostane levý okraj tlačítka (pro umístění nabídky). */
    onRecent: (left: number) => void;
    onLayers: () => void;
    onSearch: () => void;
    onOpen: () => void;
    onZoomIn: () => void;
    onZoomOut: () => void;
    onZoomExtents: () => void;
    onZoomWindow: () => void;
    onFullscreen: () => void;
    onToggleBackground: () => void;
    onToggleLineweights: () => void;
    onAbout: () => void;
    onExport: () => void;
    onPrint: () => void;
  }

  let p: Props = $props();
  const size = 20;

  // Úzká lišta: méně používané příkazy do nabídky „⋯“
  const narrowMq = window.matchMedia('(max-width: 720px)');
  let narrow = $state(narrowMq.matches);
  let moreOpen = $state(false);
  onMount(() => {
    const on = (e: MediaQueryListEvent) => {
      narrow = e.matches;
      moreOpen = false;
    };
    narrowMq.addEventListener('change', on);
    return () => narrowMq.removeEventListener('change', on);
  });

  /** Popisek bez klávesové zkratky v závorce (nabídka je hlavně pro dotyk). */
  const plain = (key: string) => t(key).replace(/\s*\([^)]*\)$/, '');

  const moreItems = $derived<MoreItem[]>([
    { icon: ZoomIn, label: plain('toolbar.zoomIn'), onClick: p.onZoomIn, disabled: !p.hasDrawing },
    { icon: ZoomOut, label: plain('toolbar.zoomOut'), onClick: p.onZoomOut, disabled: !p.hasDrawing },
    { icon: SquareDashed, label: plain('toolbar.zoomWindow'), onClick: p.onZoomWindow, disabled: !p.hasDrawing },
    { icon: Fullscreen, label: plain('toolbar.fullscreen'), onClick: p.onFullscreen, sep: true },
    { icon: Download, label: plain('toolbar.export'), onClick: p.onExport, disabled: !p.hasDrawing },
    { icon: Printer, label: plain('toolbar.print'), onClick: p.onPrint, disabled: !p.hasDrawing },
    {
      icon: PenLine,
      label: t('toolbar.lineweights'),
      onClick: p.onToggleLineweights,
      checked: p.showLineweights,
      sep: true,
    },
    { icon: SunMoon, label: t('toolbar.background'), onClick: p.onToggleBackground },
    { icon: Info, label: t('toolbar.about'), onClick: p.onAbout, sep: true },
  ]);
</script>

<header class="toolbar" role="toolbar" aria-label={t('app.name')}>
  <button class="icon-btn labeled" title={t('toolbar.openHint')} onclick={p.onOpen}>
    <FolderOpen {size} /><span class="label">{t('toolbar.open')}</span>
  </button>
  <button
    class="icon-btn"
    class:active={p.recentOpen}
    title={t('toolbar.recent')}
    aria-haspopup="menu"
    aria-expanded={p.recentOpen}
    onclick={(e) => p.onRecent((e.currentTarget as HTMLElement).getBoundingClientRect().left)}
  >
    <Clock {size} />
  </button>
  <span class="sep"></span>
  <button class="icon-btn" class:active={p.layersOpen} title={t('toolbar.layersHint')} disabled={!p.hasDrawing} onclick={p.onLayers}>
    <Layers {size} />
  </button>
  <button class="icon-btn" class:active={p.searchOpen} title={t('toolbar.searchHint')} disabled={!p.hasDrawing} onclick={p.onSearch}>
    <Search {size} />
  </button>
  <span class="sep"></span>
  {#if !narrow}
    <button class="icon-btn" title={t('toolbar.zoomIn')} disabled={!p.hasDrawing} onclick={p.onZoomIn}><ZoomIn {size} /></button>
    <button class="icon-btn" title={t('toolbar.zoomOut')} disabled={!p.hasDrawing} onclick={p.onZoomOut}><ZoomOut {size} /></button>
  {/if}
  <button class="icon-btn" title={t('toolbar.zoomExtents')} disabled={!p.hasDrawing} onclick={p.onZoomExtents}><Scan {size} /></button>
  {#if !narrow}
    <button
      class="icon-btn"
      class:active={p.zoomWindowActive}
      title={t('toolbar.zoomWindow')}
      disabled={!p.hasDrawing}
      onclick={p.onZoomWindow}><SquareDashed {size} /></button
    >
    <span class="sep"></span>
    <button class="icon-btn" title={t('toolbar.fullscreen')} onclick={p.onFullscreen}><Fullscreen {size} /></button>
    <button class="icon-btn" title={t('toolbar.export')} disabled={!p.hasDrawing} onclick={p.onExport}>
      <Download {size} />
    </button>
    <button class="icon-btn" title={t('toolbar.print')} disabled={!p.hasDrawing} onclick={p.onPrint}>
      <Printer {size} />
    </button>
    <span class="spacer"></span>
    <button class="icon-btn" class:active={p.showLineweights} title={t('toolbar.lineweights')} onclick={p.onToggleLineweights}>
      <PenLine {size} />
    </button>
    <button class="icon-btn" title={t('toolbar.background')} onclick={p.onToggleBackground}><SunMoon {size} /></button>
    <button class="icon-btn" title={t('toolbar.about')} onclick={p.onAbout}><Info {size} /></button>
  {:else}
    <!-- Zoom oknem zůstává vidět, dokud je zapnutý (lze ho vypnout) -->
    {#if p.zoomWindowActive}
      <button class="icon-btn active" title={t('toolbar.zoomWindow')} onclick={p.onZoomWindow}><SquareDashed {size} /></button>
    {/if}
    <span class="spacer"></span>
    <button
      class="icon-btn"
      class:active={moreOpen}
      title={t('toolbar.more')}
      aria-haspopup="menu"
      aria-expanded={moreOpen}
      onclick={() => (moreOpen = !moreOpen)}
    >
      <Ellipsis {size} />
    </button>
  {/if}
</header>
{#if narrow && moreOpen}
  <MoreMenu items={moreItems} onClose={() => (moreOpen = false)} />
{/if}

<style>
  .toolbar {
    height: var(--toolbar-h);
    display: flex;
    align-items: center;
    gap: 2px;
    padding: 0 6px;
    padding-top: env(safe-area-inset-top);
    background: var(--surface);
    border-bottom: 1px solid var(--border);
    overflow-x: auto;
    overflow-y: hidden;
    scrollbar-width: none;
    flex-shrink: 0;
  }
  .toolbar::-webkit-scrollbar {
    display: none;
  }
  .sep {
    width: 1px;
    height: 24px;
    background: var(--border);
    margin: 0 4px;
    flex-shrink: 0;
  }
  .spacer {
    flex: 1;
    min-width: 8px;
  }
  .icon-btn {
    flex-shrink: 0;
  }
  @media (max-width: 640px) {
    .label {
      display: none;
    }
  }
</style>
