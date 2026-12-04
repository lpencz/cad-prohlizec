<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright (C) 2026 CAD prohlížeč contributors -->
<script lang="ts">
  import { FileText, FolderOpen } from '@lucide/svelte';
  import { onMount } from 'svelte';
  import type { RecentEntry } from '../core/recent';
  import { t } from '../i18n';
  import RecentList from './RecentList.svelte';
  import { fmtSize } from './recentFormat';

  interface Props {
    recent: RecentEntry[];
    onOpen: () => void;
    onSample: (url: string, name: string) => void;
    onOpenRecent: (e: RecentEntry) => void;
    onRemoveRecent: (e: RecentEntry) => void;
    onClearRecent: () => void;
  }
  let { recent, onOpen, onSample, onOpenRecent, onRemoveRecent, onClearRecent }: Props = $props();

  let samples = $state<{ file: string; size: number }[]>([]);

  onMount(async () => {
    try {
      const r = await fetch(`${import.meta.env.BASE_URL}samples/index.json`);
      if (r.ok) samples = await r.json();
    } catch {
      /* bez ukázek */
    }
  });
</script>

<div class="start">
  <div class="card" class:wide={recent.length > 0}>
    <img src="{import.meta.env.BASE_URL}icon.svg" alt="" width="72" height="72" />
    <h1>{t('app.name')}</h1>
    <p class="muted">{t('app.tagline')}</p>
    <button class="btn primary big" onclick={onOpen}><FolderOpen size={20} />{t('start.openButton')}</button>
    <p class="muted hint">{t('start.dropHint')}</p>
    <p class="muted small">{t('start.subtitle')}</p>
    {#if recent.length}
      <RecentList items={recent} onOpen={onOpenRecent} onRemove={onRemoveRecent} onClear={onClearRecent} />
    {/if}
    {#if samples.length}
      <h3>{t('start.samples')}</h3>
      <ul class="samples">
        {#each samples as s (s.file)}
          <li>
            <button class="sample" onclick={() => onSample(`${import.meta.env.BASE_URL}samples/${s.file}`, s.file)}>
              <FileText size={18} />
              <span class="name">{s.file}</span>
              <span class="muted size">{fmtSize(s.size)}</span>
            </button>
          </li>
        {/each}
      </ul>
    {/if}
  </div>
</div>

<style>
  .start {
    position: absolute;
    inset: 0;
    display: flex;
    padding: 16px;
    overflow: auto;
    background: var(--bg);
  }
  .card {
    text-align: center;
    max-width: 520px;
    width: 100%;
    /* margin:auto vystředí a při přetečení nechá obsah posunovatelný od začátku */
    margin: auto;
  }
  .card.wide {
    max-width: 780px;
  }
  h1 {
    margin: 12px 0 4px;
    font-size: 26px;
  }
  h3 {
    margin: 28px 0 8px;
    font-size: 14px;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--text-muted);
    text-align: left;
  }
  .big {
    margin-top: 20px;
    font-size: 16px;
    padding: 12px 24px;
  }
  .hint {
    margin: 8px 0 0;
  }
  .small {
    font-size: 12px;
  }
  .samples {
    list-style: none;
    padding: 0;
    margin: 0;
    text-align: left;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    overflow: hidden;
    background: var(--surface);
  }
  .samples li + li {
    border-top: 1px solid var(--border);
  }
  .sample {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    padding: 12px 14px;
    border: 0;
    background: transparent;
    cursor: pointer;
    text-align: left;
  }
  .sample:hover {
    background: var(--surface-2);
  }
  .name {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
  }
</style>
