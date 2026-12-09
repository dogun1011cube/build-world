import type { GameCore } from '../game';
import type { Expedition, GalaxyNode, Ship } from '../state';
import { SHIPS, type ShipId, type BuildingId } from '../../data/buildings';
import { ARTIFACTS, BIOMES, NODE_KIND_NAMES } from '../../data/planets';
import type { ResMap, ResourceId } from '../../data/resources';
import { SLIMES, type SlimeId } from '../../data/slimes';
import { slimeContribution } from './resources';
import { FRONTIER, THEMES, WARP } from '../../data/frontier';

export interface ExpeditionReport {
  node: GalaxyNode;
  kind: Expedition['kind'];
  first: boolean;
  /** 거대 천체·해적 기지 공략 결과 */
  assault?: { dmg: number; killed: boolean; pirate?: boolean };
  gains: ResMap;
  slime?: SlimeId;
  slimeLost?: boolean;
  artifact?: string;
  blueprint?: BuildingId;
  colony?: string;
  text: string[];
}

const BLUEPRINTS: BuildingId[] = ['slimeShrine', 'ancientAmplifier', 'starForge'];

export class ExplorationManager {
  constructor(private core: GameCore) {}

  hangarCap(): number {
    const sp = this.core.buildings.hasFeature('spaceport');
    return sp ? 4 + 2 * (sp.level - 1) : 0;
  }

  shipCost(type: ShipId): ResMap {
    let mult = 1 - this.core.mods.costReduction * 0.5;
    if (this.core.buildings.hasFeature('elevator')) mult *= 0.75;
    if (this.core.state.planets.some((p) => p.spec === 'shipyard')) mult *= 0.7;
    const out: ResMap = {};
    for (const [k, v] of Object.entries(SHIPS[type].cost)) out[k as ResourceId] = Math.ceil((v as number) * mult);
    return out;
  }

  canBuildShip(type: ShipId): string | null {
    if (!this.core.buildings.hasFeature('spaceport')) return '우주항이 필요해요';
    if (!this.core.mods.ships.has(type)) return '연구가 필요해요';
    if (this.core.state.ships.length >= this.hangarCap()) return '격납고가 가득 찼어요 (우주항 업그레이드)';
    return null;
  }

  buildShip(type: ShipId): Ship | null {
    const err = this.canBuildShip(type);
    if (err) {
      this.core.toast({ text: err, kind: 'warn' });
      return null;
    }
    if (!this.core.res.spend(this.shipCost(type))) {
      this.core.toast({ text: '자원이 부족해요', kind: 'warn' });
      return null;
    }
    const ship: Ship = { id: this.core.nextId(), type, status: 'idle' };
    this.core.state.ships.push(ship);
    this.core.state.stats.shipsBuilt = (this.core.state.stats.shipsBuilt ?? 0) + 1;
    this.core.events.emit('ships');
    this.core.sfx('build');
    this.core.toast({ text: `${SHIPS[type].name} 건조 완료!`, kind: 'good', icon: 'ship' });
    return ship;
  }

  scrapShip(id: number) {
    const s = this.core.state.ships.find((x) => x.id === id);
    if (!s || s.status !== 'idle') return;
    this.core.state.ships = this.core.state.ships.filter((x) => x !== s);
    const refund: ResMap = {};
    for (const [k, v] of Object.entries(SHIPS[s.type].cost)) refund[k as ResourceId] = Math.floor((v as number) * 0.4);
    this.core.res.add(refund);
    this.core.events.emit('ships');
  }

  idleShips(type?: ShipId): Ship[] {
    return this.core.state.ships.filter((s) => s.status === 'idle' && (!type || s.type === type));
  }

  speedMult(type: ShipId, ship?: Ship): number {
    let m = SHIPS[type].speed * (1 + this.core.mods.shipSpeed + (ship ? this.core.fleet.stats(ship).speed : 0));
    if (this.core.state.planets.some((p) => p.spec === 'shipyard')) m *= 1.2;
    m *= 1 + this.core.buildings.allOf('comms').length * 0.1;
    if (this.core.buildings.hasFeature('elevator')) m *= 1.15;
    return m;
  }

