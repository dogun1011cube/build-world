import type { GameCore } from '../game';
import type { PlanetState, SlimeInst } from '../state';
import { SLIMES, SLIME_NAMES, FUSIONS, LEVEL_CAP, RARITY_POWER, RARITY_NAMES, xpForLevel, type SlimeId, SLIME_ORDER } from '../../data/slimes';
import { BIOMES } from '../../data/planets';
import { RESOURCES, type ResMap, type ResourceId } from '../../data/resources';
import { pickWeighted } from '../rng';
import { slimeContribution, WORKING_PASSIVE } from './resources';
import { maxAssignment } from '../assign';

export class SlimeManager {
  constructor(private core: GameCore) {}

  get(id: number): SlimeInst | undefined {
    return this.core.state.slimes.find((s) => s.id === id);
  }

  on(p: PlanetState): SlimeInst[] {
    return this.core.state.slimes.filter((s) => s.planet === p.id);
  }

  count(p?: PlanetState): number {
    return p ? this.on(p).length : this.core.state.slimes.length;
  }

  capacity(p: PlanetState): number {
    let cap = this.core.planets.isHome(p) ? 2 : 0;
    for (const b of p.buildings) cap += this.core.buildings.slimeCapacityOf(b);
    if (this.core.planets.isHome(p) && this.core.galaxy.megaDone('orbitalMegacity')) cap += 20;
    cap += this.core.mods.slimeCap;
    if (this.core.prestige?.rule('lonely')) cap = Math.max(1, Math.floor(cap / 2));
    return cap;
  }

  hasRoom(p: PlanetState): boolean {
    return this.count(p) < this.capacity(p);
  }

  discover(species: SlimeId): boolean {
    if (this.core.state.discovered.includes(species)) return false;
    this.core.state.discovered.push(species);
    this.core.events.emit('discovery', species);
    return true;
  }

  randomName(): string {
    const used = new Set(this.core.state.slimes.map((s) => s.name));
    const free = SLIME_NAMES.filter((n) => !used.has(n));
    if (free.length) return free[Math.floor(Math.random() * free.length)];
    return SLIME_NAMES[Math.floor(Math.random() * SLIME_NAMES.length)] + (this.core.state.slimes.length + 1);
  }

  create(species: SlimeId, planet: PlanetState, opts: { level?: number; announce?: boolean; source?: string } = {}): SlimeInst {
    const s: SlimeInst = {
      id: this.core.nextId(),
      species,
      name: this.randomName(),
      level: opts.level ?? 1,
      xp: 0,
      evo: 0,
      planet: planet.id,
      building: null,
      born: this.core.state.time,
      trait: this.core.life.randomTrait(),
      mood: 75,
      jobs: {},
    };
    this.core.state.slimes.push(s);
    const isNew = this.discover(species);
    this.core.markDirty();
    this.core.events.emit('slimeAdded', { slime: s, isNew, source: opts.source });
    this.core.events.emit('slimes');
    if (opts.announce !== false) {
      const sp = SLIMES[species];
      this.core.toast({
        text: isNew ? `새로운 종 발견! ${sp.name} (${RARITY_NAMES[sp.rarity]})` : `${sp.name} '${s.name}'이(가) 합류했어요`,
        kind: isNew || sp.rarity >= 2 ? 'epic' : 'good',
        icon: 'slime:' + species,
      });
    }
    return s;
  }

  // ───────── 부화 ─────────

  hatchCost(p: PlanetState): ResMap {
    const n = this.count();
    const m = Math.pow(1.16, Math.max(0, n - 2));
    const c: ResMap = { gel: Math.ceil(12 * m), bio: Math.ceil(10 * m) };
    if (n >= 12) c.minerals = Math.ceil(5 * m);
    if (!this.core.planets.isHome(p)) c.energy = Math.ceil(10 * m);
    return c;
  }

