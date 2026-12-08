import type { GameCore } from '../game';
import type { BossState, CivDeal, CivState, GalaxyNode, PlanetState, Ship } from '../state';
import {
  ASSAULT_POWER,
  BOSSES,
  BOSS_ORDER,
  CIVS,
  CIV_ORDER,
  DIPLO,
  PIRATE,
  PIRATE_NAMES,
  TREATIES,
  relLevel,
  type BossId,
  type CivId,
  type CosmoEffect,
} from '../../data/cosmos';
import { RESOURCES, type ResMap, type ResourceId } from '../../data/resources';
import { ARTIFACTS } from '../../data/planets';
import { SLIMES } from '../../data/slimes';
import { BASE_VALUE } from './market';
import { mulberry32 } from '../rng';

export interface Defense {
  towers: number;
  fleet: number;
  allies: number;
  mult: number;
  total: number;
}

export interface RaidResult {
  planet: string;
  won: boolean;
  power: number;
  def: number;
  ships: number;
  gains: ResMap;
  stolen: ResMap;
}

export interface AssaultResult {
  boss: BossId;
  dmg: number;
  killed: boolean;
  text: string[];
  gains: ResMap;
}

const STEAL: ResourceId[] = ['minerals', 'energy', 'bio', 'gel', 'alloy', 'circuits'];

function ringOf(r: number): number {
  return r < 300 ? 1 : r < 500 ? 2 : r < 700 ? 3 : r < 900 ? 4 : 5;
}

/** 보기 좋은 수로 반올림 */
export function nice(n: number): number {
  if (n < 20) return Math.max(1, Math.round(n));
  if (n < 200) return Math.round(n / 5) * 5;
  if (n < 2000) return Math.round(n / 10) * 10;
  return Math.round(n / 100) * 100;
}

function rand(a: number, b: number) {
  return a + Math.random() * (b - a);
}

export function resText(m: ResMap): string {
  return Object.entries(m)
    .filter(([, v]) => (v as number) >= 1)
    .map(([k, v]) => `${RESOURCES[k as ResourceId].name} ${Math.round(v as number).toLocaleString()}`)
    .join(', ');
}

export class CosmosManager {
  constructor(private core: GameCore) {}

  private get cs() {
    return this.core.state.cosmos;
  }

  private stat(key: string, n = 1) {
    const s = this.core.state.stats;
    s[key] = (s[key] ?? 0) + n;
  }

  // ───────── 배치 ─────────

  /** 외계 문명·거대 천체 좌표를 은하에 놓음 (예전 세이브에도 결정적으로 추가) */
  ensure() {
    const st = this.core.state;
    if (!st.nodes.length) return;
    const rng = mulberry32((st.seed ^ 0x2c05) >>> 0);
    const place = (id: string, radius: number, name: string, kind: 'alien' | 'boss', extra: Partial<GalaxyNode>) => {
      const found = st.nodes.find((n) => n.id === id);
      if (found) return found;
      let best = { x: radius, y: 0, d: -1 };
      for (let t = 0; t < 90; t++) {
        const ang = rng() * Math.PI * 2;
        const r = radius + (rng() - 0.5) * 50;
        const x = Math.round(Math.cos(ang) * r);
        const y = Math.round(Math.sin(ang) * r * 0.78);
        const d = Math.min(...st.nodes.map((o) => Math.hypot(o.x - x, o.y - y)));
        if (d > best.d) best = { x, y, d };
        if (d > 125) break;
      }
      const node: GalaxyNode = { id, name, x: best.x, y: best.y, kind, ring: ringOf(radius), explored: false, size: 2, surveys: 0, natives: [], treasure: null, ...extra };
      st.nodes.push(node);
      return node;
    };
    for (const id of CIV_ORDER) {
      const def = CIVS[id];
      const node = place(`c_${id}`, def.radius, def.name, 'alien', { civ: id, biome: def.biome });
      if (!this.cs.civs.some((c) => c.id === id)) {
        this.cs.civs.push({ id, node: node.id, met: false, rel: def.startRel, treaty: 0, deals: [], dealsAt: 0, giftAt: 0, request: null, reqAt: 0 });
      }
    }
    for (const id of BOSS_ORDER) {
      const def = BOSSES[id];
      const node = place(`b_${id}`, def.radius, def.name, 'boss', { boss: id });
      if (!this.cs.bosses.some((b) => b.id === id)) this.cs.bosses.push({ id, node: node.id, hp: def.hp, max: def.hp, defeated: false, hits: 0 });
    }
  }