  duration(node: GalaxyNode, type: ShipId, kind: Expedition['kind'], ship?: Ship): number {
    if (this.core.galaxy.megaDone('stellarGate')) return 3;
    const from = this.core.galaxy.nearestOwned(node);
    const d = Math.hypot(from.x - node.x, from.y - node.y);
    let base = (20 + d * 0.11) * (kind === 'colonize' ? 1.5 : kind === 'survey' ? 0.8 : kind === 'assault' ? 1.2 : 1);
    if (this.slingshot(node, from)) base *= FRONTIER.slingshot;
    // 다른 은하로 가려면 워프 게이트를 지나야 함
    if (node.g) base += WARP.hop;
    return Math.max(5, base / this.speedMult(type, ship));
  }

  /** 근처의 탐사한 블랙홀이 중력으로 우주선을 밀어 줌 */
  slingshot(node: GalaxyNode, from?: GalaxyNode): GalaxyNode | null {
    const g = node.g ?? 0;
    for (const b of this.core.state.nodes) {
      if (b.kind !== 'blackhole' || !b.explored || (b.g ?? 0) !== g || b === node) continue;
      if (Math.hypot(b.x - node.x, b.y - node.y) <= FRONTIER.slingRange) return b;
      if (from && Math.hypot(b.x - from.x, b.y - from.y) <= FRONTIER.slingRange) return b;
    }
    return null;
  }

  /** 탐사 행운 — 천문대, 우주항·천문대의 탐사 슬라임 */
  luck(): number {
    let l = 0;
    const obs = this.core.buildings.hasFeature('observatory');
    if (obs) l += 0.15 * obs.level;
    for (const p of this.core.state.planets) {
      for (const b of p.buildings) {
        const f = this.core.buildings.def(b).feature;
        if (f !== 'spaceport' && f !== 'observatory' && f !== 'comms') continue;
        for (const sid of b.slimes) {
          const s = this.core.slimes.get(sid);
          if (s) l += slimeContribution(s, 'explore') * 0.5;
        }
      }
    }
    return l;
  }

  busy(nodeId: string): Expedition | undefined {
    return this.core.state.expeditions.find((e) => e.node === nodeId);
  }

  pickShip(kind: Expedition['kind'], group = 0): Ship | undefined {
    if (kind === 'colonize') return this.idleShips('colony')[0];
    if (kind === 'assault') return this.core.cosmos.assaultFleet(group)[0];
    const ex = this.idleShips('explorer');
    return ex[0] ?? this.idleShips('scout')[0];
  }

  canLaunch(node: GalaxyNode, kind: Expedition['kind'], group = 0): string | null {
    if (!this.core.mods.features.has('expeditions')) return "연구 '로켓 공학' 필요";
    if (!this.core.buildings.hasFeature('spaceport')) return '우주항이 필요해요';
    if (node.kind === 'home') return '고향 성계예요';
    if (node.kind === 'gate') return '워프 게이트예요';
    if (node.pirate && kind !== 'assault') return '해적 기지예요 — 전투함을 보내 공략하세요';
    if (this.busy(node.id)) return '이미 우주선이 향하고 있어요';
    if (!this.core.galaxy.inRange(node)) return '탐사 범위 밖이에요 (통신탑·정거장으로 범위 확장)';
    if (kind === 'colonize') {
      if (!this.core.mods.features.has('colonization')) return "연구 '행성 개척' 필요";
      if (node.kind !== 'planet') return '행성에만 식민지를 세울 수 있어요';
      if (!node.explored) return '먼저 탐사해야 해요';
      if (node.planetId) return '이미 식민지가 있어요';
      if (node.expires) return '혜성에는 식민지를 세울 수 없어요';
      if (!this.idleShips('colony').length) return '대기 중인 개척선이 필요해요';
      return null;
    }
    if (kind === 'assault') {
      const b = this.core.cosmos.bossAt(node.id);
      if (!b && !node.pirate) return '공략할 수 있는 곳이 아니에요';
      if (!node.explored) return '먼저 탐사해야 해요';
      if (b?.defeated) return '이미 쓰러뜨렸어요';
      if (!this.pickShip('assault', group)) return group ? `${group}편대에 대기 중인 전투함이 없어요` : '대기 중인 탐사선·전투함이 필요해요';
      return null;
    }
    if (kind === 'survey' && (node.kind === 'alien' || node.kind === 'boss')) return '이곳은 재조사할 수 없어요';
    if (kind === 'survey' && !node.explored) return '먼저 탐사해야 해요';
    if (!this.pickShip(kind)) return '대기 중인 탐사선이 필요해요';
    return null;
  }

