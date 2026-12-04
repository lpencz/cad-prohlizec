<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright (C) 2026 CAD prohlížeč contributors -->
<!--
  Popisky tlačítek na dotykových displejích: podržením prstu na tlačítku s popiskem (title)
  se zobrazí jeho název. Tlačítko se po podržení nespustí – podržení slouží jen k zjištění,
  co tlačítko dělá. Myš používá běžné popisky prohlížeče.
-->
<script lang="ts">
  import { onMount } from 'svelte';

  const HOLD_MS = 450;
  const SHOW_MS = 1800;
  const MOVE_PX = 10;

  let tip = $state<{ text: string; x: number; y: number; below: boolean } | null>(null);

  onMount(() => {
    let timer = 0;
    let hideTimer = 0;
    let start: { x: number; y: number } | null = null;
    // Po zobrazení popisku spolknout následující klik (téhož gesta)
    let suppress = false;

    const down = (e: PointerEvent) => {
      suppress = false;
      if (e.pointerType === 'mouse') return;
      const el = (e.target as Element | null)?.closest<HTMLElement>('button[title], [data-tip]');
      // Klávesová zkratka v závorce na dotyku nic neříká: „Hladiny (Ctrl+L)“ → „Hladiny“
      const text = (el?.dataset.tip ?? el?.title)?.replace(/\s*\((Ctrl\+[^)]*|F\d*|[+−-]|Esc)\)$/, '');
      if (!el || !text) return;
      start = { x: e.clientX, y: e.clientY };
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        const r = el.getBoundingClientRect();
        const below = r.top < window.innerHeight / 2;
        const x = Math.min(window.innerWidth - 12, Math.max(12, r.left + r.width / 2));
        tip = { text, x, y: below ? r.bottom + 8 : r.top - 8, below };
        suppress = true;
        navigator.vibrate?.(8);
      }, HOLD_MS);
    };
    const move = (e: PointerEvent) => {
      if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > MOVE_PX) clearTimeout(timer);
    };
    const up = () => {
      clearTimeout(timer);
      start = null;
      if (tip) {
        clearTimeout(hideTimer);
        hideTimer = window.setTimeout(() => (tip = null), SHOW_MS);
      }
    };
    const click = (e: MouseEvent) => {
      if (!suppress) return;
      suppress = false;
      e.preventDefault();
      e.stopPropagation();
    };
    // Dlouhý stisk na Androidu jinak otevře kontextovou nabídku / výběr textu
    const ctx = (e: Event) => {
      if ((e.target as Element | null)?.closest?.('button')) e.preventDefault();
    };
    const opts = { capture: true };
    window.addEventListener('pointerdown', down, opts);
    window.addEventListener('pointermove', move, opts);
    window.addEventListener('pointerup', up, opts);
    window.addEventListener('pointercancel', up, opts);
    window.addEventListener('click', click, opts);
    window.addEventListener('contextmenu', ctx, opts);
    return () => {
      clearTimeout(timer);
      clearTimeout(hideTimer);
      window.removeEventListener('pointerdown', down, opts);
      window.removeEventListener('pointermove', move, opts);
      window.removeEventListener('pointerup', up, opts);
      window.removeEventListener('pointercancel', up, opts);
      window.removeEventListener('click', click, opts);
      window.removeEventListener('contextmenu', ctx, opts);
    };
  });
</script>

{#if tip}
  <div class="tip" class:below={tip.below} role="tooltip" style:left="{tip.x}px" style:top="{tip.y}px">{tip.text}</div>
{/if}

<style>
  .tip {
    position: fixed;
    z-index: 200;
    transform: translate(-50%, -100%);
    max-width: min(280px, calc(100vw - 24px));
    padding: 6px 10px;
    border-radius: 6px;
    background: rgba(20, 22, 26, 0.92);
    color: #fff;
    font-size: 13px;
    line-height: 1.3;
    text-align: center;
    pointer-events: none;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.3);
  }
  .tip.below {
    transform: translate(-50%, 0);
  }
</style>