  civ(id: CivId): CivState {
    return this.cs.civs.find((c) => c.id === id)!;
  }

  civAt(nodeId: string): CivState | undefined {
    return this.cs.civs.find((c) => c.node === nodeId);
  }

  boss(id: BossId): BossState {
    return this.cs.bosses.find((b) => b.id === id)!;
  }

  bossAt(nodeId: string): BossState | undefined {
    return this.cs.bosses.find((b) => b.node === nodeId);
  }

  /** 교역·선물 규모 — 문명 단계가 오를수록 커짐 */
  scale(): number {
    return 1 + Math.max(0, this.core.state.stage - 5) * 0.6;
  }

  /** 외교 탭을 보여 줄지 */
  get unlocked(): boolean {
    return this.core.state.stage >= 5 || this.cs.civs.some((c) => c.met);
  }

  // ───────── 외계 문명 ─────────

  meet(node: GalaxyNode): string[] {
    const c = this.civAt(node.id);
    if (!c || c.met) return [];
    const def = CIVS[c.id];
    c.met = true;
    c.reqAt = this.core.state.time + 240;
    this.refreshDeals(c);
    this.stat('contacts');
    this.core.state.history.push({ t: this.core.state.time, text: `${def.people} 문명 '${def.name}'과(와) 첫 접촉했습니다.` });
    this.core.toast({ text: `첫 접촉! ${def.name}`, kind: 'epic', icon: 'galaxy' });
    this.core.events.emit('cosmos');
    return [`${def.people} 문명 '${def.name}'과(와) 처음 만났어요!`, `“${def.hello}”`];
  }

  addRel(c: CivState, v: number) {
    const before = relLevel(c.rel).name;
    c.rel = Math.max(-100, Math.min(100, c.rel + v));
    const after = relLevel(c.rel).name;
    if (before !== after && v > 0) this.core.toast({ text: `${CIVS[c.id].name}: 관계가 '${after}'(으)로 좋아졌어요`, kind: 'good', icon: 'heart' });
    if (c.treaty > 0 && c.rel < TREATIES[c.treaty].need - DIPLO.breakMargin) {
      this.core.toast({ text: `${CIVS[c.id].name}이(가) ${TREATIES[c.treaty].name}을 파기했어요`, kind: 'warn' });
      c.treaty = (c.treaty - 1) as 0 | 1;
      this.core.recomputeModifiers();
    }
    this.core.events.emit('cosmos');
  }

  /** 교역 비율 — 관계가 좋을수록 많이 받음 */
  rate(c: CivState): number {
    return 0.65 + ((c.rel + 100) / 200) * 0.6 + (c.treaty === 2 ? 0.1 : 0);
  }

  giftCost(c: CivState): ResMap {
    const r = CIVS[c.id].likes;
    return { [r]: nice((150 * this.scale()) / BASE_VALUE[r]) };
  }

  giftError(c: CivState): string | null {
    if (!c.met) return '아직 만나지 않았어요';
    const left = c.giftAt - this.core.state.time;
    if (left > 0) return `${Math.ceil(left)}초 뒤에 다시 보낼 수 있어요`;
    if (!this.core.res.canAfford(this.giftCost(c))) return '자원이 부족해요';
    return null;
  }

  gift(id: CivId): boolean {
    const c = this.civ(id);
    const err = this.giftError(c);
    if (err) {
      this.core.toast({ text: err, kind: 'warn' });
      return false;
    }
    this.core.res.spend(this.giftCost(c));
    c.giftAt = this.core.state.time + DIPLO.giftCd;
    const gain = 6 * (1 - Math.max(0, c.rel) / 140);
    this.stat('gifts');
    this.core.sfx('coin');
    this.core.toast({ text: `${CIVS[c.id].name}에게 선물을 보냈어요 (관계 +${gain.toFixed(1)})`, kind: 'good', icon: 'heart' });
    this.addRel(c, gain);
    return true;
  }

