import type { GameCore } from '../game';
import type { GalaxyNode, PlanetState } from '../state';
import { BIOMES, MEGASTRUCTURES, NODE_KIND_NAMES, SPECIALIZATIONS, STATIONS, type BiomeId, type NodeKind, type SpecId, type StationKind } from '../../data/planets';
import type { MegaId } from '../../data/research';
import type { ResMap, ResourceId } from '../../data/resources';
import type { SlimeId } from '../../data/slimes';
import { mulberry32, strHash } from '../rng';
import { WARP } from '../../data/frontier';
import { CENTER } from './planet';

const NAME_A = ['아르', '벨', '시리', '노바', '오르', '카이', '루미', '테라', '미라', '제타', '에오', '솔라', '바르', '이온', '하이', '케플', '리겔', '베가', '안타', '폴라', '세레', '디오', '엘라', '키르'];
const NAME_B = ['나', '온', '스', '리아', '토', '라', '엘', '반', '스타', '마', '니스', '로', '데', '룬', '시아', '쿠스'];
const GREEK = ['α', 'β', 'γ', 'δ', 'ε', 'ζ', 'η', 'θ', 'Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ', 'Ⅶ', 'Ⅸ'];

/** 겹치지 않는 이름을 만드는 함수 */
export function makeNamer(rng: () => number, used = new Set<string>()) {
  return (fallback: string) => {
    for (let i = 0; i < 50; i++) {
      const n = NAME_A[Math.floor(rng() * NAME_A.length)] + NAME_B[Math.floor(rng() * NAME_B.length)] + (rng() < 0.5 ? ' ' + GREEK[Math.floor(rng() * GREEK.length)] : '');
      if (!used.has(n)) {
        used.add(n);
        return n;
      }
    }
    return fallback;
  };
}

/** 다른 천체와 충분히 떨어진 자리를 찾음 */
export function findSpot(others: { x: number; y: number }[], rng: () => number, radius: number, spread = 50, minD = 125, cx = 0, cy = 0): { x: number; y: number; d: number } {
  let best = { x: cx + radius, y: cy, d: -1 };
  for (let t = 0; t < 90; t++) {
    const ang = rng() * Math.PI * 2;
    const r = radius + (rng() - 0.5) * spread;
    const x = Math.round(cx + Math.cos(ang) * r);
    const y = Math.round(cy + Math.sin(ang) * r * 0.78);
    const d = others.length ? Math.min(...others.map((o) => Math.hypot(o.x - x, o.y - y))) : 1e9;
    if (d > best.d) best = { x, y, d };
    if (d > minD) break;
  }
  return best;
}

export class GalaxyManager {
  private connCache: Set<string> | null = null;

  constructor(private core: GameCore) {}

  invalidate() {
    this.connCache = null;
  }

  node(id: string): GalaxyNode | undefined {
    return this.core.state.nodes.find((n) => n.id === id);
  }

  nodeOfPlanet(p: PlanetState): GalaxyNode | undefined {
    return this.node(p.nodeId);
  }

