import type { GameCore } from '../game';
import type { BuildingInst, PlanetState } from '../state';
import { BUILDINGS, BUILDING_LIST, type BuildingDef, type BuildingId } from '../../data/buildings';
import type { ResMap } from '../../data/resources';
import { tileDist } from './planet';

export class BuildingManager {
  constructor(private core: GameCore) {}

  def(b: BuildingInst | BuildingId): BuildingDef {
    return BUILDINGS[typeof b === 'string' ? b : b.type];
  }

  find(id: number): { b: BuildingInst; planet: PlanetState } | null {
    for (const p of this.core.state.planets) {
      const b = p.buildings.find((x) => x.id === id);
      if (b) return { b, planet: p };
    }
    return null;
  }

  count(p: PlanetState, type: BuildingId): number {
    return p.buildings.filter((b) => b.type === type).length;
  }

  totalCount(): number {
    return this.core.state.planets.reduce((s, p) => s + p.buildings.filter((b) => this.def(b).category !== 'special' || b.type !== 'colonyHQ').length, 0);
  }

  homeCount(): number {
    return this.core.planets.home().buildings.length;
  }

  isUnlocked(def: BuildingDef): boolean {
    return this.core.mods.buildings.has(def.id) && def.stage <= this.core.state.stage && !def.notBuildable;
  }

  /** 목록에 표시할 건물 (잠긴 것 포함, 다음 단계 미리보기) */
  visibleDefs(): BuildingDef[] {
    const st = this.core.state.stage;
    return BUILDING_LIST.filter((d) => !d.notBuildable && (d.stage <= st + 1) && (!d.blueprint || this.core.state.blueprints.includes(d.id)));
  }

  lockReason(def: BuildingDef, p: PlanetState): string | null {
    if (def.stage > this.core.state.stage) return `${def.stage}단계 문명에서 해금`;
    if (!this.core.mods.buildings.has(def.id)) return def.tech ? '연구가 필요합니다' : '잠김';
    if (def.limit && this.count(p, def.id) >= def.limit) return `행성당 ${def.limit}개까지`;
    return null;
  }

  costMult(): number {
    return 1 - this.core.mods.costReduction;
  }

  cost(def: BuildingDef, p: PlanetState): ResMap {
    const n = this.count(p, def.id);
    const mult = Math.pow(def.costScale, n) * this.costMult();
    const out: ResMap = {};
    for (const [k, v] of Object.entries(def.cost)) out[k as keyof ResMap] = Math.ceil((v as number) * mult);
    return out;
  }

  upgradeCost(b: BuildingInst): ResMap {
    const def = this.def(b);
    const base = Object.keys(def.cost).length ? def.cost : { minerals: 200, bio: 200, energy: 200 };
    const mult = Math.pow(def.upgradeScale, b.level) * this.costMult() * (def.costScale > 1 ? 1.2 : 1);
    const out: ResMap = {};
    for (const [k, v] of Object.entries(base)) out[k as keyof ResMap] = Math.ceil((v as number) * mult);
    return out;
  }

  canPlace(def: BuildingDef, p: PlanetState, x: number, y: number, ignore?: BuildingInst): string | null {
    return this.core.planets.canPlaceAt(p, x, y, def.size, ignore);
  }

  place(type: BuildingId, x: number, y: number, opts: { free?: boolean; instant?: boolean; planet?: PlanetState } = {}): BuildingInst | null {
    const p = opts.planet ?? this.core.planets.active;
    const def = this.def(type);
    if (!opts.free) {
      const lock = this.lockReason(def, p);
      if (lock) {
        this.core.toast({ text: lock, kind: 'warn' });
        return null;
      }
    }
    const err = this.canPlace(def, p, x, y);
    if (err) {
      this.core.toast({ text: err, kind: 'warn' });
      return null;
    }
    if (!opts.free) {
      const cost = this.cost(def, p);
      if (!this.core.res.spend(cost)) {
        this.core.toast({ text: '자원이 부족해요', kind: 'warn' });
        return null;
      }
    }
    // 꾸미기(길·심은 것·장식) 정리, 장식물 정리 (나무를 베면 바이오 약간)
    this.core.terra.clearFootprint(p, x, y, def.size);
    let cleared = 0;
    for (let dy = 0; dy < def.size; dy++) {
      for (let dx = 0; dx < def.size; dx++) {
        const t = this.core.planets.tile(p, x + dx, y + dy);
        if (t && this.core.planets.hasDeco(p, t)) {
          p.cleared.push(t.idx);
          cleared++;
        }
      }
    }
    if (cleared) this.core.res.add({ bio: 3 * cleared });
    const b: BuildingInst = { id: this.core.nextId(), type, x, y, level: 1, progress: opts.instant || def.buildTime === 0 ? 1 : 0, slimes: [] };
    p.buildings.push(b);
    this.core.planets.invalidate(p.id);
    this.core.markDirty();
    if (!opts.free) this.core.state.stats.built = (this.core.state.stats.built ?? 0) + 1;
    this.core.events.emit('buildingPlaced', { planet: p.id, building: b });
    this.core.events.emit('buildings');
    if (!opts.free) this.core.sfx('build');
    return b;
  }

  upgrade(id: number): boolean {
    const f = this.find(id);
    if (!f) return false;
    const def = this.def(f.b);
    if (f.b.level >= def.maxLevel || f.b.progress < 1) return false;
    if (!this.core.res.spend(this.upgradeCost(f.b))) {
      this.core.toast({ text: '자원이 부족해요', kind: 'warn' });
      return false;
    }
    f.b.level++;
    this.core.markDirty();
    this.core.state.stats.upgrades = (this.core.state.stats.upgrades ?? 0) + 1;
    this.core.events.emit('buildingUpgraded', { planet: f.planet.id, building: f.b });
    this.core.events.emit('buildings');
    this.core.sfx('upgrade');
    return true;
  }

