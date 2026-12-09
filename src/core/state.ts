import type { ResMap, ResourceId } from '../data/resources';
import type { BuildingId, ShipId } from '../data/buildings';
import type { SlimeId } from '../data/slimes';
import type { BiomeId, NodeKind, SpecId, StationKind } from '../data/planets';
import type { MegaId } from '../data/research';
import type { Affinity } from '../data/slimes';
import type { TraitId, WeatherId } from '../data/life';
import type { BossId, CivId } from '../data/cosmos';
import type { ChallengeId, PerkId } from '../data/prestige';
import type { ModId, ThemeId, Weapon } from '../data/frontier';
import type { Formation } from '../data/battle';
import type { PaintId, TitleId } from '../data/league';
import type { BSide } from './battle';

export const SAVE_VERSION = 10;

export interface BuildingInst {
  id: number;
  type: BuildingId;
  x: number;
  y: number;
  level: number;
  /** 건설 진행도 0~1 */
  progress: number;
  slimes: number[];
  /** 직접 멈춤 */
  paused?: boolean;
  /** 자동화 규칙이 멈춤 */
  held?: boolean;
}

export interface AutoRule {
  id: number;
  res: ResourceId;
  op: 'below' | 'above';
  /** 저장 한도 대비 % */
  pct: number;
  action: 'pause' | 'resume';
  target: BuildingId;
  on: boolean;
}

export interface MarketState {
  /** 자원별 시세 배수 (1 = 기준가) */
  mult: Record<ResourceId, number>;
  /** 최근 시세 기록 */
  hist: Record<ResourceId, number[]>;
  /** 다음 시세 변동 시각 */
  next: number;
  /** 수요 급증 */
  boom: { res: ResourceId; until: number } | null;
}

export interface PlanetState {
  id: string;
  nodeId: string;
  name: string;
  biome: BiomeId;
  seed: number;
  /** 현재 섬 반경 */
  radius: number;
  /** 최대 반경 (테라포밍 한계) */
  maxRadius: number;
  buildings: BuildingInst[];
  /** 장식물(나무 등)이 제거된 타일 인덱스 */
  cleared: number[];
  spec: SpecId | null;
  founded: number;
  /** 테라포밍 횟수 (식민지) */
  terraform: number;
  /**
   * 꾸미기로 바꾼 타일 — 타일 번호 → 코드
   * 'w' 판 연못, 'l' 메운 땅, 'r' 길, 'n:<장식물>' 심은 나무·꽃, 'o:<장식>' 장식물
   */
  edits: Record<string, string>;
}

export interface SlimeInst {
  id: number;
  species: SlimeId;
  name: string;
  level: number;
  xp: number;
  evo: 0 | 1 | 2;
  planet: string;
  building: number | null;
  born: number;
  /** 성격 */
  trait: TraitId;
  /** 기분 0~100 */
  mood: number;
  /** 일한 시간(초) — 성향별 숙련도 */
  jobs: Partial<Record<Affinity, number>>;
}

export interface WeatherState {
  id: WeatherId;
  /** 이 날씨가 끝나는 게임 시각 */
  until: number;
}

export interface MissionInst {
  id: string;
  need: number;
  /** 미션을 받은 시점의 통계값 */
  base: number;
  claimed: boolean;
}

export interface MissionState {
  day: string;
  week: string;
  daily: MissionInst[];
  weekly: MissionInst[];
}

export interface PendingEvent {
  id: number;
  event: string;
  node: string;
  ring: number;
}

export interface GalaxyNode {
  id: string;
  name: string;
  x: number;
  y: number;
  kind: NodeKind;
  biome?: BiomeId;
  ring: number;
  explored: boolean;
  /** 행성 크기 1~3 */
  size: number;
  planetId?: string;
  station?: StationKind;
  surveys: number;
  natives: SlimeId[];
  /** 아직 남은 특별 보상 */
  treasure: 'artifact' | 'blueprint' | 'slime' | 'relic' | null;
  /** 외계 문명 / 거대 천체 */
  civ?: CivId;
  boss?: BossId;
  /** 속한 은하 (없으면 0 — 고향 은하) */
  g?: number;
  /** 외계 문명이 자기 영역이라고 선언한 곳 */
  claim?: CivId;
  /** 해적 기지 */
  pirate?: PirateBase;
  /** 혜성 — 이 게임 시각에 사라짐 */
  expires?: number;
}

