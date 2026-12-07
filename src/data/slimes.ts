import type { ResMap } from './resources';

export type Affinity = 'gather' | 'mining' | 'energy' | 'bio' | 'research' | 'industry' | 'space' | 'habitat' | 'explore';

export const AFFINITY_NAMES: Record<Affinity, string> = {
  gather: '채집',
  mining: '채굴',
  energy: '에너지',
  bio: '생태',
  research: '연구',
  industry: '산업',
  space: '궤도/수송',
  habitat: '주거',
  explore: '탐사',
};

export type Rarity = 0 | 1 | 2 | 3 | 4;
export const RARITY_NAMES = ['일반', '고급', '희귀', '영웅', '전설'];
export const RARITY_COLORS = ['#c9d4dd', '#7ee08a', '#5ec8ff', '#c78bff', '#ffc24d'];
export const RARITY_POWER = [1, 1.2, 1.5, 2, 3];

/** 슬라임 몸체 형태 — 아트 생성기가 이 값으로 완전히 다른 실루엣을 그립니다. */
export type SlimeShape =
  | 'blob'
  | 'rock'
  | 'spark'
  | 'leaf'
  | 'crystal'
  | 'gravity'
  | 'cosmic'
  | 'dimension'
  | 'mech'
  | 'aqua'
  | 'magma'
  | 'frost'
  | 'prism'
  | 'terra'
  | 'nebula'
  | 'golden'
  | 'galaxy';

export type SlimeId =
  | 'jelly'
  | 'mineral'
  | 'energy'
  | 'botanical'
  | 'crystal'
  | 'gravity'
  | 'cosmic'
  | 'dimension'
  | 'mech'
  | 'aqua'
  | 'magma'
  | 'frost'
  | 'prism'
  | 'terra'
  | 'nebula'
  | 'golden'
  | 'galaxy';

export interface SlimeSpeciesDef {
  id: SlimeId;
  name: string;
  desc: string;
  personality: string;
  rarity: Rarity;
  shape: SlimeShape;
  /** 몸 색 [밝음, 기본, 어두움, 외곽선] */
  colors: [string, string, string, string];
  accent: string;
  affinity: Affinity;
  secondary?: Affinity;
  /** 대기 중(미배치)일 때 초당 생산량 */
  passive: ResMap;
  /** 움직임 스타일 */
  move: 'hop' | 'float' | 'slide' | 'blink' | 'roll';
  /** 진화에 필요한 특수 자원 */
  evolveItem: ResMap;
  /** 진화 단계 이름 */
  evoNames: [string, string, string];
  /** 융합 전용이면 true */
  fusionOnly?: boolean;
  hint?: string;
}

