<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright (C) 2026 CAD prohlížeč contributors -->
<!-- Zvýraznění nalezených textů nad výkresem (SVG v pixelech obrazovky). -->
<script lang="ts">
  import type { SearchHit } from '../core/search';
  import type { Viewer } from '../render/Viewer';

  interface Props {
    viewer: Viewer | null;
    /** Nálezy v aktuálním rozvržení. */
    hits: SearchHit[];
    active: SearchHit | null;
    /** Mění se při každé změně pohledu. */
    viewTick: number;
  }
  let p: Props = $props();

  const MAX_DRAWN = 2000;
  const MIN_PX = 8;

  interface Shape {
    key: number;
    points: string;
    /** Příliš malý text – kreslí se značka. */
    marker: [number, number] | null;
    active: boolean;
  }

  const shapes = $derived.by((): Shape[] => {
    void p.viewTick;
    const v = p.viewer;
    if (!v) return [];
    const { width, height } = v.size;
    const out: Shape[] = [];
    const draw = (h: SearchHit, active: boolean) => {
      const q = h.entry.quad;
      const pts: [number, number][] = [];
      for (let i = 0; i < 8; i += 2) pts.push(v.worldToScreen(q[i], q[i + 1]));
      const xs = pts.map((x) => x[0]);
      const ys = pts.map((x) => x[1]);
      const minX = Math.min(...xs);
      const maxX = Math.max(...xs);
      const minY = Math.min(...ys);
      const maxY = Math.max(...ys);
      if (maxX < -20 || minX > width + 20 || maxY < -20 || minY > height + 20) return;
      const small = maxX - minX < MIN_PX && maxY - minY < MIN_PX;
      out.push({
        key: h.index,
        points: pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' '),
        marker: small ? [(minX + maxX) / 2, (minY + maxY) / 2] : null,
        active,
      });
    };
    let n = 0;
    for (const h of p.hits) {
      if (h === p.active) continue;
      if (++n > MAX_DRAWN) break;
      draw(h, false);
    }
    if (p.active) draw(p.active, true);
    return out;
  });
</script>

<svg class="hl" aria-hidden="true">
  {#each shapes as s (s.key)}
    {#if s.marker}
      <circle cx={s.marker[0]} cy={s.marker[1]} r={s.active ? 7 : 5} class:active={s.active} />
    {:else}
      <polygon points={s.points} class:active={s.active} />
    {/if}
  {/each}
</svg>

<style>
  .hl {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
    overflow: hidden;
    z-index: 5;
  }
  polygon,
  circle {
    fill: rgba(255, 213, 74, 0.28);
    stroke: rgba(255, 179, 0, 0.9);
    stroke-width: 1.5;
    stroke-linejoin: round;
  }
  polygon.active,
  circle.active {
    fill: rgba(255, 120, 0, 0.25);
    stroke: #ff6a00;
    stroke-width: 2.5;
  }
</style>
