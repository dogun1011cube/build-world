/**
 * 함대전 계산 — 순수 함수라서 같은 입력과 시드면 언제나 같은 결과가 나와요.
 * 공격한 쪽 기기에서 한 번 돌리고, 방어한 쪽·다시보기는 같은 입력으로 다시 돌려 확인해요.
 */
import { mulberry32 } from './rng';
import { counterMult } from './managers/fleet';
import { BATTLE, CAPTAIN, CAPTAIN_EVO, CAPTAIN_LV, CAPTAIN_LV_MAX, CAPTAIN_PER_MAX, FORMATIONS, FORMATION_EDGE, type Formation } from '../data/battle';
import { WEAPON_NAMES, type Weapon } from '../data/frontier';
import { SHIPS } from '../data/buildings';
import { SLIMES, type SlimeId } from '../data/slimes';
import { TRAITS, type TraitId } from '../data/life';
import { PAINTS, TITLES, validFlag, type PaintId, type TitleId } from '../data/league';

export type UnitKind = 'ship' | 'tower' | 'decoy';

export interface BUnit {
  k: UnitKind;
  /** 함선 종류 / 'tower' / 'decoy' */
  t: string;
  atk: number;
  hp: number;
  /** 방패 (받는 피해 감소, 0~0.6) */
  sh: number;
  w: Weapon | null;
  lv: number;
}

export interface BCaptain {
  sp: SlimeId;
  evo: number;
  name: string;
  trait: TraitId;
  lv: number;
}

export interface BSide {
  name: string;
  form: Formation;
  cap: BCaptain | null;
  units: BUnit[];
  /** 치장 — 함선 색·깃발·칭호 */
  paint?: PaintId;
  flag?: string;
  title?: TitleId;
}

/** 한 발 — s: 쏜 유닛, t: 맞은 유닛, d: 피해, c: 치명타, m: 빗나감, k: 격파 */
export interface Shot {
  s: number;
  t: number;
  d: number;
  c?: 1;
  m?: 1;
  k?: 1;
}

export interface BRound {
  /** 공격 측이 쏜 것 */
  a: Shot[];
  /** 방어 측이 쏜 것 */
  d: Shot[];
}

export interface BattleResult {
  /** 공격 측이 이겼는지 */
  win: boolean;
  rounds: BRound[];
  /** 진형·함장을 반영한 최대 내구도 */
  aMax: number[];
  dMax: number[];
  /** 끝났을 때 내구도 */
  aHp: number[];
  dHp: number[];
  /** 남은 내구도 비율 (미끼 제외) */
  aLeft: number;
  dLeft: number;
  /** 라운드마다 회복량 (함장 '먹보') */
  aHeal: number;
  dHeal: number;
  /** 어떻게 끝났는지 */
  end: 'wipeA' | 'wipeD' | 'time' | 'empty';
}

interface Prepared {
  atk: number[];
  max: number[];
  sh: number[];
  crit: number;
  dodge: number;
  first: number;
  heal: number;
  aim: 'strong' | 'weak' | 'random';
}

function prep(side: BSide, foe: BSide): Prepared {
  const f = FORMATIONS[side.form] ?? FORMATIONS.charge;
  const cb = side.cap ? CAPTAIN[side.cap.trait] : null;
  const lvB = side.cap ? Math.min(CAPTAIN_LV_MAX, side.cap.lv * CAPTAIN_LV) + side.cap.evo * CAPTAIN_EVO : 0;
  const fighters = side.units.filter((u) => u.k !== 'decoy').length;
  const per = cb?.per ? Math.min(CAPTAIN_PER_MAX, cb.per * fighters) : 0;
  const edge = f.beats === foe.form ? FORMATION_EDGE : 1;
  const atkM = f.atk * (1 + (cb?.atk ?? 0) + lvB + per) * edge;
  const hpM = f.hp * (1 + (cb?.hp ?? 0) + lvB);
  return {
    atk: side.units.map((u) => (u.k === 'decoy' ? 0 : u.atk * atkM)),
    max: side.units.map((u) => Math.max(1, Math.round(u.hp * (u.k === 'decoy' ? 1 : hpM)))),
    sh: side.units.map((u) => Math.min(0.75, u.sh + (u.k === 'decoy' ? 0 : (cb?.shield ?? 0) + f.guard))),
    crit: BATTLE.baseCrit + f.crit + (cb?.crit ?? 0),
    dodge: BATTLE.baseDodge + (cb?.dodge ?? 0),
    first: cb?.first ?? 0,
    heal: cb?.heal ?? 0,
    aim: f.aim,
  };
}