  hatchPool(p: PlanetState): { id: SlimeId; w: number }[] {
    const pool = new Map<SlimeId, number>();
    for (const n of BIOMES[p.biome].natives) pool.set(n.id, n.w);
    for (const d of this.core.state.discovered) {
      if (SLIMES[d].fusionOnly) continue;
      if (!pool.has(d)) pool.set(d, 3);
    }
    const nursery = this.core.buildings.hasFeature('nursery', p);
    const luck = this.core.mods.hatchLuck + (nursery ? (nursery.level - 1) * 0.2 : 0);
    return [...pool.entries()].map(([id, w]) => ({ id, w: w * (1 + luck * SLIMES[id].rarity) }));
  }

  hatch(p: PlanetState): SlimeInst | null {
    if (!this.core.buildings.hasFeature('nursery', p)) {
      this.core.toast({ text: '이 행성에 부화장이 필요해요', kind: 'warn' });
      return null;
    }
    if (!this.hasRoom(p)) {
      this.core.toast({ text: '슬라임이 머물 공간이 부족해요. 주거 건물을 지으세요!', kind: 'warn' });
      return null;
    }
    if (!this.core.res.spend(this.hatchCost(p))) {
      this.core.toast({ text: '자원이 부족해요', kind: 'warn' });
      return null;
    }
    const pool = this.hatchPool(p);
    const stats = this.core.state.stats;
    // 행운 보정: 6번 연속 새 종이 없으면 아직 발견하지 못한 종이 나옵니다
    const undiscovered = pool.filter((x) => !this.core.state.discovered.includes(x.id));
    const pity = (stats.hatchSinceNew ?? 0) >= 6 && undiscovered.length > 0;
    const species = pickWeighted(pity ? undiscovered : pool, Math.random()).id;
    stats.hatchSinceNew = this.core.state.discovered.includes(species) ? (stats.hatchSinceNew ?? 0) + 1 : 0;
    stats.hatched = (stats.hatched ?? 0) + 1;
    this.core.sfx('hatch');
    return this.create(species, p, { source: 'hatch' });
  }

  // ───────── 배치 ─────────

  assign(slimeId: number, buildingId: number | null): boolean {
    const s = this.get(slimeId);
    if (!s) return false;
    if (s.building != null) {
      const old = this.core.buildings.find(s.building);
      if (old) old.b.slimes = old.b.slimes.filter((x) => x !== s.id);
      s.building = null;
    }
    if (buildingId != null) {
      const f = this.core.buildings.find(buildingId);
      if (!f || f.planet.id !== s.planet) return false;
      if (f.b.slimes.length >= this.core.buildings.slots(f.b)) {
        this.core.toast({ text: '빈 자리가 없어요', kind: 'warn' });
        return false;
      }
      f.b.slimes.push(s.id);
      s.building = f.b.id;
      this.core.sfx('assign');
    }
    this.core.markDirty();
    this.core.events.emit('slimes');
    return true;
  }

  /** 가장 잘 맞는 슬라임을 빈 자리에 자동 배치 */
  autoAssign(p: PlanetState): number {
    let placed = 0;
    const idle = this.on(p).filter((s) => s.building == null);
    const buildings = p.buildings.filter((b) => b.progress >= 1 && !b.paused && b.slimes.length < this.core.buildings.slots(b));
    const pairs: { s: SlimeInst; b: (typeof buildings)[number]; v: number }[] = [];
    for (const s of idle) for (const b of buildings) {
      const aff = this.core.buildings.def(b).affinity;
      pairs.push({ s, b, v: slimeContribution(s, aff) * this.core.life.workMult(s, aff, p, b.slimes.length) });
    }
    pairs.sort((a, b) => b.v - a.v);
    const used = new Set<number>();
    for (const pr of pairs) {
      if (used.has(pr.s.id)) continue;
      if (pr.b.slimes.length >= this.core.buildings.slots(pr.b)) continue;
      if (pr.v < 0.07) continue;
      pr.b.slimes.push(pr.s.id);
      pr.s.building = pr.b.id;
      used.add(pr.s.id);
      placed++;
    }
    if (placed) {
      this.core.markDirty();
      this.core.events.emit('slimes');
      this.core.sfx('assign');
    }
    return placed;
  }

