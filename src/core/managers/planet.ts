import type { GameCore } from '../game';
import type { PlanetState, BuildingInst } from '../state';
import { BIOMES, type BiomeId, type DecoKind, type DepositKind, type TerrainKind } from '../../data/planets';
import { BUILDINGS } from '../../data/buildings';
import { hash2, mulberry32, pickWeighted, valueNoise } from '../rng';
import { NATURE_DECOS, ORNAMENTS, PLANTABLE, type OrnId } from '../../data/terra';

export const GRID = 23;
export const CENTER = 11;

export interface TileInfo {
  idx: number;
  x: number;
  y: number;
  /** 섬 중심으로부터의 거리(노이즈 포함) */
  d: number;
  terrain: TerrainKind;
  water: boolean;
  dep: DepositKind | null;
  deco: DecoKind | null;
  variant: number;
  /** 꾸미기 장식물 */
  orn: OrnId | null;
  /** 꾸미기로 바뀐 타일의 코드 (없으면 null) */
  edit: string | null;
}

export class PlanetManager {
  private tileCache = new Map<string, TileInfo[]>();
  /** 꾸미기가 반영된 타일 — 행성별 */
  private editCache = new Map<string, { src: Record<string, string>; ver: number; key: string; tiles: TileInfo[] }>();
  private editVer = new Map<string, number>();
  private occCache = new Map<string, Map<number, BuildingInst>>();

  constructor(private core: GameCore) {}

  get active(): PlanetState {
    const s = this.core.state;
    return s.planets.find((p) => p.id === s.activePlanet) ?? s.planets[0];
  }

  get(id: string): PlanetState | undefined {
    return this.core.state.planets.find((p) => p.id === id);
  }

  home(): PlanetState {
    return this.core.state.planets[0];
  }

  isHome(p: PlanetState): boolean {
    return p.id === this.core.state.planets[0].id;
  }

  invalidate(planetId?: string) {
    if (planetId) this.occCache.delete(planetId);
    else this.occCache.clear();
  }

  /** 행성의 원래 타일(최대 반경 기준) — 결정론적으로 생성 */
  baseTiles(p: PlanetState): TileInfo[] {
    const key = `${p.id}:${p.seed}:${p.biome}`;
    let t = this.tileCache.get(key);
    if (!t) {
      t = generateTiles(p.seed, p.biome, p.maxRadius, p.id === this.core.state.planets[0]?.id);
      this.tileCache.set(key, t);
    }
    return t;
  }

  /** 꾸미기가 반영된 타일 */
  tiles(p: PlanetState): TileInfo[] {
    const base = this.baseTiles(p);
    const edits = p.edits;
    if (!edits) return base;
    const ver = this.editVer.get(p.id) ?? 0;
    const key = `${p.seed}:${p.biome}`;
    const c = this.editCache.get(p.id);
    if (c && c.src === edits && c.ver === ver && c.key === key) return c.tiles;
    const land = BIOMES[p.biome].terrain.find((t) => t.kind !== 'water')?.kind ?? 'grass';
    const out = base.slice();
    for (const [k, code] of Object.entries(edits)) {
      const t = base[Number(k)];
      if (!t || t.dep) continue;
      const n: TileInfo = { ...t, edit: code };
      if (code === 'w') Object.assign(n, { water: true, terrain: 'water', deco: null });
      else if (code === 'l') Object.assign(n, { water: false, terrain: t.water ? land : t.terrain, deco: null });
      else if (code === 'r') Object.assign(n, { water: false, terrain: 'road', deco: null });
      else if (code.startsWith('n:') && (PLANTABLE as string[]).includes(code.slice(2))) Object.assign(n, { water: false, terrain: t.water ? land : t.terrain, deco: code.slice(2) as DecoKind });
      else if (code.startsWith('o:') && code.slice(2) in ORNAMENTS) Object.assign(n, { water: false, terrain: t.water ? land : t.terrain, deco: null, orn: code.slice(2) as OrnId });
      else continue;
      out[t.idx] = n;
    }
    this.editCache.set(p.id, { src: edits, ver, key, tiles: out });
    return out;
  }

  /** 꾸미기로 타일이 바뀌었을 때 호출 */
  editsChanged(p: PlanetState) {
    this.editVer.set(p.id, (this.editVer.get(p.id) ?? 0) + 1);
    this.invalidate(p.id);
  }