  launch(nodeId: string, kind: Expedition['kind'], group = 0): Expedition | null {
    const node = this.core.galaxy.node(nodeId);
    if (!node) return null;
    const err = this.canLaunch(node, kind, group);
    if (err) {
      this.core.toast({ text: err, kind: 'warn' });
      return null;
    }
    const fleet = kind === 'assault' ? this.core.cosmos.assaultFleet(group) : [this.pickShip(kind)!];
    const ship = fleet[0];
    for (const f of fleet) f.status = 'expedition';
    const from = this.core.galaxy.nearestOwned(node);
    // 함대는 가장 느린 배에 맞춰 움직임
    const slow = fleet.reduce((a, f) => (this.speedMult(f.type, f) < this.speedMult(a.type, a) ? f : a), ship);
    const exp: Expedition = {
      id: this.core.nextId(),
      ship: ship.id,
      node: node.id,
      from: from.id,
      start: this.core.state.time,
      duration: this.duration(node, slow.type, kind, slow),
      kind,
    };
    if (fleet.length > 1) exp.fleet = fleet.slice(1).map((f) => f.id);
    this.core.state.expeditions.push(exp);
    this.core.state.stats.launches = (this.core.state.stats.launches ?? 0) + 1;
    this.core.events.emit('expedition', exp);
    this.core.events.emit('ships');
    this.core.sfx('launch');
    return exp;
  }

  step(quiet = false) {
    const now = this.core.state.time;
    const done = this.core.state.expeditions.filter((e) => now >= e.start + e.duration);
    for (const e of done) this.complete(e, quiet);
  }

  private complete(e: Expedition, quiet: boolean) {
    const st = this.core.state;
    st.expeditions = st.expeditions.filter((x) => x !== e);
    const node = this.core.galaxy.node(e.node);
    const ship = st.ships.find((s) => s.id === e.ship);
    if (!node) {
      if (ship) ship.status = 'idle';
      return;
    }
    const report: ExpeditionReport = { node, kind: e.kind, first: false, gains: {}, text: [] };
    const fleet = (e.fleet ?? []).map((id) => st.ships.find((s) => s.id === id)).filter((s): s is Ship => !!s);
    if (e.kind === 'assault') {
      if (ship) ship.status = 'idle';
      for (const f of fleet) f.status = 'idle';
      const ships = ship ? [ship, ...fleet] : fleet;
      const r = node.pirate ? this.core.frontier.resolvePirateAssault(node, ships) : this.core.cosmos.resolveAssault(node, ships);
      if (r) {
        report.text.push(...r.text);
        report.gains = r.gains;
        report.assault = { dmg: r.dmg, killed: r.killed, pirate: 'pirate' in r };
      }
    } else if (e.kind === 'colonize') {
      if (ship) st.ships = st.ships.filter((s) => s !== ship);
      if (!node.planetId) {
        if (node.claim) this.core.frontier.trespass(node, FRONTIER.claimPenalty);
        const p = this.core.galaxy.createColony(node);
        report.colony = p.id;
        report.text.push(`${BIOMES[p.biome].name} '${p.name}'에 식민지를 세웠어요!`);
        st.stats.colonies = (st.stats.colonies ?? 0) + 1;
      }
    } else {
      if (ship) ship.status = 'idle';
      const first = e.kind === 'explore' && !node.explored;
      this.rollLoot(node, first, report, (ship?.type === 'explorer' ? 0.25 : 0) + (ship ? this.core.fleet.stats(ship).luck : 0));
      if (first && node.kind === 'alien') report.text.push(...this.core.cosmos.meet(node));
      if (first && node.kind === 'boss' && node.boss) report.text.push('거대한 그림자가 꿈틀거려요… 함대를 보내 공략할 수 있어요.');
      if (node.kind !== 'alien' && node.kind !== 'boss' && node.kind !== 'comet') this.core.life.maybeEvent(node.id, node.ring);
    }
    this.core.events.emit('expeditionDone', report);
    this.core.events.emit('ships');
    this.core.events.emit('galaxy');
    if (!quiet) this.core.sfx('discovery');
  }

