<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright (C) 2026 CAD prohlížeč contributors -->
<!-- Dialog exportu a tisku: formát (jen export), rozsah, papír / rozlišení, barvy, tloušťky čar. -->
<script lang="ts">
  import { Download, Printer } from '@lucide/svelte';
  import {
    type ExportFormat,
    type ExportOptions,
    GIF_MAX,
    type Orientation,
    type PaperSize,
    RASTER_SIZES,
  } from '../core/export/options';
  import type { ExportStage } from '../exportRunner';
  import { t } from '../i18n';

  interface Props {
    /** print = tisk (bez volby formátu, vždy na papír). */
    mode?: 'export' | 'print';
    options: ExportOptions;
    isPaper: boolean;
    layoutName: string;
    busy: { stage: ExportStage; fraction: number } | null;
    onExport: (o: ExportOptions) => void;
    onClose: () => void;
  }
  let p: Props = $props();

  // Pracovní kopie voleb (uloží se až při exportu)
  // svelte-ignore state_referenced_locally
  let o = $state<ExportOptions>({ ...p.options });
  const formats: ExportFormat[] = ['pdf', 'png', 'jpg', 'gif'];
  const papers = $derived<PaperSize[]>([...(p.isPaper ? (['layout'] as PaperSize[]) : []), 'A4', 'A3', 'A2', 'A1', 'A0']);
  const orientations: Orientation[] = ['auto', 'portrait', 'landscape'];
  const printing = $derived(p.mode === 'print');
  const raster = $derived(!printing && o.format !== 'pdf');
  // Model nemá „list“ – volba „podle rozvržení“ se nahradí A3
  $effect(() => {
    if (!p.isPaper && o.paper === 'layout') o.paper = 'A3';
  });
  $effect(() => {
    if (o.format === 'gif' && o.longSide > GIF_MAX) o.longSide = GIF_MAX;
  });

  const percent = $derived(p.busy ? Math.round(p.busy.fraction * 100) : 0);

  function submit(e: Event): void {
    e.preventDefault();
    if (!p.busy) p.onExport($state.snapshot(o));
  }
</script>

