import type { GameCore } from '../game';
import type { GalaxyNode, PlanetState, WarpGalaxy } from '../state';
import { BIOMES, type NodeKind } from '../../data/planets';
import type { ResMap, ResourceId } from '../../data/resources';
import type { SlimeId } from '../../data/slimes';
import { THEMES, THEME_BONUS, THEME_ORDER, WARP, gateCost, gateTime, type ThemeDef, type ThemeId } from '../../data/frontier';
import { mulberry32 } from '../rng';
import { findSpot, makeNamer } from './galaxy';

/** 워프 게이트와 테마 은하 */
export class WarpManager {
  constructor(private core: GameCore) {}

  private get ws() {
    return this.core.state.warp;
  }

  /** 지금까지 연 은하 수 (고향 포함) */
  count(): number {
    return 1 + this.ws.galaxies.length;
  }

  galaxy(g: number): WarpGalaxy | undefined {
    return this.ws.galaxies.find((x) => x.g === g);
  }

  theme(g: number): ThemeDef {
    if (!g) return THEMES.home;
    const w = this.galaxy(g);
    return w ? THEMES[w.theme] : THEMES.home;
  }

  name(g: number): string {
    return g ? this.galaxy(g)?.name ?? `은하 ${g}` : THEMES.home.name;
  }

  /** 이 천체가 있는 은하의 테마 보너스 */
  themeBonus(nodeId: string, r: ResourceId): number {
    const n = this.core.galaxy.node(nodeId);
    if (!n || !n.g) return 0;
    return this.theme(n.g).res.includes(r) ? THEME_BONUS : 0;
  }

  planetTheme(p: PlanetState): ThemeDef {
    return this.theme(this.core.galaxy.node(p.nodeId)?.g ?? 0);
  }

  nextCost(): ResMap {
    return gateCost(this.ws.galaxies.length + 1);
  }

  nextTime(): number {
    return gateTime(this.ws.galaxies.length + 1);
  }

  canStart(): string | null {
    if (!this.core.mods.features.has('warp')) return "연구 '워프 게이트' 필요";
    if (!this.core.buildings.hasFeature('spaceport')) return '우주항이 필요해요';
    if (this.ws.build) return '이미 워프 게이트를 짓고 있어요';
    if (this.ws.galaxies.length >= WARP.maxGalaxies) return '더 열 수 있는 은하가 없어요';
    return null;
  }

  start(): boolean {
    const err = this.canStart();
    if (err) {
      this.core.toast({ text: err, kind: 'warn' });
      return false;
    }
    if (!this.core.res.spend(this.nextCost())) {
      this.core.toast({ text: '자원이 부족해요', kind: 'warn' });
      return false;
    }
    this.ws.build = { progress: 0 };
    this.core.events.emit('warp', { started: true });
    this.core.sfx('build');
    this.core.toast({ text: '워프 게이트 건설 시작! 완성되면 새 은하가 열려요', kind: 'epic', icon: 'mega' });
    return true;
  }

  step(dt: number) {
    const b = this.ws.build;
    if (!b) return;
    b.progress = Math.min(1, b.progress + dt / this.nextTime());
    if (b.progress >= 1) {
      this.ws.build = null;
      const w = this.open();
      this.core.toast({ text: `워프 게이트 완성! '${w.name}'(으)로 가는 길이 열렸어요`, kind: 'epic', icon: 'mega' });
      this.core.sfx('stage');
    }
  }

  /** 새 은하를 엶 */
  open(): WarpGalaxy {
    const st = this.core.state;
    const k = this.ws.galaxies.length + 1;
    const theme: ThemeId = THEME_ORDER[(k - 1) % THEME_ORDER.length];
    const name = THEMES[theme].name + (k > THEME_ORDER.length ? ' Ⅱ' : '');
    const w: WarpGalaxy = { g: k, name, theme, seed: (st.seed ^ (0x9e37 * k)) >>> 0 };
    this.ws.galaxies.push(w);
    st.nodes.push(...WarpManager.generate(w));
    st.stats.galaxies = this.ws.galaxies.length;
    st.history.push({ t: st.time, text: `워프 게이트 너머 '${name}'에 닿았습니다.` });
    this.core.galaxy.invalidate();
    this.core.markDirty();
    this.core.events.emit('warp', { opened: k });
    this.core.events.emit('galaxy');
    return w;
  }

