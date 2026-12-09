import type { ResMap, ResourceId } from './resources';
import type { SlimeId } from './slimes';
import type { BuildingCategory } from './buildings';
import type { MegaId } from './research';

export type BiomeId = 'verdant' | 'volcanic' | 'ice' | 'forest' | 'desert' | 'crystal' | 'ocean' | 'mechanical';
export type TerrainKind = 'grass' | 'dirt' | 'rock' | 'sand' | 'snow' | 'ash' | 'lava' | 'crystalGround' | 'metal' | 'water' | 'moss' | 'road';
export type DepositKind = 'ore' | 'crystal' | 'vent';
export type DecoKind = 'tree' | 'pine' | 'palm' | 'mushroom' | 'bush' | 'rock' | 'crystalCluster' | 'iceSpike' | 'cactus' | 'pipe' | 'coral' | 'deadTree' | 'flowers';

export interface BiomeDef {
  id: BiomeId;
  name: string;
  desc: string;
  identity: string;
  /** 지형 비율 */
  terrain: { kind: TerrainKind; w: number }[];
  /** 절벽 색 [위, 중간, 아래, 그림자] */
  cliff: [string, string, string, string];
  deposits: Record<DepositKind, number>;
  decos: { kind: DecoKind; w: number }[];
  decoDensity: number;
  water: number;
  mult: ResMap;
  natives: { id: SlimeId; w: number }[];
  /** 행성 구체 색 [밝음, 중간, 어두움, 포인트] */
  sphere: [string, string, string, string];
  sky: [string, string];
}