function pick(r: () => number, units: BUnit[], hp: number[], atk: number[], aim: Prepared['aim']): number {
  const alive: number[] = [];
  const decoys: number[] = [];
  for (let i = 0; i < units.length; i++) {
    if (hp[i] <= 0) continue;
    if (units[i].k === 'decoy') decoys.push(i);
    else alive.push(i);
  }
  if (decoys.length && (r() < BATTLE.decoyPull || !alive.length)) return decoys[Math.floor(r() * decoys.length)];
  if (!alive.length) return -1;
  const roll = r();
  if (aim === 'random' || roll >= 0.7) return alive[Math.floor(r() * alive.length)];
  let best = alive[0];
  for (const i of alive) {
    if (aim === 'strong' ? atk[i] > atk[best] : hp[i] < hp[best]) best = i;
  }
  return best;
}

function fire(r: () => number, round: number, me: BSide, mp: Prepared, shooters: boolean[], foe: BSide, fp: Prepared, foeHp: number[]): Shot[] {
  const shots: Shot[] = [];
  for (let s = 0; s < me.units.length; s++) {
    if (!shooters[s] || me.units[s].k === 'decoy' || mp.atk[s] <= 0) continue;
    const t = pick(r, foe.units, foeHp, fp.atk, mp.aim);
    if (t < 0) break;
    const shot: Shot = { s, t, d: 0 };
    let d = mp.atk[s] * counterMult(me.units[s].w, foe.units[t].w) * (round === 0 ? 1 + mp.first : 1) * (0.85 + r() * 0.3);
    if (r() < mp.crit) {
      d *= BATTLE.critMult;
      shot.c = 1;
    }
    if (foe.units[t].k !== 'decoy' && r() < fp.dodge) {
      shot.m = 1;
      d = 0;
    }
    d = shot.m ? 0 : Math.max(1, Math.round(d * (1 - fp.sh[t])));
    shot.d = d;
    foeHp[t] = Math.max(0, foeHp[t] - d);
    if (d > 0 && foeHp[t] <= 0) shot.k = 1;
    shots.push(shot);
  }
  return shots;
}

function left(side: BSide, hp: number[], max: number[]): number {
  let a = 0;
  let b = 0;
  side.units.forEach((u, i) => {
    if (u.k === 'decoy') return;
    a += hp[i];
    b += max[i];
  });
  return b > 0 ? a / b : 0;
}

function fighting(side: BSide, hp: number[]): boolean {
  return side.units.some((u, i) => u.k !== 'decoy' && hp[i] > 0);
}

/** 전투 한 판 */
export function fight(a: BSide, d: BSide, seed: number): BattleResult {
  const r = mulberry32(seed);
  const ap = prep(a, d);
  const dp = prep(d, a);
  const aHp = [...ap.max];
  const dHp = [...dp.max];
  const rounds: BRound[] = [];
  let end: BattleResult['end'] = 'time';
  if (!fighting(a, aHp)) end = 'wipeA';
  else if (!fighting(d, dHp)) end = 'empty';
  else {
    for (let i = 0; i < BATTLE.rounds; i++) {
      const aAlive = aHp.map((h) => h > 0);
      const dAlive = dHp.map((h) => h > 0);
      const sa = fire(r, i, a, ap, aAlive, d, dp, dHp);
      const sd = fire(r, i, d, dp, dAlive, a, ap, aHp);
      rounds.push({ a: sa, d: sd });
      const aUp = fighting(a, aHp);
      const dUp = fighting(d, dHp);
      if (!dUp) {
        end = 'wipeD';
        break;
      }
      if (!aUp) {
        end = 'wipeA';
        break;
      }
      // 함장 '먹보' — 살아 있는 유닛 회복
      if (ap.heal) aHp.forEach((h, k) => h > 0 && (aHp[k] = Math.min(ap.max[k], Math.round(h + ap.max[k] * ap.heal))));
      if (dp.heal) dHp.forEach((h, k) => h > 0 && (dHp[k] = Math.min(dp.max[k], Math.round(h + dp.max[k] * dp.heal))));
    }
  }
  const aLeft = left(a, aHp, ap.max);
  const dLeft = left(d, dHp, dp.max);
  const win = end === 'wipeD' || end === 'empty' || (end === 'time' && aLeft > dLeft);
  return { win, rounds, aMax: ap.max, dMax: dp.max, aHp, dHp, aLeft, dLeft, aHeal: ap.heal, dHeal: dp.heal, end };
}

