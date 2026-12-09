import { SAVE_VERSION, defaultSettings, emptyResources, emptyMissions, emptyMarket, emptyCosmos, emptyMeta, emptyOnline, emptyWarp, emptyFrontier, emptyPvp, emptyLeague, emptyStyle, emptyAlly, type GameState, type CosmosState, type MetaState, type OnlineState, type Settings, type WarpState, type FrontierState, type PvpState, type LeagueState, type StyleState, type AllyState, type GalaxyNode, type Ship } from './state';
import { TRAITS, TRAIT_ORDER, WEATHERS, EXP_EVENTS } from '../data/life';
import { RESOURCE_ORDER } from '../data/resources';
import { BUILDINGS } from '../data/buildings';
import { SLIMES } from '../data/slimes';
import { BIOMES, STAGES } from '../data/planets';
import { TECH_MAP } from '../data/research';
import { PLANTABLE, ORNAMENTS } from '../data/terra';
import { CIVS, BOSSES } from '../data/cosmos';
import { PERKS, CHALLENGES } from '../data/prestige';
import { STORIES } from '../data/story';
import { MODULES, THEMES, WARP, SHIP_MAX_LV, GROUPS, FRONTIER } from '../data/frontier';
import { NODE_KIND_NAMES } from '../data/planets';
import { SHIPS } from '../data/buildings';
import { FORMATIONS, BATTLE, type Formation } from '../data/battle';
import { PvpManager } from './managers/pvp';
import { LEAGUES, PAINTS, TITLES, FLAG_PATTERNS, validFlag, type PaintId, type TitleId, type FlagPattern } from '../data/league';

export const SAVE_KEY = 'buildworld.save';
const BACKUP_KEY = 'buildworld.save.backup';

const num = (v: unknown, def: number, min = -Infinity, max = Infinity) => {
  const n = typeof v === 'number' && isFinite(v) ? v : def;
  return Math.min(max, Math.max(min, n));
};
const arr = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

export class SaveManager {
  static serialize(state: GameState): string {
    return JSON.stringify({ format: 'buildworld', v: SAVE_VERSION, t: Date.now(), state });
  }

  static save(state: GameState): boolean {
    try {
      state.lastSaved = Date.now();
      const json = SaveManager.serialize(state);
      const prev = localStorage.getItem(SAVE_KEY);
      if (prev) localStorage.setItem(BACKUP_KEY, prev);
      localStorage.setItem(SAVE_KEY, json);
      return true;
    } catch (e) {
      console.warn('저장 실패', e);
      return false;
    }
  }

  static load(): GameState | null {
    for (const key of [SAVE_KEY, BACKUP_KEY]) {
      try {
        const raw = localStorage.getItem(key);
        if (!raw) continue;
        const st = SaveManager.parse(raw);
        if (st) return st;
      } catch (e) {
        console.warn('세이브 손상 —', key, e);
      }
    }
    return null;
  }

  static parse(raw: string): GameState | null {
    const obj = JSON.parse(raw);
    if (!obj || obj.format !== 'buildworld' || typeof obj.state !== 'object') return null;
    return SaveManager.validate(SaveManager.migrate(obj.state, num(obj.v, 0)));
  }

  /** 이전 버전 세이브를 현재 형식으로 변환 */
  static migrate(state: any, version: number): any {
    // v1이 첫 공개 형식 — 이후 버전이 생기면 여기에 단계별 변환을 추가합니다.
    if (version < 1) state.version = 1;
    // v2: 날씨·미션·탐사 사건, 슬라임 성격·기분·숙련도 — 빈 값은 validate가 채움
    return state;
  }