export const BIOMES: Record<BiomeId, BiomeDef> = {
  verdant: {
    id: 'verdant', name: '테라 행성', desc: '모든 것이 시작된 푸른 고향 행성.', identity: '균형 잡힌 자원, 모든 건물에 적합',
    terrain: [{ kind: 'grass', w: 7 }, { kind: 'moss', w: 2 }, { kind: 'dirt', w: 1 }],
    cliff: ['#a8674a', '#7e4637', '#552c2d', '#2c1a24'],
    deposits: { ore: 7, crystal: 2, vent: 2 }, decos: [{ kind: 'tree', w: 5 }, { kind: 'bush', w: 3 }, { kind: 'rock', w: 2 }, { kind: 'mushroom', w: 1 }],
    decoDensity: 0.2, water: 0.04, mult: {},
    natives: [{ id: 'jelly', w: 40 }, { id: 'mineral', w: 25 }, { id: 'energy', w: 20 }, { id: 'botanical', w: 25 }, { id: 'crystal', w: 3 }],
    sphere: ['#9ee6a8', '#4fae6a', '#2a5a50', '#5cc8f0'], sky: ['#0b1428', '#1c1a3a'],
  },
  forest: {
    id: 'forest', name: '숲 행성', desc: '거대한 나무가 하늘을 덮은 생명의 행성.', identity: '바이오 ×2.5, 젤리 ×1.5',
    terrain: [{ kind: 'moss', w: 5 }, { kind: 'grass', w: 5 }],
    cliff: ['#6a5a3a', '#4a3e2a', '#2e2820', '#181a18'],
    deposits: { ore: 3, crystal: 1, vent: 0 }, decos: [{ kind: 'tree', w: 4 }, { kind: 'pine', w: 4 }, { kind: 'mushroom', w: 2 }, { kind: 'bush', w: 3 }],
    decoDensity: 0.38, water: 0.05, mult: { bio: 2.5, gel: 1.5, minerals: 0.7 },
    natives: [{ id: 'botanical', w: 50 }, { id: 'jelly', w: 30 }, { id: 'aqua', w: 20 }],
    sphere: ['#b8f07a', '#4a9a3a', '#1e4a2a', '#e8f8a0'], sky: ['#0a1a18', '#142a24'],
  },
  desert: {
    id: 'desert', name: '사막 행성', desc: '두 개의 태양이 내리쬐는 황금빛 모래 행성.', identity: '에너지 ×2.2 (태양광), 광물 ×1.2',
    terrain: [{ kind: 'sand', w: 8 }, { kind: 'rock', w: 2 }],
    cliff: ['#e0b070', '#b8804a', '#7e5030', '#3a2418'],
    deposits: { ore: 5, crystal: 1, vent: 1 }, decos: [{ kind: 'cactus', w: 4 }, { kind: 'rock', w: 4 }, { kind: 'palm', w: 1 }, { kind: 'deadTree', w: 1 }],
    decoDensity: 0.12, water: 0.01, mult: { energy: 2.2, minerals: 1.2, bio: 0.4 },
    natives: [{ id: 'energy', w: 60 }, { id: 'mineral', w: 30 }, { id: 'magma', w: 10 }],
    sphere: ['#ffe2a0', '#e0a050', '#8a5028', '#fff0c0'], sky: ['#1a1220', '#2a1c24'],
  },
  ocean: {
    id: 'ocean', name: '해양 행성', desc: '끝없는 바다 위에 산호섬이 떠 있는 행성.', identity: '바이오 ×1.8, 에너지 ×1.4 (조력), 젤리 ×1.3',
    terrain: [{ kind: 'sand', w: 4 }, { kind: 'grass', w: 4 }, { kind: 'moss', w: 2 }],
    cliff: ['#5a8aa0', '#3a6080', '#243e5a', '#121e34'],
    deposits: { ore: 3, crystal: 2, vent: 1 }, decos: [{ kind: 'palm', w: 5 }, { kind: 'coral', w: 4 }, { kind: 'bush', w: 2 }],
    decoDensity: 0.16, water: 0.22, mult: { bio: 1.8, energy: 1.4, gel: 1.3 },
    natives: [{ id: 'aqua', w: 70 }, { id: 'botanical', w: 30 }],
    sphere: ['#a0e8ff', '#3a8ad8', '#1a3a7a', '#e0fff8'], sky: ['#081428', '#0e2240'],
  },
  volcanic: {
    id: 'volcanic', name: '화산 행성', desc: '용암이 흐르는 붉은 대지. 광물이 풍부합니다.', identity: '광물 ×1.8, 에너지 ×1.5, 바이오 ×0.5',
    terrain: [{ kind: 'ash', w: 6 }, { kind: 'rock', w: 3 }, { kind: 'lava', w: 1 }],
    cliff: ['#5a3a3a', '#3e2628', '#2a181c', '#140c10'],
    deposits: { ore: 10, crystal: 0, vent: 6 }, decos: [{ kind: 'rock', w: 5 }, { kind: 'deadTree', w: 2 }],
    decoDensity: 0.1, water: 0, mult: { minerals: 1.8, energy: 1.5, bio: 0.5 },
    natives: [{ id: 'magma', w: 60 }, { id: 'mineral', w: 40 }],
    sphere: ['#ffb070', '#c04a2a', '#4a1a1a', '#ffe060'], sky: ['#1a0c10', '#2a1214'],
  },
  ice: {
    id: 'ice', name: '빙하 행성', desc: '오로라가 춤추는 얼음 행성. 크리스탈이 잠들어 있습니다.', identity: '크리스탈 ×2.5, 연구 ×1.4',
    terrain: [{ kind: 'snow', w: 7 }, { kind: 'rock', w: 2 }, { kind: 'crystalGround', w: 1 }],
    cliff: ['#a8c8e8', '#7898c0', '#4a6a98', '#1e2e50'],
    deposits: { ore: 3, crystal: 7, vent: 1 }, decos: [{ kind: 'iceSpike', w: 4 }, { kind: 'pine', w: 3 }, { kind: 'rock', w: 2 }],
    decoDensity: 0.14, water: 0.03, mult: { crystal: 2.5, research: 1.4, bio: 0.6, energy: 0.8 },
    natives: [{ id: 'frost', w: 60 }, { id: 'crystal', w: 25 }, { id: 'aqua', w: 15 }],
    sphere: ['#f0faff', '#a8d0f0', '#5a7ab0', '#a0fff0'], sky: ['#0a1428', '#142040'],
  },
  crystal: {
    id: 'crystal', name: '수정 행성', desc: '대지 전체가 결정으로 이루어진 빛나는 행성.', identity: '크리스탈 ×3, 연구 ×1.5, 이색물질 ×2',
    terrain: [{ kind: 'crystalGround', w: 6 }, { kind: 'rock', w: 4 }],
    cliff: ['#8a7ac8', '#5a4a98', '#3a2a6a', '#1a1238'],
    deposits: { ore: 2, crystal: 12, vent: 0 }, decos: [{ kind: 'crystalCluster', w: 6 }, { kind: 'rock', w: 2 }],
    decoDensity: 0.16, water: 0, mult: { crystal: 3, research: 1.5, exotic: 2, bio: 0.5 },
    natives: [{ id: 'crystal', w: 70 }, { id: 'frost', w: 25 }, { id: 'dimension', w: 5 }],
    sphere: ['#f0d8ff', '#a87af0', '#4a2a8a', '#7ff0ff'], sky: ['#120c28', '#1e143a'],
  },
  mechanical: {
    id: 'mechanical', name: '기계 행성', desc: '고대 기계 문명의 잔해로 뒤덮인 행성.', identity: '합금 ×2, 회로 ×2, 이색물질 ×3',
    terrain: [{ kind: 'metal', w: 7 }, { kind: 'rock', w: 3 }],
    cliff: ['#6a7480', '#4a525e', '#2e343e', '#14181e'],
    deposits: { ore: 6, crystal: 2, vent: 3 }, decos: [{ kind: 'pipe', w: 5 }, { kind: 'rock', w: 2 }],
    decoDensity: 0.12, water: 0, mult: { alloy: 2, circuits: 2, exotic: 3, bio: 0.3 },
    natives: [{ id: 'mech', w: 85 }, { id: 'gravity', w: 15 }],
    sphere: ['#d0d8e0', '#7a8898', '#3a4250', '#57e88f'], sky: ['#0c1014', '#161c24'],
  },
};

