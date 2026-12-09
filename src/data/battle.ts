/**
 * 함대전 — 친구의 방어 스냅샷을 상대로 하는 비동기 전투의 수치.
 * 전투는 공격하는 쪽 기기에서 시드로 계산하고, 같은 입력과 시드로 다시 돌리면 똑같이 재생돼요.
 */
import type { TraitId } from './life';
import type { ResMap } from './resources';

export type Formation = 'charge' | 'encircle' | 'defend';

export interface FormationDef {
  id: Formation;
  name: string;
  desc: string;
  /** 공격력 배수 */
  atk: number;
  /** 내구도 배수 */
  hp: number;
  /** 치명타 확률 +%p */
  crit: number;
  /** 받는 피해 감소 */
  guard: number;
  /** 이 진형이 이기는 진형 */
  beats: Formation;
  /** 노리는 적 */
  aim: 'strong' | 'weak' | 'random';
}

export const FORMATIONS: Record<Formation, FormationDef> = {
  charge: { id: 'charge', name: '돌격', desc: '공격력 +25%, 내구도 −15%. 가장 센 적부터 노려요. 포위에 강해요.', atk: 1.25, hp: 0.85, crit: 0, guard: 0, beats: 'encircle', aim: 'strong' },
  encircle: { id: 'encircle', name: '포위', desc: '치명타 +15%p. 가장 약해진 적을 마무리해요. 방어에 강해요.', atk: 1, hp: 1, crit: 0.15, guard: 0, beats: 'defend', aim: 'weak' },
  defend: { id: 'defend', name: '방어', desc: '내구도 +30%, 받는 피해 −10%, 공격력 −10%. 돌격에 강해요.', atk: 0.9, hp: 1.3, crit: 0, guard: 0.1, beats: 'charge', aim: 'random' },
};

export const FORMATION_ORDER: Formation[] = ['charge', 'encircle', 'defend'];
/** 진형 상성에서 이긴 쪽이 주는 피해 배수 */
export const FORMATION_EDGE = 1.15;

/** 함장 슬라임의 성격별 전투 보너스 */
export interface CaptainBonus {
  text: string;
  atk?: number;
  hp?: number;
  crit?: number;
  dodge?: number;
  shield?: number;
  /** 1라운드 피해 배수 보너스 */
  first?: number;
  /** 라운드마다 회복(최대 내구도 비율) */
  heal?: number;
  /** 함선 1척마다 공격력 (최대 perMax) */
  per?: number;
}

export const CAPTAIN: Record<TraitId, CaptainBonus> = {
  diligent: { text: '공격력 +12%', atk: 0.12 },
  lazy: { text: '내구도 +15%', hp: 0.15 },
  curious: { text: '첫 라운드 피해 +40%', first: 0.4 },
  glutton: { text: '라운드마다 내구도 4% 회복', heal: 0.04 },
  nightOwl: { text: '치명타 +10%p', crit: 0.1 },
  sunny: { text: '보호막 +8%p', shield: 0.08 },
  brave: { text: '공격력·내구도 +7%', atk: 0.07, hp: 0.07 },
  social: { text: '함선 1척마다 공격력 +2% (최대 +16%)', per: 0.02 },
  lucky: { text: '회피 +8%p', dodge: 0.08 },
};
export const CAPTAIN_PER_MAX = 0.16;
/** 함장 레벨 1당 공격력·내구도 (최대) */
export const CAPTAIN_LV = 0.005;
export const CAPTAIN_LV_MAX = 0.25;
/** 진화 단계마다 */
export const CAPTAIN_EVO = 0.04;

export const BATTLE = {
  rounds: 8,
  baseCrit: 0.05,
  critMult: 1.6,
  baseDodge: 0.03,
  /** 미끼 위성이 살아 있으면 공격이 미끼로 빨려 갈 확률 */
  decoyPull: 0.45,
  /** 스냅샷에 담는 최대 함선 수 */
  maxShips: 12,
  maxDecoys: 5,
};

/** 방어 포탑의 전투 수치 */
export const TOWER = { atk: 40, hp: 420, perLv: 0.5, perSlime: 0.25, shield: 0.1 };

/** 미끼 위성 — 공격하지 않고 적의 포화를 끌어당겨요 */
export const DECOY = { hp: 260, perStage: 0.6 };
export function decoyCost(n: number): ResMap {
  const k = Math.pow(1.6, n);
  return { alloy: Math.round(400 * k), circuits: Math.round(40 * k), energy: Math.round(500 * k) };
}

/** 친선전·공격 규칙 */
export const PVP = {
  /** 공격하거나 공격받을 수 있는 최소 문명 단계 (초반 보호) */
  minStage: 5,
  /** 같은 상대를 하루에 공격할 수 있는 횟수 */
  perTarget: 3,
  /** 하루에 보상을 받는 공격 횟수 */
  rewardedAttacks: 10,
  /** 하루에 보상을 받는 방어 횟수 */
  rewardedDefenses: 6,
  /** 공격한 뒤 평화 모드를 켤 수 있을 때까지 (밀리초) */
  peaceLock: 6 * 3600_000,
  /** 복수 보상 배수 */
  revenge: 1.3,
  /** 졌을 때 위로 보상 */
  lossShare: 0.25,
  /** 방어에 성공했을 때 */
  defendShare: 0.6,
  /** 전적 보관 수 */
  logMax: 12,
};

/** 단계별 보상 배수 (선물과 같음) */
export const STAGE_MULT = [1, 3, 8, 20, 50, 120, 300, 700];

export function stageMult(stage: number): number {
  return STAGE_MULT[Math.max(0, Math.min(STAGE_MULT.length, stage) - 1)];
}

/**
 * 승리 보상 — 게임이 주는 것이고 상대의 자원을 빼앗지 않아요.
 * ratio: 상대 전력 / 내 전력 (강한 상대를 이길수록 더 많이)
 */
export function battleReward(stage: number, ratio: number, mult = 1): ResMap {
  const m = STAGE_MULT[Math.max(0, Math.min(STAGE_MULT.length, stage) - 1)] * Math.max(0.5, Math.min(1.6, ratio)) * mult;
  const out: ResMap = { alloy: Math.round(24 * m), circuits: Math.round(4 * m) };
  if (stage >= 6) out.crystal = Math.round(3 * m);
  if (stage >= 7) out.exotic = Math.max(1, Math.round(0.02 * m));
  return out;
}