  /** 필드 검증 및 기본값 보정 — 손상된 값은 안전하게 복구 */
  static validate(s: any): GameState | null {
    if (!s || typeof s !== 'object') return null;
    const planets = arr<any>(s.planets).filter((p) => p && typeof p.id === 'string' && BIOMES[p.biome as keyof typeof BIOMES]);
    if (!planets.length) return null;
    const resources = emptyResources();
    for (const r of RESOURCE_ORDER) resources[r] = num(s.resources?.[r], 0, 0, 1e15);
    const buildingIds = new Set<number>();
    for (const p of planets) {
      p.name = typeof p.name === 'string' ? p.name : '이름 없는 행성';
      p.seed = num(p.seed, 1) | 0;
      p.maxRadius = num(p.maxRadius, 9.2, 3, 12);
      // v8: 은하 연합(8단계)으로 고향 섬이 더 넓어질 수 있음
      if (p.id === 'home') p.maxRadius = Math.max(p.maxRadius, STAGES[STAGES.length - 1].radius);
      p.radius = num(p.radius, 4.3, 2, p.maxRadius);
      p.cleared = arr<number>(p.cleared).filter((n) => typeof n === 'number');
      const edits: Record<string, string> = {};
      if (p.edits && typeof p.edits === 'object') {
        for (const [k, v] of Object.entries(p.edits as Record<string, unknown>)) {
          const i = Number(k);
          if (Number.isInteger(i) && i >= 0 && i < 23 * 23 && typeof v === 'string' && validEdit(v)) edits[k] = v;
        }
      }
      p.edits = edits;
      p.spec = typeof p.spec === 'string' ? p.spec : null;
      p.founded = num(p.founded, 0);
      p.terraform = num(p.terraform, 0, 0, 10);
      p.nodeId = typeof p.nodeId === 'string' ? p.nodeId : 'home';
      p.buildings = arr<any>(p.buildings).filter((b) => b && BUILDINGS[b.type as keyof typeof BUILDINGS] && typeof b.id === 'number');
      for (const b of p.buildings) {
        b.x = num(b.x, 0, 0, 30) | 0;
        b.y = num(b.y, 0, 0, 30) | 0;
        b.level = num(b.level, 1, 1, BUILDINGS[b.type as keyof typeof BUILDINGS].maxLevel) | 0;
        b.progress = num(b.progress, 1, 0, 1);
        b.slimes = arr<number>(b.slimes).filter((n) => typeof n === 'number');
        b.paused = b.paused === true;
        b.held = b.held === true;
        buildingIds.add(b.id);
      }
    }
    const planetIds = new Set(planets.map((p) => p.id));
    const slimes = arr<any>(s.slimes).filter((x) => x && SLIMES[x.species as keyof typeof SLIMES] && typeof x.id === 'number' && planetIds.has(x.planet));
    for (const x of slimes) {
      x.name = typeof x.name === 'string' ? x.name : '슬라임';
      x.level = num(x.level, 1, 1, 15) | 0;
      x.xp = num(x.xp, 0, 0);
      x.evo = num(x.evo, 0, 0, 2) | 0;
      x.building = typeof x.building === 'number' && buildingIds.has(x.building) ? x.building : null;
      x.born = num(x.born, 0);
      // v2: 성격·기분·숙련도 — 예전 세이브의 슬라임은 id로 정해진 성격을 받음
      x.trait = TRAITS[x.trait as keyof typeof TRAITS] ? x.trait : TRAIT_ORDER[(x.id * 7 + 3) % TRAIT_ORDER.length];
      x.mood = num(x.mood, 70, 0, 100);
      const jobs: Record<string, number> = {};
      if (x.jobs && typeof x.jobs === 'object') for (const [k, v] of Object.entries(x.jobs)) if (typeof v === 'number' && isFinite(v) && v > 0) jobs[k] = v;
      x.jobs = jobs;
    }
    // 건물-슬라임 배치 일관성 복구
    const slimeIds = new Set(slimes.map((x: any) => x.id));
    for (const p of planets) for (const b of p.buildings) b.slimes = b.slimes.filter((id: number) => slimeIds.has(id) && slimes.find((x: any) => x.id === id)?.building === b.id);
    for (const x of slimes) {
      if (x.building == null) continue;
      const owner = planets.flatMap((p) => p.buildings).find((b: any) => b.id === x.building);
      if (!owner || !owner.slimes.includes(x.id)) x.building = null;
    }
    const weather: GameState['weather'] = {};
    if (s.weather && typeof s.weather === 'object') {
      for (const [k, w] of Object.entries<any>(s.weather)) if (planetIds.has(k) && w && WEATHERS[w.id as keyof typeof WEATHERS]) weather[k] = { id: w.id, until: num(w.until, 0) };
    }
    const mi = s.missions && typeof s.missions === 'object' ? s.missions : emptyMissions();
    const mlist = (v: unknown) => arr<any>(v).filter((m) => m && typeof m.id === 'string').map((m) => ({ id: m.id, need: num(m.need, 1, 1), base: num(m.base, 0), claimed: !!m.claimed }));
    const missions = { day: typeof mi.day === 'string' ? mi.day : '', week: typeof mi.week === 'string' ? mi.week : '', daily: mlist(mi.daily), weekly: mlist(mi.weekly) };
    const pendingEvents = arr<any>(s.pendingEvents)
      .filter((e) => e && typeof e.id === 'number' && EXP_EVENTS.some((d) => d.id === e.event))
      .map((e) => ({ id: e.id, event: e.event, node: typeof e.node === 'string' ? e.node : '', ring: num(e.ring, 1, 1, 14) }))
      .slice(0, 3);
    const rules = arr<any>(s.rules)
      .filter((r) => r && typeof r.id === 'number' && BUILDINGS[r.target as keyof typeof BUILDINGS] && RESOURCE_ORDER.includes(r.res))
      .map((r) => ({ id: r.id, res: r.res, op: r.op === 'above' ? 'above' : 'below', pct: num(r.pct, 50, 0, 100), action: r.action === 'resume' ? 'resume' : 'pause', target: r.target, on: r.on !== false }) as GameState['rules'][number]);
    const market = emptyMarket();
    if (s.market && typeof s.market === 'object') {
      for (const r of RESOURCE_ORDER) {
        market.mult[r] = num(s.market.mult?.[r], 1, 0.5, 2);
        const h = arr<number>(s.market.hist?.[r]).filter((v) => typeof v === 'number' && isFinite(v)).slice(-24);
        market.hist[r] = h.length ? h : [1];
      }
      market.next = num(s.market.next, 0);
      const bm = s.market.boom;
      market.boom = bm && RESOURCE_ORDER.includes(bm.res) ? { res: bm.res, until: num(bm.until, 0) } : null;
    }
    const cosmos = validCosmos(s.cosmos);
    const st: GameState = {
      version: SAVE_VERSION,
      seed: num(s.seed, 12345) | 0,
      created: num(s.created, Date.now()),
      lastSaved: num(s.lastSaved, Date.now()),
      time: num(s.time, 0, 0),
      resources,
      stage: num(s.stage, 1, 1, STAGES.length) | 0,
      techs: arr<string>(s.techs).filter((t) => TECH_MAP[t]),
      blueprints: arr<any>(s.blueprints).filter((b) => BUILDINGS[b as keyof typeof BUILDINGS]),
      artifacts: arr<string>(s.artifacts).filter((a) => typeof a === 'string'),
      planets,
      activePlanet: planetIds.has(s.activePlanet) ? s.activePlanet : planets[0].id,
      slimes,
      nextId: num(s.nextId, 1000, 1),
      discovered: arr<any>(s.discovered).filter((d) => SLIMES[d as keyof typeof SLIMES]),
      nodes: validNodes(s.nodes),
      ships: validShips(s.ships),
      expeditions: arr<any>(s.expeditions).filter((e) => e && typeof e.id === 'number'),
      routes: arr<any>(s.routes).filter((r) => r && typeof r.a === 'string'),
      megas: arr<any>(s.megas).filter((m) => m && typeof m.id === 'string'),
      achievements: arr<string>(s.achievements).filter((a) => typeof a === 'string'),
      stats: typeof s.stats === 'object' && s.stats ? s.stats : {},
      wildNext: num(s.wildNext, 15),
      wild: null,
      settings: validSettings(s.settings),
      seenHints: arr<string>(s.seenHints),
      history: arr<any>(s.history),
      weather,
      missions,
      pendingEvents,
      rules,
      market,
      cosmos,
      meta: validMeta(s.meta),
      challenge:
        s.challenge && CHALLENGES[s.challenge.id as keyof typeof CHALLENGES]
          ? { id: s.challenge.id, start: num(s.challenge.start, 0), done: !!s.challenge.done, failed: !!s.challenge.failed }
          : null,
      story: typeof s.story === 'string' && STORIES[s.story] ? s.story : null,
      online: validOnline(s.online),
      warp: validWarp(s.warp),
      frontier: validFrontier(s.frontier),
      pvp: validPvp(s.pvp),
      league: validLeague(s.league),
      style: validStyle(s.style),
      ally: validAlly(s.ally),
    };
    // 열지 않은 은하의 천체는 버림
    const opened = new Set([0, ...st.warp.galaxies.map((w) => w.g)]);
    st.nodes = st.nodes.filter((n) => opened.has(n.g ?? 0));
    const nodeIds = new Set(st.nodes.map((n) => n.id));
    st.expeditions = st.expeditions.filter((e) => nodeIds.has(e.node));
    st.routes = st.routes.filter((r) => nodeIds.has(r.a) && nodeIds.has(r.b));
    for (const n of st.nodes) {
      if (n.civ && !CIVS[n.civ]) delete n.civ;
      if (n.boss && !BOSSES[n.boss]) delete n.boss;
    }
    st.meta.bestStage = Math.max(st.meta.bestStage, st.stage);
    if (st.pvp.captain != null && !slimes.some((x: any) => x.id === st.pvp.captain)) st.pvp.captain = null;
    // nextId가 기존 id보다 커야 함
    const maxId = Math.max(0, ...slimes.map((x: any) => x.id), ...[...buildingIds], ...st.ships.map((x) => x.id), ...st.expeditions.map((e) => e.id), ...pendingEvents.map((e) => e.id), ...rules.map((r) => r.id));
    st.nextId = Math.max(st.nextId, maxId + 1);
    for (const d of slimes.map((x: any) => x.species)) if (!st.discovered.includes(d)) st.discovered.push(d);
    // 탐사 중인 우주선 상태 정합성
    const expShips = new Set(st.expeditions.flatMap((e) => [e.ship, ...(Array.isArray(e.fleet) ? e.fleet : [])]));
    const routeShips = new Set(st.routes.map((r) => r.ship));
    for (const sh of st.ships) sh.status = expShips.has(sh.id) ? 'expedition' : routeShips.has(sh.id) ? 'route' : 'idle';
    return st;
  }