export interface StageDef {
  level: number;
  name: string;
  desc: string;
  radius: number;
  requirements: Requirement[];
  cost: ResMap;
  unlocks: string;
}

export type Requirement =
  | { type: 'slimes'; n: number }
  | { type: 'buildings'; n: number }
  | { type: 'tech'; id: string }
  | { type: 'species'; n: number }
  | { type: 'planets'; n: number }
  | { type: 'routes'; n: number }
  | { type: 'stations'; n: number }
  | { type: 'building'; id: string; n: number }
  | { type: 'galaxies'; n: number };

export const STAGES: StageDef[] = [
  { level: 1, name: '원시 생태계', desc: '자연 그대로의 작은 세계. 슬라임과 함께 자원을 모으세요.', radius: 4.3, requirements: [], cost: {}, unlocks: '' },
  {
    level: 2, name: '정착지', desc: '슬라임들이 모여 마을을 이룹니다. 연구와 부화가 시작됩니다.', radius: 5.3,
    requirements: [{ type: 'slimes', n: 3 }, { type: 'buildings', n: 4 }], cost: { bio: 60, minerals: 60 },
    unlocks: '풍력 발전기 · 연구 오두막 · 저장고 · 부화장 · 연구 시스템',
  },
  {
    level: 3, name: '산업 문명', desc: '톱니바퀴와 증기가 행성을 바꿉니다. 광산과 공장이 들어섭니다.', radius: 6.3,
    requirements: [{ type: 'tech', id: 'industrialization' }, { type: 'buildings', n: 10 }, { type: 'slimes', n: 6 }], cost: { minerals: 400, energy: 250, bio: 200 },
    unlocks: '채굴 시설 · 지열 발전소 · 제련 공장 · 물류 허브 · 진화',
  },
  {
    level: 4, name: '행성 도시', desc: '빛나는 첨단 도시가 대지를 덮습니다.', radius: 7.2,
    requirements: [{ type: 'tech', id: 'urbanPlanning' }, { type: 'buildings', n: 18 }, { type: 'species', n: 5 }], cost: { alloy: 300, research: 600, energy: 1000 },
    unlocks: '연구 단지 · 바이오돔 · 회로 공장 · 핵융합로 · 아콜로지 · 융합',
  },
  {
    level: 5, name: '우주 문명', desc: '첫 로켓이 하늘을 가릅니다. 별들이 손짓합니다.', radius: 8,
    requirements: [{ type: 'tech', id: 'rocketry' }, { type: 'buildings', n: 26 }], cost: { circuits: 80, alloy: 1000 },
    unlocks: '우주항 · 우주선 · 은하 탐사 · 식민지',
  },
  {
    level: 6, name: '행성간 문명', desc: '여러 세계가 항로로 이어집니다.', radius: 8.6,
    requirements: [{ type: 'tech', id: 'interplanetaryLogistics' }, { type: 'planets', n: 2 }], cost: { circuits: 300, alloy: 3000, crystal: 200 },
    unlocks: '행성 특화 · 우주 정거장 · 양자 연구소 · 이색물질',
  },
  {
    level: 7, name: '항성 문명', desc: '별의 힘을 다루는 문명. 거대 구조물이 하늘을 수놓습니다.', radius: 9.2,
    requirements: [{ type: 'tech', id: 'stellarEngineering' }, { type: 'planets', n: 4 }, { type: 'routes', n: 3 }, { type: 'stations', n: 1 }], cost: { exotic: 50, circuits: 1000 },
    unlocks: '다이슨 링 · 궤도 메가시티 · 항성 관문 · 넥서스 코어',
  },
  {
    level: 8, name: '은하 연합', desc: '여러 은하가 워프 게이트로 하나가 됩니다. 별들 사이의 연합이 시작돼요.', radius: 9.8,
    requirements: [{ type: 'tech', id: 'galacticUnion' }, { type: 'galaxies', n: 2 }, { type: 'planets', n: 6 }], cost: { exotic: 400, circuits: 5000, crystal: 3000 },
    unlocks: '은하 간 항로(워프 게이트 연결) · 모든 생산 +20% · 함선 모듈 칸 +1',
  },
];