  tile(p: PlanetState, x: number, y: number): TileInfo | null {
    if (x < 0 || y < 0 || x >= GRID || y >= GRID) return null;
    return this.tiles(p)[y * GRID + x];
  }

  isLand(p: PlanetState, t: TileInfo | null): boolean {
    return !!t && t.d <= p.radius;
  }

  hasDeco(p: PlanetState, t: TileInfo): boolean {
    // 심은 것은 'cleared'와 상관없이 있음
    return !!t.deco && (t.edit !== null || !p.cleared.includes(t.idx));
  }

  occupancy(p: PlanetState): Map<number, BuildingInst> {
    let m = this.occCache.get(p.id);
    if (!m) {
      m = new Map();
      for (const b of p.buildings) {
        const s = BUILDINGS[b.type].size;
        for (let dy = 0; dy < s; dy++) for (let dx = 0; dx < s; dx++) m.set((b.y + dy) * GRID + (b.x + dx), b);
      }
      this.occCache.set(p.id, m);
    }
    return m;
  }

  buildingAt(p: PlanetState, x: number, y: number): BuildingInst | undefined {
    return this.occupancy(p).get(y * GRID + x);
  }

  /** 건물을 놓을 수 있는지 검사 */
  canPlaceAt(p: PlanetState, x: number, y: number, size: number, ignore?: BuildingInst): string | null {
    const occ = this.occupancy(p);
    for (let dy = 0; dy < size; dy++) {
      for (let dx = 0; dx < size; dx++) {
        const t = this.tile(p, x + dx, y + dy);
        if (!t || !this.isLand(p, t)) return '섬 밖에는 지을 수 없어요';
        if (t.water) return '물 위에는 지을 수 없어요';
        if (t.dep) return '자원 광상 위에는 지을 수 없어요';
        const o = occ.get(t.idx);
        if (o && o !== ignore) return '이미 건물이 있어요';
      }
    }
    return null;
  }

  /** 건물 주변 1칸(8방향) 타일 */
  neighbors(p: PlanetState, x: number, y: number, size: number): TileInfo[] {
    const out: TileInfo[] = [];
    for (let yy = y - 1; yy <= y + size; yy++) {
      for (let xx = x - 1; xx <= x + size; xx++) {
        if (xx >= x && xx < x + size && yy >= y && yy < y + size) continue;
        const t = this.tile(p, xx, yy);
        if (t && this.isLand(p, t)) out.push(t);
      }
    }
    return out;
  }

  isNature(p: PlanetState, t: TileInfo): boolean {
    return t.water || (!!t.deco && NATURE_DECOS.includes(t.deco) && this.hasDeco(p, t));
  }

  landCount(p: PlanetState): number {
    return this.tiles(p).filter((t) => t.d <= p.radius).length;
  }

  /** 섬 확장 — 새로 생긴 타일 목록 반환 */
  expand(p: PlanetState, newRadius: number): TileInfo[] {
    const old = p.radius;
    if (newRadius <= old) return [];
    p.radius = Math.min(newRadius, p.maxRadius);
    this.invalidate(p.id);
    const fresh = this.tiles(p).filter((t) => t.d > old && t.d <= p.radius);
    this.core.events.emit('planetExpanded', { planet: p.id, tiles: fresh.map((t) => t.idx) });
    return fresh;
  }
}

export function tileDist(ax: number, ay: number, as: number, bx: number, by: number, bs: number): number {
  const dx = Math.max(0, ax - (bx + bs - 1), bx - (ax + as - 1));
  const dy = Math.max(0, ay - (by + bs - 1), by - (ay + as - 1));
  return Math.max(dx, dy);
}