  static exportString(state: GameState): string {
    const json = SaveManager.serialize(state);
    return btoa(unescape(encodeURIComponent(json)));
  }

  static importString(text: string): GameState | null {
    try {
      const json = decodeURIComponent(escape(atob(text.trim())));
      return SaveManager.parse(json);
    } catch {
      return null;
    }
  }

  static clear() {
    localStorage.removeItem(SAVE_KEY);
    localStorage.removeItem(BACKUP_KEY);
  }
}

function validNodes(v: unknown): GalaxyNode[] {
  const out: GalaxyNode[] = [];
  for (const n of arr<any>(v)) {
    if (!n || typeof n.id !== 'string' || typeof n.x !== 'number' || !(n.kind in NODE_KIND_NAMES)) continue;
    const g = num(n.g, 0, 0, WARP.maxGalaxies) | 0;
    if (g) n.g = g;
    else delete n.g;
    if (n.claim && !CIVS[n.claim as keyof typeof CIVS]) delete n.claim;
    if (n.pirate) {
      const p = n.pirate;
      if (n.kind !== 'pirate' || typeof p !== 'object' || !['laser', 'missile', 'fighter'].includes(p.weapon)) {
        delete n.pirate;
        if (n.kind === 'pirate') n.kind = 'derelict';
      } else {
        const max = num(p.max, 260, 1);
        n.pirate = { lv: num(p.lv, 1, 1, FRONTIER.pirateMaxLv) | 0, hp: num(p.hp, max, 0, max), max, grow: num(p.grow, FRONTIER.pirateGrow, 0), weapon: p.weapon };
      }
    } else if (n.kind === 'pirate') n.kind = 'derelict';
    if (n.expires !== undefined) {
      if (typeof n.expires !== 'number' || !isFinite(n.expires)) delete n.expires;
    }
    if (!['artifact', 'blueprint', 'slime', 'relic'].includes(n.treasure)) n.treasure = null;
    n.natives = arr<any>(n.natives).filter((x) => SLIMES[x as keyof typeof SLIMES]);
    n.surveys = num(n.surveys, 0, 0) | 0;
    out.push(n);
  }
  return out;
}

