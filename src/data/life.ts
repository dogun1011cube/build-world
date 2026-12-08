import type { ResMap, ResourceId } from './resources';
import type { Affinity } from './slimes';
import type { BiomeId } from './planets';

// ───────────────────────── 낮과 밤 ─────────────────────────

/** 하루 길이 (게임 초) — 6분에 한 번 해가 뜨고 집니다 */
export const DAY_LEN = 360;
/** 하루 중 밤이 시작되는 지점 (0~1) */
export const NIGHT_START = 0.62;
/** 밤이 끝나는 지점 */
export const NIGHT_END = 0.94;

/** 낮·밤의 생산 효과 */
export const DAY_EFFECT: ResMap = { bio: 0.1 };
export const NIGHT_EFFECT: ResMap = { research: 0.15, energy: -0.1 };

// ───────────────────────── 날씨 ─────────────────────────

export type WeatherId = 'clear' | 'rain' | 'storm' | 'snow' | 'sandstorm' | 'aurora' | 'slimeRain' | 'meteor';

export interface WeatherDef {
  id: WeatherId;
  name: string;
  icon: string;
  desc: string;
  /** 자원별 생산 보정 (+0.25 = +25%) */
  effect: Partial<Record<ResourceId, number>>;
  /** 밤에만 올 수 있음 */
  nightOnly?: boolean;
  /** 슬라임들이 우산을 씀 */
  wet?: boolean;
  /** 궂은 날씨 — 용감한 슬라임은 오히려 힘이 남 */
  harsh?: boolean;
  dur: [number, number];
}

export const WEATHERS: Record<WeatherId, WeatherDef> = {
  clear: { id: 'clear', name: '맑음', icon: 'sun', desc: '구름 한 점 없는 하늘.', effect: {}, dur: [90, 200] },
  rain: { id: 'rain', name: '비', icon: 'rain', desc: '촉촉한 비가 내려 식물이 쑥쑥 자라요.', effect: { bio: 0.25, gel: 0.1, energy: -0.1 }, wet: true, dur: [60, 140] },
  storm: { id: 'storm', name: '뇌우', icon: 'storm', desc: '번개가 에너지를 채워 주지만 슬라임들은 조금 무서워해요.', effect: { energy: 0.4, bio: 0.1 }, wet: true, harsh: true, dur: [45, 90] },
  snow: { id: 'snow', name: '눈', icon: 'snow', desc: '하얀 눈이 쌓여 크리스탈이 잘 맺혀요.', effect: { crystal: 0.25, research: 0.05, bio: -0.2 }, wet: true, dur: [70, 150] },
  sandstorm: { id: 'sandstorm', name: '모래폭풍', icon: 'wind', desc: '모래 속에 섞인 광물을 거둬들여요. 시야가 흐려 연구는 더뎌요.', effect: { minerals: 0.25, alloy: 0.1, research: -0.15 }, harsh: true, dur: [45, 100] },
  aurora: { id: 'aurora', name: '오로라', icon: 'aurora', desc: '밤하늘의 빛 커튼이 연구에 영감을 줘요.', effect: { research: 0.35, crystal: 0.1 }, nightOnly: true, dur: [60, 120] },
  slimeRain: { id: 'slimeRain', name: '슬라임 비', icon: 'gel', desc: '하늘에서 말랑한 젤리가 쏟아져요! 야생 슬라임이 자주 나타나요.', effect: { gel: 1 }, wet: true, dur: [40, 80] },
  meteor: { id: 'meteor', name: '유성우', icon: 'meteor', desc: '별똥별이 떨어져요. 땅에 떨어진 운석 조각을 눌러 주워요!', effect: { research: 0.1 }, nightOnly: true, dur: [50, 90] },
};

