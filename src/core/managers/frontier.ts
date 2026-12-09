import type { GameCore } from '../game';
import { WAR_POINTS } from '../../data/league';
import type { GalaxyNode, Ship } from '../state';
import { CIVS, PIRATE_NAMES } from '../../data/cosmos';
import { FRONTIER, WEAPON_NAMES, pirateLoot, type Weapon } from '../../data/frontier';
import type { ResMap } from '../../data/resources';
import { findSpot } from './galaxy';
import { resText, type AssaultResult } from './cosmos';

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const WEAPONS: Weapon[] = ['laser', 'missile', 'fighter'];
/** 영역 선언·초신성이 될 수 있는 평범한 천체 */
const CLAIMABLE = new Set(['planet', 'asteroid', 'nebula', 'gasgiant', 'anomaly', 'derelict']);

export interface PirateAssault extends Omit<AssaultResult, 'boss'> {
  pirate: true;
  counter: number;
}

/** 살아 움직이는 은하 — 해적 기지, 외계 문명의 영역 다툼, 혜성, 초신성 */
export class FrontierManager {
  constructor(private core: GameCore) {}

  private get fs() {
    return this.core.state.frontier;
  }

  private stat(key: string, n = 1) {
    const s = this.core.state.stats;
    s[key] = (s[key] ?? 0) + n;
  }

  pirateBases(g?: number): GalaxyNode[] {
    return this.core.state.nodes.filter((n) => n.pirate && (g === undefined || (n.g ?? 0) === g));
  }

  /** 해적 기지가 커질수록 해적 습격도 세짐 */
  raidMult(): number {
    const lv = this.pirateBases().reduce((a, n) => a + n.pirate!.lv, 0);
    return 1 + Math.min(FRONTIER.pirateRaidMax, lv * FRONTIER.pirateRaid);
  }

  hpFor(lv: number, g: number): number {
    return Math.round(FRONTIER.pirateHp * lv * (1 + g * 0.6) * (1 + Math.max(0, this.core.state.stage - 6) * 0.5));
  }

  // ───────── 진행 ─────────

  step(dt: number, quiet: boolean) {
    const st = this.core.state;
    // 지나간 혜성은 사라짐 (꺼 둔 동안에도)
    const gone = st.nodes.filter((n) => n.expires && st.time >= n.expires && !this.core.exploration.busy(n.id));
    if (gone.length) {
      st.nodes = st.nodes.filter((n) => !gone.includes(n));
      this.core.events.emit('galaxy');
    }
    // 새 사건은 화면을 보고 있을 때만
    if (quiet) return;
    const fs = this.fs;
    if (st.stage >= 6 && this.core.cosmos.piratesActive) {
      if (fs.pirateIn < 0) fs.pirateIn = rand(...FRONTIER.pirateGap) * 0.5;
      fs.pirateIn -= dt;
      if (fs.pirateIn <= 0) {
        fs.pirateIn = rand(...FRONTIER.pirateGap);
        this.spawnPirate();
      }
      for (const n of this.pirateBases()) this.growBase(n, dt);
    }
    if (st.stage >= 5) {
      if (fs.claimIn < 0) fs.claimIn = rand(...FRONTIER.claimGap);
      fs.claimIn -= dt;
      if (fs.claimIn <= 0) {
        fs.claimIn = rand(...FRONTIER.claimGap);
        this.claimStep();
      }
    }
    if (st.stage >= 4 && this.core.mods.features.has('expeditions')) {
      if (fs.cometIn < 0) fs.cometIn = rand(...FRONTIER.cometGap) * 0.6;
      fs.cometIn -= dt;
      if (fs.cometIn <= 0) {
        fs.cometIn = rand(...FRONTIER.cometGap);
        this.spawnComet();
      }
    }
    if (st.stage >= 6) {
      if (fs.novaIn < 0) fs.novaIn = rand(...FRONTIER.novaGap);
      fs.novaIn -= dt;
      if (fs.novaIn <= 0) {
        fs.novaIn = rand(...FRONTIER.novaGap);
        this.nova();
      }
    }
  }

  private growBase(n: GalaxyNode, dt: number) {
    const p = n.pirate!;
    p.hp = Math.min(p.max, p.hp + ((p.max * 0.02) / 60) * dt);
    if (p.lv >= FRONTIER.pirateMaxLv) return;
    p.grow -= dt;
    if (p.grow > 0) return;
    p.grow = FRONTIER.pirateGrow;
    p.lv++;
    const max = this.hpFor(p.lv, n.g ?? 0);
    p.hp += max - p.max;
    p.max = max;
    this.core.toast({ text: `${n.name}이(가) 커졌어요! (Lv.${p.lv}) 해적 습격이 더 거세져요`, kind: 'warn', icon: 'warn' });
    this.core.events.emit('galaxy');
  }