function validShips(v: unknown): Ship[] {
  const out: Ship[] = [];
  for (const x of arr<any>(v)) {
    if (!x || typeof x.id !== 'number' || !SHIPS[x.type as keyof typeof SHIPS]) continue;
    const ship: Ship = { id: x.id, type: x.type, status: 'idle' };
    const lv = num(x.lv, 1, 1, SHIP_MAX_LV) | 0;
    if (lv > 1) ship.lv = lv;
    const mods = arr<any>(x.mods).filter((m) => MODULES[m as keyof typeof MODULES]).slice(0, 4);
    if (mods.length) ship.mods = mods;
    const g = num(x.group, 0, 0, GROUPS) | 0;
    if (g) ship.group = g;
    out.push(ship);
  }
  return out;
}

function validWarp(v: any): WarpState {
  const out = emptyWarp();
  if (!v || typeof v !== 'object') return out;
  const seen = new Set<number>();
  for (const w of arr<any>(v.galaxies)) {
    if (!w || !THEMES[w.theme as keyof typeof THEMES] || w.theme === 'home') continue;
    const g = num(w.g, 0, 1, WARP.maxGalaxies) | 0;
    if (seen.has(g)) continue;
    seen.add(g);
    out.galaxies.push({ g, name: typeof w.name === 'string' ? w.name.slice(0, 30) : THEMES[w.theme as keyof typeof THEMES].name, theme: w.theme, seed: num(w.seed, 1) >>> 0 });
  }
  out.galaxies.sort((a, b) => a.g - b.g);
  // 은하 번호는 1부터 빈틈없이
  out.galaxies = out.galaxies.filter((w, i) => w.g === i + 1);
  if (v.build && typeof v.build === 'object') out.build = { progress: num(v.build.progress, 0, 0, 1) };
  return out;
}