  /** 자원 1단위의 가치 — 등급이 높을수록 귀하고, 가득 찬 자원은 낮게, 줄어드는 자원은 높게 */
  resourceWeights(): Record<ResourceId, number> {
    const res = this.core.res;
    const w = {} as Record<ResourceId, number>;
    for (const r of Object.keys(RESOURCES) as ResourceId[]) {
      let v = [1, 4, 25][RESOURCES[r].tier] ?? 1;
      const cap = res.cap(r);
      if (cap > 0 && this.core.state.resources[r] >= cap * 0.98 && res.rates[r] >= 0) v *= 0.15;
      else if (res.rates[r] < 0) v *= 1.6;
      w[r] = v;
    }
    return w;
  }

  /**
   * 최적 배치 — 행성의 모든 슬라임을 생산 가치 합이 가장 크도록 다시 배치합니다.
   * 슬라임 i를 건물 j에 넣은 가치 = 기여도(i, j의 성향) × 건물 j의 기여도 1당 생산 가치 − 슬라임 i의 자체 생산 손실.
   * 건물 자리 수만큼 열을 만들고, "배치 안 함" 열을 더해 헝가리안 알고리즘으로 최댓값을 구합니다.
   */
  optimize(p: PlanetState): { changed: number; assigned: number; before: number; after: number } {
    const res = this.core.res;
    const slimes = this.on(p);
    const weights = this.resourceWeights();
    const worth = (m: ResMap) => Object.entries(m).reduce((a, [k, v]) => a + (v as number) * weights[k as ResourceId], 0);
    const slimeMult = 1 + this.core.mods.slimeBonus + this.shrineBonus(p);
    const plan = res.getPlan();
    // 건물별 기여도 1당 가치
    const targets: { id: number; aff: string; unit: number; slots: number }[] = [];
    for (const b of p.buildings) {
      // 직접 멈춘 건물은 일할 수 없으니 제외 (규칙으로 잠깐 멈춘 건물은 곧 다시 돌아가므로 포함)
      if (b.progress < 1 || b.paused) continue;
      const slots = this.core.buildings.slots(b);
      if (slots <= 0) continue;
      const def = this.core.buildings.def(b);
      const { out, parts } = res.buildingRates(p, b);
      const local = 1 + parts.adj + parts.slime + parts.aura + parts.road;
      const eff = plan.find((e) => e.kind === 'building' && e.id === b.id)?.eff ?? 1;
      // 생산이 없는 건물(우주항·천문대 등)도 자리를 채우되, 성향이 맞는 슬라임이 가도록 작은 기본 가치를 줌
      const unit = Math.max(0.05, (worth(out) / Math.max(0.01, local)) * slimeMult * Math.max(0.25, eff));
      targets.push({ id: b.id, aff: def.affinity, unit, slots });
    }
    // 건물에서 일하면 자체 생산이 일부 줄어듦
    const loss = slimes.map((s) => worth(res.slimeRates(p, { ...s, building: null })) * (1 - WORKING_PASSIVE));
    const cols: number[] = [];
    for (let t = 0; t < targets.length; t++) for (let k = 0; k < targets[t].slots; k++) cols.push(t);
    // 성격·기분·숙련도까지 반영한 실제 작업 기여도
    const contrib = (s: SlimeInst, t: (typeof targets)[number]) => slimeContribution(s, t.aff) * this.core.life.workMult(s, t.aff, p, t.slots - 1);
    const base = slimes.map((s, i) => cols.map((t) => contrib(s, targets[t]) * targets[t].unit - loss[i]));
    // 1순위: 빈자리를 모두 채움 (배치 수 최대) · 2순위: 그 안에서 성향·생산 가치가 가장 큰 조합
    // 자리마다 아주 큰 보너스를 더하면, 가치 합보다 배치 수가 항상 먼저 비교됨
    const FILL = 1 + 2 * base.reduce((a, row) => a + row.reduce((m, v) => Math.max(m, Math.abs(v)), 0), 0);
    const value = base.map((row) => {
      const r = row.map((v) => v + FILL);
      for (let k = 0; k < slimes.length; k++) r.push(0); // 배치 안 함 (자리가 모자랄 때만)
      return r;
    });
    const valueOf = (s: SlimeInst, i: number, bid: number | null) => {
      const t = targets.find((x) => x.id === bid);
      return t ? contrib(s, t) * t.unit - loss[i] : 0;
    };
    const countOf = (ids: (number | null)[]) => ids.filter((id) => id != null && targets.some((t) => t.id === id)).length;
    const before = slimes.reduce((a, s, i) => a + valueOf(s, i, s.building), 0);
    const beforeN = countOf(slimes.map((s) => s.building));
    const pick = maxAssignment(value);
    const next = slimes.map((_, i) => (pick[i] >= 0 && pick[i] < cols.length ? targets[cols[pick[i]]].id : null));
    const after = slimes.reduce((a, s, i) => a + valueOf(s, i, next[i]), 0);
    const afterN = countOf(next);
    // 더 채우지도, 더 좋아지지도 않으면 그대로 둠 (불필요한 이동 방지)
    if (afterN < beforeN || (afterN === beforeN && after <= before + 1e-9)) return { changed: 0, assigned: slimes.filter((s) => s.building != null).length, before, after: before };
    let changed = 0;
    for (const b of p.buildings) b.slimes = [];
    slimes.forEach((s, i) => {
      if (s.building !== next[i]) changed++;
      s.building = next[i];
      if (next[i] != null) p.buildings.find((b) => b.id === next[i])!.slimes.push(s.id);
    });
    this.core.markDirty();
    this.core.events.emit('slimes');
    this.core.sfx('assign');
    return { changed, assigned: next.filter((x) => x != null).length, before, after };
  }

