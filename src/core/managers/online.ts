import type { GameCore } from '../game';
import { defaultSettings, emptyOnline, type GameState, type PlanetState, type SlimeInst } from '../state';
import { BUILDINGS, type BuildingId } from '../../data/buildings';
import { BIOMES, STAGES, type BiomeId } from '../../data/planets';
import { SLIMES, type SlimeId } from '../../data/slimes';
import { TRAITS, type TraitId } from '../../data/life';
import type { ResourceId } from '../../data/resources';

/** 친구에게 보이는 내 행성 모습 (클라우드에 올림) */
export interface PlanetSnap {
  v: 1;
  name: string;
  biome: BiomeId;
  seed: number;
  radius: number;
  maxRadius: number;
  stage: number;
  /** 건물 [종류, x, y, 레벨, 건설 진행도] */
  b: [BuildingId, number, number, number, number][];
  cleared: number[];
  edits: Record<string, string>;
  /** 슬라임 [종, 진화, 이름, 레벨, 일하는 건물 번호(b 배열 순서) 또는 -1] */
  s: [SlimeId, number, string, number, number][];
}

/** 순위·친구 목록에 보이는 요약 */
export interface ProfileSummary {
  name: string;
  stage: number;
  score: number;
  seeds: number;
  runs: number;
  slimes: number;
  species: number;
  planets: number;
  beauty: number;
}

/** 교환하려고 보내는 슬라임 */
export interface SlimeGift {
  species: SlimeId;
  name: string;
  level: number;
  evo: number;
  trait: TraitId;
}

export type GiftKind = 'minerals' | 'bio' | 'energy' | 'gel' | 'research';
export const GIFT_KINDS: GiftKind[] = ['minerals', 'bio', 'energy', 'gel', 'research'];
const GIFT_BASE: Record<GiftKind, number> = { minerals: 150, bio: 150, energy: 120, gel: 40, research: 60 };
const STAGE_MULT = [1, 3, 8, 20, 50, 120, 300, 700];
export const MAX_FRIENDS = 50;
export const NAME_MAX = 12;

const CODE_ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** uid로 정해지는 8자리 친구 코드 (헷갈리는 0·O·1·I·L 제외) */
export function friendCode(uid: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x1b873593;
  for (let i = 0; i < uid.length; i++) {
    const c = uid.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ c, 0x85ebca6b) >>> 0;
  }
  let out = '';
  let a = h1;
  let b = h2;
  for (let i = 0; i < 8; i++) {
    const x = i < 4 ? a : b;
    out += CODE_ABC[x % CODE_ABC.length];
    if (i < 4) a = Math.floor(a / CODE_ABC.length);
    else b = Math.floor(b / CODE_ABC.length);
  }
  return out;
}

export function normalizeCode(s: string): string {
  return s.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
}

/** 이름 정리 — 앞뒤 공백·제어 문자 제거, 12자 */
export function cleanName(s: string): string {
  return s.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, NAME_MAX);
}

const NICK_A = ['말랑한', '반짝이는', '느긋한', '용감한', '졸린', '신나는', '포근한', '씩씩한', '수줍은', '호기심 많은'];
const NICK_B = ['개척자', '슬라임지기', '별지기', '섬지기', '탐험가', '건축가', '정원사', '항해사'];

export function randomNick(): string {
  const a = NICK_A[Math.floor(Math.random() * NICK_A.length)];
  const b = NICK_B[Math.floor(Math.random() * NICK_B.length)];
  return cleanName(`${a} ${b}`);
}

export function todayKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** 온라인 기능의 게임 쪽 계산 (네트워크와 무관 — 테스트 가능) */
export class OnlineManager {
  constructor(private core: GameCore) {}

  get state() {
    return this.core.state.online;
  }

  /** 종합 점수 — 순위표 기준 */
  score(): number {
    const st = this.core.state;
    const buildings = st.planets.reduce((n, p) => n + p.buildings.filter((b) => b.progress >= 1).length, 0);
    const megas = st.megas.filter((m) => m.done).length;
    const bosses = st.cosmos.bosses.filter((b) => b.defeated).length;
    const allies = st.cosmos.civs.filter((c) => c.treaty === 2).length;
    return Math.floor(
      st.stage * 1000 +
        st.techs.length * 25 +
        st.slimes.length * 15 +
        st.discovered.length * 40 +
        buildings * 10 +
        (st.planets.length - 1) * 300 +
        megas * 1500 +
        bosses * 1000 +
        allies * 500 +
        (st.warp?.galaxies.length ?? 0) * 800 +
        (st.stats.pirateBases ?? 0) * 150 +
        st.meta.earned * 100,
    );
  }

  summary(): ProfileSummary {
    const st = this.core.state;
    const home = this.core.planets.home();
    return {
      name: this.state.name || '이름 없는 개척자',
      stage: st.stage,
      score: this.score(),
      seeds: st.meta.earned,
      runs: st.meta.runs,
      slimes: st.slimes.length,
      species: st.discovered.length,
      planets: st.planets.length,
      beauty: Math.round(this.core.terra.beauty(home).score),
    };
  }