export interface PirateBase {
  lv: number;
  hp: number;
  max: number;
  /** 다음 성장까지 남은 시간(초) */
  grow: number;
  weapon: Weapon;
}

export interface Ship {
  id: number;
  type: ShipId;
  /** 'idle' | 'expedition' | 'route' */
  status: 'idle' | 'expedition' | 'route';
  /** 강화 레벨 (없으면 1) */
  lv?: number;
  mods?: ModId[];
  /** 편대 번호 1~3 (없으면 0) */
  group?: number;
}

export interface WarpGalaxy {
  g: number;
  name: string;
  theme: ThemeId;
  seed: number;
}

export interface WarpState {
  galaxies: WarpGalaxy[];
  /** 짓고 있는 워프 게이트 */
  build: { progress: number } | null;
}

export interface FrontierState {
  pirateIn: number;
  claimIn: number;
  cometIn: number;
  novaIn: number;
}

export interface Expedition {
  id: number;
  ship: number;
  node: string;
  from: string;
  start: number;
  duration: number;
  kind: 'explore' | 'survey' | 'colonize' | 'assault';
  /** 개척선에 탑승한 슬라임 */
  slimes?: number[];
  /** 공략 함대의 나머지 우주선 */
  fleet?: number[];
}

export interface CivDeal {
  give: ResourceId;
  giveAmt: number;
  get: ResourceId;
  /** 관계 보정 전 받을 양 */
  getBase: number;
  left: number;
}

export interface CivRequest {
  res: ResourceId;
  amt: number;
  until: number;
  reward: ResMap;
}

export interface CivState {
  id: CivId;
  node: string;
  met: boolean;
  /** 관계 -100 ~ 100 */
  rel: number;
  treaty: 0 | 1 | 2;
  deals: CivDeal[];
  dealsAt: number;
  giftAt: number;
  request: CivRequest | null;
  reqAt: number;
}

export interface BossState {
  id: BossId;
  node: string;
  hp: number;
  max: number;
  defeated: boolean;
  hits: number;
}

export interface RaidState {
  planet: string;
  arrive: number;
  power: number;
  demand: ResMap;
  ships: number;
  gang: string;
}

export interface CosmosState {
  civs: CivState[];
  bosses: BossState[];
  raid: RaidState | null;
  /** 다음 습격 예고까지 남은 시간(초) — -1이면 아직 해적이 없음 */
  raidIn: number;
  raids: number;
  last: { won: boolean; text: string; t: number } | null;
}

export interface Route {
  id: string;
  a: string;
  b: string;
  ship: number;
}

export interface MegaState {
  id: MegaId;
  progress: number;
  done: boolean;
}

export interface Settings {
  sfx: number;
  music: number;
  particles: 'high' | 'low';
  floaters: boolean;
  reduceMotion: boolean;
  autosave: boolean;
  /** 단계 컷신 보기 */
  story: boolean;
  /** 브라우저 알림 (창을 내려 둔 동안) */
  notify: boolean;
  /** 화면 언어 */
  lang: 'ko' | 'en';
}

export interface WildSlime {
  species: SlimeId;
  x: number;
  y: number;
  expires: number;
  planet: string;
}

