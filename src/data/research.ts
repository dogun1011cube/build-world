import type { ResMap, ResourceId } from './resources';
import type { BuildingCategory, BuildingId, ShipId } from './buildings';

export type Branch = 'eco' | 'industry' | 'science' | 'slime' | 'space';
export const BRANCH_NAMES: Record<Branch, string> = {
  eco: '생태',
  industry: '산업',
  science: '과학',
  slime: '슬라임학',
  space: '우주',
};
export const BRANCH_ORDER: Branch[] = ['eco', 'industry', 'science', 'slime', 'space'];

export type Feature =
  | 'evo2' | 'evo3' | 'fusion' | 'expeditions' | 'colonization' | 'routes'
  | 'specialization' | 'stations' | 'megastructures' | 'autoAssign' | 'defense' | 'modules' | 'warp';

export type MegaId = 'dysonRing' | 'orbitalMegacity' | 'stellarGate' | 'nexusCore';

export type TechEffect =
  | { type: 'unlockBuilding'; id: BuildingId }
  | { type: 'mult'; res: ResourceId | 'all'; value: number }
  | { type: 'catMult'; cat: BuildingCategory; value: number }
  | { type: 'slimeBonus'; value: number }
  | { type: 'cap'; value: number }
  | { type: 'feature'; id: Feature }
  | { type: 'shipSpeed'; value: number }
  | { type: 'range'; value: number }
  | { type: 'costReduction'; value: number }
  | { type: 'gather'; value: number }
  | { type: 'hatchLuck'; value: number }
  | { type: 'unlockShip'; id: ShipId }
  | { type: 'unlockMega'; id: MegaId }
  | { type: 'slimeCap'; value: number }
  | { type: 'xpRate'; value: number };

export interface TechDef {
  id: string;
  name: string;
  desc: string;
  branch: Branch;
  stage: number;
  cost: ResMap;
  requires: string[];
  effects: TechEffect[];
  /** 문명 진화에 필요한 핵심 기술 */
  key?: boolean;
}

const T = (t: TechDef) => t;

