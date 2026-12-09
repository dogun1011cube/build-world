import type { ResMap, ResourceId } from './resources';
import type { SlimeId } from './slimes';
import type { BiomeId } from './planets';

// ───────── 은하 모험 — 외계 문명·우주 해적·거대 천체 ─────────

export type CosmoEffect =
  | { type: 'mult'; res: ResourceId | 'all'; value: number }
  | { type: 'shipSpeed'; value: number }
  | { type: 'slimeBonus'; value: number }
  /** 해적 습격 방어력 배수 */
  | { type: 'defense'; value: number };

export type CivId = 'mossa' | 'glim' | 'rusk';

export interface CivDef {
  id: CivId;
  name: string;
  /** 어떤 슬라임들인지 */
  people: string;
  desc: string;
  color: string;
  species: SlimeId;
  biome: BiomeId;
  /** 선물로 가장 좋아하는 자원 */
  likes: ResourceId;
  /** 우리에게 파는 자원 */
  sells: ResourceId[];
  /** 우리에게서 사 가는 자원 */
  buys: ResourceId[];
  /** 은하 중심에서의 거리 */
  radius: number;
  startRel: number;
  friend: { text: string; effects: CosmoEffect[] };
  ally: { text: string; effects: CosmoEffect[] };
  /** 만났을 때 인사 */
  hello: string;
}

export const CIVS: Record<CivId, CivDef> = {
  mossa: {
    id: 'mossa',
    name: '모사 숲부족',
    people: '이끼 슬라임',
    desc: '거대한 나무 위에 둥지를 튼 느긋한 이끼 슬라임들. 광물을 무척 좋아해요.',
    color: '#7bdc6a',
    species: 'botanical',
    biome: 'forest',
    likes: 'minerals',
    sells: ['bio', 'gel'],
    buys: ['minerals', 'alloy'],
    radius: 325,
    startRel: 15,
    friend: { text: '바이오 생산 +8%', effects: [{ type: 'mult', res: 'bio', value: 0.08 }] },
    ally: { text: '바이오·젤리 +15%, 슬라임 작업 +10%', effects: [{ type: 'mult', res: 'bio', value: 0.15 }, { type: 'mult', res: 'gel', value: 0.15 }, { type: 'slimeBonus', value: 0.1 }] },
    hello: '뽀글… 하늘에서 온 친구들이네? 반짝이는 돌을 가져왔어?',
  },
  glim: {
    id: 'glim',
    name: '글림 결정회',
    people: '결정 슬라임',
    desc: '수정 탑에서 별빛을 연구하는 학자 슬라임들. 에너지를 대가로 지식을 나눠요.',
    color: '#8be9ff',
    species: 'crystal',
    biome: 'crystal',
    likes: 'energy',
    sells: ['crystal', 'research'],
    buys: ['energy', 'bio'],
    radius: 525,
    startRel: 5,
    friend: { text: '연구 생산 +8%', effects: [{ type: 'mult', res: 'research', value: 0.08 }] },
    ally: { text: '연구·크리스탈 +15%', effects: [{ type: 'mult', res: 'research', value: 0.15 }, { type: 'mult', res: 'crystal', value: 0.15 }] },
    hello: '띵— 공명 확인. 낯선 파장이군요. 에너지를 나눠 준다면 우리의 별지도를 보여 드리죠.',
  },
  rusk: {
    id: 'rusk',
    name: '러스크 기계조합',
    people: '기계 슬라임',
    desc: '고철 행성을 개조해 사는 무뚝뚝한 기계 슬라임 상인들. 처음엔 경계하지만 의리가 있어요.',
    color: '#ffb347',
    species: 'mech',
    biome: 'mechanical',
    likes: 'crystal',
    sells: ['circuits', 'alloy'],
    buys: ['crystal', 'gel'],
    radius: 730,
    startRel: -10,
    friend: { text: '우주선 속도 +10%', effects: [{ type: 'shipSpeed', value: 0.1 }] },
    ally: { text: '우주선 속도 +20%, 회로 +12%, 해적 방어력 +25%', effects: [{ type: 'shipSpeed', value: 0.2 }, { type: 'mult', res: 'circuits', value: 0.12 }, { type: 'defense', value: 0.25 }] },
    hello: '삐빅. 거래 상대 확인. 빈손이면 돌아가. 크리스탈이라면… 얘기는 해 보지.',
  },
};

export const CIV_ORDER: CivId[] = ['mossa', 'glim', 'rusk'];

export const REL_LEVELS = [
  { min: -100, name: '적대', color: 'var(--red)' },
  { min: -30, name: '경계', color: 'var(--amber)' },
  { min: 0, name: '중립', color: 'var(--dim)' },
  { min: 30, name: '우호', color: 'var(--green)' },
  { min: 70, name: '신뢰', color: 'var(--cyan)' },
];

export function relLevel(rel: number) {
  let out = REL_LEVELS[0];
  for (const l of REL_LEVELS) if (rel >= l.min) out = l;
  return out;
}

