import type { GameCore } from '../game';
import type { AllyState } from '../state';
import { ALLY, BOSS_REWARD, WAR_POINTS, WAR_TIERS, validFlag, weekKey } from '../../data/league';
import { stageMult } from '../../data/battle';
import type { ResMap, ResourceId } from '../../data/resources';
import { cleanName, todayKey } from './online';

/** 연맹 정보 — 서버에서 읽은 것 */
export interface AllyInfo {
  id: string;
  name: string;
  tag: string;
  flag: string;
  leader: string;
  count: number;
  wk: string;
  score: number;
}

/** 연맹원 */
export interface AllyMember {
  uid: string;
  name: string;
  title: string;
  wk: string;
  dmg: number;
  war: number;
  t: number;
}

function scaled(m: ResMap, k: number): ResMap {
  const out: ResMap = {};
  for (const [r, v] of Object.entries(m)) {
    const n = (v as number) * k;
    if (n >= 0.5) out[r as ResourceId] = Math.max(1, Math.round(n));
  }
  return out;
}

/** 연맹 — 게임 쪽 계산 (네트워크와 무관 — 테스트 가능) */
export class AllyManager {
  constructor(private core: GameCore) {}

  get st(): AllyState {
    return this.core.state.ally;
  }

  get joined(): boolean {
    return !!this.st.id;
  }

  static cleanTag(s: string): string {
    return s.toUpperCase().replace(/[^A-Z0-9가-힣]/g, '').slice(0, ALLY.tagMax);
  }

  nameError(name: string, tag: string): string | null {
    if (!cleanName(name)) return '연맹 이름을 입력하세요';
    const t = AllyManager.cleanTag(tag);
    if (t.length < ALLY.tagMin) return `약칭은 ${ALLY.tagMin}~${ALLY.tagMax}글자예요 (영문·숫자·한글)`;
    return null;
  }

  createError(): string | null {
    if (this.core.state.stage < ALLY.minStage) return `문명 ${ALLY.minStage}단계부터 연맹을 만들 수 있어요`;
    if (this.joined) return '이미 연맹에 들어 있어요';
    if (!this.core.res.canAfford(ALLY.createCost)) return '자원이 부족해요';
    return null;
  }

  joinError(info: Pick<AllyInfo, 'count'>): string | null {
    if (this.core.state.stage < ALLY.minStage) return `문명 ${ALLY.minStage}단계부터 연맹에 들어갈 수 있어요`;
    if (this.joined) return '이미 연맹에 들어 있어요';
    if (info.count >= ALLY.max) return `연맹원이 가득 찼어요 (${ALLY.max}명)`;
    return null;
  }

  /** 연맹 만들기 비용을 냄 (서버에 만들기 전에) */
  payCreate(): boolean {
    if (this.createError()) return false;
    return this.core.res.spend(ALLY.createCost);
  }

  refundCreate() {
    this.core.res.add(ALLY.createCost);
  }

  setJoined(info: Pick<AllyInfo, 'id' | 'name' | 'tag' | 'flag'>, leader: boolean, founded = false) {
    const st = this.st;
    const same = st.id === info.id;
    st.id = info.id;
    st.name = cleanName(info.name);
    st.tag = AllyManager.cleanTag(info.tag);
    st.flag = validFlag(info.flag) ?? 'stripe:4';
    st.leader = leader;
    if (!same) {
      st.pending = 0;
      st.pendingDmg = 0;
    }
    if (founded) {
      this.core.state.stats.alliancesFounded = (this.core.state.stats.alliancesFounded ?? 0) + 1;
      this.core.league.unlock('title:founder');
    }
    this.core.state.stats.allianceJoined = 1;
    this.core.achievements.check();
    this.core.markDirty();
  }

  setLeft() {
    const keep = { day: this.st.day, hits: this.st.hits, bossWk: this.st.bossWk, tierWk: this.st.tierWk, tiers: this.st.tiers };
    Object.assign(this.st, { id: null, name: '', tag: '', leader: false, pending: 0, pendingDmg: 0 }, keep);
    this.core.markDirty();
  }

  rollDay(today = todayKey()) {
    if (this.st.day === today) return;
    this.st.day = today;
    this.st.hits = 0;
  }

  /** 연맹전 점수 쌓기 (연맹에 있을 때만) */
  addWar(n: number) {
    if (!this.joined || n <= 0) return;
    this.st.pending = Math.min(5000, this.st.pending + Math.round(n));
    this.core.markDirty();
  }

  warFor(kind: 'pvpWin' | 'revenge' | 'defWin' | 'pirate'): number {
    return WAR_POINTS[kind];
  }