function validFrontier(v: any): FrontierState {
  const out = emptyFrontier();
  if (!v || typeof v !== 'object') return out;
  for (const k of ['pirateIn', 'claimIn', 'cometIn', 'novaIn'] as const) out[k] = num(v[k], -1, -1, 1e6);
  return out;
}

function validEdit(v: string): boolean {
  if (v === 'w' || v === 'l' || v === 'r') return true;
  if (v.startsWith('n:')) return (PLANTABLE as string[]).includes(v.slice(2));
  if (v.startsWith('o:')) return v.slice(2) in ORNAMENTS;
  return false;
}

function validCosmos(v: any): CosmosState {
  const out = emptyCosmos();
  if (!v || typeof v !== 'object') return out;
  const n = (x: unknown, d: number, lo = -Infinity, hi = Infinity) => (typeof x === 'number' && isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d);
  const resMap = (m: any) => {
    const r: Record<string, number> = {};
    if (m && typeof m === 'object') for (const k of RESOURCE_ORDER) if (typeof m[k] === 'number' && isFinite(m[k]) && m[k] > 0) r[k] = m[k];
    return r;
  };
  const seen = new Set<string>();
  for (const c of Array.isArray(v.civs) ? v.civs : []) {
    if (!c || !CIVS[c.id as keyof typeof CIVS] || seen.has(c.id) || typeof c.node !== 'string') continue;
    seen.add(c.id);
    const deals = (Array.isArray(c.deals) ? c.deals : [])
      .filter((d: any) => d && RESOURCE_ORDER.includes(d.give) && RESOURCE_ORDER.includes(d.get))
      .slice(0, 3)
      .map((d: any) => ({ give: d.give, giveAmt: n(d.giveAmt, 1, 1), get: d.get, getBase: n(d.getBase, 1, 0), left: n(d.left, 0, 0, 5) | 0 }));
    const rq = c.request;
    out.civs.push({
      id: c.id,
      node: c.node,
      met: !!c.met,
      rel: n(c.rel, 0, -100, 100),
      treaty: (n(c.treaty, 0, 0, 2) | 0) as 0 | 1 | 2,
      deals,
      dealsAt: n(c.dealsAt, 0),
      giftAt: n(c.giftAt, 0),
      request: rq && RESOURCE_ORDER.includes(rq.res) ? { res: rq.res, amt: n(rq.amt, 1, 1), until: n(rq.until, 0), reward: resMap(rq.reward) } : null,
      reqAt: n(c.reqAt, 0),
    });
  }
  const seenB = new Set<string>();
  for (const b of Array.isArray(v.bosses) ? v.bosses : []) {
    if (!b || !BOSSES[b.id as keyof typeof BOSSES] || seenB.has(b.id) || typeof b.node !== 'string') continue;
    seenB.add(b.id);
    const max = BOSSES[b.id as keyof typeof BOSSES].hp;
    out.bosses.push({ id: b.id, node: b.node, hp: n(b.hp, max, 0, max), max, defeated: !!b.defeated, hits: n(b.hits, 0, 0) | 0 });
  }
  const r = v.raid;
  if (r && typeof r.planet === 'string') {
    out.raid = { planet: r.planet, arrive: n(r.arrive, 0), power: n(r.power, 40, 1), demand: resMap(r.demand), ships: n(r.ships, 1, 1, 6) | 0, gang: typeof r.gang === 'string' ? r.gang : '해적단' };
  }
  out.raidIn = n(v.raidIn, -1, -1);
  out.raids = n(v.raids, 0, 0) | 0;
  out.last = v.last && typeof v.last.text === 'string' ? { won: !!v.last.won, text: v.last.text, t: n(v.last.t, 0) } : null;
  return out;
}

