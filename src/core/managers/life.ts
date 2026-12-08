import type { GameCore } from '../game';
import type { PlanetState, SlimeInst, WeatherState } from '../state';
import {
  DAY_LEN, NIGHT_START, NIGHT_END, DAY_EFFECT, NIGHT_EFFECT, WEATHERS, BIOME_WEATHER, TRAIT_ORDER, MASTERY, SNACK_COST, SNACK_MOOD,
  EXP_EVENTS, moodTier, masteryTier, MOOD_TIERS, type WeatherId, type WeatherDef, type TraitId, type EventOutcome,
} from '../../data/life';
import type { ResMap, ResourceId } from '../../data/resources';
import { BIOMES } from '../../data/planets';
import { SLIMES, type SlimeId } from '../../data/slimes';
import { pickWeighted } from '../rng';

export interface Fragment {
  id: number;
  planet: string;
  x: number;
  y: number;
  kind: 'stone' | 'crystal' | 'star';
  expires: number;
}

export interface EventResult {
  title: string;
  text: string;
  win: boolean;
  gains: ResMap;
  slime?: SlimeId;
  artifact?: string;
}

const smooth = (t: number) => t * t * (3 - 2 * t);

/**
 * 살아 있는 행성 — 낮과 밤, 날씨, 슬라임의 성격·기분·숙련도, 운석 조각, 탐사 사건.
 * 생산에 주는 효과는 모두 "단계"로 바뀌므로(밤/낮, 날씨, 기분 구간, 숙련 등급),
 * 단계가 바뀔 때만 생산 계획을 다시 계산합니다.
 */
export class LifeManager {
  /** 땅에 떨어진 운석 조각 — 저장하지 않음 */
  fragments: Fragment[] = [];
  private night: boolean | null = null;
  private acc = 0;
  private playT = 12;
  private fragT = 4;
  private wasMeteor = false;
  private sig = new Map<number, number>();

  constructor(private core: GameCore) {}

  // ───────── 하루 ─────────

  phase(t = this.core.state.time): number {
    return (((t % DAY_LEN) + DAY_LEN) % DAY_LEN) / DAY_LEN;
  }

  isNight(t?: number): boolean {
    if (this.core.prestige?.rule('night')) return true;
    const p = this.phase(t);
    return p >= NIGHT_START && p < NIGHT_END;
  }

  /** 0 = 한낮, 1 = 한밤 — 연출용으로 부드럽게 바뀌는 값 */
  darkness(t?: number): number {
    if (this.core.prestige?.rule('night')) return 1;
    const p = this.phase(t);
    const r = 0.045;
    if (p < NIGHT_START - r) return 0;
    if (p < NIGHT_START + r) return smooth((p - (NIGHT_START - r)) / (2 * r));
    if (p < NIGHT_END - r) return 1;
    if (p < NIGHT_END + r) return 1 - smooth((p - (NIGHT_END - r)) / (2 * r));
    return 0;
  }

  /** 게임 속 시각 (0~24) — 하루의 시작(phase 0)이 오전 6시 */
  hour(t?: number): number {
    return (6 + this.phase(t) * 24) % 24;
  }

  clock(t?: number): string {
    const h = this.hour(t);
    const hh = Math.floor(h);
    const mm = Math.floor(((h - hh) * 60) / 10) * 10;
    return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  }

  timeName(t?: number): string {
    if (this.core.prestige?.rule('night')) return '끝나지 않는 밤';
    const p = this.phase(t);
    if (p < 0.1) return '아침';
    if (p < 0.5) return '낮';
    if (p < NIGHT_START) return '저녁';
    if (p < NIGHT_END) return '밤';
    return '새벽';
  }

  /** 다음 낮/밤 전환까지 남은 초 */
  untilSwitch(): number {
    if (this.core.prestige?.rule('night')) return Infinity;
    const p = this.phase();
    const target = p < NIGHT_START ? NIGHT_START : p < NIGHT_END ? NIGHT_END : 1 + NIGHT_START;
    return (target - p) * DAY_LEN;
  }

  // ───────── 날씨 ─────────

  weatherOf(p: PlanetState): WeatherState {
    let w = this.core.state.weather[p.id];
    if (!w || !WEATHERS[w.id]) {
      w = { id: 'clear', until: this.core.state.time + 40 + Math.random() * 60 };
      this.core.state.weather[p.id] = w;
    }
    return w;
  }