  // ───────── 성장 ─────────

  levelCap(s: SlimeInst): number {
    return LEVEL_CAP[s.evo];
  }

  addXp(s: SlimeInst, xp: number): boolean {
    const cap = this.levelCap(s);
    if (s.level >= cap) {
      s.xp = 0;
      return false;
    }
    s.xp += xp;
    let leveled = false;
    while (s.level < cap && s.xp >= xpForLevel(s.level)) {
      s.xp -= xpForLevel(s.level);
      s.level++;
      leveled = true;
    }
    if (s.level >= cap) s.xp = 0;
    if (leveled) {
      this.core.markDirty();
      this.core.events.emit('slimes');
    }
    return leveled;
  }

  feedCost(s: SlimeInst): number {
    return Math.ceil(xpForLevel(s.level) * 0.25 * RARITY_POWER[SLIMES[s.species].rarity] * this.feedDiscount(s));
  }

  /** 먹보는 먹이 비용 −30% */
  feedDiscount(s: SlimeInst): number {
    return s.trait === 'glutton' ? 0.7 : 1;
  }

  /** 젤리를 먹여 한 레벨(또는 남은 경험치)만큼 성장 */
  feed(id: number): boolean {
    const s = this.get(id);
    if (!s) return false;
    if (s.level >= this.levelCap(s)) {
      this.core.toast({ text: '레벨 한계에 도달했어요. 진화가 필요해요!', kind: 'warn' });
      return false;
    }
    const need = xpForLevel(s.level) - s.xp;
    const cost = Math.ceil(need * 0.25 * RARITY_POWER[SLIMES[s.species].rarity] * this.feedDiscount(s));
    if (!this.core.res.spend({ gel: cost })) {
      this.core.toast({ text: '젤리가 부족해요', kind: 'warn' });
      return false;
    }
    this.addXp(s, need);
    this.core.life.addMood(s, 30);
    this.core.sfx('feed');
    this.core.events.emit('slimes');
    return true;
  }

  feedNeed(s: SlimeInst): number {
    return Math.ceil((xpForLevel(s.level) - s.xp) * 0.25 * RARITY_POWER[SLIMES[s.species].rarity] * this.feedDiscount(s));
  }

  evolveCost(s: SlimeInst): ResMap {
    const sp = SLIMES[s.species];
    const k = s.evo + 1;
    const cost: ResMap = { gel: Math.ceil(50 * k * k * RARITY_POWER[sp.rarity]) };
    for (const [r, v] of Object.entries(sp.evolveItem)) cost[r as ResourceId] = (cost[r as ResourceId] ?? 0) + Math.ceil((v as number) * k * k);
    if (s.evo === 1) cost.crystal = (cost.crystal ?? 0) + 20;
    return cost;
  }

