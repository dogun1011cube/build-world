import type { GameCore } from '../game';
import type { BuildingInst, PlanetState, SlimeInst } from '../state';
import { RESOURCES, RESOURCE_ORDER, type ResMap, type ResourceId } from '../../data/resources';
import { BIOMES, SPECIALIZATIONS, STATIONS } from '../../data/planets';
import { SLIMES, RARITY_POWER, EVO_MULT } from '../../data/slimes';

export interface PlanEntry {
  planet: string;
  kind: 'building' | 'slime' | 'station';
  id: number | string;
  out: ResMap;
  inp: ResMap;
  eff: number;
}

export class ResourceManager {
  private plan: PlanEntry[] | null = null;
  private capCache: Record<ResourceId, number> | null = null;
  rates: Record<ResourceId, number> = zero();
  /** 마지막 스텝의 자원별 충족률 */
  satisfaction: Record<ResourceId, number> = one();
  private shortageTimer = 0;
  private lastShortageToast = -999;

  constructor(private core: GameCore) {}

  invalidate() {
    this.plan = null;
    this.capCache = null;
  }

  get(r: ResourceId): number {
    return this.core.state.resources[r];
  }

  caps(): Record<ResourceId, number> {
    if (this.capCache) return this.capCache;
    const mods = this.core.mods;
    const caps = zero();
    for (const r of RESOURCE_ORDER) caps[r] = RESOURCES[r].baseCap;
    for (const p of this.core.state.planets) {
      for (const b of p.buildings) {
        if (b.progress < 1) continue;
        const def = this.core.buildings.def(b);
        if (!def.storage) continue;
        const lm = Math.pow(def.levelProd, b.level - 1);
        for (const [k, v] of Object.entries(def.storage)) caps[k as ResourceId] += (v as number) * lm;
      }
    }
    // 은하 단계로 갈수록 기본 저장량 확장
    const stageMult = 1 + (this.core.state.stage - 1) * 0.75;
    for (const r of RESOURCE_ORDER) caps[r] = Math.floor(caps[r] * (1 + mods.cap) * stageMult);
    this.capCache = caps;
    return caps;
  }

  cap(r: ResourceId): number {
    return this.caps()[r];
  }

  canAfford(cost: ResMap): boolean {
    for (const [k, v] of Object.entries(cost)) if (this.core.state.resources[k as ResourceId] + 1e-6 < (v as number)) return false;
    return true;
  }

  /** 비용이 저장 한도를 넘는지 */
  exceedsCap(cost: ResMap): ResourceId | null {
    const caps = this.caps();
    for (const [k, v] of Object.entries(cost)) if ((v as number) > caps[k as ResourceId]) return k as ResourceId;
    return null;
  }

  spend(cost: ResMap): boolean {
    if (!this.canAfford(cost)) return false;
    for (const [k, v] of Object.entries(cost)) this.core.state.resources[k as ResourceId] -= v as number;
    this.core.events.emit('resources');
    return true;
  }

  add(gain: ResMap, opts: { ignoreCap?: boolean } = {}): ResMap {
    const caps = this.caps();
    const actual: ResMap = {};
    for (const [k, v] of Object.entries(gain)) {
      const r = k as ResourceId;
      const before = this.core.state.resources[r];
      const cap = opts.ignoreCap ? Infinity : Math.max(caps[r], before);
      this.core.state.resources[r] = Math.min(cap, before + (v as number));
      actual[r] = this.core.state.resources[r] - before;
    }
    this.core.events.emit('resources');
    return actual;
  }

  // ───────── 생산 계획 ─────────

  getPlan(): PlanEntry[] {
    if (!this.plan) this.plan = this.buildPlan();
    return this.plan;
  }

  /** 행성 전체 보너스 (랜드마크, 다양성 시너지) */
  planetBonus(p: PlanetState): number {
    let bonus = 0;
    for (const b of p.buildings) {
      if (b.progress < 1) continue;
      const def = this.core.buildings.def(b);
      if (def.planetBonus) bonus += def.planetBonus * Math.pow(def.levelProd, b.level - 1);
    }
    bonus += this.core.slimes.diversityBonus(p);
    return bonus;
  }

  globalMult(r: ResourceId): number {
    const m = this.core.mods;
    let g = 1 + m.res[r] + m.all + this.core.galaxy.networkBonus() + this.core.galaxy.specGalaxyBonus(r);
    if (r === 'research' && this.core.research.has('sharedResearch')) g += 0.1 * Math.max(0, this.core.galaxy.connectedPlanets().size - 1);
    if (r === 'energy' && this.core.galaxy.megaDone('dysonRing')) g *= 2;
    return g;
  }