export const SLIMES: Record<SlimeId, SlimeSpeciesDef> = {
  jelly: {
    id: 'jelly', name: '젤리 슬라임', rarity: 0, shape: 'blob',
    desc: '모든 이야기의 시작. 어디서든 조금씩 일을 돕고 젤리를 만들어냅니다.',
    personality: '호기심 많고 낙천적',
    colors: ['#a8f4ff', '#55d4f0', '#2a8fb8', '#123a5a'], accent: '#ffe066',
    affinity: 'gather', secondary: 'habitat', passive: { gel: 0.12 }, move: 'hop',
    evolveItem: { bio: 40 }, evoNames: ['젤리 슬라임', '말랑 젤리', '왕관 젤리'],
  },
  mineral: {
    id: 'mineral', name: '광물 슬라임', rarity: 0, shape: 'rock',
    desc: '몸에 광석 조각이 박혀 있는 단단한 슬라임. 광산에서 최고의 효율을 냅니다.',
    personality: '묵묵하고 성실함',
    colors: ['#e9b38a', '#c27a4e', '#7e4a34', '#3a2026'], accent: '#ffd27a',
    affinity: 'mining', passive: { minerals: 0.25, gel: 0.04 }, move: 'roll',
    evolveItem: { minerals: 120 }, evoNames: ['광물 슬라임', '광맥 슬라임', '보석심장 슬라임'],
  },
  energy: {
    id: 'energy', name: '에너지 슬라임', rarity: 0, shape: 'spark',
    desc: '번개 모양 더듬이에서 불꽃이 튀는 활발한 슬라임. 발전소를 활성화합니다.',
    personality: '에너지가 넘치고 산만함',
    colors: ['#fff4a8', '#ffd23f', '#d48a1c', '#5a3410'], accent: '#ffffff',
    affinity: 'energy', passive: { energy: 0.25, gel: 0.04 }, move: 'hop',
    evolveItem: { energy: 120 }, evoNames: ['에너지 슬라임', '방전 슬라임', '플라즈마 슬라임'],
  },
  botanical: {
    id: 'botanical', name: '식물 슬라임', rarity: 0, shape: 'leaf',
    desc: '머리에 꽃을 피운 슬라임. 온실과 생태 건물에서 식물을 키웁니다.',
    personality: '느긋하고 다정함',
    colors: ['#b8f59a', '#62c95a', '#2f7d3f', '#163a26'], accent: '#ff7eb6',
    affinity: 'bio', secondary: 'habitat', passive: { bio: 0.25, gel: 0.04 }, move: 'slide',
    evolveItem: { bio: 120 }, evoNames: ['식물 슬라임', '만개 슬라임', '세계수 슬라임'],
  },
  crystal: {
    id: 'crystal', name: '크리스탈 슬라임', rarity: 2, shape: 'crystal',
    desc: '투명한 결정 몸체 안에 빛이 굴절됩니다. 연구소에서 희귀 연구 재료를 만듭니다.',
    personality: '조용하고 사색적',
    colors: ['#d8fffb', '#7ae8e0', '#3b9fb4', '#1d3d5c'], accent: '#d0a8ff',
    affinity: 'research', passive: { crystal: 0.03, research: 0.1, gel: 0.03 }, move: 'blink',
    evolveItem: { crystal: 25 }, evoNames: ['크리스탈 슬라임', '프리즘핵 슬라임', '성정 슬라임'],
  },
  gravity: {
    id: 'gravity', name: '중력 슬라임', rarity: 2, shape: 'gravity',
    desc: '작은 고리를 두르고 공중에 떠다닙니다. 궤도 건설과 수송을 돕습니다.',
    personality: '침착하고 유유자적',
    colors: ['#e2c8ff', '#a77bf0', '#6340b0', '#2a1650'], accent: '#7ff0ff',
    affinity: 'space', secondary: 'industry', passive: { energy: 0.1, gel: 0.05 }, move: 'float',
    evolveItem: { alloy: 40 }, evoNames: ['중력 슬라임', '궤도 슬라임', '특이점 슬라임'],
  },
  cosmic: {
    id: 'cosmic', name: '우주 슬라임', rarity: 3, shape: 'cosmic',
    desc: '몸속에 작은 별들이 반짝이는 신비한 슬라임. 탐사와 우주 기반시설을 돕습니다.',
    personality: '꿈꾸는 듯 몽롱함',
    colors: ['#5a70d0', '#2c3a80', '#18204e', '#8a9cf0'], accent: '#ffe9a8',
    affinity: 'explore', secondary: 'space', passive: { research: 0.15, gel: 0.05 }, move: 'float',
    evolveItem: { circuits: 20 }, evoNames: ['우주 슬라임', '성운 슬라임', '은하심장 슬라임'],
  },
  dimension: {
    id: 'dimension', name: '차원 슬라임', rarity: 3, shape: 'dimension',
    desc: '가끔 깜빡이며 사라졌다 나타납니다. 희귀한 장소와 이상 현상을 찾아냅니다.',
    personality: '장난스럽고 예측 불가',
    colors: ['#ffb8f2', '#e05ad0', '#7a2a9a', '#2c0c40'], accent: '#5af0ff',
    affinity: 'explore', secondary: 'research', passive: { exotic: 0.002, gel: 0.05 }, move: 'blink',
    evolveItem: { exotic: 5 }, evoNames: ['차원 슬라임', '균열 슬라임', '무한 슬라임'],
  },
  mech: {
    id: 'mech', name: '기계 슬라임', rarity: 1, shape: 'mech',
    desc: '금속 껍질과 바이저를 가진 슬라임. 공장과 산업 시설의 달인입니다.',
    personality: '정확하고 규칙적',
    colors: ['#dfe6ee', '#9aa8b8', '#5a6676', '#232a36'], accent: '#57e88f',
    affinity: 'industry', passive: { alloy: 0.03, gel: 0.04 }, move: 'slide',
    evolveItem: { circuits: 15 }, evoNames: ['기계 슬라임', '자동화 슬라임', '코어 슬라임'],
  },
  aqua: {
    id: 'aqua', name: '물방울 슬라임', rarity: 1, shape: 'aqua',
    desc: '지느러미가 달린 투명한 슬라임. 생태 시설과 조력 발전을 돕습니다.',
    personality: '유연하고 사교적',
    colors: ['#c4f0ff', '#5cb8f2', '#2a6ab8', '#102a5a'], accent: '#ffffff',
    affinity: 'bio', secondary: 'energy', passive: { bio: 0.15, energy: 0.1, gel: 0.04 }, move: 'slide',
    evolveItem: { bio: 200 }, evoNames: ['물방울 슬라임', '파도 슬라임', '심해 슬라임'],
  },
  magma: {
    id: 'magma', name: '용암 슬라임', rarity: 1, shape: 'magma',
    desc: '녹은 바위처럼 이글거리는 슬라임. 채굴과 에너지 생산 모두에 능합니다.',
    personality: '열정적이고 성급함',
    colors: ['#ffd08a', '#ff7a2f', '#b83a1c', '#4a1010'], accent: '#ffef6a',
    affinity: 'mining', secondary: 'energy', passive: { minerals: 0.15, energy: 0.15, gel: 0.04 }, move: 'roll',
    evolveItem: { minerals: 300 }, evoNames: ['용암 슬라임', '화산 슬라임', '태양핵 슬라임'],
  },
  frost: {
    id: 'frost', name: '서리 슬라임', rarity: 1, shape: 'frost',
    desc: '눈송이 결정을 머리에 단 차가운 슬라임. 연구와 크리스탈 보존에 뛰어납니다.',
    personality: '새침하고 꼼꼼함',
    colors: ['#ffffff', '#cfe8ff', '#7aa6d8', '#2a3e6a'], accent: '#9af2ff',
    affinity: 'research', passive: { research: 0.12, crystal: 0.01, gel: 0.04 }, move: 'slide',
    evolveItem: { crystal: 15 }, evoNames: ['서리 슬라임', '빙결 슬라임', '오로라 슬라임'],
  },
  prism: {
    id: 'prism', name: '프리즘 슬라임', rarity: 3, shape: 'prism', fusionOnly: true,
    desc: '빛을 일곱 빛깔로 나누는 슬라임. 연구와 에너지 모두를 증폭합니다.',
    personality: '화려하고 자신만만',
    colors: ['#fff6ff', '#ffc8f0', '#9a8cff', '#3a2a6a'], accent: '#7ff0ff',
    affinity: 'research', secondary: 'energy', passive: { research: 0.2, energy: 0.2, gel: 0.06 }, move: 'blink',
    evolveItem: { crystal: 40 }, evoNames: ['프리즘 슬라임', '무지개 슬라임', '광휘 슬라임'],
    hint: '빛나는 결정과 번개의 만남',
  },
  terra: {
    id: 'terra', name: '테라 슬라임', rarity: 2, shape: 'terra', fusionOnly: true,
    desc: '등에 작은 숲과 바위를 업은 슬라임. 주거 환경을 풍요롭게 만듭니다.',
    personality: '포근하고 든든함',
    colors: ['#d8e8a0', '#8ab060', '#56703a', '#25301c'], accent: '#c27a4e',
    affinity: 'habitat', secondary: 'bio', passive: { bio: 0.2, minerals: 0.2, gel: 0.08 }, move: 'roll',
    evolveItem: { bio: 300 }, evoNames: ['테라 슬라임', '대지 슬라임', '가이아 슬라임'],
    hint: '단단한 바위와 생명의 만남',
  },
  nebula: {
    id: 'nebula', name: '네뷸라 슬라임', rarity: 4, shape: 'nebula', fusionOnly: true,
    desc: '성운의 가스로 이루어진 전설의 슬라임. 궤도 건설을 압도적으로 가속합니다.',
    personality: '장엄하고 너그러움',
    colors: ['#ffd8f8', '#c87af0', '#5a3ab8', '#1a1050'], accent: '#7ff0ff',
    affinity: 'space', secondary: 'explore', passive: { exotic: 0.004, research: 0.2, gel: 0.08 }, move: 'float',
    evolveItem: { exotic: 15 }, evoNames: ['네뷸라 슬라임', '항성로 슬라임', '창세 슬라임'],
    hint: '별을 품은 자와 중력을 다루는 자의 만남',
  },
  golden: {
    id: 'golden', name: '황금 슬라임', rarity: 3, shape: 'golden', fusionOnly: true,
    desc: '반짝이는 황금빛 슬라임. 존재만으로 젤리 생산이 크게 늘어납니다.',
    personality: '우아하고 느긋함',
    colors: ['#fff3b0', '#ffcc3a', '#c8861a', '#5a3008'], accent: '#ffffff',
    affinity: 'habitat', secondary: 'gather', passive: { gel: 0.6 }, move: 'hop',
    evolveItem: { gel: 400 }, evoNames: ['황금 슬라임', '보물 슬라임', '태양왕 슬라임'],
    hint: '두 젤리 슬라임이 충분히 성장했을 때',
  },
  galaxy: {
    id: 'galaxy', name: '갤럭시 슬라임', rarity: 4, shape: 'galaxy', fusionOnly: true,
    desc: '몸 안에서 은하가 소용돌이칩니다. 은하 전체의 문명을 연결하는 전설.',
    personality: '모든 것을 꿰뚫어 보는 듯함',
    colors: ['#8ab8ff', '#3a4ab8', '#1e1e66', '#a8c0ff'], accent: '#ff74dc',
    affinity: 'explore', secondary: 'research', passive: { exotic: 0.006, crystal: 0.05, gel: 0.1 }, move: 'float',
    evolveItem: { exotic: 25 }, evoNames: ['갤럭시 슬라임', '퀘이사 슬라임', '우주의 꿈'],
    hint: '차원을 넘나드는 자와 별을 품은 자의 만남',
  },
};