  refreshDeals(c: CivState) {
    const def = CIVS[c.id];
    const sc = this.scale();
    const deals: CivDeal[] = [];
    for (let i = 0; i < 3; i++) {
      const give = def.buys[i % def.buys.length];
      const get = def.sells[(i + (i === 2 ? 1 : 0)) % def.sells.length];
      const value = rand(180, 340) * sc;
      deals.push({ give, giveAmt: nice(value / BASE_VALUE[give]), get, getBase: value / BASE_VALUE[get], left: 2 });
    }
    c.deals = deals;
    c.dealsAt = this.core.state.time + DIPLO.dealGap;
  }

  dealGet(c: CivState, d: CivDeal): number {
    return Math.max(1, Math.floor(d.getBase * this.rate(c)));
  }

  dealError(c: CivState, d: CivDeal): string | null {
    if (!c.met) return '아직 만나지 않았어요';
    if (c.rel < DIPLO.tradeMin) return '관계가 나빠 교역을 거부해요';
    if (d.left <= 0) return '다음 제안을 기다려요';
    if (!this.core.res.canAfford({ [d.give]: d.giveAmt })) return '자원이 부족해요';
    return null;
  }

  trade(id: CivId, i: number): boolean {
    const c = this.civ(id);
    const d = c.deals[i];
    if (!d) return false;
    const err = this.dealError(c, d);
    if (err) {
      this.core.toast({ text: err, kind: 'warn' });
      return false;
    }
    this.core.res.spend({ [d.give]: d.giveAmt });
    const got = this.core.res.add({ [d.get]: this.dealGet(c, d) });
    d.left--;
    this.stat('alienTrades');
    this.core.sfx('coin');
    this.core.toast({ text: `교역 성사! ${resText(got)} 받음`, kind: 'good', icon: 'market' });
    this.addRel(c, 1.5);
    return true;
  }

  treatyError(c: CivState): string | null {
    if (!c.met) return '아직 만나지 않았어요';
    if (c.treaty >= 2) return '이미 동맹이에요';
    const t = TREATIES[c.treaty + 1];
    if (c.rel < t.need) return `관계 ${t.need} 이상 필요해요`;
    if (!this.core.res.canAfford(t.cost)) return '자원이 부족해요';
    return null;
  }

  sign(id: CivId): boolean {
    const c = this.civ(id);
    const err = this.treatyError(c);
    if (err) {
      this.core.toast({ text: err, kind: 'warn' });
      return false;
    }
    const t = TREATIES[c.treaty + 1];
    this.core.res.spend(t.cost);
    c.treaty = (c.treaty + 1) as 1 | 2;
    this.stat('treaties');
    if (c.treaty === 2) this.stat('alliances');
    this.core.recomputeModifiers();
    this.core.state.history.push({ t: this.core.state.time, text: `${CIVS[c.id].name}과(와) ${t.name}을 맺었습니다.` });
    this.core.toast({ text: `${CIVS[c.id].name}과(와) ${t.name} 체결!`, kind: 'epic', icon: 'star' });
    this.core.sfx('achievement');
    this.core.events.emit('cosmos');
    return true;
  }

  private makeRequest(c: CivState) {
    const def = CIVS[c.id];
    const sc = this.scale();
    const res = Math.random() < 0.5 ? def.likes : def.buys[Math.floor(Math.random() * def.buys.length)];
    const rew = def.sells[Math.floor(Math.random() * def.sells.length)];
    c.request = {
      res,
      amt: nice((260 * sc) / BASE_VALUE[res]),
      until: this.core.state.time + DIPLO.reqTime,
      reward: { [rew]: nice((340 * sc) / BASE_VALUE[rew]) },
    };
    this.core.toast({ text: `${def.name}의 부탁: ${RESOURCES[res].name} ${c.request.amt.toLocaleString()}`, kind: 'info', icon: 'galaxy' });
    this.core.events.emit('cosmos');
  }

  requestError(c: CivState): string | null {
    if (!c.request) return '부탁이 없어요';
    if (!this.core.res.canAfford({ [c.request.res]: c.request.amt })) return '자원이 부족해요';
    return null;
  }

