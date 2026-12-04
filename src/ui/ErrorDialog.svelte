<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright (C) 2026 CAD prohlížeč contributors -->
<script lang="ts">
  import { FileX } from '@lucide/svelte';
  import { t } from '../i18n';

  interface Props {
    code: string;
    detail?: string;
    fileName: string;
    onClose: () => void;
    /** Nabídnout odebrání ze seznamu nedávných (soubor chybí). */
    onRemoveRecent?: () => void;
  }
  let { code, detail, fileName, onClose, onRemoveRecent }: Props = $props();
  const message = $derived(t(`errors.${code}`, { detail: detail ?? '', defaultValue: t('errors.internal') }));
</script>

<div class="dialog-backdrop" role="presentation" onclick={(e) => e.target === e.currentTarget && onClose()}>
  <div class="dialog" role="alertdialog" aria-modal="true" aria-labelledby="err-title">
    <h2 id="err-title"><FileX size={22} /> {t('errors.title')}</h2>
    <p><strong>{fileName}</strong></p>
    <p>{message}</p>
    {#if detail && code !== 'dwgNotAvailable' && code !== 'unsupportedDwgVersion'}
      <details>
        <summary class="muted">{t('errors.details')}</summary>
        <code>{detail}</code>
      </details>
    {/if}
    <div class="actions">
      {#if onRemoveRecent}
        <button class="btn" onclick={onRemoveRecent}>{t('errors.removeFromRecent')}</button>
      {/if}
      <button class="btn primary" onclick={onClose}>{t('errors.close')}</button>
    </div>
  </div>
</div>

<style>
  h2 {
    display: flex;
    align-items: center;
    gap: 8px;
    color: var(--danger);
  }
  code {
    display: block;
    margin-top: 6px;
    font-size: 12px;
    white-space: pre-wrap;
    word-break: break-word;
  }
</style>