  canEvolve(s: SlimeInst): string | null {
    if (s.evo >= 2) return '최종 진화 단계예요';
    const feat = s.evo === 0 ? 'evo2' : 'evo3';
    if (!this.core.mods.features.has(feat)) return s.evo === 0 ? "연구 '슬라임 진화론' 필요" : "연구 '초월 진화' 필요";
    if (s.level < this.levelCap(s)) return `레벨 ${this.levelCap(s)} 필요`;
    return null;
  }

  evolve(id: number): boolean {
    const s = this.get(id);
    if (!s) return false;
    const err = this.canEvolve(s);
    if (err) {
      this.core.toast({ text: err, kind: 'warn' });
      return false;
    }
    if (!this.core.res.spend(this.evolveCost(s))) {
      this.core.toast({ text: '자원이 부족해요', kind: 'warn' });
      return false;
    }
    s.evo = (s.evo + 1) as 0 | 1 | 2;
    s.xp = 0;
    this.core.state.stats.evolved = (this.core.state.stats.evolved ?? 0) + 1;
    this.core.markDirty();
    this.core.events.emit('slimeEvolved', s);
    this.core.events.emit('slimes');
    this.core.sfx('evolve');
    this.core.toast({ text: `${s.name}이(가) ${SLIMES[s.species].evoNames[s.evo]}(으)로 진화했어요!`, kind: 'epic', icon: 'slime:' + s.species });
    return true;
  }

  // ───────── 융합 ─────────

  fusionCost(): ResMap {
    return { gel: 250, crystal: 15, research: 300 };
  }

  fusionResult(a: SlimeInst, b: SlimeInst): SlimeId | null {
    const r = FUSIONS.find((f) => (f.a === a.species && f.b === b.species) || (f.a === b.species && f.b === a.species));
    return r ? r.result : null;
  }

  canFuse(a: SlimeInst, b: SlimeInst): string | null {
    if (!this.core.mods.features.has('fusion')) return "연구 '슬라임 융합학' 필요";
    if (a.id === b.id) return '서로 다른 두 슬라임이 필요해요';
    if (a.level < 5 || b.level < 5) return '두 슬라임 모두 레벨 5 이상이어야 해요';
    if (a.planet !== b.planet) return '같은 행성에 있어야 해요';
    return null;
  }

  fuse(aId: number, bId: number): SlimeInst | null {
    const a = this.get(aId);
    const b = this.get(bId);
    if (!a || !b) return null;
    const err = this.canFuse(a, b);
    if (err) {
      this.core.toast({ text: err, kind: 'warn' });
      return null;
    }
    if (!this.core.res.spend(this.fusionCost())) {
      this.core.toast({ text: '자원이 부족해요', kind: 'warn' });
      return null;
    }
    let species = this.fusionResult(a, b);
    if (!species) {
      // 레시피가 없으면 더 높은 등급의 종이 나올 수 있음
      const rar = Math.max(SLIMES[a.species].rarity, SLIMES[b.species].rarity);
      const target = Math.min(3, rar + (Math.random() < 0.35 ? 1 : 0));
      const options = SLIME_ORDER.filter((id) => !SLIMES[id].fusionOnly && SLIMES[id].rarity === target);
      species = options.length ? options[Math.floor(Math.random() * options.length)] : a.species;
    }
    const planet = this.core.planets.get(a.planet)!;
    const level = Math.max(1, Math.floor((a.level + b.level) / 4));
    this.remove(a.id, true);
    this.remove(b.id, true);
    this.core.state.stats.fused = (this.core.state.stats.fused ?? 0) + 1;
    this.core.sfx('fusion');
    const s = this.create(species, planet, { level, source: 'fusion' });
    return s;
  }

  remove(id: number, silent = false) {
    const s = this.get(id);
    if (!s) return;
    if (s.building != null) this.assign(s.id, null);
    this.core.state.slimes = this.core.state.slimes.filter((x) => x.id !== id);
    this.core.markDirty();
    this.core.events.emit('slimes');
    if (!silent) this.core.events.emit('slimeRemoved', s);
  }