  localMult(p: PlanetState, r: ResourceId): number {
    const biome = BIOMES[p.biome].mult[r] ?? 1;
    let spec = 0;
    if (p.spec) {
      const sd = SPECIALIZATIONS[p.spec];
      if (sd.local.res?.includes(r)) spec += sd.local.value;
    }
    return biome * (1 + spec + this.core.warp.themeBonus(p.nodeId, r)) * this.core.galaxy.delivery(p) * this.core.life.resMult(p, r);
  }

  slimeWorkBonus(p: PlanetState, b: BuildingInst): number {
    const def = this.core.buildings.def(b);
    let bonus = 0;
    const mates = Math.max(0, b.slimes.length - 1);
    for (const sid of b.slimes) {
      const s = this.core.slimes.get(sid);
      if (!s) continue;
      bonus += slimeContribution(s, def.affinity) * this.core.life.workMult(s, def.affinity, p, mates);
    }
    return bonus * (1 + this.core.mods.slimeBonus + this.core.slimes.shrineBonus(p));
  }

  /** 건물 하나의 초당 생산/소비(효율 제외) */
  buildingRates(p: PlanetState, b: BuildingInst): { out: ResMap; inp: ResMap; parts: { adj: number; slime: number; aura: number; planet: number; road: number } } {
    const def = this.core.buildings.def(b);
    const out: ResMap = {};
    const inp: ResMap = {};
    const lm = Math.pow(def.levelProd, b.level - 1);
    const adj = this.core.buildings.adjacency(p, def, b.x, b.y, b).total;
    const slime = this.slimeWorkBonus(p, b);
    const aura = this.core.buildings.aura(p, b, def.size, b);
    const planet = this.planetBonus(p);
    const road = def.produces ? this.core.terra.roadBonus(p, b)?.bonus ?? 0 : 0;
    if (b.progress >= 1) {
      const local = 1 + adj + slime + aura + road;
      const cat = this.core.mods.cat[def.category] ?? 0;
      for (const [k, v] of Object.entries(def.produces ?? {})) {
        const r = k as ResourceId;
        out[r] = (v as number) * lm * local * (1 + planet) * (this.globalMult(r) + cat) * this.localMult(p, r);
      }
      for (const [k, v] of Object.entries(def.consumes ?? {})) inp[k as ResourceId] = (v as number) * lm;
    }
    return { out, inp, parts: { adj, slime, aura, planet, road } };
  }

  slimeRates(p: PlanetState, s: SlimeInst): ResMap {
    const sp = SLIMES[s.species];
    const out: ResMap = {};
    const fam = this.core.slimes.familyBonus(p, s.species);
    const mult = RARITY_POWER[sp.rarity] * EVO_MULT[s.evo] * (1 + 0.06 * (s.level - 1)) * (s.building != null ? WORKING_PASSIVE : 1) * fam * this.core.life.passiveMult(s);
    for (const [k, v] of Object.entries(sp.passive)) {
      const r = k as ResourceId;
      out[r] = (v as number) * mult * this.globalMult(r) * this.localMult(p, r);
    }
    return out;
  }

  private buildPlan(): PlanEntry[] {
    const plan: PlanEntry[] = [];
    for (const p of this.core.state.planets) {
      for (const b of p.buildings) {
        if (b.progress < 1 || b.paused || b.held) continue;
        const { out, inp } = this.buildingRates(p, b);
        if (Object.keys(out).length || Object.keys(inp).length) plan.push({ planet: p.id, kind: 'building', id: b.id, out, inp, eff: 1 });
      }
    }
    for (const s of this.core.state.slimes) {
      const p = this.core.planets.get(s.planet);
      if (!p) continue;
      plan.push({ planet: p.id, kind: 'slime', id: s.id, out: this.slimeRates(p, s), inp: {}, eff: 1 });
    }
    for (const n of this.core.state.nodes) {
      if (!n.station) continue;
      const sd = STATIONS[n.station];
      const out: ResMap = {};
      const conn = this.core.galaxy.isConnected(n.id) ? 1 : 0.5;
      for (const [k, v] of Object.entries(sd.produces)) out[k as ResourceId] = (v as number) * this.globalMult(k as ResourceId) * conn * (1 + this.core.warp.themeBonus(n.id, k as ResourceId));
      plan.push({ planet: n.id, kind: 'station', id: n.id, out, inp: {}, eff: 1 });
    }
    return plan;
  }