/** 생물군계별 날씨 가중치 */
export const BIOME_WEATHER: Record<BiomeId, Partial<Record<WeatherId, number>>> = {
  verdant: { clear: 48, rain: 26, storm: 8, slimeRain: 4, meteor: 7, aurora: 2 },
  forest: { clear: 34, rain: 38, storm: 12, slimeRain: 6, meteor: 5 },
  desert: { clear: 52, sandstorm: 30, storm: 5, meteor: 10 },
  ocean: { clear: 36, rain: 34, storm: 18, slimeRain: 6, meteor: 5 },
  volcanic: { clear: 40, storm: 22, sandstorm: 18, meteor: 16 },
  ice: { clear: 28, snow: 40, aurora: 22, meteor: 8 },
  crystal: { clear: 40, snow: 14, aurora: 26, meteor: 18 },
  mechanical: { clear: 44, storm: 20, sandstorm: 18, meteor: 14, rain: 6 },
};

// ───────────────────────── 슬라임 성격 ─────────────────────────

export type TraitId = 'diligent' | 'lazy' | 'curious' | 'glutton' | 'nightOwl' | 'sunny' | 'brave' | 'social' | 'lucky';

export interface TraitDef {
  id: TraitId;
  name: string;
  desc: string;
  color: string;
}

export const TRAITS: Record<TraitId, TraitDef> = {
  diligent: { id: 'diligent', name: '부지런함', desc: '건물 작업 효율 +15%', color: '#ffd56a' },
  lazy: { id: 'lazy', name: '느긋함', desc: '작업 효율 −10%, 대신 스스로 만드는 생산 +40%', color: '#b8c4ff' },
  curious: { id: 'curious', name: '호기심', desc: '경험치 +50%', color: '#7ff0ff' },
  glutton: { id: 'glutton', name: '먹보', desc: '먹이·간식 비용 −30%, 간식을 먹으면 기분이 두 배로 좋아져요', color: '#ff9f7a' },
  nightOwl: { id: 'nightOwl', name: '올빼미', desc: '밤에 작업 효율 +30%, 낮에는 −5%', color: '#c78bff' },
  sunny: { id: 'sunny', name: '햇살', desc: '낮에 작업 효율 +15%, 밤에는 −15%', color: '#ffe680' },
  brave: { id: 'brave', name: '용감함', desc: '궂은 날씨에 작업 효율 +25%, 기분이 떨어지지 않아요', color: '#ff7a7a' },
  social: { id: 'social', name: '사교적', desc: '같은 건물 동료 1마리마다 작업 효율 +5% (최대 +15%)', color: '#9cff8a' },
  lucky: { id: 'lucky', name: '행운', desc: '운석 조각 보상 ×1.5, 탐사 사건 성공 확률 +5%p (행성마다)', color: '#7ee08a' },
};

export const TRAIT_ORDER = Object.keys(TRAITS) as TraitId[];

// ───────────────────────── 기분 ─────────────────────────

export const MOOD_TIERS: { min: number; name: string; mult: number; color: string; face: string }[] = [
  { min: 80, name: '신남', mult: 1.1, color: '#9cff8a', face: '♪' },
  { min: 50, name: '보통', mult: 1, color: '#e6ecf5', face: '·' },
  { min: 30, name: '시무룩', mult: 0.92, color: '#ffd56a', face: '…' },
  { min: 0, name: '지침', mult: 0.85, color: '#ff8a7a', face: '×' },
];

export function moodTier(m: number) {
  return MOOD_TIERS.find((t) => m >= t.min) ?? MOOD_TIERS[MOOD_TIERS.length - 1];
}

/** 간식 — 바이오로 만든 젤리 과자 */
export const SNACK_COST: ResMap = { bio: 8 };
export const SNACK_MOOD = 25;

// ───────────────────────── 숙련도 ─────────────────────────

export const MASTERY: { secs: number; name: string; bonus: number }[] = [
  { secs: 0, name: '견습', bonus: 0 },
  { secs: 600, name: '숙련', bonus: 0.05 },
  { secs: 3600, name: '전문가', bonus: 0.12 },
  { secs: 14400, name: '장인', bonus: 0.2 },
  { secs: 43200, name: '전설', bonus: 0.3 },
];

export function masteryTier(secs: number): number {
  let t = 0;
  for (let i = 0; i < MASTERY.length; i++) if (secs >= MASTERY[i].secs) t = i;
  return t;
}

