<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright (C) 2026 CAD prohlížeč contributors -->
<script lang="ts">
  import { t } from '../i18n';
  import { APP_VERSION, BUILD_TIME, LIBRARIES, LICENSE_URL, SOURCE_URL } from './licenses';

  let { onClose }: { onClose: () => void } = $props();
  const built = BUILD_TIME.toLocaleString('cs-CZ', { dateStyle: 'long', timeStyle: 'short' });
</script>

<div class="dialog-backdrop" role="presentation" onclick={(e) => e.target === e.currentTarget && onClose()}>
  <div class="dialog" role="dialog" aria-modal="true" aria-labelledby="about-title">
    <div class="head">
      <img src="{import.meta.env.BASE_URL}icon.svg" alt="" width="48" height="48" />
      <div>
        <h2 id="about-title">{t('app.name')}</h2>
        <div class="muted">{t('about.version', { version: APP_VERSION })}</div>
        <div class="muted small">{t('about.built', { date: built })}</div>
      </div>
    </div>
    <p>{t('about.description')}</p>

    <h3>{t('about.license')}: GPL-3.0-or-later</h3>
    <p class="small">{t('about.licenseText')}</p>
    <p class="links">
      <a href={LICENSE_URL} target="_blank" rel="noreferrer">{t('about.licenseLink')}</a>
      <a href={SOURCE_URL} target="_blank" rel="noreferrer">{t('about.source')}</a>
    </p>

    <h3>{t('about.libraries')}</h3>
    <table>
      <thead>
        <tr><th>{t('about.library')}</th><th>{t('about.purpose')}</th><th>{t('about.licenseCol')}</th></tr>
      </thead>
      <tbody>
        {#each LIBRARIES as lib (lib.name)}
          <tr>
            <td><a href={lib.url} target="_blank" rel="noreferrer">{lib.name}</a></td>
            <td class="muted">{lib.purpose}</td>
            <td>{lib.license}</td>
          </tr>
        {/each}
      </tbody>
    </table>
    <div class="actions">
      <button class="btn primary" onclick={onClose}>{t('about.close')}</button>
    </div>
  </div>
</div>

<style>
  .head {
    display: flex;
    gap: 14px;
    align-items: center;
  }
  .head h2 {
    margin: 0;
  }
  h3 {
    font-size: 14px;
    margin: 18px 0 6px;
  }
  .small {
    font-size: 12px;
    line-height: 1.5;
  }
  .links {
    display: flex;
    gap: 16px;
    flex-wrap: wrap;
  }
  a {
    color: var(--accent);
  }
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 13px;
  }
  th,
  td {
    text-align: left;
    padding: 6px 8px;
    border-bottom: 1px solid var(--border);
    vertical-align: top;
  }
  th {
    font-weight: 600;
  }
</style>