  private rollLoot(node: GalaxyNode, first: boolean, report: ExpeditionReport, shipLuck: number) {
    const st = this.core.state;
    const luck = this.luck() + shipLuck;
    const ring = Math.max(1, node.ring);
    const g: ResMap = {};
    const add = (r: ResourceId, v: number) => (g[r] = (g[r] ?? 0) + Math.round(v));
    const rnd = (a: number, b: number) => a + Math.random() * (b - a);
    report.first = first;
    if (first) {
      node.explored = true;
      st.stats.explored = (st.stats.explored ?? 0) + 1;
      report.text.push(`${node.name}: ${node.kind === 'planet' ? BIOMES[node.biome!].name : NODE_KIND_NAMES[node.kind]} 발견!`);
      if (node.kind === 'alien' || node.kind === 'boss') {
        report.gains = this.core.res.add({ research: 200 * ring });
        return;
      }
    } else {
      node.surveys++;
    }
    const k = first ? 1 : 0.45;
    switch (node.kind) {
      case 'planet':
        add('minerals', 220 * ring * k * rnd(0.8, 1.3));
        add('bio', 180 * ring * k * rnd(0.8, 1.3));
        if (ring >= 2) add('crystal', 8 * ring * k);
        if (first) report.text.push(`${BIOMES[node.biome!].identity} — 식민지를 세울 수 있어요.`);
        break;
      case 'asteroid':
        add('minerals', 500 * ring * rnd(0.8, 1.4) * (first ? 1.2 : 1));
        add('alloy', 50 * ring * rnd(0.8, 1.3));
        if (Math.random() < 0.3 + luck * 0.3) add('exotic', ring * rnd(0.5, 1.5));
        break;
      case 'nebula':
        add('research', 500 * ring * k * rnd(0.8, 1.3));
        add('crystal', 25 * ring * k * rnd(0.8, 1.3));
        break;
      case 'anomaly':
        add('exotic', 3 * ring * k * rnd(0.7, 1.4));
        add('research', 300 * ring * k);
        break;
      case 'derelict':
        add('circuits', 30 * ring * k * rnd(0.8, 1.3));
        add('alloy', 120 * ring * k);
        break;
      case 'blackhole':
        add('exotic', 6 * ring * k * rnd(0.8, 1.4));
        add('research', 700 * ring * k * rnd(0.8, 1.2));
        if (first) report.text.push('블랙홀의 중력이 근처를 지나는 우주선을 더 빠르게 밀어 줘요!');
        break;
      case 'gasgiant':
        add('energy', 600 * ring * k * rnd(0.8, 1.3));
        add('gel', 60 * ring * k * rnd(0.8, 1.3));
        if (first) report.text.push('궤도 정거장을 지으면 에너지와 젤리를 계속 퍼 올릴 수 있어요.');
        break;
      case 'supernova':
        add('crystal', 60 * ring * k * rnd(0.8, 1.3));
        add('exotic', 4 * ring * k * rnd(0.7, 1.4));
        add('research', 400 * ring * k);
        break;
      case 'comet':
        add('gel', 120 * ring * k * rnd(0.8, 1.3));
        add('exotic', 3 * ring * k * rnd(0.8, 1.5));
        add('research', 500 * ring * k);
        if (first) this.core.state.stats.cometsCaught = (this.core.state.stats.cometsCaught ?? 0) + 1;
        break;
    }
    // 특별 보상
    if (node.treasure && (first || Math.random() < 0.25 + luck * 0.2)) {
      const t = node.treasure;
      node.treasure = null;
      if (t === 'artifact') this.giveArtifact(report);
      else if (t === 'relic') this.giveRelic(node, report) || this.giveArtifact(report);
      else if (t === 'blueprint') this.giveBlueprint(report) || this.giveArtifact(report);
      else if (t === 'slime') this.giveSlime(node, report);
    } else if (!first && Math.random() < 0.08 + luck * 0.15) {
      this.giveSlime(node, report);
    }
    // 이색물질 우연 발견
    if (Math.random() < luck * 0.15 && ring >= 2) add('exotic', ring);
    report.gains = this.core.res.add(g);
  }