function validPvp(v: any): PvpState {
  const out = emptyPvp();
  if (!v || typeof v !== 'object') return out;
  const form = (f: unknown, d: Formation): Formation => (FORMATIONS[f as Formation] ? (f as Formation) : d);
  out.form = form(v.form, out.form);
  out.defForm = form(v.defForm, out.defForm);
  out.captain = typeof v.captain === 'number' ? v.captain : null;
  out.defGroup = num(v.defGroup, 0, 0, GROUPS) | 0;
  out.decoys = num(v.decoys, 0, 0, BATTLE.maxDecoys) | 0;
  out.peace = !!v.peace;
  out.lastAttack = num(v.lastAttack, 0, 0);
  out.day = typeof v.day === 'string' ? v.day.slice(0, 10) : '';
  if (v.attacks && typeof v.attacks === 'object') for (const [k, n] of Object.entries(v.attacks).slice(0, 100)) if (typeof n === 'number' && n > 0) out.attacks[k.slice(0, 128)] = Math.min(99, Math.floor(n));
  out.rewarded = num(v.rewarded, 0, 0, 999) | 0;
  out.defended = num(v.defended, 0, 0, 999) | 0;
  out.log = PvpManager.validLog(v.log);
  out.seen = arr<any>(v.seen).filter((x) => typeof x === 'string').slice(-60);
  return out;
}

function validLeague(v: any): LeagueState {
  const out = emptyLeague();
  if (!v || typeof v !== 'object') return out;
  out.season = typeof v.season === 'string' && /^\d{4}-\d{2}$/.test(v.season) ? v.season : '';
  out.lp = Math.round(num(v.lp, 1000, 0, 99999));
  out.best = Math.max(out.lp, Math.round(num(v.best, out.lp, 0, 99999)));
  out.wins = num(v.wins, 0, 0) | 0;
  out.losses = num(v.losses, 0, 0) | 0;
  out.past = arr<any>(v.past)
    .filter((p) => p && typeof p.s === 'string')
    .slice(0, 12)
    .map((p) => ({ s: String(p.s).slice(0, 7), lv: num(p.lv, 0, 0, LEAGUES.length - 1) | 0, lp: Math.round(num(p.lp, 0, 0, 99999)) }));
  return out;
}

function validStyle(v: any): StyleState {
  const out = emptyStyle();
  if (!v || typeof v !== 'object') return out;
  out.owned = arr<any>(v.owned).filter((id, i, a) => {
    if (typeof id !== 'string' || a.indexOf(id) !== i) return false;
    const [k, x] = id.split(':');
    return (k === 'paint' && PAINTS[x as PaintId]) || (k === 'title' && TITLES[x as TitleId]) || (k === 'flag' && FLAG_PATTERNS[x as FlagPattern]);
  });
  const owns = (kind: string, x: string, free: boolean) => free || out.owned.includes(`${kind}:${x}`);
  out.paint = PAINTS[v.paint as PaintId] && owns('paint', v.paint, PAINTS[v.paint as PaintId].league == null) ? v.paint : null;
  const f = validFlag(v.flag);
  out.flag = f && owns('flag', f.split(':')[0], FLAG_PATTERNS[f.split(':')[0] as FlagPattern].league == null) ? f : out.flag;
  out.title = TITLES[v.title as TitleId] && out.owned.includes(`title:${v.title}`) ? v.title : null;
  return out;
}

