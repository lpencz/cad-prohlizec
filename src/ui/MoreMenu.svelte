<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright (C) 2026 CAD prohlížeč contributors -->
<!-- Nabídka „⋯“ s méně používanými příkazy lišty (úzký displej / mobil). -->
<script lang="ts" module>
  import type { Component } from 'svelte';

  export interface MoreItem {
    icon: Component<{ size?: number }>;
    label: string;
    onClick: () => void;
    disabled?: boolean;
    /** Přepínač (zaškrtnutí). */
    checked?: boolean;
    /** Oddělovač před položkou. */
    sep?: boolean;
  }
</script>

<script lang="ts">
  import { Check } from '@lucide/svelte';
  import { onMount } from 'svelte';
  import { t } from '../i18n';

  interface Props {
    items: MoreItem[];
    onClose: () => void;
  }
  let p: Props = $props();
  let menu: HTMLDivElement;

  onMount(() => {
    menu.querySelector<HTMLElement>('[role^=menuitem]:not(:disabled)')?.focus();
    const onDown = (e: PointerEvent) => {
      const target = e.target as Element;
      if (!menu.contains(target) && !target.closest?.('[aria-haspopup="menu"]')) p.onClose();
    };
    const id = setTimeout(() => window.addEventListener('pointerdown', onDown, true));
    return () => {
      clearTimeout(id);
      window.removeEventListener('pointerdown', onDown, true);
    };
  });

  function onKey(e: KeyboardEvent): void {
    const items = [...menu.querySelectorAll<HTMLElement>('[role^=menuitem]:not(:disabled)')];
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
<div class="menu" role="menu" tabindex="-1" bind:this={menu} onkeydown={onKey} aria-label={t('toolbar.more')}>
  {#each p.items as it (it.label)}
    {#if it.sep}<div class="sep"></div>{/if}
    <button
      class="item"
      role={it.checked === undefined ? 'menuitem' : 'menuitemcheckbox'}
      aria-checked={it.checked}
      disabled={it.disabled}
      onclick={() => {
        p.onClose();
        it.onClick();
      }}
    >
      <it.icon size={18} />
      <span class="txt">{it.label}</span>
      {#if it.checked}<Check size={16} />{/if}
    </button>
  {/each}
</div>

<style>
  .menu {
    position: absolute;
    top: calc(var(--toolbar-h) + env(safe-area-inset-top) - 2px);
    right: 6px;
    z-index: 90;
    min-width: 230px;
    max-width: calc(100vw - 12px);
    max-height: calc(100% - var(--toolbar-h) - 16px);
    overflow-y: auto;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    box-shadow: var(--shadow);
    padding: 4px 0;
  }
  .item {
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
    padding: 12px 16px;
    border: 0;
    background: transparent;
    text-align: left;
    cursor: pointer;
    color: var(--text);
  }
  .item:hover:not(:disabled),
  .item:focus-visible {
    background: var(--surface-2);
    outline: none;
  }
  .item:disabled {
    opacity: 0.4;
    cursor: default;
  }
  .txt {
    flex: 1;
  }
  .sep {
    height: 1px;
    margin: 4px 0;
    background: var(--border);
  }
</style>