  /** 아직 없는 유물 하나를 줌 — 이름 반환, 모두 모았으면 null */
  grantArtifact(): string | null {
    const free = ARTIFACTS.filter((a) => !a.relic && !this.core.state.artifacts.includes(a.id));
    if (!free.length) return null;
    const a = free[Math.floor(Math.random() * free.length)];
    this.core.state.artifacts.push(a.id);
    this.core.recomputeModifiers();
    return a.id;
  }

  /** 테마 은하 깊은 곳의 유물 */
  private giveRelic(node: GalaxyNode, report: ExpeditionReport): boolean {
    const id = THEMES[this.core.warp.theme(node.g ?? 0).id].relic;
    const a = ARTIFACTS.find((x) => x.id === id);
    if (!a || this.core.state.artifacts.includes(a.id)) return false;
    this.core.state.artifacts.push(a.id);
    this.core.state.stats.relics = (this.core.state.stats.relics ?? 0) + 1;
    this.core.recomputeModifiers();
    report.artifact = a.id;
    report.text.push(`은하의 유물 발견: ${a.name} — ${a.desc}`);
    return true;
  }

  private giveArtifact(report: ExpeditionReport): boolean {
    const free = ARTIFACTS.filter((a) => !a.relic && !this.core.state.artifacts.includes(a.id));
    if (!free.length) {
      report.gains.exotic = (report.gains.exotic ?? 0) + 10;
      this.core.res.add({ exotic: 10 });
      return false;
    }
    const a = free[Math.floor(Math.random() * free.length)];
    this.core.state.artifacts.push(a.id);
    this.core.recomputeModifiers();
    report.artifact = a.id;
    report.text.push(`유물 발견: ${a.name} — ${a.desc}`);
    return true;
  }

  private giveBlueprint(report: ExpeditionReport): boolean {
    const free = BLUEPRINTS.filter((b) => !this.core.state.blueprints.includes(b));
    if (!free.length) return false;
    const b = free[0];
    this.core.state.blueprints.push(b);
    this.core.recomputeModifiers();
    report.blueprint = b;
    report.text.push('고대 설계도를 발견했어요! 건설 메뉴의 특수 탭을 확인하세요.');
    return true;
  }

  private giveSlime(node: GalaxyNode, report: ExpeditionReport) {
    if (!node.natives.length) return;
    const sp = node.natives[Math.floor(Math.random() * node.natives.length)];
    report.slime = sp;
    const target = [this.core.planets.home(), ...this.core.state.planets].find((p) => this.core.slimes.hasRoom(p));
    if (!target) {
      this.core.slimes.discover(sp);
      report.slimeLost = true;
      report.text.push(`${SLIMES[sp].name}을(를) 만났지만 머물 공간이 없어 도감에만 기록했어요.`);
      return;
    }
    this.core.slimes.create(sp, target, { source: 'expedition', announce: false });
    report.text.push(`${SLIMES[sp].name}이(가) 탐사선을 따라 ${target.name}(으)로 왔어요!`);
  }
}
