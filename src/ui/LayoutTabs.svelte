<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright (C) 2026 CAD prohlížeč contributors -->
<script lang="ts">
  import { t } from '../i18n';

  interface Props {
    layouts: { name: string; isModel: boolean }[];
    current: number;
    onSelect: (i: number) => void;
  }
  let { layouts, current, onSelect }: Props = $props();
</script>

{#if layouts.length > 1}
  <nav class="tabs" aria-label={t('status.layout')}>
    {#each layouts as l, i (i)}
      <button class="tab" class:active={i === current} onclick={() => onSelect(i)}>
        {l.isModel ? t('layouts.model') : l.name}
      </button>
    {/each}
  </nav>
{/if}

<style>
  .tabs {
    display: flex;
    gap: 2px;
    padding: 0 6px;
    background: var(--surface-2);
    border-top: 1px solid var(--border);
    overflow-x: auto;
    scrollbar-width: thin;
    flex-shrink: 0;
  }
  .tab {
    border: 0;
    background: transparent;
    padding: 6px 14px;
    cursor: pointer;
    border-bottom: 2px solid transparent;
    white-space: nowrap;
    color: var(--text-muted);
  }
  .tab.active {
    color: var(--text);
    border-bottom-color: var(--accent);
    background: var(--surface);
  }
  @media (pointer: coarse) {
    .tab {
      padding: 10px 16px;
    }
  }
</style>