  weather(p: PlanetState): WeatherDef {
    return WEATHERS[this.weatherOf(p).id];
  }

  private pickWeather(p: PlanetState, prev: WeatherId): WeatherId {
    const night = this.isNight();
    const table = BIOME_WEATHER[p.biome] ?? { clear: 1 };
    const items = (Object.entries(table) as [WeatherId, number][])
      .filter(([id]) => night || !WEATHERS[id].nightOnly)
      .map(([id, w]) => ({ id, w: id === 'clear' && prev !== 'clear' ? w * 1.6 : id === prev ? w * 0.4 : w }));
    return items.length ? pickWeighted(items, Math.random()).id : 'clear';
  }

  /** 날씨를 직접 정함 (디버그·테스트용) */
  setWeather(p: PlanetState, id: WeatherId, secs = 90) {
    this.core.state.weather[p.id] = { id, until: this.core.state.time + secs };
    this.core.markDirty();
    this.core.events.emit('weather', { planet: p.id, id });
  }

  private stepWeather(quiet: boolean) {
    const st = this.core.state;
    const night = this.isNight();
    for (const p of st.planets) {
      const w = this.weatherOf(p);
      const def = WEATHERS[w.id];
      const over = st.time >= w.until || (def.nightOnly && !night);
      if (!over) continue;
      const id = this.pickWeather(p, w.id);
      const nd = WEATHERS[id];
      let dur = nd.dur[0] + Math.random() * (nd.dur[1] - nd.dur[0]);
      if (nd.nightOnly) dur = Math.min(dur, Math.max(20, ((NIGHT_END - this.phase()) * DAY_LEN)));
      st.weather[p.id] = { id, until: st.time + dur };
      if (id === w.id) continue;
      this.core.markDirty();
      this.core.events.emit('weather', { planet: p.id, id });
      if (!quiet && p.id === st.activePlanet && id !== 'clear') {
        const eff = this.effectText(nd.effect);
        this.core.toast({ text: `${p.name}: ${nd.name}${eff ? ` — ${eff}` : ''}`, kind: 'info', icon: nd.icon });
      }
    }
  }

  effectText(e: Partial<Record<ResourceId, number>>): string {
    const names: Record<string, string> = { minerals: '광물', energy: '에너지', bio: '바이오', gel: '젤리', research: '연구', alloy: '합금', crystal: '크리스탈', circuits: '회로', exotic: '이색물질' };
    return Object.entries(e)
      .filter(([, v]) => v)
      .map(([k, v]) => `${names[k] ?? k} ${(v as number) > 0 ? '+' : '−'}${Math.round(Math.abs(v as number) * 100)}%`)
      .join(', ');
  }

  /** 날씨와 낮·밤이 행성 생산에 주는 배수 */
  resMult(p: PlanetState, r: ResourceId): number {
    const w = this.weather(p);
    const tod = this.isNight() ? NIGHT_EFFECT : DAY_EFFECT;
    return Math.max(0.1, 1 + (w.effect[r] ?? 0) + ((tod[r] as number | undefined) ?? 0));
  }

  // ───────── 슬라임 ─────────

  randomTrait(): TraitId {
    return TRAIT_ORDER[Math.floor(Math.random() * TRAIT_ORDER.length)];
  }

  mastery(s: SlimeInst, aff: string): number {
    return masteryTier(s.jobs[aff as keyof typeof s.jobs] ?? 0);
  }

  /** 가장 오래 일한 분야와 그 등급 — 칭호용 */
  bestJob(s: SlimeInst): { aff: string; tier: number; secs: number } | null {
    let best: { aff: string; tier: number; secs: number } | null = null;
    for (const [aff, secs] of Object.entries(s.jobs)) if (!best || (secs as number) > best.secs) best = { aff, tier: masteryTier(secs as number), secs: secs as number };
    return best;
  }

  /**
   * 성격·기분·숙련도가 작업 효율에 주는 배수.
   * mates: 같은 건물에서 함께 일하는 다른 슬라임 수 (사교적 성격)
   */
  workMult(s: SlimeInst, aff: string, p: PlanetState, mates = 0): number {
    let m = moodTier(s.mood).mult;
    m *= 1 + MASTERY[this.mastery(s, aff)].bonus;
    const night = this.isNight();
    switch (s.trait) {
      case 'diligent': m *= 1.15; break;
      case 'lazy': m *= 0.9; break;
      case 'nightOwl': m *= night ? 1.3 : 0.95; break;
      case 'sunny': m *= night ? 0.85 : 1.15; break;
      case 'brave': if (this.weather(p).harsh) m *= 1.25; break;
      case 'social': m *= 1 + Math.min(0.15, 0.05 * mates); break;
    }
    return m;
  }

