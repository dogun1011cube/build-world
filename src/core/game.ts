import { EventBus, type ToastMsg } from './events';
import { defaultSettings, emptyResources, emptyMissions, emptyMarket, emptyCosmos, emptyMeta, emptyOnline, emptyWarp, emptyFrontier, emptyPvp, emptyLeague, emptyStyle, emptyAlly, SAVE_VERSION, type GameState, type PlanetState } from './state';
import { PlanetManager, CENTER } from './managers/planet';
import { BuildingManager } from './managers/buildings';
import { ResourceManager } from './managers/resources';
import { SlimeManager } from './managers/slimes';
import { ResearchManager, type Modifiers } from './managers/research';
import { GalaxyManager } from './managers/galaxy';
import { ExplorationManager } from './managers/exploration';
import { AchievementManager } from './managers/achievements';
import { LifeManager } from './managers/life';
import { MissionManager } from './managers/missions';
import { MarketManager } from './managers/market';
import { AutomationManager } from './managers/automation';
import { TerraManager } from './managers/terra';
import { CosmosManager } from './managers/cosmos';
import { PrestigeManager } from './managers/prestige';
import { OnlineManager } from './managers/online';
import { WarpManager } from './managers/warp';
import { FleetManager } from './managers/fleet';
import { FrontierManager } from './managers/frontier';
import { PvpManager } from './managers/pvp';
import { LeagueManager } from './managers/league';
import { AllyManager } from './managers/ally';
import { SaveManager } from './save';
import { STAGES, type Requirement } from '../data/planets';
import { TECH_MAP } from '../data/research';
import type { ResMap, ResourceId } from '../data/resources';
import { RESOURCE_ORDER } from '../data/resources';
import { BUILDINGS } from '../data/buildings';
import type { TileInfo } from './managers/planet';

export const STEP = 0.2;
export const OFFLINE_CAP = 8 * 3600;

export interface ReqStatus {
  req: Requirement;
  text: string;
  cur: number;
  need: number;
  done: boolean;
}

export class GameCore {
  state: GameState;
  readonly events = new EventBus();
  readonly planets: PlanetManager;
  readonly buildings: BuildingManager;
  readonly res: ResourceManager;
  readonly slimes: SlimeManager;
  readonly research: ResearchManager;
  readonly galaxy: GalaxyManager;
  readonly exploration: ExplorationManager;
  readonly achievements: AchievementManager;
  readonly life: LifeManager;
  readonly missions: MissionManager;
  readonly market: MarketManager;
  readonly automation: AutomationManager;
  readonly terra: TerraManager;
  readonly cosmos: CosmosManager;
  readonly prestige: PrestigeManager;
  readonly online: OnlineManager;
  readonly warp: WarpManager;
  readonly fleet: FleetManager;
  readonly frontier: FrontierManager;
  readonly pvp: PvpManager;
  readonly league: LeagueManager;
  readonly ally: AllyManager;
  mods!: Modifiers;
  /** 디버그용 배속 */
  speed = 1;
  sfxHandler: ((name: string) => void) | null = null;
  private acc = 0;
  private slow = 0;
  private stageReadyNotified = 0;
  private gatherCooldown = new Map<number, number>();

  constructor(state?: GameState) {
    this.state = state ?? GameCore.newState();
    this.planets = new PlanetManager(this);
    this.buildings = new BuildingManager(this);
    this.res = new ResourceManager(this);
    this.slimes = new SlimeManager(this);
    this.research = new ResearchManager(this);
    this.galaxy = new GalaxyManager(this);
    this.exploration = new ExplorationManager(this);
    this.achievements = new AchievementManager(this);
    this.life = new LifeManager(this);
    this.missions = new MissionManager(this);
    this.market = new MarketManager(this);
    this.automation = new AutomationManager(this);
    this.terra = new TerraManager(this);
    this.cosmos = new CosmosManager(this);
    this.prestige = new PrestigeManager(this);
    this.online = new OnlineManager(this);
    this.warp = new WarpManager(this);
    this.fleet = new FleetManager(this);
    this.frontier = new FrontierManager(this);
    this.pvp = new PvpManager(this);
    this.league = new LeagueManager(this);
    this.ally = new AllyManager(this);
    if (!this.state.nodes.length) this.state.nodes = GalaxyManager.generate(this.state.seed, this.state.planets[0].id);
    this.cosmos.ensure();
    this.warp.ensure();
    this.recomputeModifiers();
    if (this.state.slimes.length === 0 && this.state.time === 0) this.initNewGame();
  }

