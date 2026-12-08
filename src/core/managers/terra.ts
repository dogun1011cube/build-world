import type { GameCore } from '../game';
import type { BuildingInst, PlanetState } from '../state';
import { BUILDINGS } from '../../data/buildings';
import { BIOMES } from '../../data/planets';
import { RESOURCES, type ResMap } from '../../data/resources';
import { GRID, type TileInfo } from './planet';
import {
  TOOLS, ORNAMENTS, PLANT_TREE, BEAUTY, BEAUTY_TIERS, beautyTier, ORN_COST_SCALE, ROAD_BASE, ROAD_PER, ROAD_MAX, NATURE_DECOS,
  type TerraTool, type OrnId, type BeautyTier,
} from '../../data/terra';

export interface BeautyInfo {
  score: number;
  tier: number;
  /** 자연물·물 점수 (상한 적용 후) */
  nature: number;
  orn: number;
  homes: number;
  industry: number;
  /** 자연물 점수 상한 */
  cap: number;
}

export interface RoadBonus {
  /** 같은 길에 이어진 건물 수 (자기 포함) */
  n: number;
  bonus: number;
}

/** 행성 꾸미기 — 지형 도구, 장식물, 길 보너스, 아름다움 */
export class TerraManager {
  private ver = 0;
  private roadCache = new Map<string, { ver: number; p: PlanetState; map: Map<number, RoadBonus> }>();
  private beautyCache = new Map<string, { ver: number; p: PlanetState; info: BeautyInfo }>();
  private lastTier = new Map<string, number>();

  constructor(private core: GameCore) {
    const bump = () => this.ver++;
    for (const e of ['buildings', 'buildingPlaced', 'buildingRemoved', 'planetExpanded', 'planet', 'terrain'] as const) core.events.on(e, bump);
  }

  /** 상태를 통째로 바꿨을 때 (불러오기 등) */
  reset() {
    this.ver++;
    this.lastTier.clear();
  }

  // ───────── 비용 ─────────

  toolCost(tool: TerraTool): ResMap {
    return TOOLS[tool].cost(this.core.state.stage);
  }

  ornCount(p: PlanetState, id: OrnId): number {
    let n = 0;
    for (const v of Object.values(p.edits)) if (v === 'o:' + id) n++;
    return n;
  }

  ornCost(id: OrnId, p: PlanetState): ResMap {
    const m = Math.pow(ORN_COST_SCALE, this.ornCount(p, id));
    const out: ResMap = {};
    for (const [k, v] of Object.entries(ORNAMENTS[id].cost)) out[k as keyof ResMap] = Math.ceil((v as number) * m);
    return out;
  }

  // ───────── 도구 ─────────

  private occupied(p: PlanetState, t: TileInfo): boolean {
    return !!this.core.planets.buildingAt(p, t.x, t.y);
  }

  /** 도구를 이 칸에 쓸 수 없는 이유 (쓸 수 있으면 null) */
  toolError(tool: TerraTool, p: PlanetState, x: number, y: number): string | null {
    const def = TOOLS[tool];
    if (this.core.state.stage < def.stage) return `${def.name}는 ${def.stage}단계부터 쓸 수 있어요`;
    const pm = this.core.planets;
    const t = pm.tile(p, x, y);
    if (!t || !pm.isLand(p, t)) return '섬 밖이에요';
    if (t.dep) return '자원 광상은 바꿀 수 없어요';
    if (this.occupied(p, t)) return '건물이 있어요';
    const deco = pm.hasDeco(p, t);
    const planted = t.edit?.startsWith('n:') ?? false;
    switch (tool) {
      case 'tree':
      case 'flower':
        if (t.water) return '물 위에는 심을 수 없어요';
        if (t.orn || t.terrain === 'road' || deco) return '이미 무언가 있어요 — 먼저 치워 주세요';
        return null;
      case 'road':
        if (t.water) return '물 위에는 길을 깔 수 없어요';
        if (t.terrain === 'road') return '이미 길이에요';
        if (t.orn || planted) return '장식이 있어요 — 먼저 치워 주세요';
        return null;
      case 'pond':
        if (t.water) return '이미 물이에요';
        if (t.orn || t.terrain === 'road' || planted) return '장식이 있어요 — 먼저 치워 주세요';
        if (t.d < 1.2) return '섬 한가운데는 팔 수 없어요';
        return null;
      case 'fill':
        if (!t.water) return '물이 아니에요';
        return null;
      case 'clear':
        if (t.orn || t.terrain === 'road' || deco || t.edit === 'w') return null;
        return '치울 것이 없어요';
    }
  }

