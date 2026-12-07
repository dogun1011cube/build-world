import type { GameCore } from '../core/game';
import { RESOURCES, RESOURCE_ORDER, fmt, type ResMap, type ResourceId } from '../data/resources';
import { iconURL } from '../art/icons';
import { drawSlimePortrait, drawSlime } from '../art/slimes';
import { drawBuilding } from '../art/buildings';
import { drawSphere } from '../art/space';
import type { SlimeId } from '../data/slimes';
import type { BuildingId } from '../data/buildings';
import type { BiomeId } from '../data/planets';

export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

export function ic(name: string, cls = 'ic'): string {
  return `<img class="${cls}" src="${iconURL(name)}" alt="">`;
}

const urlCache = new Map<string, string>();
function cached(key: string, gen: () => string): string {
  let u = urlCache.get(key);
  if (!u) {
    u = gen();
    urlCache.set(key, u);
  }
  return u;
}

export function slimeURL(species: SlimeId, evo: number, scale = 2): string {
  return cached(`s:${species}:${evo}:${scale}`, () => drawSlimePortrait(species, evo).toDataURL(scale));
}

export function slimeFrameURL(species: SlimeId, evo: number, frame: number, scale = 2): string {
  return cached(`sf:${species}:${evo}:${frame}:${scale}`, () => drawSlime(species, evo, frame).toDataURL(scale));
}

/** 건물 썸네일 — 잘라낸 픽셀 아트 */
export function buildingURL(type: BuildingId, tier = 0, scale = 0): string {
  return cached(`b:${type}:${tier}:${scale}`, () => {
    const art = drawBuilding(type, tier);
    const bb = art.pc.bounds();
    if (!bb) return art.pc.toDataURL(1);
    // 0이면 썸네일(60×60)에 맞는 정수 배율 — 넘치면 CSS가 축소
    if (!scale) scale = Math.max(1, Math.round(Math.min(60 / bb.w, 60 / bb.h)));
    const c = document.createElement('canvas');
    c.width = bb.w * scale;
    c.height = bb.h * scale;
    const g = c.getContext('2d')!;
    g.imageSmoothingEnabled = false;
    g.drawImage(art.pc.toCanvas(1), bb.x, bb.y, bb.w, bb.h, 0, 0, bb.w * scale, bb.h * scale);
    return c.toDataURL();
  });
}

export function planetURL(biome: BiomeId, r: number, seed: number, scale = 2): string {
  return cached(`p:${biome}:${r}:${seed}:${scale}`, () => drawSphere(biome, r, seed).toDataURL(scale));
}

/** 비용 표시 — 부족한 자원은 빨갛게, 저장 한도 초과는 주황 */
export function costHTML(core: GameCore, cost: ResMap, opts: { noCheck?: boolean } = {}): string {
  const parts: string[] = [];
  for (const r of RESOURCE_ORDER) {
    const v = cost[r];
    if (!v) continue;
    const have = core.res.get(r);
    const cap = core.res.cap(r);
    const cls = opts.noCheck ? '' : v > cap ? 'cap' : have < v ? 'no' : '';
    parts.push(`<span class="${cls}" title="${RESOURCES[r].name}${v > cap ? ' — 저장 한도 초과! 저장 건물이 필요해요' : ''}">${ic(r)}${fmt(v)}</span>`);
  }
  return parts.length ? `<div class="costs">${parts.join('')}</div>` : '<div class="costs"><span>무료</span></div>';
}

export function rateHTML(m: ResMap, cls: 'prod' | 'cons', per = '/초'): string {
  const parts: string[] = [];
  for (const [k, v] of Object.entries(m)) {
    if (!v) continue;
    const n = Math.abs(v as number);
    parts.push(`${ic(k)}${cls === 'prod' ? '+' : '-'}${n < 0.1 ? n.toFixed(2) : fmt(n)}${per}`);
  }
  return parts.length ? `<span class="${cls}">${parts.join(' ')}</span>` : '';
}

export function resName(r: ResourceId) {
  return RESOURCES[r].name;
}

export function pct(v: number): string {
  return `${v >= 0 ? '+' : ''}${Math.round(v * 100)}%`;
}

export function bar(v: number, cls = ''): string {
  return `<div class="pbar ${cls}"><i style="width:${Math.max(0, Math.min(100, v * 100)).toFixed(1)}%"></i></div>`;
}

export function rarityStars(r: number): string {
  return `<span class="stars">${'★'.repeat(r + 1)}</span>`;
}