export const TECHS: TechDef[] = [
  // ── Stage 2
  T({ id: 'agriculture', name: '온실 농법', branch: 'eco', stage: 2, cost: { research: 20 }, requires: [], desc: '유리 온실에서 외계 식물을 재배합니다.', effects: [{ type: 'unlockBuilding', id: 'greenhouse' }] }),
  T({ id: 'tools', name: '정교한 도구', branch: 'industry', stage: 2, cost: { research: 30, minerals: 40 }, requires: [], desc: '채집 오두막·채굴장 생산 +40%, 직접 채집량 2배.', effects: [{ type: 'catMult', cat: 'gather', value: 0.4 }, { type: 'gather', value: 1 }, { type: 'mult', res: 'minerals', value: 0.1 }] }),
  T({ id: 'slimeology', name: '슬라임학 입문', branch: 'slime', stage: 2, cost: { research: 40, gel: 20 }, requires: [], desc: '슬라임 작업 보너스 +25%, 경험치 획득 +25%.', effects: [{ type: 'slimeBonus', value: 0.25 }, { type: 'xpRate', value: 0.25 }] }),
  T({ id: 'storageTech', name: '저장 기술', branch: 'industry', stage: 2, cost: { research: 45 }, requires: ['tools'], desc: '모든 자원 저장 한도 +30%.', effects: [{ type: 'cap', value: 0.3 }] }),
  T({ id: 'hydroponics', name: '수경 재배', branch: 'eco', stage: 2, cost: { research: 60 }, requires: ['agriculture'], desc: '바이오 생산 +30%.', effects: [{ type: 'mult', res: 'bio', value: 0.3 }] }),
  T({ id: 'industrialization', name: '산업화', branch: 'industry', stage: 2, key: true, cost: { research: 140, minerals: 150 }, requires: ['tools'], desc: '증기와 톱니바퀴의 시대. 산업 문명으로 진화하기 위한 핵심 기술.', effects: [{ type: 'mult', res: 'minerals', value: 0.15 }] }),

  // ── Stage 3
  T({ id: 'deepMining', name: '심층 채굴', branch: 'industry', stage: 3, cost: { research: 160, minerals: 200 }, requires: ['industrialization'], desc: '거대한 채굴 시설을 건설합니다.', effects: [{ type: 'unlockBuilding', id: 'miningFacility' }] }),
  T({ id: 'geothermal', name: '지열 공학', branch: 'science', stage: 3, cost: { research: 180 }, requires: ['industrialization'], desc: '지열 발전소를 건설합니다.', effects: [{ type: 'unlockBuilding', id: 'geothermal' }] }),
  T({ id: 'metallurgy', name: '야금학', branch: 'industry', stage: 3, cost: { research: 220, minerals: 250 }, requires: ['industrialization'], desc: '제련 공장에서 합금을 생산합니다.', effects: [{ type: 'unlockBuilding', id: 'factory' }] }),
  T({ id: 'logistics', name: '물류학', branch: 'industry', stage: 3, cost: { research: 260, alloy: 20 }, requires: ['metallurgy'], desc: '물류 허브로 주변 건물을 강화합니다.', effects: [{ type: 'unlockBuilding', id: 'transitHub' }] }),
  T({ id: 'evolution1', name: '슬라임 진화론', branch: 'slime', stage: 3, cost: { research: 200, gel: 80 }, requires: ['slimeology'], desc: '레벨 5에 도달한 슬라임을 2단계로 진화시킬 수 있습니다.', effects: [{ type: 'feature', id: 'evo2' }] }),
  T({ id: 'solarCells', name: '태양 전지', branch: 'science', stage: 3, cost: { research: 240 }, requires: ['geothermal'], desc: '에너지 생산 +25%.', effects: [{ type: 'mult', res: 'energy', value: 0.25 }] }),
  T({ id: 'automation', name: '자동화', branch: 'industry', stage: 3, cost: { research: 380, alloy: 60 }, requires: ['metallurgy'], desc: '산업·생산 시설 생산 +25%, 쉬는 슬라임을 빈자리에 자동으로 배치.', effects: [{ type: 'catMult', cat: 'industry', value: 0.25 }, { type: 'catMult', cat: 'production', value: 0.25 }, { type: 'feature', id: 'autoAssign' }] }),
  T({ id: 'gelChemistry', name: '젤리 화학', branch: 'slime', stage: 3, cost: { research: 300, gel: 120 }, requires: ['slimeology'], desc: '젤리 생산 +40%, 부화 시 희귀 슬라임 확률 증가.', effects: [{ type: 'mult', res: 'gel', value: 0.4 }, { type: 'hatchLuck', value: 0.3 }] }),
  T({ id: 'urbanPlanning', name: '도시 계획', branch: 'eco', stage: 3, key: true, cost: { research: 800, alloy: 120 }, requires: ['metallurgy', 'hydroponics'], desc: '행성 도시로 진화하기 위한 핵심 기술. 저장 한도 +30%.', effects: [{ type: 'cap', value: 0.3 }] }),

  // ── Stage 4
  T({ id: 'advancedResearch', name: '첨단 연구', branch: 'science', stage: 4, cost: { research: 900, alloy: 100 }, requires: ['urbanPlanning'], desc: '유리 돔 연구 단지를 건설합니다.', effects: [{ type: 'unlockBuilding', id: 'researchComplex' }] }),
  T({ id: 'ecoEngineering', name: '생태 공학', branch: 'eco', stage: 4, cost: { research: 950, bio: 500 }, requires: ['urbanPlanning'], desc: '바이오돔을 건설합니다.', effects: [{ type: 'unlockBuilding', id: 'biodome' }] }),
  T({ id: 'crystallography', name: '결정학', branch: 'science', stage: 4, cost: { research: 1100, alloy: 150 }, requires: ['advancedResearch'], desc: '크리스탈 정제소를 건설합니다.', effects: [{ type: 'unlockBuilding', id: 'refinery' }] }),
  T({ id: 'fusionGenetics', name: '슬라임 융합학', branch: 'slime', stage: 4, cost: { research: 1000, gel: 300 }, requires: ['evolution1'], desc: '레벨 5 이상 슬라임 두 마리를 융합해 새로운 종을 발견합니다.', effects: [{ type: 'feature', id: 'fusion' }] }),
  T({ id: 'microelectronics', name: '미세 전자공학', branch: 'industry', stage: 4, cost: { research: 1400, crystal: 20 }, requires: ['crystallography'], desc: '회로 공장을 건설합니다.', effects: [{ type: 'unlockBuilding', id: 'circuitFab' }] }),
  T({ id: 'fusion', name: '핵융합', branch: 'science', stage: 4, cost: { research: 1600, crystal: 40 }, requires: ['crystallography'], desc: '핵융합로를 건설합니다.', effects: [{ type: 'unlockBuilding', id: 'fusionReactor' }] }),
  T({ id: 'arcology', name: '아콜로지', branch: 'eco', stage: 4, cost: { research: 1800, alloy: 300 }, requires: ['ecoEngineering'], desc: '도시를 품은 초고층 탑, 아콜로지를 건설합니다.', effects: [{ type: 'unlockBuilding', id: 'arcology' }] }),
  T({ id: 'nanoAssembly', name: '나노 조립', branch: 'industry', stage: 4, cost: { research: 2000, circuits: 20 }, requires: ['microelectronics'], desc: '모든 건설·업그레이드 비용 -15%.', effects: [{ type: 'costReduction', value: 0.15 }] }),
  T({ id: 'dataCompression', name: '데이터 압축', branch: 'science', stage: 4, cost: { research: 1500 }, requires: ['advancedResearch'], desc: '연구 생산 +25%, 저장 한도 +40%.', effects: [{ type: 'mult', res: 'research', value: 0.25 }, { type: 'cap', value: 0.4 }] }),
  T({ id: 'rocketry', name: '로켓 공학', branch: 'space', stage: 4, key: true, cost: { research: 2600, circuits: 40, alloy: 400 }, requires: ['microelectronics'], desc: '우주를 향한 첫걸음. 우주항을 건설하고 우주 문명으로 진화합니다.', effects: [{ type: 'unlockBuilding', id: 'spaceport' }, { type: 'feature', id: 'expeditions' }] }),

  // ── Stage 5
  T({ id: 'deepSpaceComms', name: '심우주 통신', branch: 'space', stage: 5, cost: { research: 3000, circuits: 50 }, requires: ['rocketry'], desc: '심우주 통신탑을 건설합니다. 탐사 범위 +60.', effects: [{ type: 'unlockBuilding', id: 'commsArray' }, { type: 'range', value: 60 }] }),
  T({ id: 'planetaryDefense', name: '행성 방위', branch: 'space', stage: 5, cost: { research: 3400, alloy: 500 }, requires: ['rocketry'], desc: '방어 포탑과 전투함을 만듭니다. 우주 해적에 대비하고 거대 천체에 도전하세요.', effects: [{ type: 'unlockBuilding', id: 'defenseTower' }, { type: 'unlockShip', id: 'warship' }, { type: 'feature', id: 'defense' }] }),
  T({ id: 'astronomy', name: '천문학', branch: 'science', stage: 5, cost: { research: 3200, crystal: 60 }, requires: ['rocketry'], desc: '천문대를 건설합니다.', effects: [{ type: 'unlockBuilding', id: 'observatory' }] }),
  T({ id: 'orbitalMechanics', name: '궤도 역학', branch: 'space', stage: 5, cost: { research: 4000, alloy: 800 }, requires: ['rocketry'], desc: '우주선 속도 +25%, 궤도 엘리베이터를 건설합니다.', effects: [{ type: 'shipSpeed', value: 0.25 }, { type: 'unlockBuilding', id: 'orbitalElevator' }] }),
  T({ id: 'colonization', name: '행성 개척', branch: 'space', stage: 5, cost: { research: 4500, bio: 1500, circuits: 80 }, requires: ['rocketry'], desc: '개척선을 건조해 새로운 행성에 식민지를 세웁니다.', effects: [{ type: 'unlockShip', id: 'colony' }, { type: 'feature', id: 'colonization' }] }),
  T({ id: 'evolution2', name: '초월 진화', branch: 'slime', stage: 5, cost: { research: 4000, crystal: 60, gel: 600 }, requires: ['fusionGenetics'], desc: '레벨 10 슬라임을 3단계로 진화시킬 수 있습니다.', effects: [{ type: 'feature', id: 'evo3' }, { type: 'slimeBonus', value: 0.25 }] }),
  T({ id: 'interplanetaryLogistics', name: '행성간 물류', branch: 'space', stage: 5, key: true, cost: { research: 6000, circuits: 150, alloy: 1200 }, requires: ['colonization'], desc: '수송선과 교역 터미널로 행성 간 항로를 연결합니다.', effects: [{ type: 'unlockShip', id: 'freighter' }, { type: 'unlockBuilding', id: 'tradeTerminal' }, { type: 'feature', id: 'routes' }] }),

  // ── Stage 6
  T({ id: 'specialization', name: '행성 특화', branch: 'eco', stage: 6, cost: { research: 8000, circuits: 200 }, requires: ['interplanetaryLogistics'], desc: '각 행성에 특화 분야를 지정해 은하 전체를 강화합니다.', effects: [{ type: 'feature', id: 'specialization' }] }),
  T({ id: 'stationEngineering', name: '정거장 공학', branch: 'space', stage: 6, cost: { research: 9000, alloy: 2500, circuits: 250 }, requires: ['interplanetaryLogistics'], desc: '소행성대·성운 등에 우주 정거장을 건설합니다.', effects: [{ type: 'feature', id: 'stations' }] }),
  T({ id: 'quantumComputing', name: '양자 컴퓨팅', branch: 'science', stage: 6, cost: { research: 10000, crystal: 200 }, requires: ['interplanetaryLogistics'], desc: '양자 연구소를 건설합니다.', effects: [{ type: 'unlockBuilding', id: 'quantumLab' }] }),
  T({ id: 'exoticPhysics', name: '이색 물리학', branch: 'science', stage: 6, cost: { research: 12000, exotic: 10 }, requires: ['quantumComputing'], desc: '이색물질 수집기를 건설합니다.', effects: [{ type: 'unlockBuilding', id: 'exoticCollector' }] }),
  T({ id: 'warpTheory', name: '워프 이론', branch: 'space', stage: 6, cost: { research: 11000, exotic: 8, circuits: 300 }, requires: ['stationEngineering'], desc: '심우주 탐사선 해금, 우주선 속도 +50%, 탐사 범위 +120.', effects: [{ type: 'unlockShip', id: 'explorer' }, { type: 'shipSpeed', value: 0.5 }, { type: 'range', value: 120 }] }),
  T({ id: 'sharedResearch', name: '연구 네트워크', branch: 'science', stage: 6, cost: { research: 9000, circuits: 200 }, requires: ['interplanetaryLogistics'], desc: '연결된 행성마다 연구 생산 +10%.', effects: [] }),
  T({ id: 'stellarEngineering', name: '항성 공학', branch: 'space', stage: 6, key: true, cost: { research: 14000, exotic: 30, circuits: 600 }, requires: ['stationEngineering', 'exoticPhysics'], desc: '별의 힘을 다루는 기술. 항성 문명으로 진화합니다.', effects: [{ type: 'mult', res: 'all', value: 0.1 }] }),

  // ── Stage 7
  T({ id: 'megaEngineering', name: '거대 구조 공학', branch: 'space', stage: 7, cost: { research: 15000, exotic: 40 }, requires: ['stellarEngineering'], desc: '다이슨 링을 건설할 수 있습니다.', effects: [{ type: 'feature', id: 'megastructures' }, { type: 'unlockMega', id: 'dysonRing' }] }),
  T({ id: 'orbitalCities', name: '궤도 도시학', branch: 'eco', stage: 7, cost: { research: 18000, exotic: 50, bio: 20000 }, requires: ['megaEngineering'], desc: '궤도 메가시티를 건설할 수 있습니다.', effects: [{ type: 'unlockMega', id: 'orbitalMegacity' }] }),
  T({ id: 'gateTheory', name: '관문 이론', branch: 'science', stage: 7, cost: { research: 20000, exotic: 70 }, requires: ['megaEngineering', 'warpTheory'], desc: '항성 관문을 건설할 수 있습니다.', effects: [{ type: 'unlockMega', id: 'stellarGate' }] }),
  T({ id: 'fleetDoctrine', name: '함대 교리', branch: 'space', stage: 6, cost: { research: 9000, alloy: 1500, circuits: 200 }, requires: ['planetaryDefense'], desc: '구축함을 만들고, 함선을 강화하고 모듈을 달 수 있어요. 편대를 짜서 따로 보낼 수 있어요.', effects: [{ type: 'unlockShip', id: 'destroyer' }, { type: 'feature', id: 'modules' }] }),
  T({ id: 'heavyHulls', name: '중형 선체', branch: 'space', stage: 7, cost: { research: 18000, exotic: 40, circuits: 800 }, requires: ['fleetDoctrine', 'stellarEngineering'], desc: '순양함과 모함을 만들 수 있어요.', effects: [{ type: 'unlockShip', id: 'cruiser' }, { type: 'unlockShip', id: 'carrier' }] }),
  T({ id: 'warpGates', name: '워프 게이트', branch: 'science', stage: 7, cost: { research: 16000, exotic: 50, crystal: 600 }, requires: ['stellarEngineering', 'warpTheory'], desc: '워프 게이트를 지어 새 은하를 열 수 있어요. 탐사 메뉴의 은하 탭에서 지어요.', effects: [{ type: 'feature', id: 'warp' }, { type: 'range', value: 60 }] }),
  T({ id: 'galacticUnion', name: '은하 연합론', branch: 'slime', stage: 7, key: true, cost: { research: 30000, exotic: 150, circuits: 1500 }, requires: ['warpGates'], desc: '여러 은하를 하나로 묶는 연합. 은하 연합(8단계)으로 진화하기 위한 핵심 기술.', effects: [{ type: 'mult', res: 'all', value: 0.1 }] }),
  T({ id: 'nexusTheory', name: '넥서스 이론', branch: 'slime', stage: 7, cost: { research: 25000, exotic: 120 }, requires: ['orbitalCities', 'gateTheory'], desc: '모든 문명을 하나로 잇는 넥서스 코어를 건설할 수 있습니다.', effects: [{ type: 'unlockMega', id: 'nexusCore' }] }),
];

export const TECH_MAP: Record<string, TechDef> = Object.fromEntries(TECHS.map((t) => [t.id, t]));