// ───────── 은하 ─────────
export type NodeKind = 'home' | 'planet' | 'asteroid' | 'nebula' | 'anomaly' | 'derelict' | 'alien' | 'boss' | 'blackhole' | 'gasgiant' | 'supernova' | 'gate' | 'pirate' | 'comet';

export const NODE_KIND_NAMES: Record<NodeKind, string> = {
  home: '고향 성계',
  planet: '행성',
  asteroid: '소행성대',
  nebula: '성운',
  anomaly: '이상 현상',
  derelict: '고대 잔해',
  alien: '외계 문명',
  boss: '거대 천체',
  blackhole: '블랙홀',
  gasgiant: '가스 거인',
  supernova: '초신성 잔해',
  gate: '워프 게이트',
  pirate: '해적 기지',
  comet: '혜성',
};

export const NODE_KIND_DESC: Record<NodeKind, string> = {
  home: '문명이 시작된 곳.',
  planet: '식민지를 세울 수 있는 행성입니다.',
  asteroid: '광물과 합금이 풍부한 소행성 지대. 반복 채굴 탐사가 가능합니다.',
  nebula: '연구 자료와 크리스탈이 떠도는 가스 구름. 우주·중력 슬라임이 서식합니다.',
  anomaly: '시공간이 뒤틀린 곳. 이색물질과 차원 슬라임, 유물이 발견됩니다.',
  derelict: '사라진 문명의 잔해. 유물과 설계도가 잠들어 있습니다.',
  alien: '다른 슬라임 문명이 사는 별. 선물과 교역으로 친해지면 조약을 맺을 수 있습니다.',
  boss: '거대한 무언가가 도사린 천체. 함대를 여러 번 보내 공략해야 합니다.',
  blackhole: '빛조차 빠져나오지 못하는 중력 우물. 근처로 가는 원정은 중력 새총으로 25% 빨라지고, 조사하면 이색물질이 나와요.',
  gasgiant: '거대한 가스 행성. 식민지는 못 세우지만 위성 궤도에 궤도 기지를 지어 에너지와 젤리를 얻을 수 있어요.',
  supernova: '폭발한 별이 남긴 빛나는 껍질. 크리스탈과 이색물질이 흩어져 있어요.',
  gate: '다른 은하와 이어진 워프 게이트. 이 은하의 탐사 기지 역할을 해요.',
  pirate: '해적들이 소행성을 파고 만든 기지. 시간이 지나면 커지고, 클수록 해적 습격이 거세져요. 함대를 보내 무너뜨리세요.',
  comet: '잠시 은하를 지나가는 혜성. 사라지기 전에 탐사선을 보내면 얼음 속 자원을 얻어요.',
};

export type StationKind = 'mining' | 'relay' | 'research' | 'orbital';
export interface StationDef {
  id: StationKind;
  name: string;
  desc: string;
  cost: ResMap;
  produces: ResMap;
  allowed: NodeKind[];
  range: number;
}

