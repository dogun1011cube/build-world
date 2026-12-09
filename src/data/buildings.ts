import type { ResMap, ResourceId } from './resources';
import type { Affinity } from './slimes';

export type BuildingCategory = 'gather' | 'energy' | 'production' | 'research' | 'habitat' | 'storage' | 'industry' | 'transport' | 'space' | 'special';

export const CATEGORY_NAMES: Record<BuildingCategory, string> = {
  gather: '채집',
  energy: '에너지',
  production: '생산',
  research: '연구',
  habitat: '주거',
  storage: '저장',
  industry: '산업',
  transport: '물류',
  space: '우주',
  special: '특수',
};

export const CATEGORY_ORDER: BuildingCategory[] = ['gather', 'production', 'energy', 'research', 'industry', 'habitat', 'storage', 'transport', 'space', 'special'];

/** 인접 대상: 지형 자원 / 건물 id / 건물 카테고리 */
export type AdjTarget = 'deposit:ore' | 'deposit:crystal' | 'deposit:vent' | 'nature' | 'open' | `building:${string}` | `cat:${BuildingCategory}`;

export interface AdjacencyRule {
  target: AdjTarget;
  bonus: number;
  max?: number;
  label: string;
}

export type BuildingId =
  | 'forager' | 'miningPit' | 'nest'
  | 'windTurbine' | 'researchHut' | 'storehouse' | 'greenhouse' | 'nursery'
  | 'miningFacility' | 'geothermal' | 'factory' | 'warehouse' | 'transitHub' | 'condo'
  | 'researchComplex' | 'biodome' | 'refinery' | 'circuitFab' | 'fusionReactor' | 'arcology'
  | 'spaceport' | 'commsArray' | 'observatory' | 'orbitalElevator' | 'tradeTerminal' | 'defenseTower'
  | 'exoticCollector' | 'quantumLab' | 'colonyHQ'
  | 'ancientAmplifier' | 'slimeShrine' | 'starForge';

export interface BuildingDef {
  id: BuildingId;
  name: string;
  desc: string;
  category: BuildingCategory;
  stage: number;
  tech?: string;
  /** 탐사로 얻은 설계도가 필요 */
  blueprint?: boolean;
  size: 1 | 2;
  cost: ResMap;
  costScale: number;
  produces?: ResMap;
  consumes?: ResMap;
  storage?: ResMap;
  slimeCapacity?: number;
  slots: number;
  affinity: Affinity;
  adjacency?: AdjacencyRule[];
  /** 주변 건물에 주는 생산 보너스 */
  aura?: { radius: number; bonus: number };
  /** 행성 전체 생산 보너스 */
  planetBonus?: number;
  maxLevel: number;
  upgradeScale: number;
  levelProd: number;
  /** 행성당 최대 개수 */
  limit?: number;
  /** 기능 플래그 */
  feature?: 'nursery' | 'spaceport' | 'comms' | 'observatory' | 'elevator' | 'terminal' | 'hq' | 'defense';
  /** 건설 시간(초) */
  buildTime: number;
  notBuildable?: boolean;
}

const B = (d: BuildingDef) => d;