  static newState(seed = (Math.random() * 2 ** 31) | 0): GameState {
    const home: PlanetState = {
      id: 'home',
      nodeId: 'home',
      name: '테라 프라임',
      biome: 'verdant',
      seed,
      radius: STAGES[0].radius,
      maxRadius: STAGES[STAGES.length - 1].radius,
      buildings: [],
      cleared: [],
      edits: {},
      spec: null,
      founded: 0,
      terraform: 0,
    };
    const resources = emptyResources();
    resources.minerals = 25;
    resources.bio = 25;
    resources.gel = 6;
    return {
      version: SAVE_VERSION,
      seed,
      created: Date.now(),
      lastSaved: Date.now(),
      time: 0,
      resources,
      stage: 1,
      techs: [],
      blueprints: [],
      artifacts: [],
      planets: [home],
      activePlanet: 'home',
      slimes: [],
      nextId: 1,
      discovered: [],
      nodes: [],
      ships: [],
      expeditions: [],
      routes: [],
      megas: [],
      achievements: [],
      stats: {},
      wildNext: 14,
      wild: null,
      settings: defaultSettings(),
      seenHints: [],
      history: [{ t: 0, text: '작은 섬에서 첫 슬라임이 눈을 떴습니다.' }],
      weather: {},
      missions: emptyMissions(),
      pendingEvents: [],
      rules: [],
      market: emptyMarket(),
      cosmos: emptyCosmos(),
      meta: emptyMeta(),
      online: emptyOnline(),
      warp: emptyWarp(),
      frontier: emptyFrontier(),
      pvp: emptyPvp(),
      league: emptyLeague(),
      style: emptyStyle(),
      ally: emptyAlly(),
      challenge: null,
      story: 's1',
    };
  }

  private initNewGame() {
    const home = this.planets.home();
    this.slimes.create('jelly', home, { announce: false });
    // 환생 보너스 — 오랜 친구들
    const extra = this.prestige.perk('slime');
    const friends = ['mineral', 'botanical', 'energy'] as const;
    for (let i = 0; i < extra; i++) this.slimes.create(friends[i % friends.length], home, { announce: false });
  }

  nextId(): number {
    return this.state.nextId++;
  }

  markDirty() {
    this.res.invalidate();
  }

  recomputeModifiers() {
    this.mods = this.research.computeModifiers();
    this.markDirty();
  }

  toast(msg: ToastMsg) {
    this.events.emit('toast', msg);
  }

  sfx(name: string) {
    this.sfxHandler?.(name);
  }

  // ───────── 루프 ─────────

  update(dtReal: number) {
    const dt = dtReal * this.speed;
    if (dt > 20) {
      this.simulate(dt);
      return;
    }
    this.acc += dt;
    let n = 0;
    while (this.acc >= STEP && n < 200) {
      this.step(STEP);
      this.acc -= STEP;
      n++;
    }
  }

  private lastAutoAssign = 0;