export interface GameState {
  version: number;
  seed: number;
  created: number;
  lastSaved: number;
  /** 누적 게임 시간 (초) */
  time: number;
  resources: Record<ResourceId, number>;
  stage: number;
  techs: string[];
  blueprints: BuildingId[];
  artifacts: string[];
  planets: PlanetState[];
  activePlanet: string;
  slimes: SlimeInst[];
  nextId: number;
  discovered: SlimeId[];
  nodes: GalaxyNode[];
  ships: Ship[];
  expeditions: Expedition[];
  routes: Route[];
  megas: MegaState[];
  achievements: string[];
  stats: Record<string, number>;
  wildNext: number;
  wild: WildSlime | null;
  settings: Settings;
  seenHints: string[];
  /** 지금까지 쌓은 문명 진화 기록 */
  history: { t: number; text: string }[];
  /** 행성별 날씨 */
  weather: Record<string, WeatherState>;
  missions: MissionState;
  /** 선택을 기다리는 탐사 사건 */
  pendingEvents: PendingEvent[];
  /** 자동화 규칙 */
  rules: AutoRule[];
  market: MarketState;
  cosmos: CosmosState;
  /** 환생해도 남는 기록 */
  meta: MetaState;
  /** 진행 중인 도전 */
  challenge: ChallengeState | null;
  /** 불러온 뒤 보여 줄 컷신 */
  story: string | null;
  /** 온라인 — 친구·선물 기록 (계정과 함께 클라우드에 저장) */
  online: OnlineState;
  /** 워프 게이트로 연 은하 */
  warp: WarpState;
  /** 살아 움직이는 은하 — 해적 기지·영역·혜성·초신성 타이머 */
  frontier: FrontierState;
  /** 함대전 — 진형·함장·방어 준비·전적 */
  pvp: PvpState;
  /** 랭크 시즌 */
  league: LeagueState;
  /** 치장 — 함선 색·깃발·칭호 */
  style: StyleState;
  /** 내 연맹 (기기 쪽 기록) */
  ally: AllyState;
}

export interface LeagueState {
  /** 'YYYY-MM' */
  season: string;
  lp: number;
  /** 이번 시즌 최고 점수 */
  best: number;
  wins: number;
  losses: number;
  /** 지난 시즌 기록 */
  past: { s: string; lv: number; lp: number }[];
}

export interface StyleState {
  paint: PaintId | null;
  /** 'pattern:색' */
  flag: string;
  title: TitleId | null;
  /** 얻은 치장 'paint:gold' · 'flag:star' · 'title:gold' */
  owned: string[];
}

export interface AllyState {
  id: string | null;
  name: string;
  tag: string;
  flag: string;
  leader: boolean;
  /** 아직 올리지 못한 연맹전 점수 */
  pending: number;
  /** 보스 공격 — 오늘 날짜와 횟수 */
  day: string;
  hits: number;
  /** 아직 올리지 못한 보스 피해 */
  pendingDmg: number;
  /** 보스 보상을 받은 주 */
  bossWk: string;
  /** 연맹전 단계 보상 — 주와 받은 단계 수 */
  tierWk: string;
  tiers: number;
}

/** 함대전 한 판의 기록 (다시보기용 입력 포함) */
export interface BattleRecord {
  id: string;
  /** 실제 시각 (Date.now) */
  t: number;
  role: 'atk' | 'def';
  foe: string;
  foeName: string;
  /** 내가 이겼는지 */
  win: boolean;
  /** 복수전이었는지 */
  rev: boolean;
  /** 친선전 (보상 없음) */
  friendly?: boolean;
  seed: number;
  a: BSide;
  d: BSide;
  gains: Partial<Record<ResourceId, number>>;
  /** 랭크 점수 변화 */
  lp?: number;
  /** 보상이 없었던 까닭 — full: 창고 가득, limit: 오늘 보상 횟수 끝 */
  note?: 'full' | 'limit';
  /** 받은 공격에 이미 복수했는지 */
  revenged?: boolean;
}