  fulfill(id: CivId): boolean {
    const c = this.civ(id);
    const err = this.requestError(c);
    if (err || !c.request) {
      this.core.toast({ text: err ?? '부탁이 없어요', kind: 'warn' });
      return false;
    }
    this.core.res.spend({ [c.request.res]: c.request.amt });
    const got = this.core.res.add(c.request.reward);
    c.request = null;
    c.reqAt = this.core.state.time + rand(...DIPLO.reqGap);
    this.stat('requests');
    this.core.sfx('coin');
    this.core.toast({ text: `부탁을 들어줬어요! ${resText(got)} 받음`, kind: 'good', icon: 'heart' });
    this.addRel(c, 10);
    return true;
  }

  // ───────── 보너스 ─────────

  effects(): CosmoEffect[] {
    const out: CosmoEffect[] = [];
    for (const c of this.cs.civs) {
      const def = CIVS[c.id];
      if (!def) continue;
      if (c.treaty === 1) out.push(...def.friend.effects);
      else if (c.treaty === 2) out.push(...def.ally.effects);
    }
    for (const b of this.cs.bosses) if (b.defeated && BOSSES[b.id]) out.push(...BOSSES[b.id].trophy.effects);
    return out;
  }

  // ───────── 우주 해적 ─────────

  get piratesActive(): boolean {
    return this.core.state.stage >= 5 && !!this.core.buildings.hasFeature('spaceport');
  }

  private get citadelDown(): boolean {
    return !!this.cs.bosses.find((b) => b.id === 'citadel')?.defeated;
  }

  raidPower(): number {
    const st = this.core.state;
    const p = PIRATE.basePower * (1 + PIRATE.perStage * Math.max(0, st.stage - 5)) * (1 + PIRATE.perRaid * Math.min(this.cs.raids, PIRATE.maxRaidGrowth));
    return p * (this.citadelDown ? 0.5 : 1);
  }

  towerPower(p: PlanetState): number {
    let sum = 0;
    for (const b of p.buildings) {
      if (b.type !== 'defenseTower' || b.progress < 1 || b.paused || b.held) continue;
      const eff = this.core.res.entryFor(b.id)?.eff ?? 1;
      sum += PIRATE.tower * (1 + PIRATE.towerLevel * (b.level - 1)) * eff * (1 + b.slimes.length * 0.25);
    }
    return sum;
  }

  idleFleetPower(): number {
    return this.core.exploration.idleShips().reduce((a, s) => a + (ASSAULT_POWER[s.type] ?? 0), 0);
  }

  defenseMult(): number {
    let m = 1;
    for (const e of this.effects()) if (e.type === 'defense') m += e.value;
    return m;
  }

  defense(p: PlanetState): Defense {
    const towers = this.towerPower(p);
    const fleet = this.idleFleetPower() * PIRATE.fleetShare;
    const allies = this.cs.civs.reduce((a, c) => a + PIRATE.allyHelp[c.treaty] * this.scale(), 0);
    const mult = this.defenseMult();
    return { towers, fleet, allies, mult, total: Math.round((towers + fleet + allies) * mult) };
  }

  private scheduleNext() {
    this.cs.raidIn = rand(...PIRATE.gap) * (this.citadelDown ? 1.6 : 1);
  }

  private startRaid() {
    const st = this.core.state;
    const pool = [this.core.planets.home(), ...st.planets];
    const target = pool[Math.floor(Math.random() * pool.length)];
    const power = Math.round(this.raidPower() * rand(0.85, 1.15));
    this.cs.raid = {
      planet: target.id,
      arrive: st.time + PIRATE.warn,
      power,
      demand: { alloy: nice(power * 3 * this.core.prestige.tributeMult()), energy: nice(power * 8 * this.core.prestige.tributeMult()) },
      ships: Math.max(1, Math.min(6, Math.round(power / 35))),
      gang: PIRATE_NAMES[this.cs.raids % PIRATE_NAMES.length],
    };
    this.core.toast({ text: `해적 '${this.cs.raid.gang}'이(가) ${target.name}(으)로 다가와요!`, kind: 'epic', icon: 'warn' });
    this.core.sfx('error');
    this.core.events.emit('raid', { phase: 'warn' });
    this.core.events.emit('cosmos');
  }

