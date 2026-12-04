<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright (C) 2026 CAD prohlížeč contributors -->
<!-- Seznam nedávných výkresů s miniaturami (úvodní obrazovka). -->
<script lang="ts">
  import { FileText, Trash2, X } from '@lucide/svelte';
  import type { RecentEntry } from '../core/recent';
  import { t } from '../i18n';
  import { fmtLocation, fmtSize, fmtWhen } from './recentFormat';

  interface Props {
    items: RecentEntry[];
    onOpen: (e: RecentEntry) => void;
    onRemove: (e: RecentEntry) => void;
    onClear: () => void;
  }
  let p: Props = $props();
</script>

<div class="head">
  <h3>{t('recent.title')}</h3>
  <button class="link" onclick={p.onClear}><Trash2 size={14} />{t('recent.clear')}</button>
</div>
<ul class="grid">
  {#each p.items as e (e.key)}
    <li>
      <button class="card" onclick={() => p.onOpen(e)} title={e.path}>
        <span class="thumb">
          {#if e.thumb}
            <img src={e.thumb} alt="" loading="lazy" />
          {:else}
            <FileText size={32} />
          {/if}
          {#if e.format}<span class="badge">{e.format}</span>{/if}
        </span>
        <span class="info">
          <span class="name">{e.name}</span>
          <span class="muted loc">{fmtLocation(e, 40)}</span>
          <span class="muted meta">{fmtWhen(e)}{e.size ? ` · ${fmtSize(e.size)}` : ''}</span>
        </span>
      </button>
      <button class="icon-btn rm" title={t('recent.remove')} aria-label={t('recent.remove')} onclick={() => p.onRemove(e)}>
        <X size={16} />
      </button>
    </li>
  {/each}
</ul>

<style>
  .head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    margin: 28px 0 8px;
  }
  h3 {
    margin: 0;
    font-size: 14px;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--text-muted);
  }
  .link {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    border: 0;
    background: transparent;
    color: var(--text-muted);
    font-size: 12px;
    cursor: pointer;
    padding: 4px;
  }
  .link:hover {
    color: var(--text);
  }
  .grid {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
    gap: 10px;
    text-align: left;
  }
  li {
    position: relative;
  }
  .card {
    display: flex;
    flex-direction: column;
    width: 100%;
    padding: 0;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--surface);
    overflow: hidden;
    cursor: pointer;
    text-align: left;
    color: var(--text);
  }
  .card:hover,
  .card:focus-visible {
    border-color: var(--accent);
  }
  .thumb {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    height: 110px;
    background: var(--surface-2);
    color: var(--text-muted);
    border-bottom: 1px solid var(--border);
  }
  .thumb img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .badge {
    position: absolute;
    left: 6px;
    bottom: 6px;
    font-size: 10px;
    font-weight: 700;
    padding: 1px 6px;
    border-radius: 4px;
    background: rgba(0, 0, 0, 0.6);
    color: #fff;
  }
  .info {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 8px 10px 10px;
    min-width: 0;
  }
  .name {
    font-weight: 600;
    font-size: 13px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .loc,
  .meta {
    font-size: 11px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .rm {
    position: absolute;
    top: 4px;
    right: 4px;
    min-width: 28px;
    height: 28px;
    background: var(--surface);
    box-shadow: var(--shadow);
    opacity: 0;
  }
  li:hover .rm,
  .rm:focus-visible {
    opacity: 1;
  }
  /* Dotyk: bez najetí myší – tlačítko je vidět vždy a je dost velké */
  @media (pointer: coarse) {
    .rm {
      opacity: 1;
      min-width: 40px;
      height: 40px;
      border: 1px solid var(--border);
    }
  }
  @media (max-width: 480px) {
    /* minmax(0, …): dlouhý název se zkrátí výpustkou místo roztažení sloupce za okraj */
    .grid {
      grid-template-columns: minmax(0, 1fr);
    }
    .card {
      flex-direction: row;
    }
    .thumb {
      width: 96px;
      height: 72px;
      flex-shrink: 0;
      border-bottom: 0;
      border-right: 1px solid var(--border);
    }
    .info {
      flex: 1;
      justify-content: center;
      padding-right: 52px;
    }
    /* V řádku: vpravo, svisle uprostřed */
    .rm {
      top: 50%;
      right: 8px;
      transform: translateY(-50%);
    }
  }
</style>
