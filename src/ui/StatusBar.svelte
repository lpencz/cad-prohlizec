<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright (C) 2026 CAD prohlížeč contributors -->
<script lang="ts">
  import { formatNumber, t } from '../i18n';

  interface Props {
    cursor: [number, number] | null;
    fileName: string;
    layoutName: string;
    units: number;
    entityCount: number;
  }
  let { cursor, fileName, layoutName, units, entityCount }: Props = $props();
  const unitLabel = $derived(t(`status.units.${units}`, { defaultValue: '' }));
</script>

<footer class="status">
  <span class="coords">
    {#if cursor}
      X: {formatNumber(cursor[0])} &nbsp; Y: {formatNumber(cursor[1])} {unitLabel}
    {:else}
      &nbsp;
    {/if}
  </span>
  <span class="file" title={fileName}>{fileName || t('status.noFile')}</span>
  {#if fileName}
    <span class="muted">{t('status.entities', { count: entityCount.toLocaleString('cs-CZ') })}</span>
    <span class="layout">{layoutName}</span>
  {/if}
</footer>

<style>
  .status {
    /* Na Androidu (zobrazení od okraje k okraji) nad systémovým navigačním pruhem */
    box-sizing: content-box;
    height: var(--status-h);
    display: flex;
    align-items: center;
    gap: 16px;
    padding: 0 10px env(safe-area-inset-bottom);
    background: var(--surface);
    border-top: 1px solid var(--border);
    font-size: 12px;
    white-space: nowrap;
    overflow: hidden;
    flex-shrink: 0;
  }
  .coords {
    font-variant-numeric: tabular-nums;
    min-width: 260px;
  }
  .file {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .layout {
    font-weight: 600;
  }
  @media (pointer: coarse), (max-width: 640px) {
    .coords {
      display: none;
    }
  }
</style>