function generateTiles(seed: number, biomeId: BiomeId, maxR: number, isHome: boolean): TileInfo[] {
  const biome = BIOMES[biomeId];
  const rng = mulberry32(seed ^ 0x9e3779b9);
  const tiles: TileInfo[] = [];
  const totalW = biome.terrain.reduce((s, t) => s + t.w, 0);
  for (let y = 0; y < GRID; y++) {
    for (let x = 0; x < GRID; x++) {
      const dx = x - CENTER;
      const dy = y - CENTER;
      const base = Math.sqrt(dx * dx + dy * dy);
      const n = (valueNoise(x * 0.35, y * 0.35, seed) - 0.5) * 1.5 + (valueNoise(x * 0.9, y * 0.9, seed + 7) - 0.5) * 0.5;
      const d = base < 1.5 ? base : base + n;
      // 지형 — 저주파 노이즈로 띠 형태
      const tn = valueNoise(x * 0.22 + 3, y * 0.22 - 5, seed + 13) * 0.85 + hash2(x, y, seed + 3) * 0.15;
      let acc = 0;
      let terrain: TerrainKind = biome.terrain[0].kind;
      for (const t of biome.terrain) {
        acc += t.w / totalW;
        if (tn <= acc) {
          terrain = t.kind;
          break;
        }
      }
      tiles.push({ idx: y * GRID + x, x, y, d, terrain, water: false, dep: null, deco: null, variant: Math.floor(hash2(x, y, seed + 99) * 4), orn: null, edit: null });
    }
  }
  const inner = (t: TileInfo, min: number, max: number) => t.d >= min && t.d <= max;

  // 물
  if (biome.water > 0) {
    const thr = 1 - biome.water * 2.4;
    for (const t of tiles) {
      if (t.d < 2.2 || t.d > maxR - 0.6) continue;
      if (valueNoise(t.x * 0.32 + 11, t.y * 0.32, seed + 29) > thr) t.water = true;
    }
  }
  if (isHome) {
    // 고향 행성은 작은 연못 보장
    const px = CENTER + 2;
    const py = CENTER - 3;
    for (const [ox, oy] of [[0, 0], [1, 0], [0, -1]]) {
      const t = tiles[(py + oy) * GRID + px + ox];
      t.water = true;
      t.terrain = 'grass';
    }
  }
  for (const t of tiles) if (t.water) t.terrain = 'water';

  const candidates = (min: number, max: number) => tiles.filter((t) => inner(t, min, max) && !t.water && !t.dep);
  const shuffle = <T>(arr: T[]) => {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  };
  const scale = (maxR * maxR) / 81;
  const place = (kind: DepositKind, count: number, min: number, max: number) => {
    const c = shuffle(candidates(min, max));
    let placed = 0;
    for (const t of c) {
      if (placed >= count) break;
      // 다른 광상과 너무 붙지 않게 (광맥은 일부 군집 허용)
      const near = tiles.filter((o) => o.dep && Math.abs(o.x - t.x) <= 1 && Math.abs(o.y - t.y) <= 1);
      if (near.length > (kind === 'ore' ? 1 : 0)) continue;
      t.dep = kind;
      placed++;
    }
  };
  if (isHome) {
    place('ore', 2, 2, 3.9);
    place('ore', Math.max(0, Math.round(biome.deposits.ore * scale) - 2), 4, maxR);
    place('crystal', Math.round(biome.deposits.crystal * scale), 5.4, maxR);
    place('vent', Math.round(biome.deposits.vent * scale), 5.2, maxR);
  } else {
    place('ore', Math.round(biome.deposits.ore * scale), 1.6, maxR);
    place('crystal', Math.round(biome.deposits.crystal * scale), 1.6, maxR);
    place('vent', Math.round(biome.deposits.vent * scale), 1.6, maxR);
  }

  // 장식물
  for (const t of tiles) {
    if (t.water || t.dep || t.d < 1.6 || t.d > maxR) continue;
    const cluster = valueNoise(t.x * 0.4, t.y * 0.4, seed + 51);
    const p = biome.decoDensity * (0.4 + cluster * 1.3);
    if (hash2(t.x, t.y, seed + 77) < p) {
      t.deco = pickWeighted(biome.decos, hash2(t.x, t.y, seed + 78)).kind;
    }
  }
  if (isHome) {
    // 시작 지역에 나무와 바위 몇 개 보장
    const ring = tiles.filter((t) => inner(t, 1.8, 3.6) && !t.water && !t.dep && !t.deco);
    shuffle(ring);
    let trees = tiles.filter((t) => t.deco && (t.deco === 'tree' || t.deco === 'bush') && t.d <= 3.8).length;
    let rocks = tiles.filter((t) => t.deco === 'rock' && t.d <= 3.8).length;
    for (const t of ring) {
      if (trees < 4) {
        t.deco = trees % 2 ? 'bush' : 'tree';
        trees++;
      } else if (rocks < 1) {
        t.deco = 'rock';
        rocks++;
      }
    }
  }
  return tiles;
}