export interface PvpState {
  /** 공격 진형 */
  form: Formation;
  /** 방어 진형 */
  defForm: Formation;
  /** 함장 슬라임 id */
  captain: number | null;
  /** 방어 함대 — 0이면 모든 전투함, 1~3이면 그 편대 */
  defGroup: number;
  /** 미끼 위성 수 */
  decoys: number;
  /** 평화 모드 — 공격하지도 받지도 않음 */
  peace: boolean;
  /** 마지막으로 공격한 실제 시각 */
  lastAttack: number;
  /** 하루 기록의 날짜 (YYYY-MM-DD) */
  day: string;
  /** 오늘 상대별 공격 횟수 */
  attacks: Record<string, number>;
  /** 오늘 보상을 받은 공격·방어 수 */
  rewarded: number;
  defended: number;
  log: BattleRecord[];
  /** 이미 처리한 전투 문서 id */
  seen: string[];
}

export interface Friend {
  uid: string;
  name: string;
  code: string;
}

export interface OnlineState {
  /** 온라인 프로필을 공개했는지 */
  joined: boolean;
  /** 순위·친구에게 보이는 이름 */
  name: string;
  friends: Friend[];
  /** 친구 uid → 마지막으로 선물한 날 (YYYY-MM-DD) */
  gifted: Record<string, string>;
}

export interface MetaState {
  /** 가진 별의 씨앗 */
  seeds: number;
  /** 지금까지 얻은 별의 씨앗 */
  earned: number;
  /** 환생 횟수 */
  runs: number;
  perks: Partial<Record<PerkId, number>>;
  bestStage: number;
  /** 완료한 도전 */
  challenges: ChallengeId[];
  /** 본 컷신 */
  stories: string[];
}

export interface ChallengeState {
  id: ChallengeId;
  /** 시작한 게임 시각 */
  start: number;
  done: boolean;
  failed: boolean;
}

export function emptyWarp(): WarpState {
  return { galaxies: [], build: null };
}

export function emptyFrontier(): FrontierState {
  return { pirateIn: -1, claimIn: -1, cometIn: -1, novaIn: -1 };
}

export function emptyPvp(): PvpState {
  return { form: 'charge', defForm: 'defend', captain: null, defGroup: 0, decoys: 0, peace: false, lastAttack: 0, day: '', attacks: {}, rewarded: 0, defended: 0, log: [], seen: [] };
}

export function emptyLeague(): LeagueState {
  return { season: '', lp: 1000, best: 1000, wins: 0, losses: 0, past: [] };
}

export function emptyStyle(): StyleState {
  return { paint: null, flag: 'stripe:4', title: null, owned: [] };
}

export function emptyAlly(): AllyState {
  return { id: null, name: '', tag: '', flag: 'stripe:4', leader: false, pending: 0, day: '', hits: 0, pendingDmg: 0, bossWk: '', tierWk: '', tiers: 0 };
}

export function emptyOnline(): OnlineState {
  return { joined: false, name: '', friends: [], gifted: {} };
}

export function emptyMeta(): MetaState {
  return { seeds: 0, earned: 0, runs: 0, perks: {}, bestStage: 1, challenges: [], stories: [] };
}

export function emptyCosmos(): CosmosState {
  return { civs: [], bosses: [], raid: null, raidIn: -1, raids: 0, last: null };
}

export function emptyMarket(): MarketState {
  const one = emptyResources();
  for (const k of Object.keys(one) as ResourceId[]) one[k] = 1;
  const hist = {} as Record<ResourceId, number[]>;
  for (const k of Object.keys(one) as ResourceId[]) hist[k] = [1];
  return { mult: one, hist, next: 0, boom: null };
}

export function emptyMissions(): MissionState {
  return { day: '', week: '', daily: [], weekly: [] };
}

export function defaultSettings(): Settings {
  return { sfx: 0.6, music: 0.35, particles: 'high', floaters: true, reduceMotion: false, autosave: true, story: true, notify: false, lang: 'ko' };
}

export function emptyResources(): Record<ResourceId, number> {
  return { minerals: 0, energy: 0, bio: 0, gel: 0, research: 0, alloy: 0, crystal: 0, circuits: 0, exotic: 0 };
}
