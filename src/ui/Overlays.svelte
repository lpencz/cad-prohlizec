<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright (C) 2026 CAD prohlížeč contributors -->
<!-- Průběh načítání, zvýraznění drag & drop a krátká oznámení. -->
<script lang="ts">
  import { FolderOpen, LoaderCircle } from '@lucide/svelte';
  import { t } from '../i18n';
  import type { LoadStage } from '../worker/protocol';

  interface Props {
    loading: { stage: LoadStage; fraction: number; name: string } | null;
    dragging: boolean;
    toast: string;
    /** Volitelná akce v oznámení (např. „Vrátit“). */
    toastAction?: { label: string; run: () => void } | null;
  }
  let { loading, dragging, toast, toastAction = null }: Props = $props();

  // Celkový průběh: čtení 0–10 %, parsování 10–70 %, geometrie 70–95 %, vykreslení 95–100 %
  const total = $derived.by(() => {
    if (!loading) return 0;
    const f = Math.max(0, Math.min(1, loading.fraction));
    switch (loading.stage) {
      case 'read':
        return f * 10;
      case 'convert':
        // Převod DWG neposílá průběh – pruh se jen animuje
        return 10;
      case 'parse':
        return 10 + f * 60;
      case 'build':
        return 70 + f * 25;
      default:
        return 95 + f * 5;
    }
  });
</script>

{#if loading}
  <div class="progress-backdrop" role="status" aria-live="polite">
    <div class="progress-card">
      <LoaderCircle size={28} class="spin" />
      <div class="name" title={loading.name}>{loading.name}</div>
      <div class="muted">{t(`progress.${loading.stage}`)}</div>
      {#if loading.stage === 'convert'}
        <div class="bar"><div class="fill indeterminate"></div></div>
      {:else}
        <div class="bar"><div class="fill" style:width={`${total}%`}></div></div>
        <div class="muted pct">{Math.round(total)} %</div>
      {/if}
    </div>
  </div>
{/if}

{#if dragging}
  <div class="drop">
    <div class="drop-inner">
      <FolderOpen size={48} />
      <div class="drop-title">{t('drop.title')}</div>
      <div class="muted">{t('drop.hint')}</div>
    </div>
  </div>
{/if}

{#if toast}
  <div class="toast" role="status">
    <span>{toast}</span>
    {#if toastAction}
      <button class="toast-action" onclick={toastAction.run}>{toastAction.label}</button>
    {/if}
  </div>
{/if}

<style>
  .progress-backdrop {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    background: rgba(0, 0, 0, 0.25);
    z-index: 50;
  }
  .progress-card {
    background: var(--surface);
    border-radius: 12px;
    box-shadow: var(--shadow);
    padding: 20px 24px;
    width: min(360px, calc(100% - 32px));
    text-align: center;
  }
  .name {
    margin-top: 8px;
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .bar {
    height: 6px;
    border-radius: 3px;
    background: var(--surface-2);
    margin-top: 12px;
    overflow: hidden;
  }
  .fill {
    height: 100%;
    background: var(--accent);
    transition: width 0.15s;
  }
  .pct {
    margin-top: 6px;
    font-size: 12px;
  }
  :global(.spin) {
    animation: spin 1s linear infinite;
    color: var(--accent);
  }
  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
  .drop {
    position: fixed;
    inset: 0;
    z-index: 90;
    padding: 16px;
    background: rgba(31, 111, 235, 0.1);
    pointer-events: none;
  }
  .drop-inner {
    height: 100%;
    border: 3px dashed var(--accent);
    border-radius: 16px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 8px;
    color: var(--accent);
    background: color-mix(in srgb, var(--surface) 75%, transparent);
  }
  .drop-title {
    font-size: 20px;
    font-weight: 600;
  }
  .toast {
    position: absolute;
    left: 50%;
    bottom: 56px;
    transform: translateX(-50%);
    background: var(--text);
    color: var(--surface);
    padding: 10px 16px;
    border-radius: 8px;
    box-shadow: var(--shadow);
    z-index: 60;
    width: max-content;
    max-width: min(560px, calc(100% - 32px));
    display: flex;
    align-items: center;
    gap: 14px;
  }
  .toast-action {
    border: 0;
    background: transparent;
    color: var(--accent-on-dark, #6cb4ff);
    font-weight: 700;
    cursor: pointer;
    padding: 4px 2px;
    white-space: nowrap;
  }
  .fill.indeterminate {
    width: 35%;
    animation: slide 1.1s ease-in-out infinite;
  }
  @keyframes slide {
    from {
      transform: translateX(-100%);
    }
    to {
      transform: translateX(290%);
    }
  }
</style>
