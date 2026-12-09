import type { GameCore } from '../game';
import type { BattleRecord, PvpState, Ship } from '../state';
import { fight, sidePower, validSide, type BattleResult, type BCaptain, type BSide, type BUnit } from '../battle';
import { BATTLE, DECOY, FORMATIONS, PVP, TOWER, battleReward, decoyCost, type Formation } from '../../data/battle';
import { SHIPS } from '../../data/buildings';
import { STAGES } from '../../data/planets';
import { GROUPS } from '../../data/frontier';
import type { ResMap } from '../../data/resources';
import { todayKey } from './online';
import { WAR_POINTS } from '../../data/league';

/** 상대 정보 — 프로필에서 읽은 것 */
export interface Foe {
  uid: string;
  name: string;
  stage: number;
  peace: boolean;
  /** 상대 랭크 점수 (이번 시즌) */
  lp?: number;
}

/** 아직 반영하지 않은 전투 (보내기에 성공하면 commit) */
export interface PreparedBattle {
  foe: Foe;
  a: BSide;
  d: BSide;
  seed: number;
  rev: boolean;
  friendly: boolean;
  result: BattleResult;
}

/** 다른 기기에서 온 전투 문서 */
export interface IncomingBattle {
  id: string;
  from: string;
  fromName: string;
  t: number;
  seed: number;
  a: unknown;
  d: unknown;
  win: boolean;
  rev: boolean;
  friendly?: boolean;
}

/** 함대전 — 방어 스냅샷, 공격, 보상, 전적 (네트워크와 무관 — 테스트 가능) */
export class PvpManager {
  constructor(private core: GameCore) {}

  get st(): PvpState {
    return this.core.state.pvp;
  }

  /** 하루가 바뀌면 오늘 기록을 비움 */
  rollDay(today = todayKey()) {
    if (this.st.day === today) return;
    this.st.day = today;
    this.st.attacks = {};
    this.st.rewarded = 0;
    this.st.defended = 0;
  }

  get unlocked(): boolean {
    return this.core.state.stage >= PVP.minStage;
  }

  lockText(): string {
    return `문명 ${PVP.minStage}단계 '${STAGES[PVP.minStage - 1].name}'부터 함대전을 할 수 있어요`;
  }

  // ───────── 유닛 만들기 ─────────

  shipUnit(s: Ship): BUnit {
    const st = this.core.fleet.stats(s);
    return { k: 'ship', t: s.type, atk: Math.round(st.atk), hp: Math.round(st.hp), sh: Math.round(st.shield * 100) / 100, w: st.weapon, lv: s.lv ?? 1 };
  }

  private byPower(list: Ship[]): Ship[] {
    return [...list].sort((a, b) => this.core.fleet.power(b) - this.core.fleet.power(a)).slice(0, BATTLE.maxShips);
  }

  /** 방어 함대 — 원정 중이어도 스냅샷에는 들어가요(비동기 전투) */
  defenseShips(): Ship[] {
    const g = this.st.defGroup;
    return this.byPower(this.core.state.ships.filter((s) => SHIPS[s.type].combat && (!g || s.group === g)));
  }

  /** 공격에 나설 대기 중인 전투함 */
  attackShips(group = 0): Ship[] {
    return this.byPower(this.core.fleet.groupShips(group));
  }

  towerUnits(): BUnit[] {
    const home = this.core.planets.home();
    const mult = this.core.cosmos.defenseMult();
    const out: BUnit[] = [];
    for (const b of home.buildings) {
      if (b.type !== 'defenseTower' || b.progress < 1) continue;
      const lv = 1 + TOWER.perLv * (b.level - 1);
      out.push({ k: 'tower', t: 'tower', atk: Math.round(TOWER.atk * lv * (1 + TOWER.perSlime * b.slimes.length) * mult), hp: Math.round(TOWER.hp * lv), sh: TOWER.shield, w: 'laser', lv: b.level });
    }
    return out.slice(0, 4);
  }

  decoyHp(): number {
    return Math.round(DECOY.hp * (1 + DECOY.perStage * Math.max(0, this.core.state.stage - PVP.minStage)));
  }