  /** 내 영역 근처에서 다른 천체와 겹치지 않는 빈자리 */
  private openSpot(g: number, minD: number): { x: number; y: number } {
    const owned = this.core.galaxy.ownedNodes(g);
    const others = this.core.galaxy.galaxyNodes(g);
    let best = { x: 0, y: 0, d: -1 };
    for (let i = 0; i < 12; i++) {
      const c = owned[Math.floor(Math.random() * owned.length)];
      const s = findSpot(others, Math.random, 210 + i * 30 + rand(0, 40), 50, minD, c.x, c.y);
      if (s.d > best.d) best = s;
      if (s.d > minD) break;
    }
    return best;
  }

  // ───────── 해적 기지 ─────────

  /** 해적 기지를 세움 — 내 영역 근처 빈자리에 */
  spawnPirate(gPick?: number): GalaxyNode | null {
    const st = this.core.state;
    const gs = [0, ...st.warp.galaxies.map((w) => w.g)].filter((g) => this.pirateBases(g).length < FRONTIER.piratePerGalaxy && this.core.galaxy.ownedNodes(g).length);
    if (!gs.length) return null;
    const g = gPick !== undefined && gs.includes(gPick) ? gPick : gs[Math.floor(Math.random() * gs.length)];
    const spot = this.openSpot(g, 150);
    const gang = PIRATE_NAMES[(st.stats.pirateSpawns ?? 0) % PIRATE_NAMES.length];
    this.stat('pirateSpawns');
    const weapon = WEAPONS[Math.floor(Math.random() * WEAPONS.length)];
    const max = this.hpFor(1, g);
    const node: GalaxyNode = {
      id: `pb${this.core.nextId()}`,
      name: `${gang} 소굴`,
      x: spot.x,
      y: spot.y,
      kind: 'pirate',
      ring: Math.max(1, Math.round(Math.hypot(spot.x, spot.y) / 200)) + (g ? g + 1 : 0),
      explored: true,
      size: 2,
      surveys: 0,
      natives: [],
      treasure: null,
      pirate: { lv: 1, hp: max, max, grow: FRONTIER.pirateGrow, weapon },
    };
    if (g) node.g = g;
    st.nodes.push(node);
    this.core.toast({ text: `해적 '${gang}'이(가) ${this.core.warp.name(g)}에 기지를 세웠어요! 내버려 두면 점점 커져요`, kind: 'warn', icon: 'warn' });
    this.core.sfx('error');
    this.core.events.emit('galaxy');
    return node;
  }

  /** 해적 기지 공략 결과 */
  resolvePirateAssault(node: GalaxyNode, ships: Ship[]): PirateAssault | null {
    const p = node.pirate;
    if (!p) return null;
    const text: string[] = [];
    let gains: ResMap = {};
    const fleet = this.core.fleet;
    const raw = ships.reduce((a, s) => a + fleet.power(s), 0);
    const vs = ships.reduce((a, s) => a + fleet.power(s, p.weapon), 0);
    const counter = raw > 0 ? vs / raw : 1;
    const dmg = Math.round(vs * this.core.cosmos.assaultMult() * rand(0.85, 1.2));
    p.hp = Math.max(0, p.hp - dmg);
    this.stat('pirateHits');
    text.push(`함대 ${ships.length}척이 ${node.name}에 ${dmg} 피해를 입혔어요! (남은 체력 ${Math.ceil(p.hp)} / ${p.max})`);
    if (counter > 1.05) text.push(`상성 우위 — 해적의 ${WEAPON_NAMES[p.weapon]}에 강한 무기를 골랐어요!`);
    else if (counter < 0.95) text.push(`상성 불리 — 해적의 ${WEAPON_NAMES[p.weapon]}에 약한 무기가 많았어요.`);
    let killed = false;
    if (p.hp <= 0) {
      killed = true;
      gains = this.core.res.add(pirateLoot(p.lv, node.g ?? 0));
      this.stat('pirateBases');
      this.core.ally.addWar(WAR_POINTS.pirate);
      text.push(`${node.name}을(를) 무너뜨렸어요! 노획: ${resText(gains)}`);
      delete node.pirate;
      node.kind = 'derelict';
      node.name = node.name.replace(/ 소굴$/, ' 잔해');
      node.natives = ['mech', 'gravity'];
      node.treasure = Math.random() < 0.4 ? 'artifact' : null;
      this.core.state.history.push({ t: this.core.state.time, text: `해적 기지 '${node.name}'을(를) 무너뜨렸습니다.` });
      this.core.toast({ text: `해적 기지 격파!`, kind: 'epic', icon: 'star' });
    }
    this.core.events.emit('galaxy');
    this.core.events.emit('cosmos');
    return { pirate: true, dmg, killed, text, gains, counter };
  }