  /** 슬라임이 스스로 만드는 생산 배수 */
  passiveMult(s: SlimeInst): number {
    return s.trait === 'lazy' ? 1.4 : 1;
  }

  xpMult(s: SlimeInst): number {
    return s.trait === 'curious' ? 1.5 : 1;
  }

  /** 밖에서 쉬는 슬라임이 자고 있는지 (연출) */
  sleeping(s: SlimeInst): boolean {
    return s.building == null && s.trait !== 'nightOwl' && this.isNight();
  }

  snackCost(s: SlimeInst): ResMap {
    const k = s.trait === 'glutton' ? 0.7 : 1;
    const c: ResMap = {};
    for (const [r, v] of Object.entries(SNACK_COST)) c[r as ResourceId] = Math.ceil((v as number) * k);
    return c;
  }

  private giveSnack(s: SlimeInst) {
    s.mood = Math.min(100, s.mood + SNACK_MOOD * (s.trait === 'glutton' ? 2 : 1));
    this.core.state.stats.snacks = (this.core.state.stats.snacks ?? 0) + 1;
    this.core.events.emit('snack', s);
  }

  snack(id: number): boolean {
    const s = this.core.slimes.get(id);
    if (!s) return false;
    if (s.mood >= 100) {
      this.core.toast({ text: `${s.name}은(는) 배가 불러요`, kind: 'info' });
      return false;
    }
    if (!this.core.res.spend(this.snackCost(s))) {
      this.core.toast({ text: '바이오가 부족해요', kind: 'warn' });
      return false;
    }
    this.giveSnack(s);
    this.core.sfx('feed');
    this.afterMoodChange();
    return true;
  }

  /** 행성의 모든 슬라임에게 간식 — 기분이 낮은 슬라임부터 */
  snackAll(p: PlanetState): number {
    const list = this.core.slimes.on(p).filter((s) => s.mood < 95).sort((a, b) => a.mood - b.mood);
    let n = 0;
    for (const s of list) {
      if (!this.core.res.spend(this.snackCost(s))) break;
      this.giveSnack(s);
      n++;
    }
    if (n) {
      this.core.sfx('feed');
      this.afterMoodChange();
    } else if (list.length) this.core.toast({ text: '바이오가 부족해요', kind: 'warn' });
    else this.core.toast({ text: '모두 기분이 좋아요!', kind: 'info' });
    return n;
  }

  snackAllCost(p: PlanetState): ResMap {
    const c: ResMap = {};
    for (const s of this.core.slimes.on(p)) {
      if (s.mood >= 95) continue;
      for (const [r, v] of Object.entries(this.snackCost(s))) c[r as ResourceId] = (c[r as ResourceId] ?? 0) + (v as number);
    }
    return c;
  }

  addMood(s: SlimeInst, v: number) {
    s.mood = Math.max(0, Math.min(100, s.mood + v));
    this.afterMoodChange();
  }

  private afterMoodChange() {
    this.checkTiers();
    this.core.events.emit('slimes');
  }

  /** 기분 구간·숙련 등급이 바뀐 슬라임이 있으면 생산 계획을 다시 계산 */
  private checkTiers() {
    let changed = false;
    const seen = new Set<number>();
    for (const s of this.core.state.slimes) {
      seen.add(s.id);
      const b = s.building != null ? this.core.buildings.find(s.building) : undefined;
      const aff = b ? this.core.buildings.def(b.b).affinity : '';
      const sig = MOOD_TIERS.indexOf(moodTier(s.mood)) * 100 + (aff ? this.mastery(s, aff) : 0);
      if (this.sig.get(s.id) !== sig) {
        this.sig.set(s.id, sig);
        changed = true;
      }
    }
    for (const id of [...this.sig.keys()]) if (!seen.has(id)) this.sig.delete(id);
    if (changed) this.core.markDirty();
  }

