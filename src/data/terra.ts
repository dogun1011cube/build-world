import type { ResMap } from './resources';
import type { BiomeId, DecoKind } from './planets';

/** 행성 꾸미기 — 지형 도구, 장식물, 아름다움 */

export type TerraTool = 'road' | 'tree' | 'flower' | 'pond' | 'fill' | 'clear';

export interface ToolDef {
  id: TerraTool;
  name: string;
  desc: string;
  icon: string;
  stage: number;
  /** 문명 단계별 비용 */
  cost: (stage: number) => ResMap;
}

const s = (stage: number) => 1 + (stage - 1) * 0.6;

export const TOOLS: Record<TerraTool, ToolDef> = {
  tree: { id: 'tree', name: '나무 심기', desc: '빈 땅에 이 행성에 맞는 나무를 심어요. 아름다움 +1, 자연 인접 보너스에도 쳐요.', icon: 'bio', stage: 1, cost: (st) => ({ bio: Math.round(12 * s(st)) }) },
  flower: { id: 'flower', name: '꽃 심기', desc: '빈 땅에 꽃밭을 만들어요. 아름다움 +1.', icon: 'heart', stage: 1, cost: (st) => ({ bio: Math.round(6 * s(st)) }) },
  road: { id: 'road', name: '길 깔기', desc: '돌길을 깔아요. 길로 이어진 건물은 생산이 올라요 (길 하나에 닿으면 +5%, 같은 길에 이어진 건물 1채마다 +2%, 최대 +15%). 끌어서 이어 그릴 수 있어요.', icon: 'route', stage: 2, cost: (st) => ({ minerals: Math.round(6 * s(st)) }) },
  pond: { id: 'pond', name: '연못 파기', desc: '빈 땅을 연못으로 바꿔요. 아름다움 +1.5, 자연 인접 보너스에도 쳐요. 연못 위에는 건물을 지을 수 없어요.', icon: 'gel', stage: 2, cost: (st) => ({ minerals: Math.round(20 * s(st)), energy: Math.round(10 * s(st)) }) },
  fill: { id: 'fill', name: '땅 메우기', desc: '물을 메워 땅으로 만들어요. 원래 있던 호수도 메울 수 있어요.', icon: 'minerals', stage: 3, cost: (st) => ({ minerals: Math.round(60 * s(st)) }) },
  clear: { id: 'clear', name: '치우기', desc: '나무·바위·꽃·길·장식물을 치워요. 장식물은 비용의 절반을 돌려받아요. 판 연못은 땅으로 돌아가요.', icon: 'build', stage: 1, cost: () => ({}) },
};

export const TOOL_ORDER: TerraTool[] = ['tree', 'flower', 'road', 'pond', 'fill', 'clear'];

export type OrnId = 'flowerbed' | 'lamp' | 'bench' | 'hedge' | 'arch' | 'fountain' | 'statue' | 'crystalTree' | 'holoTree';

export interface OrnDef {
  id: OrnId;
  name: string;
  desc: string;
  cost: ResMap;
  beauty: number;
  stage: number;
  /** 밤에 불이 켜짐 */
  light?: boolean;
}

export const ORNAMENTS: Record<OrnId, OrnDef> = {
  flowerbed: { id: 'flowerbed', name: '화단', desc: '알록달록한 꽃을 가꾼 작은 화단.', cost: { bio: 30, minerals: 10 }, beauty: 3, stage: 1 },
  bench: { id: 'bench', name: '벤치', desc: '쉬는 슬라임이 좋아하는 나무 벤치.', cost: { minerals: 30, bio: 20 }, beauty: 2, stage: 2 },
  lamp: { id: 'lamp', name: '가로등', desc: '밤이 되면 따뜻한 불이 켜져요.', cost: { minerals: 40, energy: 20 }, beauty: 2, stage: 2, light: true },
  hedge: { id: 'hedge', name: '산울타리', desc: '동글동글 다듬은 울타리 나무.', cost: { bio: 50, minerals: 10 }, beauty: 3, stage: 2 },
  arch: { id: 'arch', name: '꽃 아치', desc: '덩굴꽃이 감긴 아치. 지나가면 기분이 좋아져요.', cost: { bio: 120, gel: 30, minerals: 40 }, beauty: 6, stage: 3 },
  fountain: { id: 'fountain', name: '분수', desc: '물줄기가 반짝이는 돌 분수.', cost: { minerals: 180, gel: 50, energy: 40 }, beauty: 8, stage: 3 },
  statue: { id: 'statue', name: '슬라임 동상', desc: '첫 슬라임을 기리는 황금 동상.', cost: { minerals: 300, alloy: 30 }, beauty: 12, stage: 4, light: true },
  crystalTree: { id: 'crystalTree', name: '수정 나무', desc: '크리스탈로 자란 빛나는 나무.', cost: { crystal: 40, energy: 120, bio: 80 }, beauty: 10, stage: 4, light: true },
  holoTree: { id: 'holoTree', name: '홀로그램 정원', desc: '빛으로 그린 꽃이 계절마다 바뀌어요.', cost: { circuits: 12, energy: 400, alloy: 40 }, beauty: 16, stage: 6, light: true },
};