  step(dt: number, quiet = false) {
    const st = this.state;
    st.time += dt;
    this.res.step(dt, quiet);
    this.life.step(dt, quiet);
    this.automation.step(dt);
    this.market.step(quiet);
    this.cosmos.step(dt, quiet);
    this.frontier.step(dt, quiet);
    this.warp.step(dt);
    this.prestige.step();
    // 건설 진행
    for (const p of st.planets) {
      for (const b of p.buildings) {
        if (b.progress >= 1) continue;
        const bt = BUILDINGS[b.type].buildTime * this.prestige.buildMult();
        b.progress = Math.min(1, b.progress + (bt > 0 ? dt / bt : 1));
        if (b.progress >= 1) {
          this.markDirty();
          this.events.emit('buildingDone', { planet: p.id, building: b });
          if (!quiet) this.sfx('buildDone');
        }
      }
    }
    this.slimes.stepXp(dt);
    this.exploration.step(quiet);
    this.galaxy.stepMegas(dt);
    if (!quiet) this.slimes.stepWild(dt);
    this.slow += dt;
    if (this.slow >= 1) {
      this.slow = 0;
      this.achievements.check(quiet);
      this.missions.refresh();
      // 자동화 연구: 쉬는 슬라임을 빈자리에 자동 배치 (10초마다)
      if (this.mods.features.has('autoAssign') && st.time - this.lastAutoAssign >= 10) {
        this.lastAutoAssign = st.time;
        for (const p of st.planets) this.slimes.autoAssign(p);
      }
      if (!quiet && this.canAdvance() && this.stageReadyNotified !== st.stage) {
        this.stageReadyNotified = st.stage;
        const next = STAGES[st.stage];
        this.toast({ text: `문명 진화 준비 완료! '${next.name}'(으)로 진화할 수 있어요`, kind: 'epic', icon: 'stage' });
        this.sfx('ready');
      }
      // 주기적으로 계획 재계산 (오라·인접 등)
      if (Math.random() < 0.05) this.markDirty();
    }
    this.events.emit('tick');
  }

  /** 오프라인/백그라운드 진행 — 자원 변화량 반환 */
  simulate(seconds: number): { gained: ResMap; seconds: number } {
    const secs = Math.min(this.prestige.offlineCap(), Math.max(0, seconds));
    const before = { ...this.state.resources };
    const chunk = 5;
    let left = secs;
    while (left > 0) {
      const d = Math.min(chunk, left);
      this.step(d, true);
      left -= d;
    }
    const gained: ResMap = {};
    for (const r of RESOURCE_ORDER) {
      const d = this.state.resources[r] - before[r];
      if (Math.abs(d) >= 1) gained[r as ResourceId] = d;
    }
    this.events.emit('resources');
    this.events.emit('buildings');
    this.events.emit('slimes');
    this.events.emit('galaxy');
    return { gained, seconds: secs };
  }

  // ───────── 직접 채집 ─────────

  gatherYield(t: TileInfo, p: PlanetState): ResMap | null {
    const mult = (1 + this.mods.gather) * (1 + (this.state.stage - 1) * 0.6);
    const hasDeco = this.planets.hasDeco(p, t);
    if (t.dep === 'ore') return { minerals: 2 * mult };
    if (t.dep === 'crystal') return this.state.stage >= 3 ? { crystal: 0.3 * mult } : null;
    if (t.dep === 'vent') return { energy: 1.5 * mult };
    if (!hasDeco || !t.deco) return null;
    switch (t.deco) {
      case 'tree': case 'pine': case 'palm': return { bio: 1.6 * mult };
      case 'bush': case 'coral': case 'cactus': return { bio: 1 * mult, gel: 0.1 * mult };
      case 'mushroom': return { gel: 0.6 * mult, bio: 0.4 * mult };
      case 'rock': case 'deadTree': return { minerals: 1.4 * mult };
      case 'crystalCluster': case 'iceSpike': return { minerals: 1 * mult, crystal: this.state.stage >= 3 ? 0.1 * mult : 0 };
      case 'pipe': return { minerals: 1 * mult, alloy: this.state.stage >= 3 ? 0.1 * mult : 0 };
    }
    return null;
  }