export const STATIONS: Record<StationKind, StationDef> = {
  mining: { id: 'mining', name: '채굴 정거장', desc: '소행성을 채굴해 광물·합금·이색물질을 보냅니다.', cost: { alloy: 2000, circuits: 200 }, produces: { minerals: 25, alloy: 2, exotic: 0.01 }, allowed: ['asteroid'], range: 80 },
  relay: { id: 'relay', name: '중계 정거장', desc: '탐사 범위를 넓히고 항로의 중간 기착지가 됩니다.', cost: { alloy: 1500, circuits: 250 }, produces: { research: 3 }, allowed: ['asteroid', 'nebula', 'anomaly', 'derelict', 'gasgiant', 'supernova'], range: 260 },
  research: { id: 'research', name: '연구 정거장', desc: '성운·이상 현상·블랙홀·초신성 잔해를 연구해 지식과 크리스탈을 보냅니다.', cost: { alloy: 1800, circuits: 300, crystal: 150 }, produces: { research: 20, crystal: 0.4 }, allowed: ['nebula', 'anomaly', 'blackhole', 'supernova'], range: 120 },
  orbital: { id: 'orbital', name: '궤도 기지', desc: '가스 거인의 위성 궤도에서 에너지와 젤리를 퍼 올립니다.', cost: { alloy: 2500, circuits: 300 }, produces: { energy: 40, gel: 3, circuits: 0.5 }, allowed: ['gasgiant'], range: 100 },
};

export interface ArtifactDef {
  id: string;
  name: string;
  desc: string;
  effect: { type: 'mult'; res: ResourceId | 'all'; value: number } | { type: 'shipSpeed'; value: number } | { type: 'range'; value: number } | { type: 'costReduction'; value: number } | { type: 'hatchLuck'; value: number } | { type: 'slimeBonus'; value: number };
  /** 테마 은하의 유물 — 무작위 발견에는 나오지 않음 */
  relic?: boolean;
}

export const ARTIFACTS: ArtifactDef[] = [
  { id: 'fossil', name: '고대 슬라임 화석', desc: '젤리 생산 +25%', effect: { type: 'mult', res: 'gel', value: 0.25 } },
  { id: 'compass', name: '별빛 나침반', desc: '우주선 속도 +30%', effect: { type: 'shipSpeed', value: 0.3 } },
  { id: 'resonator', name: '공명 수정', desc: '연구 생산 +20%', effect: { type: 'mult', res: 'research', value: 0.2 } },
  { id: 'engine', name: '영원의 엔진', desc: '에너지 생산 +20%', effect: { type: 'mult', res: 'energy', value: 0.2 } },
  { id: 'mirror', name: '차원 거울', desc: '희귀 슬라임 부화 확률 증가', effect: { type: 'hatchLuck', value: 0.5 } },
  { id: 'hammer', name: '거신의 망치', desc: '건설 비용 -10%', effect: { type: 'costReduction', value: 0.1 } },
  { id: 'seed', name: '생명의 씨앗', desc: '바이오 생산 +25%', effect: { type: 'mult', res: 'bio', value: 0.25 } },
  { id: 'lens', name: '중력 렌즈', desc: '탐사 범위 +100', effect: { type: 'range', value: 100 } },
  { id: 'crown', name: '슬라임 왕의 왕관', desc: '슬라임 작업 보너스 +30%', effect: { type: 'slimeBonus', value: 0.3 } },
  { id: 'shard', name: '은하핵 파편', desc: '모든 생산 +10%', effect: { type: 'mult', res: 'all', value: 0.1 } },
  { id: 'gear', name: '영구 기어', desc: '합금 생산 +25%', effect: { type: 'mult', res: 'alloy', value: 0.25 } },
  { id: 'prismEye', name: '프리즘의 눈', desc: '크리스탈 생산 +30%', effect: { type: 'mult', res: 'crystal', value: 0.3 } },
  // 테마 은하 깊은 곳의 유물
  { id: 'nebulaHeart', name: '성운의 심장', desc: '연구 생산 +25%', effect: { type: 'mult', res: 'research', value: 0.25 }, relic: true },
  { id: 'frostCore', name: '영원의 서리핵', desc: '크리스탈 생산 +25%', effect: { type: 'mult', res: 'crystal', value: 0.25 }, relic: true },
  { id: 'voidPearl', name: '공허 진주', desc: '이색물질 생산 +30%', effect: { type: 'mult', res: 'exotic', value: 0.3 }, relic: true },
  { id: 'emberSeal', name: '불꽃 인장', desc: '모든 생산 +8%', effect: { type: 'mult', res: 'all', value: 0.08 }, relic: true },
  { id: 'gardenSeed', name: '세계수 씨앗', desc: '슬라임 작업 보너스 +15%', effect: { type: 'slimeBonus', value: 0.15 }, relic: true },
];