export const SLIME_ORDER: SlimeId[] = [
  'jelly', 'mineral', 'energy', 'botanical', 'aqua', 'magma', 'frost', 'mech',
  'crystal', 'gravity', 'terra', 'cosmic', 'dimension', 'prism', 'golden', 'nebula', 'galaxy',
];

/** 융합 레시피 (순서 무관) */
export const FUSIONS: { a: SlimeId; b: SlimeId; result: SlimeId; minLevel: number }[] = [
  { a: 'crystal', b: 'energy', result: 'prism', minLevel: 5 },
  { a: 'mineral', b: 'botanical', result: 'terra', minLevel: 5 },
  { a: 'cosmic', b: 'gravity', result: 'nebula', minLevel: 5 },
  { a: 'jelly', b: 'jelly', result: 'golden', minLevel: 5 },
  { a: 'dimension', b: 'cosmic', result: 'galaxy', minLevel: 5 },
];

export const SLIME_NAMES = [
  '말랑이', '몽글이', '퐁퐁', '젤리빈', '도토리', '콩떡', '방울', '구름', '모찌', '푸딩',
  '보리', '나비', '별사탕', '두부', '꼬마', '토실이', '쿠키', '찹쌀', '감자', '호빵',
  '솜솜', '반짝이', '뽀송', '말차', '단추', '옥수수', '초코', '라떼', '망고', '체리',
  '하늘', '바다', '노을', '새벽', '이슬', '봄비', '달빛', '은하', '혜성', '오로라',
];

export const EVO_MULT = [1, 1.7, 2.8];
export const LEVEL_CAP = [5, 10, 15];

export function xpForLevel(level: number): number {
  return Math.round(18 * Math.pow(level, 1.55));
}