  /** 원래 물이던 칸에서 꾸미기를 지우면 메운 땅으로 남김 */
  private unset(p: PlanetState, idx: number) {
    const base = this.core.planets.baseTiles(p)[idx];
    if (base?.water) p.edits[idx] = 'l';
    else delete p.edits[idx];
  }

  private changed(p: PlanetState, tiles: number[]) {
    this.core.planets.editsChanged(p);
    this.ver++;
    this.core.markDirty();
    this.core.events.emit('terrain', { planet: p.id, tiles });
    this.checkTier(p);
  }

  /** 도구 사용. 성공하면 true */
  apply(tool: TerraTool, p: PlanetState, x: number, y: number, quiet = false): boolean {
    const err = this.toolError(tool, p, x, y);
    if (err) {
      if (!quiet) this.core.toast({ text: err, kind: 'warn' });
      return false;
    }
    const cost = this.toolCost(tool);
    if (!this.core.res.spend(cost)) {
      if (!quiet) this.core.toast({ text: '자원이 부족해요', kind: 'warn' });
      return false;
    }
    const pm = this.core.planets;
    const t = pm.tile(p, x, y)!;
    const st = this.core.state;
    const clearWild = () => {
      if (pm.hasDeco(p, t) && !t.edit?.startsWith('n:')) {
        p.cleared.push(t.idx);
        this.core.res.add({ bio: 3 });
      }
    };
    switch (tool) {
      case 'tree': {
        const list = PLANT_TREE[p.biome];
        p.edits[t.idx] = 'n:' + list[(t.x * 7 + t.y * 3) % list.length];
        st.stats.planted = (st.stats.planted ?? 0) + 1;
        break;
      }
      case 'flower':
        p.edits[t.idx] = 'n:flowers';
        st.stats.planted = (st.stats.planted ?? 0) + 1;
        break;
      case 'road':
        clearWild();
        p.edits[t.idx] = 'r';
        st.stats.roads = (st.stats.roads ?? 0) + 1;
        break;
      case 'pond':
        clearWild();
        if (t.edit === 'l') delete p.edits[t.idx];
        else p.edits[t.idx] = 'w';
        break;
      case 'fill':
        if (t.edit === 'w') delete p.edits[t.idx];
        else p.edits[t.idx] = 'l';
        break;
      case 'clear': {
        if (t.orn) {
          const refund: ResMap = {};
          for (const [k, v] of Object.entries(ORNAMENTS[t.orn].cost)) refund[k as keyof ResMap] = Math.floor((v as number) * 0.5);
          this.unset(p, t.idx);
          this.core.res.add(refund);
        } else if (t.edit === 'r' || t.edit?.startsWith('n:')) this.unset(p, t.idx);
        else if (t.edit === 'w') delete p.edits[t.idx];
        else clearWild();
        break;
      }
    }
    this.changed(p, [t.idx]);
    if (!quiet) this.core.sfx(tool === 'clear' ? 'remove' : 'place');
    return true;
  }

  ornError(id: OrnId, p: PlanetState, x: number, y: number): string | null {
    const def = ORNAMENTS[id];
    if (this.core.state.stage < def.stage) return `${def.name}은(는) ${def.stage}단계부터 놓을 수 있어요`;
    const pm = this.core.planets;
    const t = pm.tile(p, x, y);
    if (!t || !pm.isLand(p, t)) return '섬 밖이에요';
    if (t.dep) return '자원 광상 위에는 놓을 수 없어요';
    if (t.water) return '물 위에는 놓을 수 없어요';
    if (this.occupied(p, t)) return '건물이 있어요';
    if (t.orn || t.terrain === 'road' || t.edit?.startsWith('n:')) return '이미 무언가 있어요 — 먼저 치워 주세요';
    return null;
  }