  decoyUnits(): BUnit[] {
    const hp = this.decoyHp();
    return Array.from({ length: Math.min(BATTLE.maxDecoys, this.st.decoys) }, () => ({ k: 'decoy' as const, t: 'decoy', atk: 0, hp, sh: 0, w: null, lv: 1 }));
  }

  captain(): BCaptain | null {
    const id = this.st.captain;
    const s = id != null ? this.core.slimes.get(id) : undefined;
    if (!s) return null;
    return { sp: s.species, evo: s.evo, name: s.name, trait: s.trait, lv: s.level };
  }

  name(): string {
    return this.core.state.online.name || '개척자';
  }

  defenseSide(): BSide {
    return this.dress({ name: this.name(), form: this.st.defForm, cap: this.captain(), units: [...this.towerUnits(), ...this.defenseShips().map((s) => this.shipUnit(s)), ...this.decoyUnits()] });
  }

  attackSide(group = 0): BSide {
    return this.dress({ name: this.name(), form: this.st.form, cap: this.captain(), units: this.attackShips(group).map((s) => this.shipUnit(s)) });
  }

  /** 치장(함선 색·깃발·칭호)을 입힘 */
  private dress(side: BSide): BSide {
    const st = this.core.state.style;
    if (st.paint) side.paint = st.paint;
    side.flag = st.flag;
    if (st.title) side.title = st.title;
    return side;
  }

  // ───────── 준비 ─────────

  setForm(f: Formation, def = false) {
    if (!FORMATIONS[f]) return;
    if (def) this.st.defForm = f;
    else this.st.form = f;
    this.core.markDirty();
  }

  setCaptain(id: number | null) {
    this.st.captain = id != null && this.core.slimes.get(id) ? id : null;
    this.core.markDirty();
  }

  setDefGroup(g: number) {
    this.st.defGroup = Math.max(0, Math.min(GROUPS, g | 0));
    this.core.markDirty();
  }

  decoyCost(): ResMap {
    return decoyCost(this.st.decoys);
  }

  decoyError(): string | null {
    if (!this.unlocked) return this.lockText();
    if (this.st.decoys >= BATTLE.maxDecoys) return `미끼 위성은 ${BATTLE.maxDecoys}개까지예요`;
    if (!this.core.res.canAfford(this.decoyCost())) return '자원이 부족해요';
    return null;
  }

  buildDecoy(): boolean {
    const err = this.decoyError();
    if (err || !this.core.res.spend(this.decoyCost())) {
      this.core.toast({ text: err ?? '자원이 부족해요', kind: 'warn' });
      return false;
    }
    this.st.decoys++;
    this.stat('decoys');
    this.core.sfx('build');
    this.core.toast({ text: `미끼 위성을 띄웠어요 (${this.st.decoys}/${BATTLE.maxDecoys})`, kind: 'good', icon: 'ship' });
    this.core.markDirty();
    return true;
  }

  /** 평화 모드를 켤 수 있을 때까지 남은 시간(밀리초) */
  peaceWait(now = Date.now()): number {
    return Math.max(0, this.st.lastAttack + PVP.peaceLock - now);
  }

  setPeace(on: boolean, now = Date.now()): string | null {
    if (on && this.peaceWait(now) > 0) return `공격한 뒤 ${Math.ceil(this.peaceWait(now) / 3600_000)}시간이 지나야 평화 모드를 켤 수 있어요`;
    this.st.peace = on;
    this.core.markDirty();
    return null;
  }

  // ───────── 공격 ─────────

  attacksLeft(uid: string): number {
    this.rollDay();
    return Math.max(0, PVP.perTarget - (this.st.attacks[uid] ?? 0));
  }

