import type { GameCore } from '../core/game';
import { RESOURCES, RESOURCE_ORDER, fmt, type ResMap, type ResourceId } from '../data/resources';
import { iconURL } from '../art/icons';
import { drawSlimePortrait, drawSlime } from '../art/slimes';
import { drawBuilding } from '../art/buildings';
import { drawOrnament, drawDeco, drawTile } from '../art/terrain';
import type { DecoKind, TerrainKind } from '../data/planets';
import { drawSphere, drawShip, drawBoss } from '../art/space';
import type { SlimeId } from '../data/slimes';
import type { BuildingId } from '../data/buildings';
import type { BiomeId } from '../data/planets';

export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/**
 * 요소의 내용을 html과 같게 만들되, 바뀐 부분만 고칩니다.
 * innerHTML로 통째로 바꾸면 스크롤(관성)이 끊기고 그림이 매번 다시 디코딩되므로,
 * 주기적으로 갱신하는 패널은 이 함수를 씁니다. 바뀐 게 없으면 DOM을 전혀 건드리지 않습니다.
 */
export function morph(target: Element, html: string): void {
  const tpl = document.createElement('template');
  tpl.innerHTML = html;
  morphChildren(target, tpl.content);
}

function morphChildren(from: Node, to: Node) {
  const next = Array.from(to.childNodes);
  for (let i = 0; i < next.length; i++) {
    const nb = next[i];
    const na = from.childNodes[i];
    if (!na) {
      from.appendChild(nb);
      continue;
    }
    if (na.nodeType !== nb.nodeType || na.nodeName !== nb.nodeName) {
      from.replaceChild(nb, na);
      continue;
    }
    if (na.nodeType !== Node.ELEMENT_NODE) {
      if (na.nodeValue !== nb.nodeValue) na.nodeValue = nb.nodeValue;
      continue;
    }
    const ea = na as Element;
    const eb = nb as Element;
    for (const { name } of Array.from(ea.attributes)) if (!eb.hasAttribute(name)) ea.removeAttribute(name);
    for (const { name, value } of Array.from(eb.attributes)) if (ea.getAttribute(name) !== value) ea.setAttribute(name, value);
    if (ea instanceof HTMLInputElement) {
      // 체크박스·슬라이더는 게임 상태를 따르고, 글자 입력칸은 사용자가 친 값을 유지
      const ib = eb as HTMLInputElement;
      if (ea.type === 'checkbox' || ea.type === 'radio') ea.checked = ib.hasAttribute('checked');
      else if (ea.type === 'range' && document.activeElement !== ea) ea.value = ib.getAttribute('value') ?? ea.value;
      continue;
    }
    if (ea instanceof HTMLTextAreaElement) continue;
    morphChildren(ea, eb);
  }
  while (from.childNodes.length > next.length) from.removeChild(from.lastChild!);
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

/** 장식물·나무·바닥 썸네일 */
export function terraURL(kind: 'orn' | 'deco' | 'tile', id: string, scale = 2): string {
  return cached(`t:${kind}:${id}:${scale}`, () => {
    const art = kind === 'orn' ? drawOrnament(id) : kind === 'deco' ? drawDeco(id as DecoKind, 1) : drawTile(id as TerrainKind, 1, 0);
    const bb = art.pc.bounds();
    if (!bb) return art.pc.toDataURL(scale);
    const c = document.createElement('canvas');
    c.width = bb.w * scale;
    c.height = bb.h * scale;
    const g = c.getContext('2d')!;
    g.imageSmoothingEnabled = false;
    g.drawImage(art.pc.toCanvas(1), bb.x, bb.y, bb.w, bb.h, 0, 0, bb.w * scale, bb.h * scale);
    return c.toDataURL();
  });
}

export function shipURL(type: string, scale = 2): string {
  return cached(`sh:${type}:${scale}`, () => drawShip(type as never).toDataURL(scale));
}

export function bossURL(id: string, scale = 1): string {
  return cached(`boss:${id}:${scale}`, () => drawBoss(id, false).toDataURL(scale));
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