export const TREATIES = [
  { level: 0, name: '조약 없음', need: -100, cost: {} as ResMap },
  { level: 1, name: '친선 조약', need: 30, cost: { research: 2500, alloy: 400 } as ResMap },
  { level: 2, name: '동맹 조약', need: 70, cost: { research: 8000, circuits: 250, exotic: 6 } as ResMap },
];

export const DIPLO = {
  /** 선물 쿨다운(초) */
  giftCd: 90,
  /** 교역 제안 갱신 주기(초) */
  dealGap: 300,
  /** 요청 간격(초) */
  reqGap: [420, 720] as [number, number],
  /** 요청 제한 시간(초) */
  reqTime: 300,
  /** 이 관계 아래로 떨어지면 교역 거부 */
  tradeMin: -30,
  /** 관계가 이만큼 아래로 떨어지면 조약 파기 */
  breakMargin: 25,
};

// ───────── 우주 해적 ─────────

export const PIRATE = {
  /** 우주 문명이 된 뒤 첫 습격까지(초) */
  firstDelay: 540,
  gap: [780, 1260] as [number, number],
  /** 습격 예고 시간(초) */
  warn: 150,
  basePower: 40,
  perStage: 0.6,
  perRaid: 0.12,
  maxRaidGrowth: 12,
  /** 패배 시 최대 약탈 비율 */
  lossMax: 0.12,
  /** 약탈 상한 — 해적 전력 1당 가치 */
  lossValue: 30,
  /** 방어 포탑 1레벨 방어력 */
  tower: 30,
  /** 포탑 레벨당 추가 */
  towerLevel: 0.6,
  /** 대기 중인 함대가 방어에 보태는 비율 */
  fleetShare: 0.5,
  /** 조약 단계별 원군 (단계 배수 적용 전) */
  allyHelp: [0, 12, 35],
};

export const PIRATE_NAMES = ['검은 젤리단', '녹슨 이빨 해적단', '별똥 약탈단', '보랏빛 갈고리단', '그림자 점액단'];

// ───────── 거대 천체 (보스) ─────────

export type BossId = 'frostKing' | 'citadel' | 'voidMaw';

export interface BossDef {
  id: BossId;
  name: string;
  title: string;
  desc: string;
  hp: number;
  /** 분당 회복 비율 */
  regen: number;
  radius: number;
  color: string;
  reward: ResMap;
  slime?: SlimeId;
  artifact?: boolean;
  trophy: { name: string; text: string; effects: CosmoEffect[] };
}

export const BOSSES: Record<BossId, BossDef> = {
  frostKing: {
    id: 'frostKing',
    name: '서리 왕 슬라임',
    title: '얼어붙은 혜성',
    desc: '혜성 속에 잠든 거대한 얼음 슬라임. 깨어나면 주변 항로를 얼려 버려요. 여러 번 공격해 얼음을 깨뜨리세요.',
    hp: 600,
    regen: 0.03,
    radius: 345,
    color: '#bfe8ff',
    reward: { crystal: 220, gel: 700, research: 3000 },
    slime: 'frost',
    trophy: { name: '서리 왕관', text: '젤리 생산 +15%, 슬라임 작업 +5%', effects: [{ type: 'mult', res: 'gel', value: 0.15 }, { type: 'slimeBonus', value: 0.05 }] },
  },
  citadel: {
    id: 'citadel',
    name: '해적 요새 블랙팽',
    title: '우주 해적의 본거지',
    desc: '소행성을 깎아 만든 해적들의 요새. 무너뜨리면 해적 습격이 크게 약해져요.',
    hp: 2400,
    regen: 0.02,
    radius: 640,
    color: '#ff5a6a',
    reward: { alloy: 2500, circuits: 300, exotic: 15 },
    artifact: true,
    trophy: { name: '해적 깃발', text: '해적 습격 전력 -50%, 습격 간격 +60%, 방어력 +25%', effects: [{ type: 'defense', value: 0.25 }] },
  },
  voidMaw: {
    id: 'voidMaw',
    name: '공허의 아귀',
    title: '별을 삼키는 구멍',
    desc: '은하 가장자리에서 별빛을 삼키는 차원의 균열. 전함 함대로 몇 번이고 두드려야 닫을 수 있어요.',
    hp: 9000,
    regen: 0.015,
    radius: 1010,
    color: '#b47aff',
    reward: { exotic: 60, research: 25000, crystal: 800 },
    slime: 'nebula',
    trophy: { name: '공허의 핵', text: '모든 생산 +10%', effects: [{ type: 'mult', res: 'all', value: 0.1 }] },
  },
};

export const BOSS_ORDER: BossId[] = ['frostKing', 'citadel', 'voidMaw'];

/** 함선별 공격력 — 보스 공략 */
export const ASSAULT_POWER: Record<string, number> = { scout: 6, explorer: 18, warship: 45, freighter: 0, colony: 0, destroyer: 70, cruiser: 140, carrier: 125 };
