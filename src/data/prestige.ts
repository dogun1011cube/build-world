import type { ResMap } from './resources';

// ───────── 장기 목표 — 별의 씨앗(환생) · 영구 보너스 · 도전 모드 ─────────

/** 환생할 수 있는 최소 문명 단계 */
export const PRESTIGE_STAGE = 6;

export type PerkId = 'prod' | 'start' | 'build' | 'research' | 'slime' | 'offline' | 'explore' | 'market';

export interface PerkDef {
  id: PerkId;
  name: string;
  desc: string;
  icon: string;
  max: number;
  /** 레벨 lv(0부터)에서 다음 레벨 비용 */
  cost: (lv: number) => number;
  /** 레벨별 효과 설명 */
  effect: (lv: number) => string;
}

export const PERKS: Record<PerkId, PerkDef> = {
  prod: { id: 'prod', name: '별빛의 축복', desc: '모든 자원 생산이 늘어요.', icon: 'star', max: 10, cost: (l) => 3 + l * 2, effect: (l) => `모든 생산 +${l * 10}%` },
  start: { id: 'start', name: '넉넉한 출발', desc: '새로 시작할 때 자원을 더 가지고 시작해요.', icon: 'crate', max: 5, cost: (l) => 2 + l * 2, effect: (l) => (l ? `시작 자원 +광물 ${60 * l}, 바이오 ${60 * l}, 젤리 ${15 * l}, 연구 ${20 * l}` : '없음') },
  build: { id: 'build', name: '부지런한 손', desc: '건물 건설 시간이 줄어요.', icon: 'build', max: 4, cost: (l) => 3 + l * 3, effect: (l) => `건설 시간 -${l * 15}%` },
  research: { id: 'research', name: '고대의 지식', desc: '연구 비용이 줄어요.', icon: 'research', max: 5, cost: (l) => 3 + l * 3, effect: (l) => `연구 비용 -${l * 8}%` },
  slime: { id: 'slime', name: '오랜 친구들', desc: '새로 시작할 때 슬라임 친구가 더 있고, 부화 행운이 올라요.', icon: 'slime', max: 3, cost: (l) => 4 + l * 4, effect: (l) => `시작 슬라임 +${l}, 부화 행운 +${l * 10}%` },
  offline: { id: 'offline', name: '꿈속의 작업', desc: '오프라인 진행 한도가 늘어요.', icon: 'moon', max: 4, cost: (l) => 2 + l * 2, effect: (l) => `오프라인 진행 ${8 + l * 2}시간까지` },
  explore: { id: 'explore', name: '별지도의 기억', desc: '탐사 범위와 우주선 속도가 늘어요.', icon: 'galaxy', max: 3, cost: (l) => 4 + l * 3, effect: (l) => `탐사 범위 +${l * 40}, 우주선 속도 +${l * 10}%` },
  market: { id: 'market', name: '상인의 눈', desc: '시장 수수료와 해적 공물이 줄어요.', icon: 'market', max: 3, cost: (l) => 3 + l * 3, effect: (l) => `시장 수수료 -${l * 2}%p, 해적 공물 -${l * 15}%` },
};

export const PERK_ORDER: PerkId[] = ['prod', 'start', 'build', 'research', 'slime', 'offline', 'explore', 'market'];

/** '넉넉한 출발' 1레벨당 기본 시작 자원에 더하는 양 */
export const START_BONUS: ResMap = { minerals: 60, bio: 60, gel: 15, research: 20 };

export type ChallengeId = 'tiny' | 'lonely' | 'night' | 'poor' | 'rush';

export interface ChallengeDef {
  id: ChallengeId;
  name: string;
  desc: string;
  rule: string;
  icon: string;
  /** 목표 문명 단계 */
  goal: number;
  /** 제한 시간(게임 시간, 초) */
  limit?: number;
  reward: number;
}

export const CHALLENGES: Record<ChallengeId, ChallengeDef> = {
  tiny: { id: 'tiny', name: '작은 섬', desc: '섬이 정착지 크기 이상으로 넓어지지 않아요. 좁은 땅을 알뜰하게 써야 해요.', rule: '고향 섬 반경 최대 5.3', icon: 'planet', goal: 5, reward: 12 },
  lonely: { id: 'lonely', name: '외톨이 슬라임', desc: '야생 슬라임이 찾아오지 않고, 행성의 슬라임 수용량이 절반이에요.', rule: '야생 슬라임 없음 · 수용량 50%', icon: 'slime', goal: 5, reward: 12 },
  night: { id: 'night', name: '끝나지 않는 밤', desc: '해가 뜨지 않아요. 밤의 생산 효과가 계속 이어져요.', rule: '언제나 밤', icon: 'moon', goal: 5, reward: 10 },
  poor: { id: 'poor', name: '메마른 땅', desc: '모든 생산이 30% 줄어든 채로 시작해요.', rule: '모든 생산 -30%', icon: 'warn', goal: 5, reward: 14 },
  rush: { id: 'rush', name: '시간과의 경주', desc: '45분(게임 시간) 안에 우주 문명에 도달하세요. 시간이 지나면 도전은 실패하지만 게임은 계속돼요.', rule: '45분 안에 5단계', icon: 'bolt', goal: 5, limit: 45 * 60, reward: 16 },
};

export const CHALLENGE_ORDER: ChallengeId[] = ['tiny', 'lonely', 'night', 'poor', 'rush'];