export interface MegaDef {
  id: MegaId;
  name: string;
  desc: string;
  effectText: string;
  cost: ResMap;
  buildTime: number;
  requires?: MegaId[];
}

export const MEGASTRUCTURES: Record<MegaId, MegaDef> = {
  dysonRing: { id: 'dysonRing', name: '다이슨 링', desc: '고향 별을 감싸는 거대한 에너지 고리.', effectText: '에너지 생산 ×2, 모든 생산 +10%', cost: { alloy: 6000, circuits: 1500, exotic: 80 }, buildTime: 240 },
  orbitalMegacity: { id: 'orbitalMegacity', name: '궤도 메가시티', desc: '고향 행성 위에 떠 있는 원반형 초거대 도시.', effectText: '모든 생산 +30%, 고향 슬라임 수용 +20', cost: { alloy: 9000, circuits: 2500, bio: 30000, exotic: 100 }, buildTime: 300 },
  stellarGate: { id: 'stellarGate', name: '항성 관문', desc: '공간을 접어 은하 어디로든 순식간에 이동하는 관문.', effectText: '탐사·개척 즉시 완료, 항로 거리 제한 해제', cost: { alloy: 8000, circuits: 3000, exotic: 150, crystal: 2000 }, buildTime: 300 },
  nexusCore: { id: 'nexusCore', name: '넥서스 코어', desc: '은하 모든 문명을 하나로 잇는 빛의 중심.', effectText: '모든 생산 +50%, 은하 문명 완성', cost: { alloy: 15000, circuits: 4000, exotic: 300, crystal: 3000, research: 20000 }, buildTime: 420, requires: ['dysonRing', 'orbitalMegacity', 'stellarGate'] },
};

export type SpecId = 'mining' | 'energy' | 'research' | 'eco' | 'industry' | 'shipyard';
export interface SpecDef {
  id: SpecId;
  name: string;
  desc: string;
  local: { res?: ResourceId[]; cats?: BuildingCategory[]; value: number };
  galaxy: { res: ResourceId[]; value: number };
}

export const SPECIALIZATIONS: Record<SpecId, SpecDef> = {
  mining: { id: 'mining', name: '광업 중심지', desc: '이 행성 광물 +60%, 연결된 은하 전체 광물 +10%', local: { res: ['minerals'], value: 0.6 }, galaxy: { res: ['minerals'], value: 0.1 } },
  energy: { id: 'energy', name: '에너지 중심지', desc: '이 행성 에너지 +60%, 은하 전체 에너지 +10%', local: { res: ['energy'], value: 0.6 }, galaxy: { res: ['energy'], value: 0.1 } },
  research: { id: 'research', name: '연구 중심지', desc: '이 행성 연구·크리스탈 +50%, 은하 전체 연구 +10%', local: { res: ['research', 'crystal'], value: 0.5 }, galaxy: { res: ['research'], value: 0.1 } },
  eco: { id: 'eco', name: '생태 중심지', desc: '이 행성 바이오·젤리 +60%, 은하 전체 바이오·젤리 +10%', local: { res: ['bio', 'gel'], value: 0.6 }, galaxy: { res: ['bio', 'gel'], value: 0.1 } },
  industry: { id: 'industry', name: '산업 중심지', desc: '이 행성 합금·회로 +50%, 은하 전체 합금·회로 +10%', local: { res: ['alloy', 'circuits'], value: 0.5 }, galaxy: { res: ['alloy', 'circuits'], value: 0.1 } },
  shipyard: { id: 'shipyard', name: '조선소', desc: '우주선 건조 비용 -30%, 우주선 속도 +20%, 이색물질 +30%', local: { res: ['exotic'], value: 0.3 }, galaxy: { res: [], value: 0 } },
};