  tributeError(): string | null {
    const r = this.cs.raid;
    if (!r) return '다가오는 해적이 없어요';
    if (!this.core.res.canAfford(r.demand)) return '자원이 부족해요';
    return null;
  }

  payTribute(): boolean {
    const r = this.cs.raid;
    const err = this.tributeError();
    if (err || !r) {
      this.core.toast({ text: err ?? '다가오는 해적이 없어요', kind: 'warn' });
      return false;
    }
    this.core.res.spend(r.demand);
    this.stat('tributes');
    this.cs.raid = null;
    this.cs.last = { won: true, text: `공물을 바쳐 '${r.gang}'을(를) 돌려보냈어요.`, t: this.core.state.time };
    this.scheduleNext();
    this.core.toast({ text: '공물을 받은 해적들이 물러갔어요', kind: 'info' });
    this.core.events.emit('raid', { phase: 'tribute', planet: r.planet });
    this.core.events.emit('cosmos');
    return true;
  }

  /** 습격을 지금 결판냄 (테스트·디버그용으로도 사용) */
  resolveRaid(quiet = false): RaidResult | null {
    const r = this.cs.raid;
    if (!r) return null;
    const st = this.core.state;
    const p = this.core.planets.get(r.planet) ?? this.core.planets.home();
    const d = this.defense(p);
    const won = d.total >= r.power;
    let gains: ResMap = {};
    const stolen: ResMap = {};
    let text: string;
    if (won) {
      gains = this.core.res.add({ alloy: r.power * 2.5, circuits: r.power * 0.3, ...(r.power >= 90 ? { exotic: 1 } : {}) });
      this.stat('raidsWon');
      text = `${p.name}이(가) '${r.gang}'을(를) 물리쳤어요! (방어력 ${d.total} vs ${r.power}) ${resText(gains) ? `노획: ${resText(gains)}` : '창고가 가득 차 노획물은 담지 못했어요.'}`;
    } else {
      const frac = PIRATE.lossMax * (1 - d.total / r.power);
      for (const k of STEAL) {
        const amt = Math.floor(Math.min(st.resources[k] * frac, (r.power * PIRATE.lossValue) / BASE_VALUE[k]));
        if (amt >= 1) {
          st.resources[k] -= amt;
          stolen[k] = amt;
        }
      }
      this.stat('raidsLost');
      text = `'${r.gang}'에게 ${p.name}이(가) 약탈당했어요. (방어력 ${d.total} vs ${r.power}) 잃은 자원: ${resText(stolen) || '없음'}`;
    }
    this.cs.raids++;
    this.cs.raid = null;
    this.cs.last = { won, text, t: st.time };
    this.scheduleNext();
    const res: RaidResult = { planet: p.id, won, power: r.power, def: d.total, ships: r.ships, gains, stolen };
    if (!quiet) {
      this.core.toast({ text, kind: won ? 'epic' : 'warn', icon: won ? 'star' : 'warn' });
      this.core.sfx(won ? 'achievement' : 'error');
    }
    this.core.events.emit('raid', { phase: 'resolve', ...res });
    this.core.events.emit('resources');
    this.core.events.emit('cosmos');
    return res;
  }

  private stepRaids(dt: number, quiet: boolean) {
    const cs = this.cs;
    if (cs.raid) {
      // 게임을 꺼 둔 동안에는 해적도 기다려 줌
      if (quiet) cs.raid.arrive += dt;
      else if (this.core.state.time >= cs.raid.arrive) this.resolveRaid();
      return;
    }
    if (!this.piratesActive) return;
    if (cs.raidIn < 0) {
      cs.raidIn = PIRATE.firstDelay;
      return;
    }
    if (quiet) return;
    cs.raidIn -= dt;
    if (cs.raidIn <= 0) this.startRaid();
  }

  // ───────── 거대 천체 ─────────