  // ───────── 외계 문명 영역 ─────────

  claims(civ?: string): GalaxyNode[] {
    return this.core.state.nodes.filter((n) => n.claim && (!civ || n.claim === civ));
  }

  claimStep() {
    const st = this.core.state;
    for (const c of st.cosmos.civs) {
      if (!c.met) continue;
      // 동맹은 영역을 나눠 줌
      if (c.treaty === 2) {
        for (const n of this.claims(c.id)) delete n.claim;
        continue;
      }
      if (c.treaty >= 1 || this.claims(c.id).length >= FRONTIER.claimMax) continue;
      const home = this.core.galaxy.node(c.node);
      if (!home) continue;
      let best: GalaxyNode | null = null;
      let bd = Infinity;
      for (const n of st.nodes) {
        if (n.g || n.planetId || n.station || n.claim || n.pirate || n.expires || !CLAIMABLE.has(n.kind)) continue;
        if (this.core.exploration.busy(n.id)) continue;
        const d = Math.hypot(n.x - home.x, n.y - home.y);
        if (d <= FRONTIER.claimRange && d < bd) {
          bd = d;
          best = n;
        }
      }
      if (!best) continue;
      best.claim = c.id;
      this.core.toast({ text: `${CIVS[c.id].name}이(가) '${best.name}'을(를) 자기 영역이라고 선언했어요`, kind: 'info', icon: 'planet' });
      this.core.events.emit('galaxy');
    }
  }

  /** 다른 문명의 영역에 식민지·정거장을 세움 */
  trespass(n: GalaxyNode, delta: number) {
    const c = n.claim ? this.core.state.cosmos.civs.find((x) => x.id === n.claim) : undefined;
    delete n.claim;
    if (!c) return;
    this.core.cosmos.addRel(c, delta);
    this.stat('trespass');
    this.core.toast({ text: `${CIVS[c.id].name}의 영역을 차지했어요 (관계 ${delta})`, kind: 'warn' });
    this.core.events.emit('cosmos');
  }

  // ───────── 혜성 · 초신성 ─────────

  spawnComet(): GalaxyNode | null {
    const st = this.core.state;
    if (st.nodes.some((n) => n.kind === 'comet')) return null;
    const gs = [0, ...st.warp.galaxies.map((w) => w.g)].filter((g) => this.core.galaxy.ownedNodes(g).length);
    const g = gs[Math.floor(Math.random() * gs.length)] ?? 0;
    if (!this.core.galaxy.ownedNodes(g).length) return null;
    const spot = this.openSpot(g, 130);
    const names = ['하늘꼬리', '은빛 꼬리', '얼음 방랑자', '푸른 화살', '별가루'];
    const node: GalaxyNode = {
      id: `cm${this.core.nextId()}`,
      name: `${names[(st.stats.comets ?? 0) % names.length]} 혜성`,
      x: spot.x,
      y: spot.y,
      kind: 'comet',
      ring: Math.max(1, Math.round(Math.hypot(spot.x, spot.y) / 200)) + (g ? g + 1 : 0),
      explored: false,
      size: 1,
      surveys: 0,
      natives: ['frost', 'cosmic'],
      treasure: Math.random() < 0.5 ? 'slime' : Math.random() < 0.4 ? 'artifact' : null,
      expires: st.time + FRONTIER.cometLife,
    };
    if (g) node.g = g;
    st.nodes.push(node);
    this.stat('comets');
    this.core.toast({ text: `${node.name}이(가) 지나가요! ${Math.round(FRONTIER.cometLife / 60)}분 안에 탐사선을 보내면 귀한 자원을 얻어요`, kind: 'epic', icon: 'star' });
    this.core.sfx('discovery');
    this.core.events.emit('galaxy');
    return node;
  }

  nova(): GalaxyNode | null {
    const st = this.core.state;
    if (st.nodes.filter((n) => n.kind === 'supernova').length >= FRONTIER.novaMax) return null;
    const pool = st.nodes.filter((n) => (n.kind === 'asteroid' || n.kind === 'nebula') && !n.station && !n.claim && !this.core.exploration.busy(n.id));
    if (!pool.length) return null;
    const n = pool[Math.floor(Math.random() * pool.length)];
    n.kind = 'supernova';
    n.natives = ['magma', 'cosmic'];
    n.surveys = 0;
    if (!n.treasure) n.treasure = 'artifact';
    this.stat('novas');
    if (this.core.galaxy.visible(n)) this.core.toast({ text: `초신성 폭발! '${n.name}'이(가) 초신성 잔해가 됐어요 — 크리스탈과 이색물질이 가득해요`, kind: 'epic', icon: 'star' });
    this.core.events.emit('galaxy');
    return n;
  }
}