  /** 고향 행성을 친구에게 보여 줄 모습으로 묶음 */
  snapshot(): PlanetSnap {
    const home = this.core.planets.home();
    const idx = new Map<number, number>();
    const b: PlanetSnap['b'] = [];
    for (const x of home.buildings) {
      idx.set(x.id, b.length);
      b.push([x.type, x.x, x.y, x.level, Math.round(Math.min(1, x.progress) * 100) / 100]);
    }
    const s: PlanetSnap['s'] = this.core.slimes
      .on(home)
      .slice(0, 80)
      .map((x) => [x.species, x.evo, x.name, x.level, x.building != null ? idx.get(x.building) ?? -1 : -1]);
    return {
      v: 1,
      name: home.name,
      biome: home.biome,
      seed: home.seed,
      radius: home.radius,
      maxRadius: home.maxRadius,
      stage: this.core.state.stage,
      b,
      cleared: [...home.cleared],
      edits: { ...home.edits },
      s,
    };
  }

  // ───────── 친구 ─────────

  isFriend(uid: string): boolean {
    return this.state.friends.some((f) => f.uid === uid);
  }

  addFriend(uid: string, name: string, code: string): string | null {
    if (this.isFriend(uid)) return '이미 친구예요';
    if (this.state.friends.length >= MAX_FRIENDS) return `친구는 ${MAX_FRIENDS}명까지예요`;
    this.state.friends.push({ uid, name: cleanName(name) || '?', code });
    this.core.state.stats.friends = this.state.friends.length;
    this.core.achievements.check();
    this.core.markDirty();
    return null;
  }

  removeFriend(uid: string) {
    this.state.friends = this.state.friends.filter((f) => f.uid !== uid);
    delete this.state.gifted[uid];
    this.core.markDirty();
  }

  /** 친구 이름이 바뀌었으면 고침 */
  updateFriend(uid: string, name: string) {
    const f = this.state.friends.find((x) => x.uid === uid);
    if (f && name && f.name !== name) f.name = cleanName(name);
  }

  // ───────── 선물 ─────────

  canGift(uid: string, today = todayKey()): boolean {
    return this.state.gifted[uid] !== today;
  }

  markGift(uid: string, today = todayKey()) {
    this.state.gifted[uid] = today;
    this.core.state.stats.giftsSent = (this.core.state.stats.giftsSent ?? 0) + 1;
    this.core.achievements.check();
    this.core.markDirty();
  }

  /** 받는 사람의 단계에 맞춘 선물 양 */
  giftAmount(kind: GiftKind): number {
    return GIFT_BASE[kind] * STAGE_MULT[Math.min(STAGE_MULT.length, this.core.state.stage) - 1];
  }

  receiveGift(kind: GiftKind): Partial<Record<ResourceId, number>> {
    const got = { [kind]: this.giftAmount(kind) } as Partial<Record<ResourceId, number>>;
    this.core.res.add(got);
    this.core.state.stats.giftsGot = (this.core.state.stats.giftsGot ?? 0) + 1;
    this.core.markDirty();
    return got;
  }

  // ───────── 슬라임 교환 ─────────

  slimeError(id: number): string | null {
    const s = this.core.slimes.get(id);
    if (!s) return '슬라임을 찾을 수 없어요';
    if (this.core.state.slimes.length <= 1) return '마지막 슬라임은 보낼 수 없어요';
    return null;
  }

  /** 슬라임을 교환 상자에 넣음 — 내 섬에서 사라짐 */
  packSlime(id: number): SlimeGift | null {
    if (this.slimeError(id)) return null;
    const s = this.core.slimes.get(id)!;
    const g: SlimeGift = { species: s.species, name: s.name, level: s.level, evo: s.evo, trait: s.trait };
    this.core.slimes.remove(id, true);
    return g;
  }

  /** 받을 자리가 있는지 */
  roomError(): string | null {
    const home = this.core.planets.home();
    return this.core.slimes.hasRoom(home) ? null : '고향 섬의 슬라임 집이 가득 찼어요';
  }

  static validGift(v: unknown): SlimeGift | null {
    const g = v as Partial<SlimeGift> | null;
    if (!g || typeof g !== 'object' || !SLIMES[g.species as SlimeId]) return null;
    return {
      species: g.species as SlimeId,
      name: typeof g.name === 'string' && g.name.trim() ? cleanName(g.name) : SLIMES[g.species as SlimeId].name,
      level: Math.max(1, Math.min(60, Math.floor(Number(g.level) || 1))),
      evo: Math.max(0, Math.min(2, Math.floor(Number(g.evo) || 0))),
      trait: TRAITS[g.trait as TraitId] ? (g.trait as TraitId) : 'curious',
    };
  }