  gather(x: number, y: number): ResMap | null {
    const p = this.planets.active;
    const t = this.planets.tile(p, x, y);
    if (!t || !this.planets.isLand(p, t)) return null;
    if (this.planets.buildingAt(p, x, y)) return null;
    const y0 = this.gatherYield(t, p);
    if (!y0) {
      if (t.dep === 'crystal') this.toast({ text: '크리스탈 광상은 산업 문명부터 캘 수 있어요', kind: 'info' });
      return null;
    }
    const now = performance.now();
    if ((this.gatherCooldown.get(t.idx) ?? 0) > now) return null;
    this.gatherCooldown.set(t.idx, now + 220);
    const got = this.res.add(y0);
    this.state.stats.gathers = (this.state.stats.gathers ?? 0) + 1;
    this.events.emit('gather', { x, y, got });
    this.sfx('gather');
    return got;
  }

  // ───────── 문명 단계 ─────────

  requirementStatus(req: Requirement): ReqStatus {
    const st = this.state;
    switch (req.type) {
      case 'slimes': return mk(req, `슬라임 ${req.n}마리`, st.slimes.length, req.n);
      case 'buildings': return mk(req, `건물 ${req.n}개`, this.buildings.totalCount(), req.n);
      case 'tech': return mk(req, `연구: ${TECH_MAP[req.id]?.name ?? req.id}`, this.research.has(req.id) ? 1 : 0, 1);
      case 'species': return mk(req, `슬라임 ${req.n}종 발견`, st.discovered.length, req.n);
      case 'planets': return mk(req, `행성 ${req.n}개 보유`, st.planets.length, req.n);
      case 'routes': return mk(req, `항로 ${req.n}개`, st.routes.length, req.n);
      case 'stations': return mk(req, `우주 정거장 ${req.n}개`, this.galaxy.stationCount(), req.n);
      case 'galaxies': return mk(req, `은하 ${req.n}개 개척`, this.warp.count(), req.n);
      case 'building': return mk(req, `${BUILDINGS[req.id as keyof typeof BUILDINGS]?.name} ${req.n}개`, st.planets.reduce((s, p) => s + p.buildings.filter((b) => b.type === req.id).length, 0), req.n);
    }
  }

  nextStage() {
    return STAGES[this.state.stage] ?? null;
  }

  stageRequirements(): ReqStatus[] {
    const next = this.nextStage();
    return next ? next.requirements.map((r) => this.requirementStatus(r)) : [];
  }

  canAdvance(): boolean {
    const next = this.nextStage();
    if (!next) return false;
    return this.stageRequirements().every((r) => r.done) && this.res.canAfford(next.cost);
  }

  advanceStage(): boolean {
    const next = this.nextStage();
    if (!next || !this.canAdvance()) return false;
    if (!this.res.spend(next.cost)) return false;
    this.state.stage = next.level;
    this.state.history.push({ t: this.state.time, text: `${next.name} 단계에 도달했습니다.` });
    this.recomputeModifiers();
    this.planets.expand(this.planets.home(), this.prestige.radiusCap(next.radius));
    this.prestige.onStage();
    this.events.emit('stage', next.level);
    this.sfx('stage');
    return true;
  }

  // ───────── 저장 ─────────

  save(): boolean {
    return SaveManager.save(this.state);
  }

  switchPlanet(id: string) {
    if (!this.planets.get(id) || this.state.activePlanet === id) return;
    this.state.activePlanet = id;
    if (this.state.wild && this.state.wild.planet !== id) {
      this.state.wild = null;
      this.events.emit('wild', null);
    }
    this.events.emit('planet', id);
  }

  centerTile() {
    return { x: CENTER, y: CENTER };
  }
}

function mk(req: Requirement, text: string, cur: number, need: number): ReqStatus {
  return { req, text, cur, need, done: cur >= need };
}