export const ORN_ORDER: OrnId[] = ['flowerbed', 'bench', 'lamp', 'hedge', 'arch', 'fountain', 'statue', 'crystalTree', 'holoTree'];

/** 같은 장식을 여러 개 놓을수록 조금씩 비싸짐 */
export const ORN_COST_SCALE = 1.1;

/** 나무 심기에서 심을 나무 — 행성마다 다름 */
export const PLANT_TREE: Record<BiomeId, DecoKind[]> = {
  verdant: ['tree', 'tree', 'bush'],
  forest: ['tree', 'pine', 'pine'],
  desert: ['cactus', 'palm'],
  ocean: ['palm', 'coral'],
  volcanic: ['deadTree', 'bush'],
  ice: ['pine', 'iceSpike'],
  crystal: ['crystalCluster', 'tree'],
  mechanical: ['bush', 'tree'],
};

/** 심을 수 있는 자연물 */
export const PLANTABLE: DecoKind[] = [...new Set([...Object.values(PLANT_TREE).flat(), 'flowers' as DecoKind])];

export const NATURE_DECOS: DecoKind[] = ['tree', 'pine', 'palm', 'mushroom', 'bush', 'coral', 'cactus', 'flowers'];

/** 아름다움 단계 — 슬라임 행복(기분)에 영향 */
export interface BeautyTier {
  min: number;
  name: string;
  color: string;
  /** 기분 최저선 + */
  floor: number;
  /** 일할 때 기분이 떨어지는 속도 × */
  decay: number;
  /** 쉴 때 기분이 오르는 속도 × */
  recover: number;
  /** 야생 슬라임이 찾아오는 간격 × */
  wild: number;
}

export const BEAUTY_TIERS: BeautyTier[] = [
  { min: 0, name: '삭막함', color: '#8fa3bf', floor: 0, decay: 1, recover: 1, wild: 1 },
  { min: 15, name: '소박함', color: '#9cff8a', floor: 4, decay: 0.9, recover: 1.1, wild: 0.92 },
  { min: 35, name: '아늑함', color: '#7ff0ff', floor: 8, decay: 0.8, recover: 1.25, wild: 0.85 },
  { min: 65, name: '아름다움', color: '#ffd56a', floor: 12, decay: 0.68, recover: 1.4, wild: 0.75 },
  { min: 110, name: '낙원', color: '#ff9ad8', floor: 18, decay: 0.55, recover: 1.6, wild: 0.62 },
];

export function beautyTier(score: number): number {
  let t = 0;
  for (let i = 0; i < BEAUTY_TIERS.length; i++) if (score >= BEAUTY_TIERS[i].min) t = i;
  return t;
}

/** 아름다움 계산 — 점수 기여 */
export const BEAUTY = {
  /** 원래 있던 자연물 */
  wildNature: 0.5,
  /** 심은 나무·꽃 */
  planted: 1,
  /** 물 한 칸 (원래 호수 포함) */
  water: 1,
  /** 판 연못 추가분 */
  pond: 0.5,
  /** 산업 건물 한 채 */
  industry: -2,
  /** 자연물·물 점수의 상한 (섬 땅 칸 수 대비) */
  natureCap: 0.35,
};

/** 길 보너스 */
export const ROAD_BASE = 0.05;
export const ROAD_PER = 0.02;
export const ROAD_MAX = 0.15;