  /** 받은 슬라임을 고향 섬에 데려옴 (자리가 없으면 그래도 합류 — 교환 확정 후이므로) */
  unpackSlime(v: unknown, from: string, restore = false): SlimeInst | null {
    const g = OnlineManager.validGift(v);
    if (!g) return null;
    const home = this.core.planets.home();
    const s = this.core.slimes.create(g.species, home, { level: g.level, announce: false, source: 'trade' });
    s.name = g.name;
    s.evo = g.evo as 0 | 1 | 2;
    s.trait = g.trait;
    s.mood = 85;
    this.core.events.emit('slimes');
    if (restore) {
      this.core.toast({ text: `${s.name}이(가) 돌아왔어요`, kind: 'info', icon: 'slime:' + g.species });
      return s;
    }
    this.core.state.stats.slimeTrades = (this.core.state.stats.slimeTrades ?? 0) + 1;
    this.core.achievements.check();
    this.core.toast({ text: `${cleanName(from)}님의 ${SLIMES[g.species].name} '${s.name}'이(가) 왔어요`, kind: 'epic', icon: 'slime:' + g.species });
    this.core.events.emit('slimes');
    return s;
  }

  // ───────── 방문 ─────────

  static validSnap(v: unknown): PlanetSnap | null {
    const p = v as Partial<PlanetSnap> | null;
    if (!p || typeof p !== 'object' || p.v !== 1 || !BIOMES[p.biome as BiomeId]) return null;
    const num = (x: unknown, d: number) => (typeof x === 'number' && isFinite(x) ? x : d);
    const b: PlanetSnap['b'] = [];
    for (const r of Array.isArray(p.b) ? p.b.slice(0, 400) : []) {
      if (!Array.isArray(r) || !BUILDINGS[r[0] as BuildingId]) continue;
      b.push([r[0] as BuildingId, Math.floor(num(r[1], 0)), Math.floor(num(r[2], 0)), Math.max(1, Math.min(10, Math.floor(num(r[3], 1)))), Math.max(0, Math.min(1, num(r[4], 1)))]);
    }
    const s: PlanetSnap['s'] = [];
    for (const r of Array.isArray(p.s) ? p.s.slice(0, 80) : []) {
      if (!Array.isArray(r) || !SLIMES[r[0] as SlimeId]) continue;
      s.push([r[0] as SlimeId, Math.max(0, Math.min(2, Math.floor(num(r[1], 0)))), typeof r[2] === 'string' ? cleanName(r[2]) : '', Math.max(1, Math.floor(num(r[3], 1))), Math.floor(num(r[4], -1))]);
    }
    const edits: Record<string, string> = {};
    if (p.edits && typeof p.edits === 'object') for (const [k, e] of Object.entries(p.edits)) if (typeof e === 'string' && /^\d+$/.test(k)) edits[k] = e.slice(0, 24);
    const maxR = STAGES[STAGES.length - 1].radius;
    return {
      v: 1,
      name: typeof p.name === 'string' ? cleanName(p.name) : '친구의 행성',
      biome: p.biome as BiomeId,
      seed: Math.floor(num(p.seed, 1)) >>> 0,
      radius: Math.max(2, Math.min(maxR, num(p.radius, 3))),
      maxRadius: Math.max(2, Math.min(maxR, num(p.maxRadius, maxR))),
      stage: Math.max(1, Math.min(STAGES.length, Math.floor(num(p.stage, 1)))),
      b,
      cleared: (Array.isArray(p.cleared) ? p.cleared : []).filter((x): x is number => typeof x === 'number' && x >= 0).slice(0, 5000),
      edits,
      s,
    };
  }

  /** 친구 행성을 보여 주기 위한 임시 게임 상태 (저장되지 않음) */
  static visitState(snap: PlanetSnap, base: GameState): GameState {
    const st: GameState = JSON.parse(JSON.stringify(base));
    const home: PlanetState = {
      id: 'home',
      nodeId: 'home',
      name: snap.name,
      biome: snap.biome,
      seed: snap.seed,
      radius: snap.radius,
      maxRadius: snap.maxRadius,
      buildings: [],
      cleared: [...snap.cleared],
      spec: null,
      founded: 0,
      terraform: 0,
      edits: { ...snap.edits },
    };
    let id = 1;
    for (const [type, x, y, level, progress] of snap.b) {
      home.buildings.push({ id: id++, type, x, y, level, progress, slimes: [] });
    }
    const slimes: SlimeInst[] = [];
    for (const [species, evo, name, level, bi] of snap.s) {
      const s: SlimeInst = { id: id++, species, name: name || SLIMES[species].name, level, xp: 0, evo: evo as 0 | 1 | 2, planet: 'home', building: null, born: 0, trait: 'curious', mood: 80, jobs: {} };
      const b = bi >= 0 ? home.buildings[bi] : undefined;
      if (b && b.progress >= 1) {
        s.building = b.id;
        b.slimes.push(s.id);
      }
      slimes.push(s);
    }
    st.planets = [home];
    st.activePlanet = 'home';
    st.slimes = slimes;
    st.nextId = id;
    st.stage = snap.stage;
    st.wild = null;
    st.cosmos.raid = null;
    st.expeditions = [];
    st.routes = [];
    st.pendingEvents = [];
    st.challenge = null;
    st.story = null;
    st.online = emptyOnline();
    st.megas = [];
    st.settings = { ...defaultSettings(), ...base.settings, autosave: false };
    return st;
  }
}