  static generate(w: WarpGalaxy): GalaxyNode[] {
    const t = THEMES[w.theme];
    const k = w.g;
    const rng = mulberry32(w.seed);
    const name = makeNamer(rng);
    const nodes: GalaxyNode[] = [
      { id: `g${k}gate`, name: `${w.name} 게이트`, x: 0, y: 0, kind: 'gate', ring: 0, explored: true, size: 2, surveys: 0, natives: [], treasure: null, g: k },
    ];
    const shuffle = <T>(a: T[]) => {
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
      }
      return a;
    };
    const rings: [number, number][] = [[220, 290], [380, 470], [550, 650], [720, 830]];
    let idn = 0;
    rings.forEach((r, ri) => {
      const n = 5 + ri;
      const pool = shuffle([...t.kinds]);
      const kinds: NodeKind[] = Array.from({ length: n }, (_, i) => pool[i % pool.length]);
      if (ri === 0 && !kinds.includes('planet')) kinds[0] = 'planet';
      const biomes = shuffle([...t.biomes]);
      const offset = rng() * Math.PI * 2;
      kinds.forEach((kind, i) => {
        let x = 0;
        let y = 0;
        for (let tries = 0; tries < 30; tries++) {
          const ang = offset + (i / n) * Math.PI * 2 + (rng() - 0.5) * (Math.PI / n) * 0.9;
          const rad = r[0] + rng() * (r[1] - r[0]);
          x = Math.cos(ang) * rad;
          y = Math.sin(ang) * rad * 0.78;
          if (nodes.every((o) => Math.hypot(o.x - x, o.y - y) > 115)) break;
        }
        const biome = kind === 'planet' ? biomes[i % biomes.length] : undefined;
        const natives: SlimeId[] = kind === 'planet' ? BIOMES[biome!].natives.map((x) => x.id) : WarpManager.natives(kind, t);
        const tr = rng();
        let treasure: GalaxyNode['treasure'] = null;
        if (kind === 'derelict') treasure = tr < 0.4 ? 'blueprint' : 'artifact';
        else if (kind === 'anomaly' || kind === 'blackhole') treasure = tr < 0.5 ? 'slime' : 'artifact';
        else if (kind === 'nebula' || kind === 'gasgiant') treasure = tr < 0.6 ? 'slime' : null;
        else if (kind === 'planet') treasure = tr < 0.4 ? 'slime' : tr < 0.55 ? 'artifact' : null;
        else if (kind === 'supernova') treasure = tr < 0.5 ? 'artifact' : null;
        nodes.push({
          id: `g${k}n${idn++}`,
          name: name(`미지의 좌표 ${k}-${idn}`),
          x: Math.round(x),
          y: Math.round(y),
          kind,
          biome,
          ring: ri + 2 + k,
          explored: false,
          size: kind === 'planet' ? 1 + Math.floor(rng() * 3) : 1,
          surveys: 0,
          natives,
          treasure,
          g: k,
        });
      });
    });
    // 가장 먼 천체에 이 은하의 유물이 잠들어 있음
    let far = nodes[1];
    for (const n of nodes) if (n.kind !== 'gate' && Math.hypot(n.x, n.y) > Math.hypot(far.x, far.y)) far = n;
    far.treasure = 'relic';
    return nodes;
  }

  static natives(kind: NodeKind, t?: ThemeDef): SlimeId[] {
    if (t && t.natives.length && kind !== 'derelict') return t.natives;
    switch (kind) {
      case 'nebula': return ['cosmic', 'gravity'];
      case 'anomaly': return ['dimension', 'cosmic'];
      case 'derelict': return ['mech', 'gravity'];
      case 'blackhole': return ['gravity', 'dimension'];
      case 'gasgiant': return ['energy', 'aqua'];
      case 'supernova': return ['magma', 'cosmic'];
      case 'comet': return ['frost', 'cosmic'];
      default: return ['mineral', 'magma'];
    }
  }

  /** 고향 은하에 블랙홀·가스 거인을 결정적으로 추가 (예전 세이브 포함) */
  ensure() {
    const st = this.core.state;
    if (!st.nodes.length) return;
    const rng = mulberry32((st.seed ^ 0x6b1a) >>> 0);
    const add = (id: string, kind: NodeKind, radius: number, ring: number, treasure: GalaxyNode['treasure']) => {
      const spot = findSpot(st.nodes.filter((n) => !n.g), rng, radius, 60, 120);
      if (st.nodes.some((n) => n.id === id)) return;
      st.nodes.push({ id, name: '', x: spot.x, y: spot.y, kind, ring, explored: false, size: kind === 'gasgiant' ? 3 : 2, surveys: 0, natives: WarpManager.natives(kind), treasure });
    };
    add('x_gg0', 'gasgiant', 430, 2, 'slime');
    add('x_gg1', 'gasgiant', 820, 4, null);
    add('x_bh', 'blackhole', 690, 3, 'artifact');
    // 이름은 시드로 정함
    const name = makeNamer(mulberry32((st.seed ^ 0x77aa) >>> 0), new Set(st.nodes.map((n) => n.name)));
    for (const id of ['x_gg0', 'x_gg1', 'x_bh']) {
      const n = st.nodes.find((x) => x.id === id);
      if (n && !n.name) n.name = name(id === 'x_bh' ? '검은 심연' : '거대 가스 행성');
    }
  }
}