export const JOB_NAMES: Record<Affinity, string> = {
  gather: '채집',
  mining: '채굴',
  energy: '발전',
  bio: '재배',
  research: '연구',
  industry: '제작',
  space: '항해',
  habitat: '살림',
  explore: '탐험',
};

// ───────────────────────── 탐사 사건 ─────────────────────────

export type EventOutcome =
  | { kind: 'res'; res: ResMap; text: string }
  | { kind: 'slime'; text: string }
  | { kind: 'artifact'; text: string }
  | { kind: 'nothing'; text: string };

export interface EventChoice {
  label: string;
  hint: string;
  /** 고르기 전에 내야 하는 자원 (링 배수 적용) */
  cost?: ResMap;
  /** 성공 확률 (행운 보정 전) */
  chance: number;
  win: EventOutcome;
  lose?: EventOutcome;
}

export interface ExpEventDef {
  id: string;
  title: string;
  text: string;
  icon: string;
  choices: EventChoice[];
}

/** 보상 수치는 탐사지 고리(ring) 배수가 곱해집니다 */
export const EXP_EVENTS: ExpEventDef[] = [
  {
    id: 'capsule', title: '떠다니는 캡슐', icon: 'egg',
    text: '탐사선 옆으로 오래된 생명 캡슐이 떠내려왔어요. 안에서 무언가 꿈틀거려요.',
    choices: [
      { label: '열어 본다', hint: '슬라임이 있을지도…', chance: 0.55, win: { kind: 'slime', text: '캡슐 안에서 잠자던 슬라임이 깨어나 친구가 되었어요!' }, lose: { kind: 'res', res: { gel: 40 }, text: '빈 캡슐이었지만 젤리가 조금 남아 있었어요.' } },
      { label: '연구용으로 가져간다', hint: '확실한 연구 자료', chance: 1, win: { kind: 'res', res: { research: 220 }, text: '캡슐 구조를 분석해 연구 자료를 얻었어요.' } },
    ],
  },
  {
    id: 'asteroidStorm', title: '소행성 폭풍', icon: 'minerals',
    text: '귀환 경로에 소행성 폭풍이 몰아쳐요. 돌덩이 사이로 반짝이는 광맥이 보여요.',
    choices: [
      { label: '뚫고 지나가며 캔다', hint: '성공하면 광물·합금 대박', chance: 0.5, win: { kind: 'res', res: { minerals: 600, alloy: 60 }, text: '아슬아슬하게 빠져나오며 광맥을 통째로 실어 왔어요!' }, lose: { kind: 'res', res: { minerals: 80 }, text: '선체가 긁혀 대부분 놓쳤지만 부스러기는 건졌어요.' } },
      { label: '돌아서 간다', hint: '안전하게', chance: 1, win: { kind: 'res', res: { minerals: 160 }, text: '천천히 돌아오며 떠다니는 광석을 주웠어요.' } },
    ],
  },
  {
    id: 'signal', title: '수수께끼 신호', icon: 'research',
    text: '규칙적인 신호가 잡혔어요. 누군가 부르는 걸까요?',
    choices: [
      { label: '신호를 따라간다', hint: '유물이 있을지도', chance: 0.35, win: { kind: 'artifact', text: '신호의 근원에서 고대 유물을 찾아냈어요!' }, lose: { kind: 'res', res: { research: 160 }, text: '오래된 등대였어요. 신호 기록만 챙겼어요.' } },
      { label: '기록만 해 둔다', hint: '연구 자료', chance: 1, win: { kind: 'res', res: { research: 120, crystal: 6 }, text: '신호를 녹음해 두었어요. 연구자들이 좋아해요.' } },
    ],
  },
  {
    id: 'merchant', title: '떠돌이 상인', icon: 'ship',
    text: '작은 상선이 다가와 거래를 제안해요. "광물을 주면 크리스탈을 드리죠!"',
    choices: [
      { label: '거래한다', hint: '광물 → 크리스탈', cost: { minerals: 300 }, chance: 1, win: { kind: 'res', res: { crystal: 30 }, text: '상인이 반짝이는 크리스탈을 건넸어요.' } },
      { label: '젤리로 흥정한다', hint: '젤리 → 회로', cost: { gel: 120 }, chance: 0.7, win: { kind: 'res', res: { circuits: 18 }, text: '젤리를 좋아하는 상인이었어요! 회로를 받았어요.' }, lose: { kind: 'nothing', text: '상인이 젤리만 받아먹고 도망갔어요…' } },
      { label: '정중히 거절', hint: '아무 일도 없어요', chance: 1, win: { kind: 'nothing', text: '상인이 손을 흔들며 떠났어요.' } },
    ],
  },
  {
    id: 'wildPack', title: '우주 슬라임 무리', icon: 'slime',
    text: '작은 슬라임 무리가 탐사선을 따라와요. 배가 고파 보여요.',
    choices: [
      { label: '젤리로 꾀어 본다', hint: '한 마리가 따라올지도', cost: { gel: 80 }, chance: 0.7, win: { kind: 'slime', text: '젤리를 먹은 슬라임 한 마리가 짐칸에 폴짝 올라탔어요!' }, lose: { kind: 'res', res: { research: 80 }, text: '젤리만 먹고 흩어졌지만 생태를 관찰했어요.' } },
      { label: '관찰만 한다', hint: '연구 자료', chance: 1, win: { kind: 'res', res: { research: 140 }, text: '무리의 습성을 기록했어요.' } },
    ],
  },
  {
    id: 'wreck', title: '고대 난파선', icon: 'circuits',
    text: '거대한 난파선이 잠들어 있어요. 깊이 들어갈수록 위험하지만 값진 것이 있을 거예요.',
    choices: [
      { label: '깊숙이 조사한다', hint: '회로·이색물질', chance: 0.45, win: { kind: 'res', res: { circuits: 40, exotic: 2 }, text: '중앙 제어실에서 온전한 회로와 이색물질을 회수했어요!' }, lose: { kind: 'res', res: { alloy: 40 }, text: '통로가 무너져 겉껍데기만 뜯어 왔어요.' } },
      { label: '겉에서 고철만 줍는다', hint: '합금', chance: 1, win: { kind: 'res', res: { alloy: 90 }, text: '쓸 만한 합금 판을 떼어 왔어요.' } },
    ],
  },
  {
    id: 'nebulaStorm', title: '성운 폭풍', icon: 'energy',
    text: '빛나는 성운 폭풍이 다가와요. 에너지를 모을 수 있지만 장비가 버틸지 모르겠어요.',
    choices: [
      { label: '돛을 펴고 모은다', hint: '에너지 대량', chance: 0.6, win: { kind: 'res', res: { energy: 900, crystal: 10 }, text: '폭풍의 에너지를 가득 담아 왔어요!' }, lose: { kind: 'res', res: { energy: 150 }, text: '돛이 찢어져 조금만 담았어요.' } },
      { label: '피해 간다', hint: '안전하게', chance: 1, win: { kind: 'res', res: { energy: 200 }, text: '가장자리에서 조금 모았어요.' } },
    ],
  },
];

