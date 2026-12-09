/**
 * 연맹·랭크 시즌·치장 — 수치와 보상 정의.
 * 시즌은 달마다, 연맹전과 연맹 보스는 주마다 새로 시작해요 (기기 시각 기준).
 */
import type { ResMap } from './resources';
import type { BossId } from './cosmos';

// ───────── 날짜 키 ─────────

/** 랭크 시즌 — 'YYYY-MM' */
export function seasonKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function seasonName(k: string): string {
  const [y, m] = k.split('-');
  return `${y}년 ${Number(m)}월 시즌`;
}

/**
 * 시즌 순위표 값 — 시즌 번호 × 100000 + 점수.
 * 지난 시즌 점수는 언제나 이번 시즌보다 아래로 가서, 색인 없이 이번 시즌 순위를 셀 수 있어요.
 */
export function seasonRank(season: string, lp: number): number {
  const [y, m] = season.split('-').map(Number);
  if (!y || !m) return 0;
  return (y * 12 + m - 1) * 100000 + Math.max(0, Math.min(99999, Math.round(lp)));
}

/** ISO 주 — 'YYYY-Www' (월요일 시작) */
export function weekKey(d = new Date()): string {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const y = t.getUTCFullYear();
  const w = Math.ceil(((t.getTime() - Date.UTC(y, 0, 1)) / 86400000 + 1) / 7);
  return `${y}-W${String(w).padStart(2, '0')}`;
}

// ───────── 랭크 리그 ─────────

export interface LeagueDef {
  id: 'bronze' | 'silver' | 'gold' | 'platinum' | 'diamond';
  name: string;
  /** 이 리그가 시작되는 점수 */
  min: number;
  color: string;
}

export const LEAGUES: LeagueDef[] = [
  { id: 'bronze', name: '브론즈', min: 0, color: '#d8955a' },
  { id: 'silver', name: '실버', min: 1100, color: '#d8e2ee' },
  { id: 'gold', name: '골드', min: 1250, color: '#ffd56a' },
  { id: 'platinum', name: '플래티넘', min: 1450, color: '#7ff0ff' },
  { id: 'diamond', name: '다이아', min: 1700, color: '#c8a8ff' },
];

export const LP = {
  start: 1000,
  win: 20,
  /** 상대 점수 차이 25점마다 ±1 (최대) */
  diffStep: 25,
  diffMin: -8,
  diffMax: 10,
  loss: 12,
  defWin: 8,
  defLoss: 6,
};

export function leagueOf(lp: number): number {
  let i = 0;
  for (let k = 0; k < LEAGUES.length; k++) if (lp >= LEAGUES[k].min) i = k;
  return i;
}

// ───────── 치장 ─────────

export type PaintId = 'crimson' | 'ocean' | 'forest' | 'silver' | 'gold' | 'aurora' | 'prism';

export interface PaintDef {
  id: PaintId;
  name: string;
  color: string;
  /** 필요한 리그 (없으면 처음부터) */
  league?: number;
}

export const PAINTS: Record<PaintId, PaintDef> = {
  crimson: { id: 'crimson', name: '진홍', color: '#ff8a8a' },
  ocean: { id: 'ocean', name: '바다', color: '#8ab8ff' },
  forest: { id: 'forest', name: '숲', color: '#9cf09c' },
  silver: { id: 'silver', name: '은빛', color: '#e6eef8', league: 1 },
  gold: { id: 'gold', name: '황금', color: '#ffd870', league: 2 },
  aurora: { id: 'aurora', name: '오로라', color: '#8af0e0', league: 3 },
  prism: { id: 'prism', name: '프리즘', color: '#d8a8ff', league: 4 },
};
export const PAINT_ORDER = Object.keys(PAINTS) as PaintId[];

export type FlagPattern = 'plain' | 'stripe' | 'cross' | 'chevron' | 'star' | 'wing' | 'crown';

export const FLAG_PATTERNS: Record<FlagPattern, { name: string; league?: number }> = {
  plain: { name: '민무늬' },
  stripe: { name: '줄무늬' },
  cross: { name: '십자' },
  chevron: { name: '갈매기', league: 1 },
  star: { name: '별', league: 2 },
  wing: { name: '날개', league: 3 },
  crown: { name: '왕관', league: 4 },
};
export const FLAG_ORDER = Object.keys(FLAG_PATTERNS) as FlagPattern[];
export const FLAG_COLORS = ['#ff6a6a', '#ffb347', '#ffe066', '#7ee08a', '#5fd0ff', '#7a8aff', '#c78bff', '#e6ecf5'];