  // ───────── 연맹 보스 ─────────

  hitsLeft(): number {
    this.rollDay();
    return Math.max(0, ALLY.hitsPerDay - this.st.hits);
  }

  /** 대기 중인 전투함 전체로 주는 피해 */
  hitPower(): number {
    const ships = this.core.fleet.groupShips(0);
    const cap = this.core.pvp.captain();
    const capB = cap ? 1 + Math.min(0.25, cap.lv * 0.005) + cap.evo * 0.04 : 1;
    return Math.round(ships.reduce((a, s) => a + this.core.fleet.power(s), 0) * ALLY.hitMult * capB);
  }

  hitError(bossHp: number): string | null {
    if (!this.joined) return '연맹에 들어가야 해요';
    if (bossHp <= 0) return '이번 주 보스를 쓰러뜨렸어요';
    if (this.hitsLeft() <= 0) return `오늘은 다 공격했어요 (하루 ${ALLY.hitsPerDay}번)`;
    if (!this.hitPower()) return '대기 중인 전투함이 없어요';
    return null;
  }

  /** 보스 공격 — 피해를 돌려주고 올릴 기록에 쌓음 */
  hit(bossHp: number): number {
    if (this.hitError(bossHp)) return 0;
    const dmg = Math.min(bossHp, this.hitPower());
    this.st.hits++;
    this.st.pendingDmg += dmg;
    this.addWar(Math.min(ALLY.warMax, Math.max(1, Math.round(dmg / WAR_POINTS.bossPer))));
    this.core.state.stats.allyHits = (this.core.state.stats.allyHits ?? 0) + 1;
    this.core.markDirty();
    return dmg;
  }

  bossReward(): ResMap {
    return scaled(BOSS_REWARD, stageMult(this.core.state.stage));
  }

  canClaimBoss(defeated: boolean, myDmg: number, wk = weekKey()): boolean {
    return this.joined && defeated && myDmg > 0 && this.st.bossWk !== wk;
  }

  claimBoss(defeated: boolean, myDmg: number, wk = weekKey()): ResMap | null {
    if (!this.canClaimBoss(defeated, myDmg, wk)) return null;
    this.st.bossWk = wk;
    const got = this.core.res.add(this.bossReward());
    this.core.state.stats.allyBosses = (this.core.state.stats.allyBosses ?? 0) + 1;
    this.core.league.unlock('title:bossSlayer');
    this.core.achievements.check();
    this.core.markDirty();
    return got;
  }

  // ───────── 주간 연맹전 ─────────

  tiersReached(score: number): number {
    return WAR_TIERS.filter((t) => score >= t.score).length;
  }

  tiersClaimed(wk = weekKey()): number {
    return this.st.tierWk === wk ? this.st.tiers : 0;
  }

  tierReward(i: number): ResMap {
    return scaled(WAR_TIERS[i].reward, stageMult(this.core.state.stage));
  }

  /** 새로 도달한 단계 보상을 받음 */
  claimTiers(score: number, wk = weekKey()): ResMap | null {
    if (!this.joined) return null;
    const have = this.tiersClaimed(wk);
    const reach = this.tiersReached(score);
    if (reach <= have) return null;
    const sum: ResMap = {};
    for (let i = have; i < reach; i++) {
      for (const [k, v] of Object.entries(this.core.res.add(this.tierReward(i)))) sum[k as ResourceId] = (sum[k as ResourceId] ?? 0) + (v as number);
    }
    this.st.tierWk = wk;
    this.st.tiers = reach;
    if (reach >= WAR_TIERS.length) this.core.league.unlock('title:warHero');
    this.core.markDirty();
    return sum;
  }

  // ───────── 서버에 올리기 ─────────

  /** 이번에 올릴 몫을 꺼냄 (실패하면 restore) */
  takeFlush(): { war: number; dmg: number } | null {
    if (!this.joined || (this.st.pending <= 0 && this.st.pendingDmg <= 0)) return null;
    const war = Math.min(ALLY.warMax, this.st.pending);
    const dmg = Math.min(ALLY.dmgMax, this.st.pendingDmg);
    this.st.pending -= war;
    this.st.pendingDmg -= dmg;
    return { war, dmg };
  }

  restore(f: { war: number; dmg: number }) {
    this.st.pending += f.war;
    this.st.pendingDmg += f.dmg;
  }

  /** 연맹원 목록에서 보스 남은 체력 */
  static bossLeft(max: number, members: AllyMember[], wk = weekKey()): number {
    const dealt = members.reduce((a, m) => a + (m.wk === wk ? m.dmg : 0), 0);
    return Math.max(0, max - dealt);
  }
}