// ───────────────────────── 미션 ─────────────────────────

export interface MissionDef {
  id: string;
  /** 진행도를 재는 통계 키 */
  stat: string;
  text: string;
  /** 단계(stage)에 따른 목표량 */
  need: (stage: number) => number;
  minStage?: number;
  /** 주간 미션 전용 */
  weekly?: boolean;
}

const s2 = (k: number) => (st: number) => Math.round(k * Math.pow(st, 1.6));

export const MISSIONS: MissionDef[] = [
  { id: 'gather', stat: 'gathers', text: '자원 {n}번 채집하기', need: (st) => 25 + st * 5 },
  { id: 'build', stat: 'built', text: '건물 {n}개 짓기', need: (st) => 2 + Math.floor(st / 2) },
  { id: 'upgrade', stat: 'upgrades', text: '건물 {n}번 업그레이드', need: (st) => 2 + Math.floor(st / 2), minStage: 2 },
  { id: 'hatch', stat: 'hatched', text: '슬라임 {n}마리 부화', need: () => 2 },
  { id: 'snack', stat: 'snacks', text: '슬라임에게 간식 {n}번 주기', need: () => 6 },
  { id: 'fragment', stat: 'fragments', text: '운석 조각 {n}개 줍기', need: () => 3 },
  { id: 'wild', stat: 'befriended', text: '야생 슬라임 {n}마리와 친구 되기', need: () => 1 },
  { id: 'minerals', stat: 'prod_minerals', text: '광물 {n} 생산', need: s2(400) },
  { id: 'bio', stat: 'prod_bio', text: '바이오 {n} 생산', need: s2(350) },
  { id: 'energy', stat: 'prod_energy', text: '에너지 {n} 생산', need: s2(300), minStage: 2 },
  { id: 'research', stat: 'prod_research', text: '연구 {n} 생산', need: s2(160), minStage: 2 },
  { id: 'alloy', stat: 'prod_alloy', text: '합금 {n} 생산', need: s2(14), minStage: 3 },
  { id: 'launch', stat: 'launches', text: '탐사선 {n}번 보내기', need: () => 3, minStage: 5 },
  { id: 'event', stat: 'events', text: '탐사 사건 {n}번 해결', need: () => 2, minStage: 5 },
  { id: 'trade', stat: 'trades', text: '시장에서 {n}번 교환하기', need: () => 3, minStage: 2 },
  { id: 'plant', stat: 'planted', text: '나무나 꽃 {n}그루 심기', need: () => 5 },
  { id: 'decor', stat: 'decor', text: '장식물 {n}개 놓기', need: () => 2 },
  { id: 'gift', stat: 'gifts', text: '외계 문명에 선물 {n}번 보내기', need: () => 2, minStage: 5 },
  { id: 'alienTrade', stat: 'alienTrades', text: '외계 문명과 {n}번 교역하기', need: () => 3, minStage: 5 },
  // 주간
  { id: 'w_build', stat: 'built', text: '건물 {n}개 짓기', need: (st) => 10 + st * 2, weekly: true },
  { id: 'w_hatch', stat: 'hatched', text: '슬라임 {n}마리 부화', need: () => 8, weekly: true },
  { id: 'w_gel', stat: 'prod_gel', text: '젤리 {n} 생산', need: s2(1500), weekly: true },
  { id: 'w_res', stat: 'prod_research', text: '연구 {n} 생산', need: s2(2000), weekly: true, minStage: 2 },
  { id: 'w_frag', stat: 'fragments', text: '운석 조각 {n}개 줍기', need: () => 15, weekly: true },
  { id: 'w_snack', stat: 'snacks', text: '간식 {n}번 주기', need: () => 30, weekly: true },
  { id: 'w_launch', stat: 'launches', text: '탐사선 {n}번 보내기', need: () => 15, weekly: true, minStage: 5 },
  { id: 'w_trade', stat: 'trades', text: '시장에서 {n}번 교환하기', need: () => 12, weekly: true, minStage: 2 },
  { id: 'w_decor', stat: 'decor', text: '장식물 {n}개 놓기', need: () => 8, weekly: true },
  { id: 'w_road', stat: 'roads', text: '길 {n}칸 깔기', need: () => 25, weekly: true, minStage: 2 },
  { id: 'w_alien', stat: 'alienTrades', text: '외계 문명과 {n}번 교역하기', need: () => 12, weekly: true, minStage: 5 },
  { id: 'w_boss', stat: 'bossHits', text: '거대 천체를 {n}번 공격하기', need: () => 5, weekly: true, minStage: 5 },
];

export const DAILY_COUNT = 3;
export const WEEKLY_COUNT = 2;

/** 미션 보상 — 단계가 오를수록 커짐 */
export function missionReward(stage: number, weekly: boolean): ResMap {
  const k = Math.pow(stage, 1.5) * (weekly ? 5 : 1);
  const r: ResMap = { gel: Math.round(30 * k), bio: Math.round(40 * k), minerals: Math.round(40 * k) };
  if (stage >= 2) r.research = Math.round(25 * k);
  if (stage >= 3) r.alloy = Math.round(3 * k);
  if (stage >= 5) r.circuits = Math.round(0.6 * k);
  return r;
}
