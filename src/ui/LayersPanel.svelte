<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright (C) 2026 CAD prohlížeč contributors -->
<!-- Panel hladin: na PC boční panel, na mobilu výsuvný (drawer). -->
<script lang="ts">
  import { Eye, EyeOff, Focus, Lock, Search, Snowflake, X } from '@lucide/svelte';
  import { filterLayers, hasMeaningfulLayers } from '../core/layers';
  import { rgbToCss } from '../core/model/aci';
  import type { LayerInfo } from '../core/scene/types';
  import { t } from '../i18n';

  interface Props {
    layers: LayerInfo[];
    hidden: Set<string>;
    darkBackground: boolean;
    drawer: boolean;
    onToggle: (name: string) => void;
    onSetVisible: (names: string[], visible: boolean) => void;
    onIsolate: (name: string) => void;
    onClose: () => void;
  }
  let p: Props = $props();

  let query = $state('');
  const filtered = $derived(filterLayers(p.layers, query));
  const visibleCount = $derived(p.layers.filter((l) => !p.hidden.has(l.name)).length);
  const meaningful = $derived(hasMeaningfulLayers(p.layers));

  function swatch(l: LayerInfo): string {
    if (l.color < 0) return p.darkBackground ? '#ffffff' : '#000000';
    return rgbToCss(l.color);
  }

  function onKey(e: KeyboardEvent): void {
    if (e.key === 'Escape' && query) {
      e.stopPropagation();
      query = '';
    }
  }
</script>

{#if p.drawer}
  <div class="backdrop" role="presentation" onclick={p.onClose}></div>
{/if}

<aside class="panel" class:drawer={p.drawer} aria-label={t('layers.title')}>
  <div class="head">
    <h2>{t('layers.title')}</h2>
    <span class="muted count">{t('layers.count', { visible: visibleCount, total: p.layers.length })}</span>
    <button class="icon-btn small" title={t('common.close')} onclick={p.onClose}><X size={18} /></button>
  </div>

  {#if !meaningful}
    <p class="empty muted">{t('layers.none')}</p>
  {:else}
    <div class="search">
      <Search size={16} />
      <input
        type="search"
        placeholder={t('layers.searchPlaceholder')}
        bind:value={query}
        onkeydown={onKey}
        aria-label={t('layers.searchPlaceholder')}
      />
    </div>
    <div class="bulk">
      <button class="btn small-btn" onclick={() => p.onSetVisible(filtered.map((l) => l.name), true)}>
        <Eye size={16} />{query ? t('layers.showFiltered') : t('layers.showAll')}
      </button>
      <button class="btn small-btn" onclick={() => p.onSetVisible(filtered.map((l) => l.name), false)}>
        <EyeOff size={16} />{query ? t('layers.hideFiltered') : t('layers.hideAll')}
      </button>
    </div>

    <ul class="list" role="list">
      {#each filtered as l (l.name)}
        {@const visible = !p.hidden.has(l.name)}
        <li class:off={!visible}>
          <button
            class="row"
            onclick={() => p.onToggle(l.name)}
            title={t('layers.rowHint')}
            aria-pressed={visible}
          >
            <span class="eye" aria-hidden="true">
              {#if visible}<Eye size={18} />{:else}<EyeOff size={18} />{/if}
            </span>
            <span class="swatch" style:background={swatch(l)}></span>
            <span class="name">{l.name}</span>
            {#if l.frozen}<span class="flag" title={t('layers.frozen')}><Snowflake size={14} /></span>{/if}
            {#if l.locked}<span class="flag" title={t('layers.locked')}><Lock size={14} /></span>{/if}
            <span class="muted n">{l.entityCount.toLocaleString('cs-CZ')}</span>
          </button>
          <button class="icon-btn iso" title={t('layers.isolate')} onclick={() => p.onIsolate(l.name)}>
            <Focus size={16} />
          </button>
        </li>
      {:else}
        <li class="muted empty">{t('layers.noMatch')}</li>
      {/each}
    </ul>
  {/if}
</aside>

<style>
  .panel {
    width: 290px;
    flex-shrink: 0;
    display: flex;
    flex-direction: column;
    background: var(--surface);
    border-right: 1px solid var(--border);
    min-height: 0;
    height: 100%;
  }
  .panel.drawer {
    position: fixed;
    top: 0;
    bottom: 0;
    left: 0;
    width: min(340px, 86vw);
    z-index: 80;
    box-shadow: var(--shadow);
    padding-top: env(safe-area-inset-top);
    padding-bottom: env(safe-area-inset-bottom);
    animation: slide-in 0.18s ease-out;
  }
  @keyframes slide-in {
    from {
      transform: translateX(-100%);
    }
  }
  .backdrop {
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.4);
    z-index: 79;
  }
  .head {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 8px 8px 14px;
    border-bottom: 1px solid var(--border);
  }
  h2 {
    margin: 0;
    font-size: 15px;
  }
  .count {
    flex: 1;
    font-size: 12px;
  }
  .icon-btn.small {
    min-width: 32px;
    height: 32px;
  }
  .search {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 10px 10px 6px;
    padding: 0 10px;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--bg);
    color: var(--text-muted);
  }
  .search input {
    flex: 1;
    border: 0;
    outline: 0;
    background: transparent;
    color: var(--text);
    padding: 8px 0;
    font: inherit;
    min-width: 0;
  }
  .bulk {
    display: flex;
    gap: 6px;
    padding: 0 10px 8px;
  }
  .small-btn {
    flex: 1;
    justify-content: center;
    padding: 6px 8px;
    font-size: 13px;
  }
  .list {
    list-style: none;
    margin: 0;
    padding: 0 0 8px;
    overflow-y: auto;
    flex: 1;
    min-height: 0;
  }
  li {
    display: flex;
    align-items: center;
  }
  .row {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 7px 4px 7px 12px;
    border: 0;
    background: transparent;
    cursor: pointer;
    text-align: left;
  }
  li:hover {
    background: var(--surface-2);
  }
  .eye {
    display: inline-flex;
    color: var(--accent);
  }
  li.off .eye {
    color: var(--text-muted);
  }
  li.off .name,
  li.off .swatch {
    opacity: 0.45;
  }
  .swatch {
    width: 14px;
    height: 14px;
    border-radius: 3px;
    border: 1px solid var(--border);
    flex-shrink: 0;
  }
  .name {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .flag {
    display: inline-flex;
    color: var(--text-muted);
  }
  .n {
    font-size: 11px;
    font-variant-numeric: tabular-nums;
  }
  .iso {
    min-width: 32px;
    height: 32px;
    margin-right: 4px;
    opacity: 0;
  }
  li:hover .iso,
  .iso:focus-visible {
    opacity: 1;
  }
  .empty {
    padding: 16px 14px;
  }
  @media (pointer: coarse) {
    .row {
      padding: 12px 4px 12px 14px;
    }
    .iso {
      opacity: 1;
      min-width: 44px;
      height: 44px;
    }
  }
</style>
