import type { GameCore } from '../game';
import { TECHS, TECH_MAP, type Feature, type MegaId, type TechDef } from '../../data/research';
import { RESOURCE_ORDER, type ResourceId } from '../../data/resources';
import { BUILDING_LIST, type BuildingCategory, type BuildingId, type ShipId } from '../../data/buildings';
import { ARTIFACTS } from '../../data/planets';

export interface Modifiers {
  res: Record<ResourceId, number>;
  all: number;
  cat: Partial<Record<BuildingCategory, number>>;
  slimeBonus: number;
  cap: number;
  shipSpeed: number;
  range: number;
  costReduction: number;
  gather: number;
  hatchLuck: number;
  xpRate: number;
  slimeCap: number;
  features: Set<Feature>;
  buildings: Set<BuildingId>;
  ships: Set<ShipId>;
  megas: Set<MegaId>;
}

export class ResearchManager {
  constructor(private core: GameCore) {}

  has(id: string): boolean {
    return this.core.state.techs.includes(id);
  }

  status(t: TechDef): 'done' | 'available' | 'locked' {
    if (this.has(t.id)) return 'done';
    if (t.stage > this.core.state.stage) return 'locked';
    if (!t.requires.every((r) => this.has(r))) return 'locked';
    return 'available';
  }

  lockReason(t: TechDef): string | null {
    if (t.stage > this.core.state.stage) return `${t.stage}단계 문명 필요`;
    const missing = t.requires.filter((r) => !this.has(r)).map((r) => TECH_MAP[r]?.name ?? r);
    if (missing.length) return `선행: ${missing.join(', ')}`;
    return null;
  }

  research(id: string): boolean {
    const t = TECH_MAP[id];
    if (!t || this.status(t) !== 'available') return false;
    if (!this.core.res.spend(this.cost(t))) return false;
    this.core.state.techs.push(id);
    this.core.recomputeModifiers();
    this.core.events.emit('research', id);
    this.core.sfx('research');
    this.core.toast({ text: `연구 완료: ${t.name}`, kind: 'good', icon: 'research' });
    return true;
  }

  /** 영구 보너스가 반영된 연구 비용 */
  cost(t: TechDef) {
    return this.core.prestige ? this.core.prestige.researchCost(t.cost) : t.cost;
  }

  availableCount(): number {
    return TECHS.filter((t) => this.status(t) === 'available').length;
  }

  computeModifiers(): Modifiers {
    const m: Modifiers = {
      res: Object.fromEntries(RESOURCE_ORDER.map((r) => [r, 0])) as Record<ResourceId, number>,
      all: 0,
      cat: {},
      slimeBonus: 0,
      cap: 0,
      shipSpeed: 0,
      range: 0,
      costReduction: 0,
      gather: 0,
      hatchLuck: 0,
      xpRate: 0,
      slimeCap: 0,
      features: new Set(),
      buildings: new Set(),
      ships: new Set(['scout']),
      megas: new Set(),
    };
    for (const b of BUILDING_LIST) if (!b.tech && !b.blueprint && !b.notBuildable) m.buildings.add(b.id);
    for (const bp of this.core.state.blueprints) m.buildings.add(bp);
    for (const id of this.core.state.techs) {
      const t = TECH_MAP[id];
      if (!t) continue;
      for (const e of t.effects) {
        switch (e.type) {
          case 'unlockBuilding': m.buildings.add(e.id); break;
          case 'mult': if (e.res === 'all') m.all += e.value; else m.res[e.res] += e.value; break;
          case 'catMult': m.cat[e.cat] = (m.cat[e.cat] ?? 0) + e.value; break;
          case 'slimeBonus': m.slimeBonus += e.value; break;
          case 'cap': m.cap += e.value; break;
          case 'feature': m.features.add(e.id); break;
          case 'shipSpeed': m.shipSpeed += e.value; break;
          case 'range': m.range += e.value; break;
          case 'costReduction': m.costReduction += e.value; break;
          case 'gather': m.gather += e.value; break;
          case 'hatchLuck': m.hatchLuck += e.value; break;
          case 'unlockShip': m.ships.add(e.id); break;
          case 'unlockMega': m.megas.add(e.id); break;
          case 'slimeCap': m.slimeCap += e.value; break;
          case 'xpRate': m.xpRate += e.value; break;
        }
      }
    }
    for (const aid of this.core.state.artifacts) {
      const a = ARTIFACTS.find((x) => x.id === aid);
      if (!a) continue;
      const e = a.effect;
      switch (e.type) {
        case 'mult': if (e.res === 'all') m.all += e.value; else m.res[e.res] += e.value; break;
        case 'shipSpeed': m.shipSpeed += e.value; break;
        case 'range': m.range += e.value; break;
        case 'costReduction': m.costReduction += e.value; break;
        case 'hatchLuck': m.hatchLuck += e.value; break;
        case 'slimeBonus': m.slimeBonus += e.value; break;
      }
    }
    // 거대 구조물
    for (const mg of this.core.state.megas) {
      if (!mg.done) continue;
      if (mg.id === 'dysonRing') m.all += 0.1;
      if (mg.id === 'orbitalMegacity') m.all += 0.3;
      if (mg.id === 'nexusCore') m.all += 0.5;
    }
    // 은하 연합 — 모든 생산 +20%
    if (this.core.state.stage >= 8) m.all += 0.2;
    // 외계 문명 조약 · 거대 천체 전리품
    for (const e of this.core.cosmos?.effects() ?? []) {
      switch (e.type) {
        case 'mult': if (e.res === 'all') m.all += e.value; else m.res[e.res] += e.value; break;
        case 'shipSpeed': m.shipSpeed += e.value; break;
        case 'slimeBonus': m.slimeBonus += e.value; break;
      }
    }
    // 별의 씨앗 영구 보너스 · 도전 규칙
    if (this.core.prestige) {
      const pm = this.core.prestige.mods();
      m.all += pm.all;
      m.range += pm.range;
      m.shipSpeed += pm.shipSpeed;
      m.hatchLuck += pm.hatchLuck;
    }
    m.costReduction = Math.min(0.6, m.costReduction);
    return m;
  }
}
