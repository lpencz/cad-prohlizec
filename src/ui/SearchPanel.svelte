<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright (C) 2026 CAD prohlížeč contributors -->
<!-- Panel vyhledávání textu: na PC vpravo, na mobilu jako horní list přes výkres. -->
<script lang="ts">
  import { ChevronDown, ChevronUp, EyeOff, Search, X } from '@lucide/svelte';
  import { onMount } from 'svelte';
  import { type SearchHit, type SearchResult, snippet } from '../core/search';
  import { t } from '../i18n';

  interface Props {
    query: string;
    exact: boolean;
    wholeWord: boolean;
    result: SearchResult;
    /** Index aktivního výsledku, -1 = žádný. */
    active: number;
    hidden: Set<string>;
    layoutNames: string[];
    hasTexts: boolean;
    compact: boolean;
    /** Zvýšením se znovu zaměří vstupní pole (Ctrl+F při otevřeném panelu). */
    focusToken: number;
    onSelect: (index: number) => void;
    onNext: () => void;
    onPrev: () => void;
    onClose: () => void;
  }
  let { query = $bindable(), exact = $bindable(), wholeWord = $bindable(), ...p }: Props = $props();

  let input: HTMLInputElement;
  let list: HTMLUListElement | undefined = $state();

  onMount(() => input.focus());

  $effect(() => {
    void p.focusToken;
    input?.focus();
    input?.select();
  });

  // Aktivní výsledek udržet v zorném poli seznamu
  $effect(() => {
    const i = p.active;
    if (i < 0 || !list) return;
    list.querySelector<HTMLElement>(`[data-i="${i}"]`)?.scrollIntoView({ block: 'nearest' });
  });

  function onKey(e: KeyboardEvent): void {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (e.shiftKey) p.onPrev();
      else p.onNext();
    } else if (e.key === 'Escape') {
      e.stopPropagation();
      if (query) query = '';
      else p.onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      p.onNext();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      p.onPrev();
    }
  }

  function meta(h: SearchHit): string {
    const parts = [t(`search.kind.${h.entry.kind}`), t('search.layer', { name: h.entry.layer })];
    if (h.entry.tag) parts.push(t('search.tag', { tag: h.entry.tag }));
    const blocks = h.entry.blocks.filter((b) => !b.startsWith('*'));
    if (blocks.length) parts.push(t('search.inBlock', { name: blocks.join(' › ') }));
    return parts.join(' · ');
  }

  const total = $derived(p.result.hits.length);
  const trimmed = $derived(query.trim());
</script>