export const BUILDINGS: Record<BuildingId, BuildingDef> = {
  // ───── Stage 1 — 원시 생태계 ─────
  forager: B({
    id: 'forager', name: '채집 오두막', category: 'gather', stage: 1, size: 1,
    desc: '슬라임들이 열매와 돌멩이를 모아오는 작은 오두막.',
    cost: { bio: 12, minerals: 8 }, costScale: 1.28,
    produces: { bio: 0.32, minerals: 0.1 }, slots: 1, affinity: 'gather',
    adjacency: [{ target: 'nature', bonus: 0.12, max: 4, label: '나무·물 인접' }],
    maxLevel: 5, upgradeScale: 1.9, levelProd: 1.6, buildTime: 3,
  }),
  miningPit: B({
    id: 'miningPit', name: '채굴장', category: 'production', stage: 1, size: 1,
    desc: '광맥 근처를 파내 광물을 캐는 노천 채굴장.',
    cost: { minerals: 14, bio: 8 }, costScale: 1.28,
    produces: { minerals: 0.36 }, slots: 1, affinity: 'mining',
    adjacency: [{ target: 'deposit:ore', bonus: 0.3, max: 4, label: '광맥 인접' }],
    maxLevel: 5, upgradeScale: 1.9, levelProd: 1.6, buildTime: 3,
  }),
  nest: B({
    id: 'nest', name: '슬라임 둥지', category: 'habitat', stage: 1, size: 1,
    desc: '폭신한 이끼로 만든 둥지. 슬라임이 더 많이 머물 수 있습니다.',
    cost: { bio: 22, minerals: 12, gel: 4 }, costScale: 1.45,
    produces: { gel: 0.04 }, slimeCapacity: 2, slots: 0, affinity: 'habitat',
    maxLevel: 3, upgradeScale: 2.2, levelProd: 1.5, buildTime: 3,
  }),

  // ───── Stage 2 — 정착지 ─────
  windTurbine: B({
    id: 'windTurbine', name: '풍력 발전기', category: 'energy', stage: 2, size: 1,
    desc: '탁 트인 언덕에서 바람을 모아 에너지를 만듭니다.',
    cost: { minerals: 36, bio: 10 }, costScale: 1.25,
    produces: { energy: 0.6 }, slots: 1, affinity: 'energy',
    adjacency: [{ target: 'open', bonus: 0.06, max: 8, label: '빈 땅 인접' }],
    maxLevel: 5, upgradeScale: 1.85, levelProd: 1.6, buildTime: 4,
  }),
  researchHut: B({
    id: 'researchHut', name: '연구 오두막', category: 'research', stage: 2, size: 1,
    desc: '호기심 많은 슬라임들이 세상을 관찰하고 기록합니다.',
    cost: { minerals: 45, bio: 25 }, costScale: 1.3,
    produces: { research: 0.3 }, slots: 1, affinity: 'research',
    adjacency: [
      { target: 'cat:research', bonus: 0.1, max: 4, label: '연구 시설 인접' },
      { target: 'deposit:crystal', bonus: 0.25, max: 2, label: '크리스탈 광상 인접' },
    ],
    maxLevel: 5, upgradeScale: 1.9, levelProd: 1.6, buildTime: 5,
  }),
  storehouse: B({
    id: 'storehouse', name: '저장고', category: 'storage', stage: 2, size: 1,
    desc: '자원을 더 많이 보관할 수 있는 튼튼한 저장고.',
    cost: { minerals: 55, bio: 20 }, costScale: 1.35,
    storage: { minerals: 250, energy: 250, bio: 250, gel: 100, research: 150 }, slots: 0, affinity: 'habitat',
    maxLevel: 5, upgradeScale: 1.8, levelProd: 1.7, buildTime: 4,
  }),
  greenhouse: B({
    id: 'greenhouse', name: '온실', category: 'production', stage: 2, size: 1, tech: 'agriculture',
    desc: '유리 지붕 아래에서 외계 식물을 재배합니다.',
    cost: { minerals: 55, energy: 20 }, costScale: 1.28,
    produces: { bio: 1.1 }, consumes: { energy: 0.15 }, slots: 1, affinity: 'bio',
    adjacency: [{ target: 'nature', bonus: 0.1, max: 4, label: '나무·물 인접' }],
    maxLevel: 5, upgradeScale: 1.9, levelProd: 1.6, buildTime: 5,
  }),
  nursery: B({
    id: 'nursery', name: '슬라임 부화장', category: 'habitat', stage: 2, size: 1, limit: 1, feature: 'nursery',
    desc: '젤리와 바이오를 사용해 새로운 슬라임을 부화시킵니다.',
    cost: { minerals: 70, bio: 50, gel: 15 }, costScale: 1,
    produces: { gel: 0.08 }, slimeCapacity: 1, slots: 1, affinity: 'habitat',
    maxLevel: 5, upgradeScale: 2.2, levelProd: 1.4, buildTime: 6,
  }),

  // ───── Stage 3 — 산업 문명 ─────
  miningFacility: B({
    id: 'miningFacility', name: '채굴 시설', category: 'production', stage: 3, size: 2, tech: 'deepMining',
    desc: '거대한 드릴과 컨베이어로 지하 깊은 곳의 광맥을 캐냅니다.',
    cost: { minerals: 220, energy: 100 }, costScale: 1.3,
    produces: { minerals: 3 }, consumes: { energy: 0.6 }, slots: 2, affinity: 'mining',
    adjacency: [{ target: 'deposit:ore', bonus: 0.2, max: 5, label: '광맥 인접' }],
    maxLevel: 5, upgradeScale: 1.9, levelProd: 1.6, buildTime: 10,
  }),
  geothermal: B({
    id: 'geothermal', name: '지열 발전소', category: 'energy', stage: 3, size: 1, tech: 'geothermal',
    desc: '행성의 열을 끌어올려 대량의 에너지를 생산합니다.',
    cost: { minerals: 240, bio: 60 }, costScale: 1.3,
    produces: { energy: 3 }, consumes: { minerals: 0.25 }, slots: 1, affinity: 'energy',
    adjacency: [{ target: 'deposit:vent', bonus: 0.35, max: 3, label: '열 분출구 인접' }],
    maxLevel: 5, upgradeScale: 1.9, levelProd: 1.6, buildTime: 8,
  }),
  factory: B({
    id: 'factory', name: '제련 공장', category: 'industry', stage: 3, size: 1, tech: 'metallurgy',
    desc: '광물과 에너지를 녹여 합금을 만드는 자동화 공장.',
    cost: { minerals: 280, energy: 140 }, costScale: 1.32,
    produces: { alloy: 0.4 }, consumes: { minerals: 1.4, energy: 0.9 }, slots: 2, affinity: 'industry',
    adjacency: [
      { target: 'cat:storage', bonus: 0.15, max: 2, label: '저장 시설 인접' },
      { target: 'cat:production', bonus: 0.08, max: 3, label: '생산 시설 인접' },
    ],
    maxLevel: 5, upgradeScale: 1.95, levelProd: 1.6, buildTime: 10,
  }),
  warehouse: B({
    id: 'warehouse', name: '대형 창고', category: 'storage', stage: 3, size: 1,
    desc: '산업 자원까지 보관하는 대형 창고.',
    cost: { minerals: 300, alloy: 25 }, costScale: 1.35,
    storage: { minerals: 1200, energy: 1200, bio: 1200, gel: 400, research: 600, alloy: 300, crystal: 60, circuits: 60 }, slots: 0, affinity: 'industry',
    maxLevel: 5, upgradeScale: 1.8, levelProd: 1.7, buildTime: 8,
  }),
  transitHub: B({
    id: 'transitHub', name: '물류 허브', category: 'transport', stage: 3, size: 1, tech: 'logistics',
    desc: '자기부상 화물망의 중심. 주변 2칸 안 건물의 생산량을 높입니다.',
    cost: { minerals: 260, alloy: 40, energy: 100 }, costScale: 1.4,
    aura: { radius: 2, bonus: 0.15 }, slots: 1, affinity: 'space',
    maxLevel: 3, upgradeScale: 2.2, levelProd: 1.5, buildTime: 8,
  }),
  condo: B({
    id: 'condo', name: '슬라임 공동주택', category: 'habitat', stage: 3, size: 1,
    desc: '여러 층으로 쌓아 올린 슬라임 아파트.',
    cost: { minerals: 260, alloy: 20, bio: 120 }, costScale: 1.4,
    produces: { gel: 0.15 }, slimeCapacity: 5, slots: 0, affinity: 'habitat',
    maxLevel: 3, upgradeScale: 2.2, levelProd: 1.5, buildTime: 8,
  }),

  // ───── Stage 4 — 행성 도시 ─────
  researchComplex: B({
    id: 'researchComplex', name: '연구 단지', category: 'research', stage: 4, size: 1, tech: 'advancedResearch',
    desc: '유리 돔 아래 첨단 실험실. 희귀한 크리스탈도 소량 합성합니다.',
    cost: { minerals: 450, alloy: 140 }, costScale: 1.32,
    produces: { research: 2.4, crystal: 0.025 }, consumes: { energy: 1.4 }, storage: { research: 1500, crystal: 40 }, slots: 2, affinity: 'research',
    adjacency: [
      { target: 'cat:research', bonus: 0.1, max: 4, label: '연구 시설 인접' },
      { target: 'deposit:crystal', bonus: 0.25, max: 2, label: '크리스탈 광상 인접' },
    ],
    maxLevel: 5, upgradeScale: 1.95, levelProd: 1.6, buildTime: 12,
  }),
  biodome: B({
    id: 'biodome', name: '바이오돔', category: 'habitat', stage: 4, size: 1, tech: 'ecoEngineering',
    desc: '울창한 숲을 품은 유리 돔. 바이오를 생산하고 슬라임의 보금자리가 됩니다.',
    cost: { bio: 350, alloy: 120 }, costScale: 1.32,
    produces: { bio: 3.5, gel: 0.2 }, consumes: { energy: 0.7 }, storage: { bio: 800, gel: 200 }, slimeCapacity: 4, slots: 2, affinity: 'bio',
    adjacency: [{ target: 'nature', bonus: 0.1, max: 4, label: '나무·물 인접' }],
    maxLevel: 5, upgradeScale: 1.95, levelProd: 1.6, buildTime: 12,
  }),
  refinery: B({
    id: 'refinery', name: '크리스탈 정제소', category: 'industry', stage: 4, size: 1, tech: 'crystallography',
    desc: '광물 속 미세 결정을 고압으로 정제해 크리스탈을 추출합니다.',
    cost: { alloy: 180, energy: 300 }, costScale: 1.35,
    produces: { crystal: 0.14 }, consumes: { minerals: 1.8, energy: 1.4 }, slots: 2, affinity: 'research',
    adjacency: [{ target: 'deposit:crystal', bonus: 0.3, max: 3, label: '크리스탈 광상 인접' }],
    maxLevel: 5, upgradeScale: 1.95, levelProd: 1.6, buildTime: 12,
  }),
  circuitFab: B({
    id: 'circuitFab', name: '회로 공장', category: 'industry', stage: 4, size: 1, tech: 'microelectronics',
    desc: '청정실에서 합금과 크리스탈로 정밀 회로를 찍어냅니다.',
    cost: { alloy: 280, crystal: 25 }, costScale: 1.35,
    produces: { circuits: 0.12 }, consumes: { alloy: 0.45, crystal: 0.08, energy: 1.8 }, slots: 2, affinity: 'industry',
    adjacency: [{ target: 'cat:industry', bonus: 0.1, max: 3, label: '산업 시설 인접' }],
    maxLevel: 5, upgradeScale: 2, levelProd: 1.6, buildTime: 14,
  }),
  fusionReactor: B({
    id: 'fusionReactor', name: '핵융합로', category: 'energy', stage: 4, size: 2, tech: 'fusion',
    desc: '작은 별을 가둔 원자로. 막대한 에너지를 공급합니다.',
    cost: { alloy: 480, crystal: 45, minerals: 800 }, costScale: 1.4,
    produces: { energy: 14 }, consumes: { crystal: 0.03 }, slots: 2, affinity: 'energy',
    maxLevel: 5, upgradeScale: 2, levelProd: 1.6, buildTime: 18,
  }),
  arcology: B({
    id: 'arcology', name: '아콜로지 타워', category: 'habitat', stage: 4, size: 2, tech: 'arcology', limit: 1,
    desc: '도시 전체를 품은 초고층 탑. 행성의 랜드마크로 모든 생산을 높입니다.',
    cost: { alloy: 600, circuits: 20, bio: 500 }, costScale: 1,
    produces: { gel: 0.5 }, slimeCapacity: 12, planetBonus: 0.1, slots: 2, affinity: 'habitat',
    maxLevel: 3, upgradeScale: 2.4, levelProd: 1.5, buildTime: 24,
  }),

  // ───── Stage 5 — 우주 문명 ─────
  spaceport: B({
    id: 'spaceport', name: '우주항', category: 'space', stage: 5, size: 2, tech: 'rocketry', limit: 1, feature: 'spaceport',
    desc: '우주선을 건조하고 발사하는 거대한 항구. 격납고 4칸(레벨당 +2).',
    cost: { alloy: 800, circuits: 60, energy: 1500 }, costScale: 1,
    slots: 2, affinity: 'space',
    maxLevel: 5, upgradeScale: 1.8, levelProd: 1.3, buildTime: 24,
  }),
  commsArray: B({
    id: 'commsArray', name: '심우주 통신탑', category: 'space', stage: 5, size: 1, tech: 'deepSpaceComms', limit: 2, feature: 'comms',
    desc: '행성 통신망의 중계탑. 탐사 범위와 탐사 속도를 높입니다.',
    cost: { alloy: 300, circuits: 40 }, costScale: 1.6,
    produces: { research: 1 }, consumes: { energy: 1 }, slots: 1, affinity: 'explore',
    maxLevel: 3, upgradeScale: 2, levelProd: 1.5, buildTime: 14,
  }),
  observatory: B({
    id: 'observatory', name: '천문대', category: 'research', stage: 5, size: 1, tech: 'astronomy', limit: 1, feature: 'observatory',
    desc: '거대한 망원경으로 먼 별을 관측합니다. 탐사 발견 확률이 오릅니다.',
    cost: { alloy: 260, crystal: 40 }, costScale: 1,
    produces: { research: 1.6 }, consumes: { energy: 0.8 }, storage: { research: 3000 }, slots: 1, affinity: 'explore',
    maxLevel: 5, upgradeScale: 1.9, levelProd: 1.5, buildTime: 14,
  }),
  orbitalElevator: B({
    id: 'orbitalElevator', name: '궤도 엘리베이터', category: 'space', stage: 5, size: 2, tech: 'orbitalMechanics', limit: 1, feature: 'elevator',
    desc: '궤도까지 뻗은 탑. 우주선 건조 비용을 줄이고 합금을 궤도에서 가공합니다.',
    cost: { alloy: 1400, circuits: 180 }, costScale: 1,
    produces: { alloy: 1 }, consumes: { energy: 3 }, slots: 2, affinity: 'space',
    maxLevel: 3, upgradeScale: 2, levelProd: 1.5, buildTime: 30,
  }),
  tradeTerminal: B({
    id: 'tradeTerminal', name: '교역 터미널', category: 'transport', stage: 5, size: 1, tech: 'interplanetaryLogistics', limit: 1, feature: 'terminal',
    desc: '행성간 항로의 출발점. 다른 행성과 항로를 연결하려면 필요합니다.',
    cost: { alloy: 550, circuits: 70 }, costScale: 1,
    storage: { alloy: 1500, circuits: 500, crystal: 500, exotic: 50 }, slots: 1, affinity: 'space',
    maxLevel: 3, upgradeScale: 2, levelProd: 1.5, buildTime: 16,
  }),

  defenseTower: B({
    id: 'defenseTower', name: '방어 포탑', category: 'space', stage: 5, size: 1, tech: 'planetaryDefense', limit: 4, feature: 'defense',
    desc: '하늘을 겨누는 레이저 포탑. 우주 해적이 습격해 오면 행성을 지켜요. 레벨이 오를수록 강해져요.',
    cost: { alloy: 320, circuits: 30, minerals: 400 }, costScale: 1.35,
    consumes: { energy: 1 }, slots: 1, affinity: 'industry',
    maxLevel: 5, upgradeScale: 1.8, levelProd: 1.4, buildTime: 16,
  }),

  // ───── Stage 6 — 행성간 문명 ─────
  exoticCollector: B({
    id: 'exoticCollector', name: '이색물질 수집기', category: 'industry', stage: 6, size: 1, tech: 'exoticPhysics',
    desc: '시공간의 틈에서 이색물질을 걸러냅니다. 기계·수정 행성에서 효율이 높습니다.',
    cost: { circuits: 260, crystal: 180, alloy: 600 }, costScale: 1.45,
    produces: { exotic: 0.02 }, consumes: { energy: 8 }, storage: { exotic: 60 }, slots: 2, affinity: 'explore',
    maxLevel: 5, upgradeScale: 2, levelProd: 1.6, buildTime: 20,
  }),
  quantumLab: B({
    id: 'quantumLab', name: '양자 연구소', category: 'research', stage: 6, size: 1, tech: 'quantumComputing',
    desc: '양자 컴퓨터가 끝없이 시뮬레이션을 돌리는 연구소.',
    cost: { circuits: 220, crystal: 120, alloy: 500 }, costScale: 1.4,
    produces: { research: 9 }, consumes: { energy: 5, crystal: 0.06 }, storage: { research: 6000 }, slots: 2, affinity: 'research',
    adjacency: [{ target: 'cat:research', bonus: 0.1, max: 4, label: '연구 시설 인접' }],
    maxLevel: 5, upgradeScale: 2, levelProd: 1.6, buildTime: 20,
  }),

  // ───── 특수 ─────
  colonyHQ: B({
    id: 'colonyHQ', name: '개척 본부', category: 'special', stage: 1, size: 1, limit: 1, feature: 'hq', notBuildable: true,
    desc: '식민지의 심장. 기본 자원을 조금씩 생산하고 슬라임 3마리가 머물 수 있습니다.',
    cost: {}, costScale: 1,
    produces: { minerals: 0.5, bio: 0.5, energy: 0.5 }, slimeCapacity: 3, slots: 1, affinity: 'habitat',
    storage: { minerals: 300, energy: 300, bio: 300 },
    maxLevel: 3, upgradeScale: 3, levelProd: 1.8, buildTime: 0,
  }),
  ancientAmplifier: B({
    id: 'ancientAmplifier', name: '고대 증폭기', category: 'special', stage: 3, size: 1, blueprint: true, limit: 1,
    desc: '잃어버린 문명의 장치. 주변 2칸 안 건물의 생산량을 크게 높입니다.',
    cost: { alloy: 300, crystal: 60 }, costScale: 1,
    aura: { radius: 2, bonus: 0.3 }, slots: 1, affinity: 'research',
    maxLevel: 3, upgradeScale: 2.5, levelProd: 1.5, buildTime: 15,
  }),
  slimeShrine: B({
    id: 'slimeShrine', name: '슬라임 신전', category: 'special', stage: 2, size: 1, blueprint: true, limit: 1,
    desc: '고대 슬라임들이 세운 신전. 행성의 모든 슬라임 작업 효율이 오릅니다.',
    cost: { bio: 400, minerals: 400, gel: 100 }, costScale: 1,
    produces: { gel: 1 }, slimeCapacity: 3, slots: 0, affinity: 'habitat',
    maxLevel: 3, upgradeScale: 2.5, levelProd: 1.5, buildTime: 15,
  }),
  starForge: B({
    id: 'starForge', name: '별의 대장간', category: 'special', stage: 5, size: 2, blueprint: true, limit: 1,
    desc: '항성의 불꽃으로 금속을 벼리는 고대의 대장간.',
    cost: { alloy: 1000, circuits: 120, crystal: 120 }, costScale: 1,
    produces: { alloy: 3, circuits: 0.3 }, consumes: { energy: 8 }, slots: 2, affinity: 'industry',
    maxLevel: 3, upgradeScale: 2.5, levelProd: 1.5, buildTime: 25,
  }),
};