function validAlly(v: any): AllyState {
  const out = emptyAlly();
  if (!v || typeof v !== 'object') return out;
  const s = (x: unknown, n: number) => (typeof x === 'string' ? x.slice(0, n) : '');
  out.id = typeof v.id === 'string' && v.id ? v.id.slice(0, 64) : null;
  out.name = s(v.name, 16);
  out.tag = s(v.tag, 4);
  out.flag = validFlag(v.flag) ?? out.flag;
  out.leader = !!v.leader && !!out.id;
  out.pending = num(v.pending, 0, 0, 5000) | 0;
  out.pendingDmg = Math.round(num(v.pendingDmg, 0, 0, 1e9));
  out.day = s(v.day, 10);
  out.hits = num(v.hits, 0, 0, 99) | 0;
  out.bossWk = s(v.bossWk, 8);
  out.tierWk = s(v.tierWk, 8);
  out.tiers = num(v.tiers, 0, 0, 9) | 0;
  return out;
}

function validOnline(v: any): OnlineState {
  const out = emptyOnline();
  if (!v || typeof v !== 'object') return out;
  out.joined = !!v.joined;
  out.name = typeof v.name === 'string' ? v.name.slice(0, 16) : '';
  const seen = new Set<string>();
  for (const f of arr<any>(v.friends)) {
    if (!f || typeof f.uid !== 'string' || !f.uid || seen.has(f.uid) || out.friends.length >= 50) continue;
    seen.add(f.uid);
    out.friends.push({ uid: f.uid.slice(0, 128), name: typeof f.name === 'string' ? f.name.slice(0, 16) : '?', code: typeof f.code === 'string' ? f.code.slice(0, 8) : '' });
  }
  if (v.gifted && typeof v.gifted === 'object') {
    for (const [k, d] of Object.entries(v.gifted)) if (typeof d === 'string' && seen.has(k)) out.gifted[k] = d.slice(0, 10);
  }
  return out;
}

function validMeta(v: any): MetaState {
  const out = emptyMeta();
  if (!v || typeof v !== 'object') return out;
  const n = (x: unknown, d: number, lo = 0) => (typeof x === 'number' && isFinite(x) ? Math.max(lo, Math.floor(x)) : d);
  out.seeds = n(v.seeds, 0);
  out.earned = Math.max(out.seeds, n(v.earned, 0));
  out.runs = n(v.runs, 0);
  out.bestStage = Math.min(STAGES.length, n(v.bestStage, 1, 1));
  if (v.perks && typeof v.perks === 'object') {
    for (const [k, lv] of Object.entries(v.perks)) {
      const def = PERKS[k as keyof typeof PERKS];
      if (def && typeof lv === 'number' && lv > 0) out.perks[def.id] = Math.min(def.max, Math.floor(lv));
    }
  }
  out.challenges = arr<any>(v.challenges).filter((c, i, a) => CHALLENGES[c as keyof typeof CHALLENGES] && a.indexOf(c) === i);
  out.stories = arr<any>(v.stories).filter((c, i, a) => typeof c === 'string' && STORIES[c] && a.indexOf(c) === i);
  return out;
}

/** 설정 — 알 수 없는 값은 기본값으로 */
function validSettings(v: unknown): Settings {
  const d = defaultSettings();
  const o = (typeof v === 'object' && v ? v : {}) as Partial<Record<keyof Settings, unknown>>;
  const num = (x: unknown, def: number) => (typeof x === 'number' && isFinite(x) ? Math.max(0, Math.min(1, x)) : def);
  const bool = (x: unknown, def: boolean) => (typeof x === 'boolean' ? x : def);
  return {
    sfx: num(o.sfx, d.sfx),
    music: num(o.music, d.music),
    particles: o.particles === 'low' ? 'low' : 'high',
    floaters: bool(o.floaters, d.floaters),
    reduceMotion: bool(o.reduceMotion, d.reduceMotion),
    autosave: bool(o.autosave, d.autosave),
    story: bool(o.story, d.story),
    notify: bool(o.notify, d.notify),
    lang: o.lang === 'en' ? 'en' : 'ko',
  };
}