<aside class="panel" class:compact={p.compact} aria-label={t('search.title')}>
  <div class="bar">
    <div class="field">
      <Search size={16} />
      <input
        bind:this={input}
        type="search"
        placeholder={t('search.placeholder')}
        aria-label={t('search.placeholder')}
        bind:value={query}
        onkeydown={onKey}
        enterkeyhint="search"
        autocomplete="off"
        spellcheck="false"
      />
      {#if trimmed}
        <span class="muted counter" aria-live="polite">
          {total ? t('search.counter', { current: p.active >= 0 ? p.active + 1 : 0, total }) : '0'}
        </span>
      {/if}
    </div>
    <button class="icon-btn small" title={t('search.prev')} disabled={!total} onclick={p.onPrev}>
      <ChevronUp size={18} />
    </button>
    <button class="icon-btn small" title={t('search.next')} disabled={!total} onclick={p.onNext}>
      <ChevronDown size={18} />
    </button>
    <button class="icon-btn small" title={t('common.close')} onclick={p.onClose}><X size={18} /></button>
  </div>
  <div class="opts">
    <button class="chip" class:on={exact} aria-pressed={exact} title={t('search.exact')} onclick={() => (exact = !exact)}>
      {t('search.exactShort')}
    </button>
    <button
      class="chip"
      class:on={wholeWord}
      aria-pressed={wholeWord}
      title={t('search.wholeWord')}
      onclick={() => (wholeWord = !wholeWord)}
    >
      {t('search.wholeWordShort')}
    </button>
    {#if trimmed && total}
      <span class="muted found">{t('search.found', { count: total })}</span>
    {/if}
  </div>

  {#if !p.hasTexts}
    <p class="muted note">{t('search.noTexts')}</p>
  {:else if !trimmed}
    <p class="muted note">{t('search.hint')}</p>
  {:else if !total}
    <p class="muted note">{t('search.noResults')}</p>
  {:else}
    {#if p.result.truncated}
      <p class="muted note warn">{t('search.truncated', { count: total })}</p>
    {/if}
    <ul class="list" bind:this={list}>
      {#each p.result.hits as h, i (h.index)}
        {@const s = snippet(h)}
        {@const hid = h.entry.layers.some((l) => p.hidden.has(l))}
        {#if i === 0 || p.result.hits[i - 1].entry.layoutIndex !== h.entry.layoutIndex}
          <li class="group">{p.layoutNames[h.entry.layoutIndex] ?? ''}</li>
        {/if}
        <li>
          <button class="hit" class:active={i === p.active} class:hid data-i={i} onclick={() => p.onSelect(i)}>
            <span class="txt">{s.before}<mark>{s.match}</mark>{s.after}</span>
            <span class="meta muted">
              {#if hid}<span class="hid-ico" title={t('search.hiddenLayer')}><EyeOff size={12} /></span>{/if}
              {meta(h)}
            </span>
          </button>
        </li>
      {/each}
    </ul>
  {/if}
</aside>

<style>
  .panel {
    width: 320px;
    flex-shrink: 0;
    display: flex;
    flex-direction: column;
    background: var(--surface);
    border-left: 1px solid var(--border);
    min-height: 0;
    height: 100%;
  }
  .panel.compact {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    width: auto;
    height: auto;
    max-height: 55%;
    border-left: 0;
    border-bottom: 1px solid var(--border);
    box-shadow: var(--shadow);
    z-index: 30;
  }
  .bar {
    display: flex;
    align-items: center;
    gap: 2px;
    padding: 8px 6px 4px 10px;
  }
  .field {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 0 10px;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--bg);
    color: var(--text-muted);
  }
  .field:focus-within {
    border-color: var(--accent);
  }
  .field input {
    flex: 1;
    border: 0;
    outline: 0;
    background: transparent;
    color: var(--text);
    padding: 8px 0;
    font: inherit;
    min-width: 0;
  }
  .counter {
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .icon-btn.small {
    min-width: 32px;
    height: 32px;
  }
  .opts {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 2px 10px 8px;
    border-bottom: 1px solid var(--border);
  }
  .chip {
    border: 1px solid var(--border);
    background: transparent;
    color: var(--text-muted);
    border-radius: 999px;
    padding: 3px 10px;
    font-size: 12px;
    cursor: pointer;
  }
  .chip.on {
    background: var(--accent);
    border-color: var(--accent);
    color: #fff;
  }
  .found {
    margin-left: auto;
    font-size: 12px;
  }
  .note {
    padding: 12px 14px;
    margin: 0;
    font-size: 13px;
    line-height: 1.45;
  }
  .note.warn {
    padding-bottom: 4px;
  }
  .list {
    list-style: none;
    margin: 0;
    padding: 0 0 8px;
    overflow-y: auto;
    flex: 1;
    min-height: 0;
  }
  .group {
    padding: 10px 14px 4px;
    font-size: 11px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--text-muted);
  }
  .hit {
    display: flex;
    flex-direction: column;
    gap: 2px;
    width: 100%;
    padding: 7px 14px;
    border: 0;
    border-left: 3px solid transparent;
    background: transparent;
    text-align: left;
    cursor: pointer;
    color: var(--text);
  }
  .hit:hover {
    background: var(--surface-2);
  }
  .hit.active {
    background: var(--surface-2);
    border-left-color: var(--accent);
  }
  .hit.hid .txt {
    opacity: 0.6;
  }
  .txt {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  mark {
    background: #ffd54a;
    color: #000;
    border-radius: 2px;
    padding: 0 1px;
  }
  .meta {
    font-size: 11px;
    display: flex;
    align-items: center;
    gap: 4px;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .hid-ico {
    display: inline-flex;
  }
  @media (pointer: coarse) {
    .hit {
      padding: 10px 14px;
    }
    .icon-btn.small {
      min-width: 40px;
      height: 40px;
    }
  }
</style>