  attackError(foe: Foe, opts: { group?: number; friendly?: boolean; rev?: boolean } = {}): string | null {
    if (!this.unlocked) return this.lockText();
    if (!opts.friendly) {
      if (foe.stage < PVP.minStage) return '상대가 아직 초반 보호 중이에요';
      if (this.st.peace) return '평화 모드에서는 공격할 수 없어요';
      if (foe.peace) return '상대가 평화 모드예요';
      if (!opts.rev && this.attacksLeft(foe.uid) <= 0) return `오늘은 이 상대를 더 공격할 수 없어요 (하루 ${PVP.perTarget}번)`;
    }
    if (!this.attackShips(opts.group ?? 0).length) return opts.group ? `${opts.group}편대에 대기 중인 전투함이 없어요` : '대기 중인 전투함이 없어요';
    return null;
  }

  /** 전투를 계산만 함 — 아무것도 바꾸지 않음 */
  prepare(foe: Foe, defense: unknown, opts: { group?: number; friendly?: boolean; rev?: boolean; seed?: number } = {}): PreparedBattle | string {
    const err = this.attackError(foe, opts);
    if (err) return err;
    const d = validSide(defense);
    if (!d) return '상대의 방어 정보를 읽을 수 없어요';
    const a = this.attackSide(opts.group ?? 0);
    const seed = (opts.seed ?? Math.floor(Math.random() * 2 ** 31)) >>> 0;
    return { foe, a, d, seed, rev: !!opts.rev, friendly: !!opts.friendly, result: fight(a, d, seed) };
  }

  /** 보상 비율 — 강한 상대일수록 커짐 */
  ratio(mine: BSide, theirs: BSide): number {
    const m = sidePower(mine);
    return m > 0 ? sidePower(theirs) / m : 1;
  }

  /** 상대에게 기록을 보낸 뒤 결과를 반영 */
  commit(p: PreparedBattle, id: string, now = Date.now()): BattleRecord {
    this.rollDay();
    const win = p.result.win;
    let gains: ResMap = {};
    let note: BattleRecord['note'];
    let lp: number | undefined;
    if (!p.friendly) {
      lp = this.core.league.onBattle('atk', win, p.foe.lp);
      if (win) this.core.ally.addWar(WAR_POINTS[p.rev ? 'revenge' : 'pvpWin']);
      this.st.attacks[p.foe.uid] = (this.st.attacks[p.foe.uid] ?? 0) + (p.rev ? 0 : 1);
      this.st.lastAttack = now;
      if (this.st.rewarded < PVP.rewardedAttacks) {
        this.st.rewarded++;
        const base = battleReward(this.core.state.stage, this.ratio(p.a, p.d), p.rev ? PVP.revenge : 1);
        gains = this.core.res.add(win ? base : scale(base, PVP.lossShare));
        if (!some(gains)) note = 'full';
      } else note = 'limit';
      this.stat(win ? 'pvpWins' : 'pvpLosses');
      if (p.rev) {
        this.stat('pvpRevenge');
        const src = this.st.log.find((r) => r.role === 'def' && r.foe === p.foe.uid && !r.revenged);
        if (src) src.revenged = true;
      }
    } else this.stat('friendlies');
    const rec: BattleRecord = { id, t: now, role: 'atk', foe: p.foe.uid, foeName: p.foe.name, win, rev: p.rev, seed: p.seed, a: p.a, d: p.d, gains };
    if (p.friendly) rec.friendly = true;
    if (note) rec.note = note;
    if (lp != null) rec.lp = lp;
    this.push(rec);
    this.core.achievements.check();
    this.core.events.emit('pvp');
    this.core.markDirty();
    return rec;
  }

  // ───────── 방어 ─────────