  placeOrnament(id: OrnId, p: PlanetState, x: number, y: number): boolean {
    const err = this.ornError(id, p, x, y);
    if (err) {
      this.core.toast({ text: err, kind: 'warn' });
      return false;
    }
    if (!this.core.res.spend(this.ornCost(id, p))) {
      this.core.toast({ text: '자원이 부족해요', kind: 'warn' });
      return false;
    }
    const pm = this.core.planets;
    const t = pm.tile(p, x, y)!;
    if (pm.hasDeco(p, t)) {
      p.cleared.push(t.idx);
      this.core.res.add({ bio: 3 });
    }
    p.edits[t.idx] = 'o:' + id;
    const st = this.core.state;
    st.stats.decor = (st.stats.decor ?? 0) + 1;
    this.changed(p, [t.idx]);
    this.core.sfx('place');
    return true;
  }

  /** 건물을 놓거나 옮길 때 그 자리의 길·심은 것·장식을 치움 (장식은 절반 환불) */
  clearFootprint(p: PlanetState, x: number, y: number, size: number) {
    const tiles: number[] = [];
    const pm = this.core.planets;
    for (let dy = 0; dy < size; dy++) {
      for (let dx = 0; dx < size; dx++) {
        const t = pm.tile(p, x + dx, y + dy);
        if (!t || !t.edit || t.edit === 'l' || t.edit === 'w') continue;
        if (t.orn) {
          const refund: ResMap = {};
          for (const [k, v] of Object.entries(ORNAMENTS[t.orn].cost)) refund[k as keyof ResMap] = Math.floor((v as number) * 0.5);
          this.core.res.add(refund);
        }
        this.unset(p, t.idx);
        tiles.push(t.idx);
      }
    }
    if (tiles.length) this.changed(p, tiles);
  }

  // ───────── 길 ─────────

