<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright (C) 2026 CAD prohlížeč contributors -->
<!-- Rozbalovací nabídka nedávných výkresů (tlačítko na liště). -->
<script lang="ts">
  import { FileText, FolderOpen, Trash2 } from '@lucide/svelte';
  import { onMount } from 'svelte';
  import type { RecentEntry } from '../core/recent';
  import { t } from '../i18n';
  import { fmtLocation, fmtWhen } from './recentFormat';

  interface Props {
    items: RecentEntry[];
    /** Levý okraj nabídky v px (pod tlačítkem). */
    left: number;
    currentKey: string | null;
    onOpen: (e: RecentEntry) => void;
    onOpenOther: () => void;
    onClear: () => void;
    onClose: () => void;
  }
  let p: Props = $props();
  let menu: HTMLDivElement;

  onMount(() => {
    menu.querySelector<HTMLElement>('[role=menuitem]')?.focus();
    // Zavření kliknutím mimo (až po dokončení aktuálního kliknutí)
    const onDown = (e: PointerEvent) => {
      const target = e.target as Element;
      // Klik na tlačítko nabídky řeší jeho vlastní přepínání
      if (!menu.contains(target) && !target.closest?.('[aria-haspopup="menu"]')) p.onClose();
    };
    const id = setTimeout(() => window.addEventListener('pointerdown', onDown, true));
    return () => {
      clearTimeout(id);
      window.removeEventListener('pointerdown', onDown, true);
    };
  });

  function onKey(e: KeyboardEvent): void {
    const items = [...menu.querySelectorAll<HTMLElement>('[role=menuitem]')];
    const i = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      items[(i + 1) % items.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      items[(i - 1 + items.length) % items.length]?.focus();
    } else if (e.key === 'Escape') {
      e.stopPropagation();
      p.onClose();
    } else if (e.key === 'Tab') {
      p.onClose();
    }
  }
</script>

<!-- svelte-ignore a11y_interactive_supports_focus -->
<div class="menu" role="menu" tabindex="-1" bind:this={menu} style:left="{p.left}px" onkeydown={onKey} aria-label={t('recent.title')}>
  <div class="title">{t('recent.title')}</div>
  {#each p.items as e (e.key)}
    <button
      class="item"
      class:current={e.key === p.currentKey}
      role="menuitem"
      title={e.path}
      onclick={() => {
        p.onClose();
        p.onOpen(e);
      }}
    >
      <FileText size={18} />
      <span class="txt">
        <span class="name">{e.name}</span>
        <span class="muted sub">{fmtLocation(e, 44)} · {fmtWhen(e)}</span>
      </span>
    </button>
  {:else}
    <div class="muted empty">{t('recent.empty')}</div>
  {/each}
  <div class="sep"></div>
  <button
    class="item"
    role="menuitem"
    onclick={() => {
      p.onClose();
      p.onOpenOther();
    }}
  >
    <FolderOpen size={18} /><span class="txt">{t('recent.openOther')}</span>
  </button>
  {#if p.items.length}
    <button
      class="item"
      role="menuitem"
      onclick={() => {
        p.onClose();
        p.onClear();
      }}
    >
      <Trash2 size={18} /><span class="txt">{t('recent.clear')}</span>
    </button>
  {/if}
</div>

<style>
  .menu {
    position: absolute;
    top: calc(var(--toolbar-h) + env(safe-area-inset-top) - 2px);
    z-index: 90;
    width: min(380px, calc(100vw - 16px));
    max-height: min(70vh, 560px);
    overflow-y: auto;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    box-shadow: var(--shadow);
    padding: 4px 0;
  }
  .title {
    padding: 8px 14px 4px;
    font-size: 11px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--text-muted);
  }
  .item {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    padding: 8px 14px;
    border: 0;
    background: transparent;
    text-align: left;
    cursor: pointer;
    color: var(--text);
  }
  .item:hover,
  .item:focus-visible {
    background: var(--surface-2);
    outline: none;
  }
  .item.current .name {
    color: var(--accent);
  }
  .txt {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .sub {
    font-size: 11px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .sep {
    height: 1px;
    margin: 4px 0;
    background: var(--border);
  }
  .empty {
    padding: 8px 14px;
    font-size: 13px;
  }
  @media (pointer: coarse) {
    .item {
      padding: 12px 14px;
    }
  }
</style>