  /** 공략에 나설 수 있는 대기 함대 (공격력 높은 순) */
  assaultFleet(): Ship[] {
    return this.core.exploration
      .idleShips()
      .filter((s) => (ASSAULT_POWER[s.type] ?? 0) > 0)
      .sort((a, b) => (ASSAULT_POWER[b.type] ?? 0) - (ASSAULT_POWER[a.type] ?? 0));
  }

  assaultMult(): number {
    return 1 + this.cs.civs.filter((c) => c.treaty === 2).length * 0.1;
  }

  fleetPower(ships: Ship[]): number {
    return Math.round(ships.reduce((a, s) => a + (ASSAULT_POWER[s.type] ?? 0), 0) * this.assaultMult());
  }

  resolveAssault(node: GalaxyNode, ships: Ship[]): AssaultResult | null {
    const b = this.bossAt(node.id);
    if (!b) return null;
    const def = BOSSES[b.id];
    const text: string[] = [];
    let gains: ResMap = {};
    if (b.defeated) {
      text.push(`${def.name}은(는) 이미 쓰러졌어요.`);
      return { boss: b.id, dmg: 0, killed: false, text, gains };
    }
    const dmg = Math.round(this.fleetPower(ships) * rand(0.85, 1.2));
    b.hp = Math.max(0, b.hp - dmg);
    b.hits++;
    this.stat('bossHits');
    text.push(`함대 ${ships.length}척이 ${def.name}에게 ${dmg} 피해를 입혔어요! (남은 체력 ${Math.ceil(b.hp)} / ${b.max})`);
    let killed = false;
    if (b.hp <= 0) {
      killed = true;
      b.defeated = true;
      this.stat('bossKills');
      gains = this.core.res.add(def.reward);
      text.push(`${def.name}을(를) 쓰러뜨렸어요! 보상: ${resText(gains)}`);
      text.push(`전리품 '${def.trophy.name}' — ${def.trophy.text}`);
      if (def.slime) {
        const target = [this.core.planets.home(), ...this.core.state.planets].find((p) => this.core.slimes.hasRoom(p));
        if (target) {
          this.core.slimes.create(def.slime, target, { source: 'expedition', announce: false });
          text.push(`${SLIMES[def.slime].name}이(가) 함대를 따라 ${target.name}(으)로 왔어요!`);
        } else this.core.slimes.discover(def.slime);
      }
      if (def.artifact) {
        const a = this.core.exploration.grantArtifact();
        if (a) text.push(`유물 발견: ${ARTIFACTS.find((x) => x.id === a)?.name ?? a}`);
      }
      this.core.recomputeModifiers();
      this.core.state.history.push({ t: this.core.state.time, text: `거대 천체 '${def.name}'을(를) 쓰러뜨렸습니다.` });
      this.core.toast({ text: `${def.name} 격파!`, kind: 'epic', icon: 'star' });
    }
    this.core.events.emit('cosmos');
    return { boss: b.id, dmg, killed, text, gains };
  }

  // ───────── 진행 ─────────

  step(dt: number, quiet: boolean) {
    const now = this.core.state.time;
    for (const c of this.cs.civs) {
      // 관계는 조약 수준 쪽으로 천천히 되돌아감
      const floor = c.treaty === 2 ? 60 : c.treaty === 1 ? 25 : 0;
      if (c.rel > floor) c.rel = Math.max(floor, c.rel - 0.004 * dt);
      else if (c.rel < 0) c.rel = Math.min(0, c.rel + 0.005 * dt);
      if (!c.met) continue;
      if (now >= c.dealsAt) this.refreshDeals(c);
      if (c.request && now > c.request.until) {
        c.request = null;
        c.reqAt = now + rand(...DIPLO.reqGap);
        if (!quiet) this.core.toast({ text: `${CIVS[c.id].name}의 부탁을 들어주지 못했어요 (관계 -6)`, kind: 'warn' });
        this.addRel(c, -6);
      } else if (!c.request && !quiet && now >= c.reqAt && c.rel > DIPLO.tradeMin) this.makeRequest(c);
    }
    for (const b of this.cs.bosses) {
      if (b.defeated || b.hp >= b.max) continue;
      b.hp = Math.min(b.max, b.hp + ((b.max * BOSSES[b.id].regen) / 60) * dt);
    }
    this.stepRaids(dt, quiet);
  }
}