<div class="dialog-backdrop" role="presentation" onclick={(e) => e.target === e.currentTarget && !p.busy && p.onClose()}>
  <div class="dialog export" role="dialog" aria-modal="true" aria-labelledby="exp-title">
  <form onsubmit={submit}>
    <h2 id="exp-title">
      {#if printing}<Printer size={20} /> {t('print.title')}{:else}<Download size={20} /> {t('export.title')}{/if}
    </h2>

    <fieldset disabled={!!p.busy}>
      {#if !printing}
      <div class="row">
        <span class="label">{t('export.format')}</span>
        <div class="seg" role="radiogroup" aria-label={t('export.format')}>
          {#each formats as f (f)}
            <button
              type="button"
              role="radio"
              aria-checked={o.format === f}
              class:on={o.format === f}
              onclick={() => (o.format = f)}>{f.toUpperCase()}</button
            >
          {/each}
        </div>
        <span class="hint muted">{t(`export.formatHint.${o.format}`)}</span>
      </div>
      {/if}

      <div class="row">
        <span class="label">{t('export.range')}</span>
        <div class="seg" role="radiogroup" aria-label={t('export.range')}>
          <button type="button" role="radio" aria-checked={o.range === 'extents'} class:on={o.range === 'extents'} onclick={() => (o.range = 'extents')}>
            {p.isPaper ? t('export.rangeSheet') : t('export.rangeExtents')}
          </button>
          <button type="button" role="radio" aria-checked={o.range === 'view'} class:on={o.range === 'view'} onclick={() => (o.range = 'view')}>
            {t('export.rangeView')}
          </button>
        </div>
      </div>

      {#if !raster}
        <div class="row two">
          <label>
            <span class="label">{t('export.paper')}</span>
            <select bind:value={o.paper}>
              {#each papers as ps (ps)}
                <option value={ps}>{ps === 'layout' ? t('export.paperLayout') : ps}</option>
              {/each}
            </select>
          </label>
          <label>
            <span class="label">{t('export.orientation')}</span>
            <select bind:value={o.orientation} disabled={o.paper === 'layout'}>
              {#each orientations as or (or)}
                <option value={or}>{t(`export.orient.${or}`)}</option>
              {/each}
            </select>
          </label>
        </div>
      {:else}
        <div class="row two">
          <label>
            <span class="label">{t('export.resolution')}</span>
            <select bind:value={o.longSide}>
              {#each RASTER_SIZES as s (s)}
                <option value={s} disabled={o.format === 'gif' && s > GIF_MAX}>{t('export.px', { size: s })}</option>
              {/each}
            </select>
          </label>
          <label>
            <span class="label">{t('export.background')}</span>
            <select bind:value={o.darkBackground}>
              <option value={false}>{t('export.bgWhite')}</option>
              <option value={true}>{t('export.bgDark')}</option>
            </select>
          </label>
        </div>
      {/if}

      <div class="row two">
        <label>
          <span class="label">{t('export.colors')}</span>
          <select bind:value={o.mono}>
            <option value={false}>{t('export.colorsColor')}</option>
            <option value={true}>{t('export.colorsMono')}</option>
          </select>
        </label>
        <label class="check">
          <input type="checkbox" bind:checked={o.lineweights} />
          {t('export.lineweights')}
        </label>
      </div>
    </fieldset>

    <p class="muted note">{t(printing ? 'print.note' : 'export.note', { layout: p.layoutName })}</p>

    {#if p.busy}
      <div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow={percent}>
        <div class="bar" class:indeterminate={p.busy.stage === 'encode'} style:width={p.busy.stage === 'encode' ? '' : `${percent}%`}></div>
      </div>
      <p class="muted status">
        {p.busy.stage === 'encode' ? t(printing ? 'print.preparing' : 'export.encoding') : t('export.rendering', { percent })}
      </p>
    {/if}

    <div class="actions">
      <button type="button" class="btn" onclick={p.onClose} disabled={!!p.busy}>{t('common.cancel')}</button>
      <button type="submit" class="btn primary" disabled={!!p.busy}>{t(printing ? 'print.run' : 'export.run')}</button>
    </div>
  </form>
  </div>
</div>

<style>
  .export {
    width: min(460px, calc(100vw - 24px));
  }
  h2 {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  fieldset {
    border: 0;
    margin: 0;
    padding: 0;
    min-width: 0;
  }
  .row {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin-bottom: 14px;
  }
  .row.two {
    flex-direction: row;
    gap: 12px;
    align-items: flex-end;
  }
  .row.two > label {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .label {
    font-size: 12px;
    font-weight: 600;
    color: var(--text-muted);
  }
  .hint {
    font-size: 12px;
  }
  .seg {
    display: flex;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    overflow: hidden;
  }
  .seg button {
    flex: 1;
    min-height: 36px;
    border: 0;
    border-right: 1px solid var(--border);
    background: var(--surface);
    color: var(--text);
    font: inherit;
    font-size: 13px;
    cursor: pointer;
    padding: 0 8px;
  }
  .seg button:last-child {
    border-right: 0;
  }
  .seg button.on {
    background: var(--accent);
    color: #fff;
    font-weight: 600;
  }
  select {
    min-height: 36px;
    width: 100%;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--text);
    font: inherit;
    font-size: 13px;
    padding: 0 8px;
  }
  .check {
    flex-direction: row !important;
    align-items: center;
    gap: 8px !important;
    min-height: 36px;
    font-size: 13px;
    cursor: pointer;
  }
  .check input {
    width: 18px;
    height: 18px;
  }
  .note {
    font-size: 12px;
    margin: 0 0 10px;
  }
  .progress {
    position: relative;
    height: 6px;
    border-radius: 3px;
    background: var(--surface-2);
    overflow: hidden;
  }
  .bar {
    height: 100%;
    background: var(--accent);
    transition: width 0.15s;
  }
  .bar.indeterminate {
    width: 35%;
    animation: slide 1.1s ease-in-out infinite;
  }
  @keyframes slide {
    from {
      transform: translateX(-100%);
    }
    to {
      transform: translateX(300%);
    }
  }
  .status {
    font-size: 12px;
    margin: 6px 0 0;
  }
</style>
