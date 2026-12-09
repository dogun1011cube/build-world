import type { ResMap, ResourceId } from './resources';
import type { BiomeId, NodeKind } from './planets';
import type { SlimeId } from './slimes';

// ───────── 대규모 업데이트 8 — 은하 확장 ─────────

/** 워프 게이트 너머 은하의 테마 */
export type ThemeId = 'home' | 'nebula' | 'frost' | 'void' | 'ember' | 'garden';

export interface ThemeDef {
  id: ThemeId;
  name: string;
  desc: string;
  /** 지도 배경·라벨 색 */
  color: string;
  /** 이 은하의 식민지·정거장에서 더 많이 나오는 자원 (+50%) */
  res: ResourceId[];
  /** 고리마다 섞을 천체 종류 */
  kinds: NodeKind[];
  biomes: BiomeId[];
  /** 이 은하 깊은 곳에 잠든 유물 */
  relic: string;
  natives: SlimeId[];
}

export const THEMES: Record<ThemeId, ThemeDef> = {
  home: { id: 'home', name: '고향 은하', desc: '문명이 시작된 은하.', color: '#7ff0ff', res: [], kinds: [], biomes: [], relic: '', natives: [] },
  nebula: {
    id: 'nebula', name: '보랏빛 성운 은하', desc: '짙은 성운이 별빛을 감싼 은하. 연구 자료와 크리스탈이 풍부해요.', color: '#b896ff',
    res: ['research', 'crystal'], kinds: ['planet', 'planet', 'nebula', 'nebula', 'nebula', 'anomaly', 'gasgiant', 'derelict', 'supernova'],
    biomes: ['crystal', 'ocean', 'ice'], relic: 'nebulaHeart', natives: ['cosmic', 'crystal'],
  },
  frost: {
    id: 'frost', name: '서리 은하', desc: '얼어붙은 별들이 모인 차가운 은하. 크리스탈과 젤리가 많이 나요.', color: '#bfe8ff',
    res: ['crystal', 'gel'], kinds: ['planet', 'planet', 'planet', 'asteroid', 'nebula', 'gasgiant', 'gasgiant', 'derelict'],
    biomes: ['ice', 'crystal', 'ocean'], relic: 'frostCore', natives: ['frost', 'crystal'],
  },
  void: {
    id: 'void', name: '공허 은하', desc: '블랙홀이 별을 삼키는 어두운 은하. 이색물질이 넘쳐나요.', color: '#8a5aff',
    res: ['exotic', 'research'], kinds: ['planet', 'planet', 'blackhole', 'blackhole', 'anomaly', 'anomaly', 'derelict', 'supernova'],
    biomes: ['mechanical', 'crystal', 'desert'], relic: 'voidPearl', natives: ['dimension', 'gravity'],
  },
  ember: {
    id: 'ember', name: '불꽃 은하', desc: '젊은 별들이 타오르는 뜨거운 은하. 에너지와 합금이 풍부해요.', color: '#ff9a5a',
    res: ['energy', 'alloy'], kinds: ['planet', 'planet', 'planet', 'asteroid', 'asteroid', 'supernova', 'supernova', 'gasgiant'],
    biomes: ['volcanic', 'desert', 'mechanical'], relic: 'emberSeal', natives: ['magma', 'mineral'],
  },
  garden: {
    id: 'garden', name: '정원 은하', desc: '생명이 넘치는 푸른 은하. 바이오와 젤리가 많이 나요.', color: '#7bdc6a',
    res: ['bio', 'gel'], kinds: ['planet', 'planet', 'planet', 'planet', 'nebula', 'asteroid', 'gasgiant', 'derelict'],
    biomes: ['forest', 'ocean', 'verdant'], relic: 'gardenSeed', natives: ['botanical', 'aqua'],
  },
};

export const THEME_ORDER: ThemeId[] = ['nebula', 'frost', 'ember', 'garden', 'void'];

/** 테마 은하 자원 보너스 */
export const THEME_BONUS = 0.5;

export const WARP = {
  /** 열 수 있는 새 은하 수 */
  maxGalaxies: 6,
  /** 게이트 노드가 주는 탐사 범위 (고향 기준 범위 배수) */
  gateReach: 0.85,
  /** 다른 은하로 가는 원정 추가 시간(초) — 항성 관문이 있으면 0 */
  hop: 30,
};