  remove(id: number): boolean {
    const f = this.find(id);
    if (!f) return false;
    const def = this.def(f.b);
    if (def.notBuildable) {
      this.core.toast({ text: '이 건물은 철거할 수 없어요', kind: 'warn' });
      return false;
    }
    for (const sid of f.b.slimes) {
      const s = this.core.slimes.get(sid);
      if (s) s.building = null;
    }
    f.planet.buildings = f.planet.buildings.filter((x) => x !== f.b);
    // 기본 비용의 50% 환급
    const refund: ResMap = {};
    for (const [k, v] of Object.entries(def.cost)) refund[k as keyof ResMap] = Math.floor((v as number) * 0.5);
    this.core.res.add(refund);
    this.core.planets.invalidate(f.planet.id);
    this.core.markDirty();
    this.core.events.emit('buildingRemoved', { planet: f.planet.id, building: f.b });
    this.core.events.emit('buildings');
    this.core.events.emit('slimes');
    this.core.sfx('remove');
    return true;
  }

  move(id: number, x: number, y: number): boolean {
    const f = this.find(id);
    if (!f) return false;
    const def = this.def(f.b);
    const err = this.canPlace(def, f.planet, x, y, f.b);
    if (err) {
      this.core.toast({ text: err, kind: 'warn' });
      return false;
    }
    this.core.terra.clearFootprint(f.planet, x, y, def.size);
    for (let dy = 0; dy < def.size; dy++) {
      for (let dx = 0; dx < def.size; dx++) {
        const t = this.core.planets.tile(f.planet, x + dx, y + dy);
        if (t && this.core.planets.hasDeco(f.planet, t)) f.planet.cleared.push(t.idx);
      }
    }
    f.b.x = x;
    f.b.y = y;
    this.core.planets.invalidate(f.planet.id);
    this.core.markDirty();
    this.core.events.emit('buildingRemoved', { planet: f.planet.id, building: f.b, moved: true });
    this.core.events.emit('buildingPlaced', { planet: f.planet.id, building: f.b, moved: true });
    this.core.events.emit('buildings');
    this.core.sfx('build');
    return true;
  }

  slots(b: BuildingInst): number {
    const def = this.def(b);
    if (def.slots === 0) return 0;
    return def.slots + Math.floor((b.level - 1) / 2);
  }

  slimeCapacityOf(b: BuildingInst): number {
    const def = this.def(b);
    if (!def.slimeCapacity || b.progress < 1) return 0;
    return def.slimeCapacity + Math.ceil(def.slimeCapacity * 0.5) * (b.level - 1);
  }

  /** 인접 보너스 계산 — 상세 내역 포함 */
  adjacency(p: PlanetState, def: BuildingDef, x: number, y: number, self?: BuildingInst): { total: number; parts: { label: string; count: number; bonus: number }[] } {
    const parts: { label: string; count: number; bonus: number }[] = [];
    if (!def.adjacency) return { total: 0, parts };
    const nb = this.core.planets.neighbors(p, x, y, def.size);
    const occ = this.core.planets.occupancy(p);
    let total = 0;
    for (const rule of def.adjacency) {
      let count = 0;
      const seen = new Set<BuildingInst>();
      for (const t of nb) {
        const ob = occ.get(t.idx);
        if (rule.target.startsWith('deposit:')) {
          if (t.dep === rule.target.slice(8)) count++;
        } else if (rule.target === 'nature') {
          if (!ob && this.core.planets.isNature(p, t)) count++;
        } else if (rule.target === 'open') {
          if (!ob && !t.water && !t.dep) count++;
        } else if (ob && ob !== self && !seen.has(ob)) {
          const od = this.def(ob);
          if (rule.target.startsWith('building:') ? od.id === rule.target.slice(9) : od.category === rule.target.slice(4)) {
            seen.add(ob);
            count++;
          }
        }
      }
      if (rule.max) count = Math.min(count, rule.max);
      if (count > 0) {
        parts.push({ label: rule.label, count, bonus: count * rule.bonus });
        total += count * rule.bonus;
      }
    }
    return { total, parts };
  }

  /** 오라(물류 허브 등) 보너스 */
  aura(p: PlanetState, b: { x: number; y: number }, size: number, self?: BuildingInst): number {
    let bonus = 0;
    for (const o of p.buildings) {
      if (o === self || o.progress < 1) continue;
      const od = this.def(o);
      if (!od.aura) continue;
      if (tileDist(o.x, o.y, od.size, b.x, b.y, size) <= od.aura.radius) bonus += od.aura.bonus * Math.pow(od.levelProd, o.level - 1);
    }
    return bonus;
  }

  hasFeature(feature: BuildingDef['feature'], p?: PlanetState): BuildingInst | undefined {
    const planets = p ? [p] : this.core.state.planets;
    for (const pl of planets) {
      const b = pl.buildings.find((x) => this.def(x).feature === feature && x.progress >= 1);
      if (b) return b;
    }
    return undefined;
  }

  allOf(feature: BuildingDef['feature']): BuildingInst[] {
    const out: BuildingInst[] = [];
    for (const pl of this.core.state.planets) for (const b of pl.buildings) if (this.def(b).feature === feature && b.progress >= 1) out.push(b);
    return out;
  }
}