  private stepSlimes(dt: number) {
    const night = this.isNight();
    for (const s of this.core.state.slimes) {
      if (s.building != null) {
        const f = this.core.buildings.find(s.building);
        if (f && f.b.progress >= 1) {
          const aff = this.core.buildings.def(f.b).affinity;
          s.jobs[aff] = (s.jobs[aff] ?? 0) + dt;
        }
        const p = this.core.planets.get(s.planet);
        const harsh = p ? this.weather(p).harsh && s.trait !== 'brave' : false;
        // 아름다운 행성일수록 덜 지치고 최저선이 높음
        const bt = p ? this.core.terra.tierOf(p) : null;
        const floor = (harsh ? 28 : 40) + (bt?.floor ?? 0);
        if (s.mood > floor) s.mood = Math.max(floor, s.mood - (harsh ? 0.022 : 0.01) * (bt?.decay ?? 1) * dt);
        else if (s.mood < floor) s.mood = Math.min(floor, s.mood + 0.02 * dt);
      } else if (s.mood < 100) {
        const p = this.core.planets.get(s.planet);
        const rec = p ? this.core.terra.tierOf(p).recover : 1;
        s.mood = Math.min(100, s.mood + (night ? 0.08 : 0.04) * rec * dt);
      }
    }
  }

  // ───────── 놀이·운석 ─────────

  private stepPlay(dt: number) {
    this.playT -= dt;
    if (this.playT > 0) return;
    this.playT = 14 + Math.random() * 16;
    if (this.isNight()) return;
    const p = this.core.planets.active;
    const idle = this.core.slimes.on(p).filter((s) => s.building == null);
    if (idle.length < 2) return;
    const a = idle[Math.floor(Math.random() * idle.length)];
    const others = idle.filter((s) => s !== a);
    const b = others[Math.floor(Math.random() * others.length)];
    a.mood = Math.min(100, a.mood + 4);
    b.mood = Math.min(100, b.mood + 4);
    this.core.events.emit('slimePlay', { a: a.id, b: b.id });
  }

  private stepFragments(dt: number) {
    const st = this.core.state;
    const before = this.fragments.length;
    this.fragments = this.fragments.filter((f) => f.expires > st.time && st.planets.some((p) => p.id === f.planet));
    if (this.fragments.length !== before) this.core.events.emit('fragment');
    const p = this.core.planets.active;
    const meteor = this.weather(p).id === 'meteor';
    // 유성우가 막 시작되면 곧바로 떨어지기 시작
    if (meteor && !this.wasMeteor) this.fragT = Math.min(this.fragT, 1.5);
    this.wasMeteor = meteor;
    this.fragT -= dt;
    if (this.fragT > 0) return;
    this.fragT = meteor ? 5 + Math.random() * 7 : 40 + Math.random() * 50;
    if (!meteor && (!this.isNight() || Math.random() > 0.35)) return;
    if (this.fragments.filter((f) => f.planet === p.id).length >= (meteor ? 5 : 2)) return;
    const tiles = this.core.planets
      .tiles(p)
      .filter((t) => t.d <= p.radius - 0.5 && this.core.planets.isLand(p, t) && !t.dep && !this.core.planets.buildingAt(p, t.x, t.y) && !this.core.planets.hasDeco(p, t));
    if (!tiles.length) return;
    const t = tiles[Math.floor(Math.random() * tiles.length)];
    const r = Math.random();
    const kind: Fragment['kind'] = r < 0.08 ? 'star' : r < 0.4 ? 'crystal' : 'stone';
    const f: Fragment = { id: this.core.nextId(), planet: p.id, x: t.x, y: t.y, kind, expires: st.time + 70 };
    this.fragments.push(f);
    this.core.events.emit('fragment', { spawned: f });
  }

  fragmentReward(f: Fragment, p: PlanetState): ResMap {
    const stage = this.core.state.stage;
    const k = Math.pow(stage, 1.4) * (this.core.slimes.on(p).some((s) => s.trait === 'lucky') ? 1.5 : 1);
    if (f.kind === 'star') return stage >= 5 ? { exotic: Math.max(1, Math.round(0.6 * k / 5)) , research: Math.round(40 * k) } : { gel: Math.round(40 * k), research: Math.round(20 * k) };
    if (f.kind === 'crystal') return stage >= 3 ? { crystal: Math.round(3 * k) } : { research: Math.round(15 * k), minerals: Math.round(10 * k) };
    const r: ResMap = { minerals: Math.round(25 * k) };
    if (stage >= 3) r.alloy = Math.round(1.2 * k);
    return r;
  }