  static generate(seed: number, homePlanetId: string): GalaxyNode[] {
    const rng = mulberry32(seed ^ 0x51ed);
    const nodes: GalaxyNode[] = [];
    const used = new Set<string>();
    const name = () => {
      for (let i = 0; i < 50; i++) {
        const n = NAME_A[Math.floor(rng() * NAME_A.length)] + NAME_B[Math.floor(rng() * NAME_B.length)] + (rng() < 0.5 ? ' ' + GREEK[Math.floor(rng() * GREEK.length)] : '');
        if (!used.has(n)) {
          used.add(n);
          return n;
        }
      }
      return '미지의 좌표 ' + nodes.length;
    };
    nodes.push({ id: 'home', name: '고향 성계', x: 0, y: 0, kind: 'home', biome: 'verdant', ring: 0, explored: true, size: 2, planetId: homePlanetId, surveys: 0, natives: [], treasure: null });
    type RingSpec = { r: [number, number]; kinds: NodeKind[]; biomes: BiomeId[] };
    const rings: RingSpec[] = [
      { r: [210, 270], kinds: ['planet', 'planet', 'asteroid', 'nebula', 'derelict'], biomes: ['forest', 'desert'] },
      { r: [380, 470], kinds: ['planet', 'planet', 'planet', 'asteroid', 'anomaly', 'nebula', 'derelict'], biomes: ['ocean', 'volcanic', 'ice'] },
      { r: [560, 670], kinds: ['planet', 'planet', 'planet', 'planet', 'asteroid', 'asteroid', 'anomaly', 'nebula', 'derelict'], biomes: ['crystal', 'mechanical', 'forest', 'volcanic'] },
      { r: [760, 880], kinds: ['planet', 'planet', 'planet', 'planet', 'asteroid', 'anomaly', 'anomaly', 'nebula', 'derelict', 'derelict'], biomes: ['mechanical', 'crystal', 'ocean', 'ice'] },
      { r: [960, 1080], kinds: ['planet', 'planet', 'planet', 'anomaly', 'anomaly', 'anomaly', 'nebula', 'derelict', 'asteroid', 'nebula'], biomes: ['crystal', 'desert', 'mechanical'] },
    ];
    const shuffle = <T>(a: T[]) => {
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
      }
      return a;
    };
    let idn = 0;
    rings.forEach((ring, ri) => {
      const kinds = shuffle([...ring.kinds]);
      const biomes = shuffle([...ring.biomes]);
      const n = kinds.length;
      const offset = rng() * Math.PI * 2;
      kinds.forEach((kind, i) => {
        let x = 0;
        let y = 0;
        for (let tries = 0; tries < 30; tries++) {
          const ang = offset + (i / n) * Math.PI * 2 + (rng() - 0.5) * (Math.PI / n) * 0.9;
          const rad = ring.r[0] + rng() * (ring.r[1] - ring.r[0]);
          x = Math.cos(ang) * rad;
          y = Math.sin(ang) * rad * 0.78;
          if (nodes.every((o) => Math.hypot(o.x - x, o.y - y) > 120)) break;
        }
        const biome = kind === 'planet' ? biomes[i % biomes.length] : undefined;
        const natives: SlimeId[] =
          kind === 'planet' ? BIOMES[biome!].natives.map((n) => n.id)
          : kind === 'nebula' ? ['cosmic', 'gravity']
          : kind === 'anomaly' ? ['dimension', 'cosmic']
          : kind === 'derelict' ? ['mech', 'gravity']
          : ['mineral', 'magma'];
        let treasure: GalaxyNode['treasure'] = null;
        const tr = rng();
        if (kind === 'derelict') treasure = tr < 0.5 ? 'blueprint' : 'artifact';
        else if (kind === 'anomaly') treasure = tr < 0.55 ? 'slime' : 'artifact';
        else if (kind === 'nebula') treasure = 'slime';
        else if (kind === 'planet') treasure = tr < 0.35 ? 'slime' : tr < 0.5 ? 'artifact' : null;
        else if (kind === 'asteroid') treasure = tr < 0.2 ? 'artifact' : null;
        nodes.push({
          id: `n${idn++}`,
          name: name(),
          x: Math.round(x),
          y: Math.round(y),
          kind,
          biome,
          ring: ri + 1,
          explored: false,
          size: kind === 'planet' ? 1 + Math.floor(rng() * 3) : 1,
          surveys: 0,
          natives,
          treasure,
        });
      });
    });
    // 첫 고리에는 반드시 고고학 보상이 하나는 있도록
    const firstDerelict = nodes.find((n) => n.ring === 1 && n.kind === 'derelict');
    if (firstDerelict) firstDerelict.treasure = 'blueprint';
    return nodes;
  }

  // ───────── 범위·가시성 ─────────

  /** 내 식민지·정거장·워프 게이트 (g를 주면 그 은하만) */
  ownedNodes(g?: number): GalaxyNode[] {
    return this.core.state.nodes.filter((n) => (n.planetId || n.station || n.kind === 'gate') && (g === undefined || (n.g ?? 0) === g));
  }

  galaxyNodes(g: number): GalaxyNode[] {
    return this.core.state.nodes.filter((n) => (n.g ?? 0) === g);
  }

  baseRange(): number {
    const comms = this.core.buildings.allOf('comms').reduce((s, b) => s + 50 * b.level, 0);
    return 300 + this.core.mods.range + comms;
  }

  reachOf(n: GalaxyNode): number {
    if (n.planetId) return this.baseRange();
    if (n.station) return STATIONS[n.station].range + this.core.mods.range * 0.5;
    if (n.kind === 'gate') return this.baseRange() * WARP.gateReach;
    return 0;
  }

  distToOwned(target: GalaxyNode): { d: number; from: GalaxyNode } {
    let best = { d: Infinity, from: this.core.state.nodes[0] };
    for (const o of this.ownedNodes(target.g ?? 0)) {
      const d = Math.hypot(o.x - target.x, o.y - target.y) - this.reachOf(o);
      if (d < best.d) best = { d, from: o };
    }
    return best;
  }

  inRange(n: GalaxyNode): boolean {
    if (this.megaDone('stellarGate')) return true;
    return this.distToOwned(n).d <= 0;
  }

  visible(n: GalaxyNode): boolean {
    if (n.explored || n.planetId || n.station || n.pirate || n.expires) return true;
    return this.distToOwned(n).d <= 260;
  }

  nearestOwned(n: GalaxyNode): GalaxyNode {
    let best = this.core.state.nodes[0];
    let bd = Infinity;
    for (const o of this.ownedNodes(n.g ?? 0)) {
      const d = Math.hypot(o.x - n.x, o.y - n.y);
      if (d < bd) {
        bd = d;
        best = o;
      }
    }
    return best;
  }

  // ───────── 연결망 ─────────

  connectedNodes(): Set<string> {
    if (this.connCache) return this.connCache;
    const set = new Set<string>(['home']);
    // 은하 연합 — 워프 게이트끼리 이어져 다른 은하의 항로망도 고향과 연결됨
    if (this.core.state.stage >= 8) for (const n of this.core.state.nodes) if (n.kind === 'gate') set.add(n.id);
    const routes = this.core.state.routes;
    let changed = true;
    while (changed) {
      changed = false;
      for (const r of routes) {
        if (set.has(r.a) && !set.has(r.b)) {
          set.add(r.b);
          changed = true;
        }
        if (set.has(r.b) && !set.has(r.a)) {
          set.add(r.a);
          changed = true;
        }
      }
    }
    this.connCache = set;
    return set;
  }

  isConnected(nodeId: string): boolean {
    return this.connectedNodes().has(nodeId);
  }

  connectedPlanets(): Set<string> {
    const out = new Set<string>();
    for (const p of this.core.state.planets) if (this.isConnected(p.nodeId)) out.add(p.id);
    return out;
  }

  delivery(p: PlanetState): number {
    if (p.nodeId === 'home') return 1;
    return this.isConnected(p.nodeId) ? 1 : 0.5;
  }

  networkBonus(): number {
    return Math.min(0.4, this.core.state.routes.length * 0.04);
  }

  specGalaxyBonus(r: ResourceId): number {
    let b = 0;
    for (const p of this.core.state.planets) {
      if (!p.spec || !this.isConnected(p.nodeId)) continue;
      const sd = SPECIALIZATIONS[p.spec];
      if (sd.galaxy.res.includes(r)) b += sd.galaxy.value;
    }
    return b;
  }

  routeRange(): number {
    if (this.megaDone('stellarGate')) return Infinity;
    return 460 + this.core.mods.range * 0.5;
  }

  isTerminal(n: GalaxyNode): boolean {
    if (n.station || n.kind === 'gate') return true;
    if (!n.planetId) return false;
    const p = this.core.planets.get(n.planetId);
    return !!p && !!this.core.buildings.hasFeature('terminal', p);
  }

  canRoute(aId: string, bId: string): string | null {
    if (!this.core.mods.features.has('routes')) return "연구 '행성간 물류' 필요";
    const a = this.node(aId);
    const b = this.node(bId);
    if (!a || !b || a === b) return '잘못된 대상';
    if (!this.isTerminal(a)) return `${a.name}에 교역 터미널이 필요해요`;
    if (!this.isTerminal(b)) return `${b.name}에 교역 터미널 또는 정거장이 필요해요`;
    if ((a.g ?? 0) !== (b.g ?? 0)) return '다른 은하와는 직접 항로를 이을 수 없어요 (워프 게이트와 연결하세요)';
    if (this.core.state.routes.some((r) => (r.a === aId && r.b === bId) || (r.a === bId && r.b === aId))) return '이미 연결된 항로예요';
    if (Math.hypot(a.x - b.x, a.y - b.y) > this.routeRange()) return '항로 거리가 너무 멀어요';
    if (!this.core.exploration.idleShips('freighter').length) return '대기 중인 수송선이 필요해요';
    return null;
  }

  addRoute(aId: string, bId: string): boolean {
    const err = this.canRoute(aId, bId);
    if (err) {
      this.core.toast({ text: err, kind: 'warn' });
      return false;
    }
    const ship = this.core.exploration.idleShips('freighter')[0];
    ship.status = 'route';
    this.core.state.routes.push({ id: `r${this.core.nextId()}`, a: aId, b: bId, ship: ship.id });
    this.invalidate();
    this.core.markDirty();
    this.core.events.emit('galaxy');
    this.core.events.emit('ships');
    this.core.sfx('route');
    this.core.toast({ text: `항로 연결: ${this.node(aId)!.name} ⟷ ${this.node(bId)!.name}`, kind: 'epic', icon: 'route' });
    return true;
  }

  removeRoute(id: string) {
    const r = this.core.state.routes.find((x) => x.id === id);
    if (!r) return;
    const ship = this.core.state.ships.find((s) => s.id === r.ship);
    if (ship) ship.status = 'idle';
    this.core.state.routes = this.core.state.routes.filter((x) => x !== r);
    this.invalidate();
    this.core.markDirty();
    this.core.events.emit('galaxy');
    this.core.events.emit('ships');
  }

  // ───────── 정거장 ─────────

  canBuildStation(n: GalaxyNode, kind: StationKind): string | null {
    if (!this.core.mods.features.has('stations')) return "연구 '정거장 공학' 필요";
    if (!n.explored) return '먼저 탐사해야 해요';
    if (n.station) return '이미 정거장이 있어요';
    if (!STATIONS[kind].allowed.includes(n.kind)) return `${NODE_KIND_NAMES[n.kind]}에는 지을 수 없어요`;
    if (!this.inRange(n)) return '탐사 범위 밖이에요';
    if (n.pirate) return '해적 기지가 있어요';
    return null;
  }

  buildStation(nodeId: string, kind: StationKind): boolean {
    const n = this.node(nodeId);
    if (!n) return false;
    const err = this.canBuildStation(n, kind);
    if (err) {
      this.core.toast({ text: err, kind: 'warn' });
      return false;
    }
    if (!this.core.res.spend(STATIONS[kind].cost)) {
      this.core.toast({ text: '자원이 부족해요', kind: 'warn' });
      return false;
    }
    n.station = kind;
    if (n.claim) this.core.frontier.trespass(n, -10);
    this.core.markDirty();
    this.core.events.emit('galaxy');
    this.core.sfx('build');
    this.core.toast({ text: `${n.name}에 ${STATIONS[kind].name} 건설 완료!`, kind: 'epic', icon: 'station' });
    return true;
  }

  stationCount(): number {
    return this.core.state.nodes.filter((n) => n.station).length;
  }

  // ───────── 식민지 ─────────

  createColony(node: GalaxyNode): PlanetState {
    const maxRadius = [5.4, 6.4, 7.4][Math.max(0, Math.min(2, node.size - 1))];
    const p: PlanetState = {
      id: `p_${node.id}`,
      nodeId: node.id,
      name: node.name,
      biome: node.biome ?? 'verdant',
      seed: strHash(node.id + ':' + this.core.state.seed),
      radius: maxRadius - 1.4,
      maxRadius,
      buildings: [],
      cleared: [],
      edits: {},
      spec: null,
      founded: this.core.state.time,
      terraform: 0,
    };
    this.core.state.planets.push(p);
    node.planetId = p.id;
    // 중앙 정리 후 개척 본부
    this.core.buildings.place('colonyHQ', CENTER, CENTER, { free: true, instant: true, planet: p });
    const natives = BIOMES[p.biome].natives;
    const sp = natives[Math.floor(Math.random() * natives.length)].id;
    this.core.slimes.create(sp, p, { source: 'colony' });
    this.invalidate();
    this.core.markDirty();
    this.core.events.emit('galaxy');
    return p;
  }

  terraformCost(p: PlanetState): ResMap {
    const k = p.terraform + 1;
    return { alloy: 700 * k, bio: 1200 * k, energy: 1500 * k };
  }

  terraform(p: PlanetState): boolean {
    if (p.radius >= p.maxRadius) {
      this.core.toast({ text: '더 이상 확장할 수 없어요', kind: 'warn' });
      return false;
    }
    if (!this.core.res.spend(this.terraformCost(p))) {
      this.core.toast({ text: '자원이 부족해요', kind: 'warn' });
      return false;
    }
    p.terraform++;
    this.core.planets.expand(p, p.radius + 0.7);
    this.core.sfx('stage');
    return true;
  }

  // ───────── 특화 ─────────

  specCost(): ResMap {
    return { circuits: 150, research: 4000 };
  }

  setSpec(p: PlanetState, spec: SpecId | null): boolean {
    if (!this.core.mods.features.has('specialization')) return false;
    if (p.spec === spec) return false;
    if (!this.core.res.spend(this.specCost())) {
      this.core.toast({ text: '자원이 부족해요', kind: 'warn' });
      return false;
    }
    p.spec = spec;
    this.core.markDirty();
    this.core.events.emit('galaxy');
    this.core.events.emit('planet');
    if (spec) this.core.toast({ text: `${p.name}: ${SPECIALIZATIONS[spec].name}(으)로 특화`, kind: 'good' });
    return true;
  }

  // ───────── 거대 구조물 ─────────

  mega(id: MegaId) {
    return this.core.state.megas.find((m) => m.id === id);
  }

  megaDone(id: MegaId): boolean {
    return !!this.core.state.megas.find((m) => m.id === id && m.done);
  }

  canStartMega(id: MegaId): string | null {
    if (!this.core.mods.features.has('megastructures')) return "연구 '거대 구조 공학' 필요";
    if (!this.core.mods.megas.has(id)) return '관련 연구가 필요해요';
    if (this.mega(id)) return '이미 건설 중이거나 완성되었어요';
    const def = MEGASTRUCTURES[id];
    const missing = (def.requires ?? []).filter((r) => !this.megaDone(r));
    if (missing.length) return `${missing.map((m) => MEGASTRUCTURES[m].name).join(', ')} 완성 필요`;
    return null;
  }

  startMega(id: MegaId): boolean {
    const err = this.canStartMega(id);
    if (err) {
      this.core.toast({ text: err, kind: 'warn' });
      return false;
    }
    if (!this.core.res.spend(MEGASTRUCTURES[id].cost)) {
      this.core.toast({ text: '자원이 부족해요', kind: 'warn' });
      return false;
    }
    this.core.state.megas.push({ id, progress: 0, done: false });
    this.core.events.emit('mega', { id, started: true });
    this.core.sfx('build');
    this.core.toast({ text: `${MEGASTRUCTURES[id].name} 건설 시작!`, kind: 'epic', icon: 'mega' });
    return true;
  }

  stepMegas(dt: number) {
    for (const m of this.core.state.megas) {
      if (m.done) continue;
      m.progress = Math.min(1, m.progress + dt / MEGASTRUCTURES[m.id].buildTime);
      if (m.progress >= 1) {
        m.done = true;
        this.core.recomputeModifiers();
        this.core.events.emit('mega', { id: m.id, done: true });
        this.core.sfx('stage');
        this.core.toast({ text: `${MEGASTRUCTURES[m.id].name} 완성! ${MEGASTRUCTURES[m.id].effectText}`, kind: 'epic', icon: 'mega' });
      }
    }
  }
}