export const BUILDING_LIST: BuildingDef[] = Object.values(BUILDINGS);

export const SHRINE_SLIME_BONUS = 0.3;

export interface ShipDef {
  id: 'scout' | 'freighter' | 'colony' | 'explorer' | 'warship' | 'destroyer' | 'cruiser' | 'carrier';
  name: string;
  desc: string;
  cost: ResMap;
  speed: number;
  tech?: string;
  /** 발견 보너스 */
  luck: number;
  /** 전투 능력 — 없으면 싸우지 않는 배 */
  combat?: { atk: number; hp: number; weapon: 'laser' | 'missile' | 'fighter' };
  /** 모듈 칸 */
  slots: number;
}

export const SHIPS: Record<ShipDef['id'], ShipDef> = {
  scout: { id: 'scout', name: '탐사선', desc: '가볍고 빠른 정찰선. 미지의 좌표를 탐사합니다.', cost: { alloy: 90, circuits: 12, energy: 150 }, speed: 1, luck: 0, combat: { atk: 6, hp: 30, weapon: 'laser' }, slots: 1 },
  freighter: { id: 'freighter', name: '수송선', desc: '행성 간 항로를 운항하며 자원을 실어 나릅니다.', cost: { alloy: 220, circuits: 30, energy: 250 }, speed: 0.8, tech: 'interplanetaryLogistics', luck: 0, slots: 1 },
  colony: { id: 'colony', name: '개척선', desc: '새 행성에 식민지를 세우는 거대한 이주선. 사용하면 사라집니다.', cost: { alloy: 450, circuits: 80, bio: 600, gel: 150 }, speed: 0.7, tech: 'colonization', luck: 0, slots: 0 },
  warship: { id: 'warship', name: '전투함', desc: '포신을 단 무장 우주선. 거대 천체를 공략하고, 대기 중일 땐 해적 습격 방어에 힘을 보태요.', cost: { alloy: 520, circuits: 70, energy: 700 }, speed: 1.1, tech: 'planetaryDefense', luck: 0, combat: { atk: 45, hp: 160, weapon: 'laser' }, slots: 2 },
  explorer: { id: 'explorer', name: '심우주 탐사선', desc: '워프 엔진을 단 탐사선. 더 빠르고 더 많은 것을 발견합니다.', cost: { alloy: 600, circuits: 120, exotic: 4 }, speed: 2, tech: 'warpTheory', luck: 0.25, combat: { atk: 18, hp: 70, weapon: 'laser' }, slots: 2 },
  destroyer: { id: 'destroyer', name: '구축함', desc: '미사일을 잔뜩 실은 빠른 전투함. 레이저 함선에 강해요.', cost: { alloy: 900, circuits: 140, energy: 1200 }, speed: 1.3, tech: 'fleetDoctrine', luck: 0, combat: { atk: 70, hp: 210, weapon: 'missile' }, slots: 2 },
  cruiser: { id: 'cruiser', name: '순양함', desc: '두꺼운 장갑과 큰 레이저 포를 단 주력함. 전투기에 강해요.', cost: { alloy: 2200, circuits: 380, crystal: 200, exotic: 6 }, speed: 0.9, tech: 'heavyHulls', luck: 0, combat: { atk: 140, hp: 620, weapon: 'laser' }, slots: 3 },
  carrier: { id: 'carrier', name: '모함', desc: '전투기 편대를 싣고 다니는 거대한 배. 미사일 함선에 강해요.', cost: { alloy: 2600, circuits: 420, bio: 2000, exotic: 8 }, speed: 0.8, tech: 'heavyHulls', luck: 0, combat: { atk: 125, hp: 520, weapon: 'fighter' }, slots: 3 },
};

export type ShipId = ShipDef['id'];

export function isResourceId(x: string): x is ResourceId {
  return ['minerals', 'energy', 'bio', 'gel', 'research', 'alloy', 'crystal', 'circuits', 'exotic'].includes(x);
}