  release(id: number): boolean {
    const s = this.get(id);
    if (!s) return false;
    if (this.core.state.slimes.length <= 1) {
      this.core.toast({ text: '마지막 슬라임은 떠나보낼 수 없어요', kind: 'warn' });
      return false;
    }
    const gel = Math.ceil(10 * s.level * RARITY_POWER[SLIMES[s.species].rarity]);
    this.remove(id);
    this.core.res.add({ gel });
    this.core.toast({ text: `${s.name}이(가) 자유를 찾아 떠났어요 (+${gel} 젤리)`, kind: 'info' });
    return true;
  }

  transfer(id: number, planetId: string): boolean {
    const s = this.get(id);
    const p = this.core.planets.get(planetId);
    if (!s || !p || s.planet === planetId) return false;
    if (!this.hasRoom(p)) {
      this.core.toast({ text: '대상 행성에 공간이 부족해요', kind: 'warn' });
      return false;
    }
    if (!this.core.res.spend({ energy: 80 })) {
      this.core.toast({ text: '에너지 80이 필요해요', kind: 'warn' });
      return false;
    }
    if (s.building != null) this.assign(s.id, null);
    s.planet = planetId;
    this.core.markDirty();
    this.core.events.emit('slimes');
    this.core.toast({ text: `${s.name}이(가) ${p.name}(으)로 이주했어요`, kind: 'good' });
    return true;
  }

  // ───────── 시너지 ─────────

  diversityBonus(p: PlanetState): number {
    const n = new Set(this.on(p).map((s) => s.species)).size;
    return n >= 8 ? 0.2 : n >= 5 ? 0.1 : n >= 3 ? 0.05 : 0;
  }

  familyBonus(p: PlanetState, species: SlimeId): number {
    let n = 0;
    for (const s of this.core.state.slimes) if (s.planet === p.id && s.species === species) n++;
    return n >= 3 ? 1.5 : 1;
  }

  shrineBonus(p: PlanetState): number {
    const shrine = p.buildings.find((b) => b.type === 'slimeShrine' && b.progress >= 1);
    return shrine ? 0.3 * Math.pow(1.5, shrine.level - 1) : 0;
  }

  /** 작업 중인 슬라임 경험치 */
  stepXp(dt: number) {
    const rate = 1 + this.core.mods.xpRate;
    for (const s of this.core.state.slimes) {
      if (s.building == null) continue;
      this.addXp(s, dt * rate * this.core.life.xpMult(s));
    }
  }

  // ───────── 야생 슬라임 ─────────

  stepWild(dt: number) {
    const st = this.core.state;
    if (st.wild && st.time > st.wild.expires) {
      st.wild = null;
      this.core.events.emit('wild', null);
    }
    if (st.wild) return;
    if (this.core.prestige?.rule('lonely')) return;
    if (st.time < st.wildNext) return;
    const p = this.core.planets.active;
    const tiles = this.core.planets.tiles(p).filter((t) => t.d <= p.radius && t.d > p.radius - 1.6 && !t.water && !t.dep && !t.orn && !this.core.planets.buildingAt(p, t.x, t.y));
    if (!tiles.length) {
      st.wildNext = st.time + 20;
      return;
    }
    const t = tiles[Math.floor(Math.random() * tiles.length)];
    const species = pickWeighted(BIOMES[p.biome].natives, Math.random()).id;
    st.wild = { species, x: t.x, y: t.y, expires: st.time + 45, planet: p.id };
    const base = (st.stage <= 2 ? 50 : 110) * (this.core.life.weather(p).id === 'slimeRain' ? 0.25 : 1) * this.core.terra.tierOf(p).wild;
    st.wildNext = st.time + base + Math.random() * base;
    this.core.events.emit('wild', st.wild);
    void dt;
  }

  befriendWild(): boolean {
    const st = this.core.state;
    const w = st.wild;
    if (!w) return false;
    const p = this.core.planets.get(w.planet);
    if (!p) return false;
    if (!this.hasRoom(p)) {
      this.core.toast({ text: '슬라임이 머물 공간이 없어요! 슬라임 둥지를 지어주세요', kind: 'warn' });
      return false;
    }
    st.wild = null;
    this.core.events.emit('wild', null);
    st.stats.befriended = (st.stats.befriended ?? 0) + 1;
    this.core.sfx('befriend');
    this.create(w.species, p, { source: 'wild' });
    return true;
  }
}