  /**
   * 받은 전투 기록 처리 — 같은 입력으로 다시 계산해서 결과가 맞을 때만 인정.
   * 방어에 성공하면 게임이 보상을 줘요 (공격한 쪽 자원을 빼앗지 않음).
   */
  receive(b: IncomingBattle): BattleRecord | null {
    if (this.st.seen.includes(b.id)) return null;
    this.st.seen = [...this.st.seen, b.id].slice(-60);
    const a = validSide(b.a);
    const d = validSide(b.d);
    if (!a || !d) return null;
    const result = fight(a, d, b.seed >>> 0);
    if (result.win !== !!b.win) return null;
    this.rollDay();
    const win = !result.win;
    let gains: ResMap = {};
    let note: BattleRecord['note'];
    let lp: number | undefined;
    if (!b.friendly) {
      lp = this.core.league.onBattle('def', win);
      if (win) this.core.ally.addWar(WAR_POINTS.defWin);
      if (win && this.st.defended < PVP.rewardedDefenses) {
        this.st.defended++;
        gains = this.core.res.add(battleReward(this.core.state.stage, this.ratio(d, a), PVP.defendShare));
        if (!some(gains)) note = 'full';
      } else if (win) note = 'limit';
      this.stat(win ? 'pvpDefWins' : 'pvpDefLosses');
    }
    const rec: BattleRecord = { id: b.id, t: b.t || Date.now(), role: 'def', foe: b.from, foeName: b.fromName || '?', win, rev: !!b.rev, seed: b.seed >>> 0, a, d, gains };
    if (b.friendly) rec.friendly = true;
    if (note) rec.note = note;
    if (lp != null) rec.lp = lp;
    this.push(rec);
    this.core.achievements.check();
    this.core.events.emit('pvp');
    this.core.markDirty();
    return rec;
  }

  /** 복수할 수 있는 받은 공격 */
  canRevenge(r: BattleRecord): boolean {
    return r.role === 'def' && !r.friendly && !r.revenged;
  }

  /** 다시보기 — 저장된 입력과 시드로 똑같이 다시 계산 */
  replay(r: BattleRecord): BattleResult {
    return fight(r.a, r.d, r.seed);
  }

  private push(r: BattleRecord) {
    this.st.log = [r, ...this.st.log.filter((x) => x.id !== r.id)].slice(0, PVP.logMax);
  }

  private stat(k: string) {
    this.core.state.stats[k] = (this.core.state.stats[k] ?? 0) + 1;
  }

  /** 프로필에 올릴 방어 정보 */
  publicDefense(): string {
    return JSON.stringify(this.defenseSide());
  }

  static validLog(v: unknown): BattleRecord[] {
    const out: BattleRecord[] = [];
    for (const x of Array.isArray(v) ? v.slice(0, PVP.logMax) : []) {
      if (!x || typeof x !== 'object' || typeof x.id !== 'string') continue;
      const a = validSide(x.a);
      const d = validSide(x.d);
      if (!a || !d) continue;
      const gains: ResMap = {};
      if (x.gains && typeof x.gains === 'object') for (const [k, n] of Object.entries(x.gains)) if (typeof n === 'number' && isFinite(n) && n > 0) gains[k as keyof ResMap] = n;
      const r: BattleRecord = {
        id: x.id.slice(0, 64),
        t: typeof x.t === 'number' ? x.t : 0,
        role: x.role === 'def' ? 'def' : 'atk',
        foe: typeof x.foe === 'string' ? x.foe.slice(0, 128) : '',
        foeName: typeof x.foeName === 'string' ? x.foeName.slice(0, 24) : '?',
        win: !!x.win,
        rev: !!x.rev,
        seed: (Number(x.seed) || 0) >>> 0,
        a,
        d,
        gains,
      };
      if (x.friendly) r.friendly = true;
      if (x.revenged) r.revenged = true;
      if (x.note === 'full' || x.note === 'limit') r.note = x.note;
      if (typeof x.lp === 'number' && isFinite(x.lp)) r.lp = Math.max(-99, Math.min(99, Math.round(x.lp)));
      out.push(r);
    }
    return out;
  }
}

function some(m: ResMap): boolean {
  return Object.values(m).some((v) => (v ?? 0) > 0);
}

/** 보상이 없었던 까닭 */
export function noteText(n: BattleRecord['note']): string {
  return n === 'full' ? '창고가 가득 차 보상을 담지 못했어요' : n === 'limit' ? '오늘 보상 횟수를 다 썼어요 (내일 다시)' : '';
}

function scale(m: ResMap, k: number): ResMap {
  const out: ResMap = {};
  for (const [r, v] of Object.entries(m)) out[r as keyof ResMap] = Math.max(0, Math.round((v as number) * k));
  return out;
}