/** k번째 새 은하를 여는 워프 게이트 비용 */
export function gateCost(k: number): ResMap {
  return { alloy: 10000 * k, circuits: 2000 * k, exotic: 100 * k, crystal: 1200 * k };
}

export function gateTime(k: number): number {
  return 180 + 120 * k;
}

// ───────── 살아 움직이는 은하 ─────────

export const FRONTIER = {
  /** 해적 기지가 생기는 간격(초) */
  pirateGap: [1200, 1800] as [number, number],
  /** 해적 기지가 한 단계 커지는 간격(초) */
  pirateGrow: 900,
  pirateMaxLv: 5,
  /** 은하마다 최대 해적 기지 수 */
  piratePerGalaxy: 2,
  /** 해적 기지 1레벨 체력 */
  pirateHp: 260,
  /** 기지 레벨 합 1당 해적 습격 전력 증가 */
  pirateRaid: 0.08,
  pirateRaidMax: 0.8,
  /** 외계 문명이 영역을 넓히는 간격(초) */
  claimGap: [600, 900] as [number, number],
  claimRange: 340,
  claimMax: 4,
  /** 영역을 침범해 식민지를 세울 때 관계 */
  claimPenalty: -20,
  cometGap: [1500, 2400] as [number, number],
  cometLife: 720,
  novaGap: [2700, 4000] as [number, number],
  novaMax: 6,
  /** 블랙홀 근처 원정 시간 배수 */
  slingshot: 0.75,
  slingRange: 320,
};

export function pirateLoot(lv: number, g: number): ResMap {
  const k = lv * (1 + g * 0.5);
  return { alloy: Math.round(450 * k), circuits: Math.round(60 * k), exotic: Math.round(2 * k) };
}

// ───────── 함선 전투력·모듈 ─────────

export type Weapon = 'laser' | 'missile' | 'fighter';

export const WEAPON_NAMES: Record<Weapon, string> = { laser: '레이저', missile: '미사일', fighter: '전투기' };
/** 상성 — 이 무기가 강한 상대 무기 (×1.35, 반대는 ×0.8) */
export const WEAPON_BEATS: Record<Weapon, Weapon> = { laser: 'fighter', missile: 'laser', fighter: 'missile' };

export type ModId = 'laser' | 'missile' | 'hangar' | 'shield' | 'armor' | 'engine' | 'scanner';

export interface ModDef {
  id: ModId;
  name: string;
  desc: string;
  cost: ResMap;
  atk?: number;
  hp?: number;
  shield?: number;
  speed?: number;
  luck?: number;
  /** 무기 모듈이면 함선 무기를 바꿈 */
  weapon?: Weapon;
}

export const MODULES: Record<ModId, ModDef> = {
  laser: { id: 'laser', name: '레이저 포', desc: '공격력 +25%, 무기를 레이저로 (전투기에 강함)', cost: { alloy: 300, circuits: 60, crystal: 40 }, atk: 0.25, weapon: 'laser' },
  missile: { id: 'missile', name: '미사일 포드', desc: '공격력 +20%, 무기를 미사일로 (레이저에 강함)', cost: { alloy: 350, circuits: 50, energy: 600 }, atk: 0.2, weapon: 'missile' },
  hangar: { id: 'hangar', name: '전투기 격납고', desc: '공격력 +15%, 무기를 전투기로 (미사일에 강함)', cost: { alloy: 400, circuits: 80, bio: 400 }, atk: 0.15, weapon: 'fighter' },
  shield: { id: 'shield', name: '방패 발생기', desc: '받는 피해를 막는 방패 (+30%)', cost: { alloy: 250, circuits: 90, crystal: 60 }, shield: 0.3 },
  armor: { id: 'armor', name: '강화 장갑', desc: '내구도 +40%', cost: { alloy: 500, minerals: 1500 }, hp: 0.4 },
  engine: { id: 'engine', name: '워프 엔진', desc: '속도 +25%', cost: { alloy: 300, circuits: 40, exotic: 2 }, speed: 0.25 },
  scanner: { id: 'scanner', name: '탐사 스캐너', desc: '탐사 행운 +10%', cost: { circuits: 70, research: 1500 }, luck: 0.1 },
};

export const MOD_ORDER: ModId[] = ['laser', 'missile', 'hangar', 'shield', 'armor', 'engine', 'scanner'];

export const SHIP_MAX_LV = 5;
/** 레벨당 공격력·내구도 */
export const SHIP_LV_BONUS = 0.2;
/** 편대 수 */
export const GROUPS = 3;