  /** 경제 시뮬레이션 한 스텝 */
  step(dt: number, quiet = false) {
    const plan = this.getPlan();
    const st = this.core.state.resources;
    const supply = zero();
    const demand = zero();
    for (const e of plan) {
      const hasInp = Object.keys(e.inp).length > 0;
      if (!hasInp) for (const [k, v] of Object.entries(e.out)) supply[k as ResourceId] += v as number;
      else for (const [k, v] of Object.entries(e.inp)) demand[k as ResourceId] += v as number;
    }
    const sat = one();
    for (const r of RESOURCE_ORDER) {
      if (demand[r] > 0) sat[r] = Math.min(1, (st[r] + supply[r] * dt) / (demand[r] * dt));
    }
    const produced = zero();
    const consumed = zero();
    for (const e of plan) {
      let eff = 1;
      for (const k of Object.keys(e.inp)) eff = Math.min(eff, sat[k as ResourceId]);
      e.eff = eff;
      for (const [k, v] of Object.entries(e.out)) produced[k as ResourceId] += (v as number) * eff * dt;
      for (const [k, v] of Object.entries(e.inp)) consumed[k as ResourceId] += (v as number) * eff * dt;
    }
    const caps = this.caps();
    const stats = this.core.state.stats;
    for (const r of RESOURCE_ORDER) {
      const before = st[r];
      const next = Math.max(0, before + produced[r] - consumed[r]);
      st[r] = Math.min(Math.max(caps[r], before), next);
      if (next > caps[r] && before <= caps[r]) st[r] = Math.min(next, caps[r]);
      const k = 'prod_' + r;
      stats[k] = (stats[k] ?? 0) + produced[r];
      // 지수 평활 — 표시용
      const rate = (produced[r] - consumed[r]) / dt;
      this.rates[r] = this.rates[r] * 0.6 + rate * 0.4;
      if (Math.abs(this.rates[r] - rate) < 1e-4) this.rates[r] = rate;
    }
    this.satisfaction = sat;
    if (!quiet) {
      const short = RESOURCE_ORDER.find((r) => sat[r] < 0.9 && demand[r] > 0);
      if (short) {
        this.shortageTimer += dt;
        if (this.shortageTimer > 4 && this.core.state.time - this.lastShortageToast > 60) {
          this.lastShortageToast = this.core.state.time;
          this.core.toast({ text: `${RESOURCES[short].name} 부족! 일부 건물의 효율이 떨어졌어요`, kind: 'warn', icon: short });
        }
      } else this.shortageTimer = 0;
    }
  }

  /** UI 표시용 순생산량(효율 반영 전 이론값 포함) */
  theoreticalRates(): { prod: Record<ResourceId, number>; cons: Record<ResourceId, number> } {
    const prod = zero();
    const cons = zero();
    for (const e of this.getPlan()) {
      for (const [k, v] of Object.entries(e.out)) prod[k as ResourceId] += (v as number) * e.eff;
      for (const [k, v] of Object.entries(e.inp)) cons[k as ResourceId] += (v as number) * e.eff;
    }
    return { prod, cons };
  }

  entryFor(buildingId: number): PlanEntry | undefined {
    return this.getPlan().find((e) => e.kind === 'building' && e.id === buildingId);
  }
}

/** 건물에서 일하는 슬라임이 유지하는 자체(대기) 생산 비율 */
export const WORKING_PASSIVE = 0.8;

export function slimeContribution(s: SlimeInst, affinity: string): number {
  const sp = SLIMES[s.species];
  const match = sp.affinity === affinity ? 0.3 : sp.secondary === affinity ? 0.15 : 0.06;
  return match * RARITY_POWER[sp.rarity] * EVO_MULT[s.evo] * (1 + 0.08 * (s.level - 1));
}

function zero(): Record<ResourceId, number> {
  return { minerals: 0, energy: 0, bio: 0, gel: 0, research: 0, alloy: 0, crystal: 0, circuits: 0, exotic: 0 };
}
function one(): Record<ResourceId, number> {
  return { minerals: 1, energy: 1, bio: 1, gel: 1, research: 1, alloy: 1, crystal: 1, circuits: 1, exotic: 1 };
}