/** 한눈에 보는 전력 (미끼 제외, 진형·함장 미반영) */
export function sidePower(side: BSide): number {
  let atk = 0;
  let hp = 0;
  for (const u of side.units) {
    if (u.k === 'decoy') continue;
    atk += u.atk;
    hp += u.hp * (1 + u.sh);
  }
  return Math.round(Math.sqrt(atk * hp));
}

export function unitName(u: BUnit): string {
  if (u.k === 'tower') return `방어 포탑 Lv.${u.lv}`;
  if (u.k === 'decoy') return '미끼 위성';
  const s = SHIPS[u.t as keyof typeof SHIPS];
  return `${s?.name ?? '함선'}${u.lv > 1 ? ` Lv.${u.lv}` : ''}`;
}

export function captainText(c: BCaptain | null): string {
  if (!c) return '함장 없음';
  return `${SLIMES[c.sp]?.name ?? '슬라임'} '${c.name}' Lv.${c.lv} (${TRAITS[c.trait]?.name ?? ''}: ${CAPTAIN[c.trait]?.text ?? ''})`;
}

export function weaponMix(side: BSide): string {
  const n: Partial<Record<Weapon, number>> = {};
  for (const u of side.units) if (u.w && u.k !== 'decoy') n[u.w] = (n[u.w] ?? 0) + 1;
  return (Object.entries(n) as [Weapon, number][]).map(([w, c]) => `${WEAPON_NAMES[w]} ${c}`).join(' · ') || '무기 없음';
}

const num = (x: unknown, d: number, lo = 0, hi = Infinity) => (typeof x === 'number' && isFinite(x) ? Math.max(lo, Math.min(hi, x)) : d);

/** 다른 기기에서 온 전투 입력을 믿을 수 있는 값으로 고침 */
export function validSide(v: unknown): BSide | null {
  const s = v as Partial<BSide> | null;
  if (!s || typeof s !== 'object' || !Array.isArray(s.units)) return null;
  const units: BUnit[] = [];
  let decoys = 0;
  let towers = 0;
  for (const x of s.units.slice(0, 40) as Partial<BUnit>[]) {
    if (!x || typeof x !== 'object') continue;
    const k: UnitKind = x.k === 'tower' ? 'tower' : x.k === 'decoy' ? 'decoy' : 'ship';
    if (k === 'ship' && !SHIPS[x.t as keyof typeof SHIPS]?.combat) continue;
    if (k === 'decoy' && ++decoys > BATTLE.maxDecoys) continue;
    if (k === 'tower' && ++towers > 4) continue;
    if (k === 'ship' && units.filter((u) => u.k === 'ship').length >= BATTLE.maxShips) continue;
    const w = x.w === 'laser' || x.w === 'missile' || x.w === 'fighter' ? x.w : null;
    units.push({ k, t: k === 'ship' ? String(x.t) : k, atk: k === 'decoy' ? 0 : num(x.atk, 0, 0, 5000), hp: num(x.hp, 1, 1, 50000), sh: num(x.sh, 0, 0, 0.6), w: k === 'decoy' ? null : w, lv: Math.floor(num(x.lv, 1, 1, 10)) });
  }
  const c = s.cap as Partial<BCaptain> | null | undefined;
  const cap: BCaptain | null =
    c && typeof c === 'object' && SLIMES[c.sp as SlimeId] && TRAITS[c.trait as TraitId]
      ? { sp: c.sp as SlimeId, evo: Math.floor(num(c.evo, 0, 0, 2)), name: typeof c.name === 'string' ? c.name.slice(0, 16) : '', trait: c.trait as TraitId, lv: Math.floor(num(c.lv, 1, 1, 99)) }
      : null;
  const form: Formation = FORMATIONS[s.form as Formation] ? (s.form as Formation) : 'charge';
  const out: BSide = { name: typeof s.name === 'string' ? s.name.slice(0, 24) : '?', form, cap, units };
  if (PAINTS[s.paint as PaintId]) out.paint = s.paint as PaintId;
  const flag = validFlag(s.flag);
  if (flag) out.flag = flag;
  if (TITLES[s.title as TitleId]) out.title = s.title as TitleId;
  return out;
}