  private roadMap(p: PlanetState): Map<number, RoadBonus> {
    const c = this.roadCache.get(p.id);
    if (c && c.ver === this.ver && c.p === p) return c.map;
    const pm = this.core.planets;
    const tiles = pm.tiles(p);
    const comp = new Map<number, number>();
    let nc = 0;
    const isRoad = (t: TileInfo | null) => !!t && t.terrain === 'road' && t.d <= p.radius;
    for (const t of tiles) {
      if (!isRoad(t) || comp.has(t.idx)) continue;
      const q = [t];
      comp.set(t.idx, nc);
      while (q.length) {
        const a = q.pop()!;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const b = pm.tile(p, a.x + dx, a.y + dy);
          if (b && isRoad(b) && !comp.has(b.idx)) {
            comp.set(b.idx, nc);
            q.push(b);
          }
        }
      }
      nc++;
    }
    const map = new Map<number, RoadBonus>();
    if (nc) {
      const touch = new Map<number, Set<number>>();
      const members: number[] = new Array(nc).fill(0);
      for (const b of p.buildings) {
        const s = BUILDINGS[b.type].size;
        const set = new Set<number>();
        const edge = (xx: number, yy: number) => {
          const c2 = xx >= 0 && yy >= 0 && xx < GRID && yy < GRID ? comp.get(yy * GRID + xx) : undefined;
          if (c2 !== undefined) set.add(c2);
        };
        for (let i = 0; i < s; i++) {
          edge(b.x - 1, b.y + i);
          edge(b.x + s, b.y + i);
          edge(b.x + i, b.y - 1);
          edge(b.x + i, b.y + s);
        }
        if (set.size) {
          touch.set(b.id, set);
          for (const c2 of set) members[c2]++;
        }
      }
      for (const [id, set] of touch) {
        const n = Math.max(...[...set].map((c2) => members[c2]));
        map.set(id, { n, bonus: Math.min(ROAD_MAX, ROAD_BASE + ROAD_PER * (n - 1)) });
      }
    }
    this.roadCache.set(p.id, { ver: this.ver, p, map });
    return map;
  }

  roadBonus(p: PlanetState, b: BuildingInst): RoadBonus | null {
    return this.roadMap(p).get(b.id) ?? null;
  }

  roadCount(p: PlanetState): number {
    let n = 0;
    for (const v of Object.values(p.edits)) if (v === 'r') n++;
    return n;
  }

  // ───────── 아름다움 ─────────

  beauty(p: PlanetState): BeautyInfo {
    const c = this.beautyCache.get(p.id);
    if (c && c.ver === this.ver && c.p === p) return c.info;
    const pm = this.core.planets;
    let land = 0;
    let nat = 0;
    let orn = 0;
    const occ = pm.occupancy(p);
    for (const t of pm.tiles(p)) {
      if (t.d > p.radius) continue;
      land++;
      if (t.water) {
        nat += BEAUTY.water + (t.edit === 'w' ? BEAUTY.pond : 0);
        continue;
      }
      if (occ.has(t.idx)) continue;
      if (t.orn) orn += ORNAMENTS[t.orn].beauty;
      else if (t.deco && pm.hasDeco(p, t) && NATURE_DECOS.includes(t.deco)) nat += t.edit ? BEAUTY.planted : BEAUTY.wildNature;
      else if (t.deco && t.edit) nat += BEAUTY.planted;
    }
    let homes = 0;
    let industry = 0;
    for (const b of p.buildings) {
      if (b.progress < 1) continue;
      const def = BUILDINGS[b.type];
      if (def.category === 'industry') industry += BEAUTY.industry;
      else if (def.category === 'habitat') homes += 1;
      else if (b.type === 'slimeShrine') homes += 5;
    }
    const cap = Math.round(land * BEAUTY.natureCap);
    const nature = Math.min(nat, cap);
    const score = Math.max(0, Math.round(nature + orn + homes + industry));
    const info: BeautyInfo = { score, tier: beautyTier(score), nature: Math.round(nature), orn, homes, industry, cap };
    this.beautyCache.set(p.id, { ver: this.ver, p, info });
    return info;
  }

  tierOf(p: PlanetState): BeautyTier {
    return BEAUTY_TIERS[this.beauty(p).tier];
  }

  /** 아름다움 단계가 오르면 알림 */
  checkTier(p: PlanetState) {
    const t = this.beauty(p).tier;
    const prev = this.lastTier.get(p.id);
    this.lastTier.set(p.id, t);
    if (prev !== undefined && t > prev) {
      const d = BEAUTY_TIERS[t];
      this.core.toast({ text: `${p.name} 아름다움 단계 상승 → '${d.name}'! 슬라임들이 더 행복해해요 (기분 최저선 +${d.floor})`, kind: 'good', icon: 'heart' });
      this.core.sfx('achievement');
    }
  }

  /** 슬라임 행복 효과 설명 */
  effectText(t: BeautyTier): string {
    if (t.floor === 0) return '효과 없음';
    return `기분 최저선 +${t.floor} · 지치는 속도 −${Math.round((1 - t.decay) * 100)}% · 회복 +${Math.round((t.recover - 1) * 100)}% · 야생 슬라임 방문 +${Math.round((1 / t.wild - 1) * 100)}%`;
  }

  /** 이 행성에서 심을 나무 이름 */
  treeName(p: PlanetState): string {
    const k = PLANT_TREE[p.biome][0];
    const names: Record<string, string> = { tree: '나무', pine: '전나무', palm: '야자수', cactus: '선인장', deadTree: '고목', bush: '덤불', iceSpike: '얼음 기둥', crystalCluster: '수정', coral: '산호' };
    return names[k] ?? BIOMES[p.biome].name;
  }
}

/** 비용 문자열 (토스트용) */
export function costText(c: ResMap): string {
  return Object.entries(c).map(([k, v]) => `${RESOURCES[k as keyof typeof RESOURCES].name} ${v}`).join(', ');
}