  collect(id: number): ResMap | null {
    const f = this.fragments.find((x) => x.id === id);
    if (!f) return null;
    const p = this.core.planets.get(f.planet);
    if (!p) return null;
    this.fragments = this.fragments.filter((x) => x !== f);
    const got = this.core.res.add(this.fragmentReward(f, p));
    this.core.state.stats.fragments = (this.core.state.stats.fragments ?? 0) + 1;
    this.core.events.emit('fragment', { collected: f, got });
    this.core.sfx('coin');
    return got;
  }

  // ───────── 탐사 사건 ─────────

  /** 탐사가 끝날 때 일정 확률로 선택지 사건을 만듦 */
  maybeEvent(nodeId: string, ring: number) {
    const st = this.core.state;
    if (st.pendingEvents.length >= 3 || Math.random() > 0.35) return;
    const def = EXP_EVENTS[Math.floor(Math.random() * EXP_EVENTS.length)];
    const pe = { id: this.core.nextId(), event: def.id, node: nodeId, ring: Math.max(1, ring) };
    st.pendingEvents.push(pe);
    this.core.events.emit('expEvent', pe);
  }

  eventLuck(): number {
    const lucky = this.core.state.planets.filter((p) => this.core.slimes.on(p).some((s) => s.trait === 'lucky')).length;
    return Math.min(0.2, this.core.exploration.luck() * 0.2 + lucky * 0.05);
  }

  scaled(m: ResMap, k: number): ResMap {
    const r: ResMap = {};
    for (const [key, v] of Object.entries(m)) r[key as ResourceId] = Math.round((v as number) * k);
    return r;
  }

  resolveEvent(id: number, choice: number): EventResult | null {
    const st = this.core.state;
    const pe = st.pendingEvents.find((e) => e.id === id);
    if (!pe) return null;
    const def = EXP_EVENTS.find((e) => e.id === pe.event);
    const ch = def?.choices[choice];
    if (!def || !ch) {
      st.pendingEvents = st.pendingEvents.filter((e) => e !== pe);
      return null;
    }
    const k = pe.ring;
    if (ch.cost) {
      const cost = this.scaled(ch.cost, k);
      if (!this.core.res.spend(cost)) {
        this.core.toast({ text: '자원이 부족해요', kind: 'warn' });
        return null;
      }
    }
    st.pendingEvents = st.pendingEvents.filter((e) => e !== pe);
    const win = Math.random() < ch.chance + this.eventLuck();
    const out: EventOutcome = win ? ch.win : ch.lose ?? ch.win;
    const result: EventResult = { title: def.title, text: out.text, win: win || !ch.lose, gains: {} };
    if (out.kind === 'res') result.gains = this.core.res.add(this.scaled(out.res, k), { ignoreCap: true });
    else if (out.kind === 'slime') {
      const node = this.core.galaxy.node(pe.node);
      const pool = node?.natives.length ? node.natives : BIOMES[this.core.planets.home().biome].natives.map((n) => n.id);
      const sp = pool[Math.floor(Math.random() * pool.length)] as SlimeId;
      const target = [this.core.planets.home(), ...st.planets].find((p) => this.core.slimes.hasRoom(p));
      result.slime = sp;
      if (target) this.core.slimes.create(sp, target, { source: 'expedition', announce: false });
      else {
        this.core.slimes.discover(sp);
        result.text += ` (머물 곳이 없어 ${SLIMES[sp].name}을(를) 도감에만 기록했어요)`;
      }
    } else if (out.kind === 'artifact') {
      const a = this.core.exploration.grantArtifact();
      if (a) result.artifact = a;
      else result.gains = this.core.res.add({ exotic: 10 }, { ignoreCap: true });
    }
    st.stats.events = (st.stats.events ?? 0) + 1;
    this.core.events.emit('expEventDone', result);
    this.core.events.emit('galaxy');
    return result;
  }

  // ───────── 루프 ─────────

  step(dt: number, quiet: boolean) {
    const night = this.isNight();
    if (this.night !== null && night !== this.night) {
      this.core.markDirty();
      this.core.events.emit('daynight', night);
      if (!quiet) this.core.toast({ text: night ? '밤이 찾아왔어요 — 연구 +15%, 에너지 −10%' : '해가 떴어요 — 바이오 +10%', kind: 'info', icon: night ? 'moon' : 'sun' });
    }
    this.night = night;
    this.stepSlimes(dt);
    this.acc += dt;
    if (this.acc >= 1) {
      this.acc = 0;
      this.stepWeather(quiet);
      this.checkTiers();
    }
    if (!quiet) {
      this.stepPlay(dt);
      this.stepFragments(dt);
    }
  }
}
