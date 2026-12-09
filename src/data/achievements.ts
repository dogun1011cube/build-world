import type { ResMap } from './resources';

export type AchCond =
  | { type: 'stat'; key: string; n: number }
  | { type: 'stage'; n: number }
  | { type: 'species'; n: number }
  | { type: 'rarity'; n: number }
  | { type: 'building'; id: string; n: number }
  | { type: 'buildings'; n: number }
  | { type: 'slimes'; n: number }
  | { type: 'planets'; n: number }
  | { type: 'connected'; n: number }
  | { type: 'routes'; n: number }
  | { type: 'stations'; n: number }
  | { type: 'megas'; n: number }
  | { type: 'mega'; id: string }
  | { type: 'techs'; n: number }
  | { type: 'artifacts'; n: number }
  | { type: 'explored'; n: number };

export interface AchievementDef {
  id: string;
  name: string;
  desc: string;
  cond: AchCond;
  reward: ResMap;
  major?: boolean;
}

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'gatherer', name: '첫 발걸음', desc: '직접 자원을 10번 채집하기', cond: { type: 'stat', key: 'gathers', n: 10 }, reward: { gel: 8, bio: 10 } },
  { id: 'firstBuilding', name: '첫 번째 건물', desc: '건물 1개 건설하기', cond: { type: 'stat', key: 'built', n: 1 }, reward: { minerals: 20, bio: 20 } },
  { id: 'newFriend', name: '새 친구', desc: '슬라임 2마리와 함께하기', cond: { type: 'slimes', n: 2 }, reward: { gel: 15 } },
  { id: 'settlement', name: '작은 마을', desc: '정착지 단계에 도달하기', cond: { type: 'stage', n: 2 }, reward: { research: 30, gel: 20 }, major: true },
  { id: 'firstHatch', name: '첫 부화', desc: '부화장에서 슬라임 부화시키기', cond: { type: 'stat', key: 'hatched', n: 1 }, reward: { gel: 30 } },
  { id: 'rareSlime', name: '희귀한 만남', desc: '희귀 등급 이상의 슬라임 발견하기', cond: { type: 'rarity', n: 2 }, reward: { research: 150, gel: 80 }, major: true },
  { id: 'firstFactory', name: '첫 자동화 공장', desc: '제련 공장 건설하기', cond: { type: 'building', id: 'factory', n: 1 }, reward: { alloy: 40, energy: 200 }, major: true },
  { id: 'industrial', name: '산업 혁명', desc: '산업 문명 단계에 도달하기', cond: { type: 'stage', n: 3 }, reward: { minerals: 500, research: 100 }, major: true },
  { id: 'firstEvolution', name: '진화의 순간', desc: '슬라임을 처음으로 진화시키기', cond: { type: 'stat', key: 'evolved', n: 1 }, reward: { gel: 150 } },
  { id: 'collector5', name: '슬라임 수집가', desc: '슬라임 5종 발견하기', cond: { type: 'species', n: 5 }, reward: { gel: 200, research: 200 } },
  { id: 'city', name: '빛나는 도시', desc: '행성 도시 단계에 도달하기', cond: { type: 'stage', n: 4 }, reward: { alloy: 200, research: 500 }, major: true },
  { id: 'firstFusion', name: '융합 실험', desc: '슬라임 융합 성공하기', cond: { type: 'stat', key: 'fused', n: 1 }, reward: { crystal: 30, gel: 300 }, major: true },
  { id: 'landmark', name: '랜드마크', desc: '아콜로지 타워 건설하기', cond: { type: 'building', id: 'arcology', n: 1 }, reward: { circuits: 30, alloy: 300 } },
  { id: 'spacefaring', name: '별을 향해', desc: '우주 문명 단계에 도달하기', cond: { type: 'stage', n: 5 }, reward: { circuits: 60, alloy: 600 }, major: true },
  { id: 'firstLaunch', name: '첫 발사', desc: '첫 탐사선 발사하기', cond: { type: 'stat', key: 'launches', n: 1 }, reward: { research: 1000 }, major: true },
  { id: 'explorer3', name: '미지의 항해자', desc: '은하 좌표 3곳 탐사하기', cond: { type: 'explored', n: 3 }, reward: { circuits: 40, crystal: 40 } },
  { id: 'firstColony', name: '두 번째 고향', desc: '첫 식민지 건설하기', cond: { type: 'planets', n: 2 }, reward: { alloy: 1000, bio: 2000 }, major: true },
  { id: 'firstRoute', name: '별의 길', desc: '첫 행성간 항로 연결하기', cond: { type: 'routes', n: 1 }, reward: { circuits: 100 }, major: true },
  { id: 'connect3', name: '세 개의 세계', desc: '행성 3개를 항로로 연결하기', cond: { type: 'connected', n: 3 }, reward: { exotic: 10, circuits: 200 }, major: true },
  { id: 'interplanetary', name: '행성간 문명', desc: '행성간 문명 단계에 도달하기', cond: { type: 'stage', n: 6 }, reward: { exotic: 5, crystal: 300 }, major: true },
  { id: 'station', name: '우주의 등대', desc: '우주 정거장 건설하기', cond: { type: 'stations', n: 1 }, reward: { exotic: 10 } },
  { id: 'legend', name: '전설의 슬라임', desc: '전설 등급 슬라임 발견하기', cond: { type: 'rarity', n: 4 }, reward: { exotic: 20, gel: 2000 }, major: true },
  { id: 'stellar', name: '항성 문명', desc: '항성 문명 단계에 도달하기', cond: { type: 'stage', n: 7 }, reward: { exotic: 30 }, major: true },
  { id: 'firstMega', name: '거대한 업적', desc: '첫 거대 구조물 완성하기', cond: { type: 'megas', n: 1 }, reward: { exotic: 50, circuits: 1000 }, major: true },
  { id: 'nexus', name: '은하 문명', desc: '넥서스 코어로 은하를 하나로 잇기', cond: { type: 'mega', id: 'nexusCore' }, reward: { exotic: 200 }, major: true },
  { id: 'scholar', name: '학자의 길', desc: '기술 20개 연구하기', cond: { type: 'techs', n: 20 }, reward: { research: 5000 } },
  { id: 'firstContact', name: '첫 접촉', desc: '외계 슬라임 문명과 처음 만나기', cond: { type: 'stat', key: 'contacts', n: 1 }, reward: { research: 2000, crystal: 60 }, major: true },
  { id: 'diplomat', name: '은하 외교관', desc: '외계 문명과 조약 3번 맺기', cond: { type: 'stat', key: 'treaties', n: 3 }, reward: { circuits: 300, exotic: 10 } },
  { id: 'alliance', name: '굳건한 동맹', desc: '외계 문명과 동맹 맺기', cond: { type: 'stat', key: 'alliances', n: 1 }, reward: { exotic: 15 } },
  { id: 'trader', name: '별빛 상인', desc: '외계 문명과 20번 교역하기', cond: { type: 'stat', key: 'alienTrades', n: 20 }, reward: { alloy: 1500 } },
  { id: 'defender', name: '행성 수호자', desc: '해적 습격을 3번 막아내기', cond: { type: 'stat', key: 'raidsWon', n: 3 }, reward: { alloy: 1200, circuits: 120 } },
  { id: 'bossFirst', name: '거인 사냥꾼', desc: '거대 천체 하나 쓰러뜨리기', cond: { type: 'stat', key: 'bossKills', n: 1 }, reward: { exotic: 20 }, major: true },
  { id: 'bossAll', name: '은하의 수호자', desc: '거대 천체 3개 모두 쓰러뜨리기', cond: { type: 'stat', key: 'bossKills', n: 3 }, reward: { exotic: 80 }, major: true },
  { id: 'rebirth', name: '별의 씨앗', desc: '문명을 별빛으로 돌려보내고 새로 시작하기', cond: { type: 'stat', key: 'rebirths', n: 1 }, reward: { gel: 50, minerals: 100 }, major: true },
  { id: 'challenger', name: '도전자', desc: '도전 모드 하나 해내기', cond: { type: 'stat', key: 'challengesDone', n: 1 }, reward: { research: 1500, gel: 300 } },
  { id: 'friendly', name: '첫 친구', desc: '친구 코드로 친구 추가하기', cond: { type: 'stat', key: 'friends', n: 1 }, reward: { gel: 80, bio: 200 } },
  { id: 'generous', name: '마음 부자', desc: '친구에게 선물 10번 보내기', cond: { type: 'stat', key: 'giftsSent', n: 10 }, reward: { gel: 300, research: 600 } },
  { id: 'slimeSwap', name: '슬라임 교환', desc: '친구와 슬라임 주고받기', cond: { type: 'stat', key: 'slimeTrades', n: 1 }, reward: { gel: 200 } },
  { id: 'tourist', name: '행성 여행자', desc: '다른 사람의 행성 5번 구경하기', cond: { type: 'stat', key: 'visits', n: 5 }, reward: { minerals: 500, bio: 500 } },
  { id: 'archaeologist', name: '고고학자', desc: '유물 5개 발견하기', cond: { type: 'artifacts', n: 5 }, reward: { exotic: 15 } },
  { id: 'metropolis', name: '대도시', desc: '모든 행성에 건물 50개 짓기', cond: { type: 'buildings', n: 50 }, reward: { alloy: 1500 } },
  { id: 'slimeNation', name: '슬라임 왕국', desc: '슬라임 30마리와 함께하기', cond: { type: 'slimes', n: 30 }, reward: { gel: 3000 } },
  { id: 'warpFirst', name: '은하 너머로', desc: '워프 게이트로 새 은하 열기', cond: { type: 'stat', key: 'galaxies', n: 1 }, reward: { exotic: 40, research: 8000 }, major: true },
  { id: 'warpAll', name: '은하 개척자', desc: '새 은하 4개 열기', cond: { type: 'stat', key: 'galaxies', n: 4 }, reward: { exotic: 150 } },
  { id: 'pirateHunter', name: '해적 사냥꾼', desc: '해적 기지 3곳 무너뜨리기', cond: { type: 'stat', key: 'pirateBases', n: 3 }, reward: { alloy: 5000, circuits: 600 } },
  { id: 'cometCatcher', name: '혜성 사냥', desc: '사라지기 전에 혜성 탐사하기', cond: { type: 'stat', key: 'cometsCaught', n: 1 }, reward: { gel: 1500, exotic: 10 } },
  { id: 'relicHunter', name: '은하의 보물', desc: '은하 유물 3개 찾기', cond: { type: 'stat', key: 'relics', n: 3 }, reward: { exotic: 100 }, major: true },
  { id: 'shipwright', name: '조선소의 장인', desc: '함선 강화 10번 하기', cond: { type: 'stat', key: 'shipUpgrades', n: 10 }, reward: { alloy: 6000 } },
  { id: 'union', name: '은하 연합', desc: '은하 연합 단계에 도달하기', cond: { type: 'stage', n: 8 }, reward: { exotic: 300 }, major: true },
  { id: 'pvpFirst', name: '첫 승전', desc: '함대전에서 처음 이기기', cond: { type: 'stat', key: 'pvpWins', n: 1 }, reward: { alloy: 3000, circuits: 400 } },
  { id: 'admiral', name: '제독', desc: '함대전 10번 이기기', cond: { type: 'stat', key: 'pvpWins', n: 10 }, reward: { exotic: 60, crystal: 2000 }, major: true },
  { id: 'bulwark', name: '난공불락', desc: '받은 공격을 5번 막아 내기', cond: { type: 'stat', key: 'pvpDefWins', n: 5 }, reward: { alloy: 6000, crystal: 1500 } },
  { id: 'avenger', name: '되갚아 주마', desc: '복수전 한 번 치르기', cond: { type: 'stat', key: 'pvpRevenge', n: 1 }, reward: { circuits: 800 } },
  { id: 'allyJoin', name: '한 깃발 아래', desc: '연맹에 들어가거나 만들기', cond: { type: 'stat', key: 'allianceJoined', n: 1 }, reward: { alloy: 2000, circuits: 300 } },
  { id: 'allyBoss', name: '공동 전선', desc: '연맹 보스 처치 보상 받기', cond: { type: 'stat', key: 'allyBosses', n: 1 }, reward: { crystal: 1500, exotic: 20 } },
  { id: 'goldLeague', name: '황금의 함대', desc: '랭크 시즌 골드 리그 도달', cond: { type: 'stat', key: 'bestLeague', n: 2 }, reward: { exotic: 40 } },
  { id: 'diamondLeague', name: '은하의 별', desc: '랭크 시즌 다이아 리그 도달', cond: { type: 'stat', key: 'bestLeague', n: 4 }, reward: { exotic: 120 }, major: true },
  { id: 'collectorAll', name: '완벽한 도감', desc: '슬라임 17종 모두 발견하기', cond: { type: 'species', n: 17 }, reward: { exotic: 100 }, major: true },
];