export type TitleId = 'bronze' | 'silver' | 'gold' | 'platinum' | 'diamond' | 'founder' | 'bossSlayer' | 'warHero';

export const TITLES: Record<TitleId, { name: string; how: string }> = {
  bronze: { name: '브론즈 함장', how: '함대전을 한 번 치르기' },
  silver: { name: '실버 전략가', how: '시즌 실버 리그 도달' },
  gold: { name: '골드 제독', how: '시즌 골드 리그 도달' },
  platinum: { name: '플래티넘 대제독', how: '시즌 플래티넘 리그 도달' },
  diamond: { name: '다이아 은하의 별', how: '시즌 다이아 리그 도달' },
  founder: { name: '연맹 창설자', how: '연맹 만들기' },
  bossSlayer: { name: '보스 사냥꾼', how: '연맹 보스 쓰러뜨리기' },
  warHero: { name: '연맹의 영웅', how: '주간 연맹전 3단계 보상 받기' },
};
export const TITLE_ORDER = Object.keys(TITLES) as TitleId[];
export const LEAGUE_TITLES: TitleId[] = ['bronze', 'silver', 'gold', 'platinum', 'diamond'];

/** 'pattern:색 번호' */
export function validFlag(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const [p, c] = v.split(':');
  const ci = Number(c);
  if (!FLAG_PATTERNS[p as FlagPattern] || !Number.isInteger(ci) || ci < 0 || ci >= FLAG_COLORS.length) return null;
  return `${p}:${ci}`;
}

// ───────── 연맹 ─────────

export const ALLY = {
  max: 20,
  nameMax: 12,
  tagMin: 2,
  tagMax: 4,
  minStage: 5,
  createCost: { alloy: 3000, circuits: 400, energy: 4000 } as ResMap,
  /** 연맹 보스 — 하루 공격 횟수 */
  hitsPerDay: 3,
  bossBase: 30000,
  /** 연맹원 1명마다 보스 체력 */
  bossPerMember: 0.6,
  /** 함대 전력 → 보스 피해 */
  hitMult: 8,
  /** 한 번에 올릴 수 있는 연맹전 점수 (보안 규칙과 같음) */
  warMax: 300,
  /** 한 번에 올릴 수 있는 보스 피해 (보안 규칙과 같음) */
  dmgMax: 1_000_000,
};

/** 연맹전 점수 */
export const WAR_POINTS = { pvpWin: 20, revenge: 25, defWin: 10, pirate: 15, bossPer: 500 };

/** 주간 연맹전 단계 보상 (단계 배수는 STAGE_MULT) */
export const WAR_TIERS: { score: number; reward: ResMap }[] = [
  { score: 200, reward: { alloy: 20, circuits: 3 } },
  { score: 800, reward: { alloy: 40, circuits: 6, crystal: 4 } },
  { score: 2000, reward: { alloy: 80, circuits: 12, crystal: 8, exotic: 0.03 } },
];

/** 주마다 돌아가며 나오는 연맹 보스 (그림은 기존 보스) */
export const ALLY_BOSSES: { id: string; art: BossId; name: string; desc: string }[] = [
  { id: 'leviathan', art: 'voidMaw', name: '공허 리바이어던', desc: '은하의 틈에서 기어 나온 거대한 입. 연맹원들의 함대를 모아 함께 쓰러뜨려요.' },
  { id: 'glacier', art: 'frostKing', name: '빙하 군주', desc: '항로를 얼려 버리는 거대한 얼음 슬라임의 왕.' },
  { id: 'fortress', art: 'citadel', name: '해적 요새선', desc: '해적단들이 힘을 모아 만든 떠다니는 요새.' },
];

export function allyBoss(week: string) {
  const n = Number(week.slice(-2)) || 0;
  return ALLY_BOSSES[n % ALLY_BOSSES.length];
}

export function allyBossHp(members: number): number {
  return Math.round(ALLY.bossBase * (1 + ALLY.bossPerMember * Math.max(0, members - 1)));
}

/** 연맹 보스 처치 보상 (STAGE_MULT 배수) */
export const BOSS_REWARD: ResMap = { alloy: 60, circuits: 10, crystal: 6, exotic: 0.05 };
