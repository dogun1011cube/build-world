import type { GameCore } from '../game';
import type { GameState } from '../state';
import { CHALLENGES, PERKS, PRESTIGE_STAGE, START_BONUS, type ChallengeId, type PerkId } from '../../data/prestige';
import { STAGES } from '../../data/planets';
import type { ResMap, ResourceId } from '../../data/resources';

export interface SeedBreakdown {
  total: number;
  parts: { label: string; n: number }[];
}

export class PrestigeManager {
  constructor(private core: GameCore) {}

  private get meta() {
    return this.core.state.meta;
  }

  perk(id: PerkId): number {
    return this.meta?.perks[id] ?? 0;
  }

  perkCost(id: PerkId): number | null {
    const lv = this.perk(id);
    return lv >= PERKS[id].max ? null : PERKS[id].cost(lv);
  }

  buyPerk(id: PerkId): boolean {
    const cost = this.perkCost(id);
    if (cost == null) return false;
    if (this.meta.seeds < cost) {
      this.core.toast({ text: '별의 씨앗이 부족해요', kind: 'warn' });
      return false;
    }
    this.meta.seeds -= cost;
    this.meta.perks[id] = this.perk(id) + 1;
    this.core.recomputeModifiers();
    this.core.toast({ text: `${PERKS[id].name} ${this.perk(id)}레벨!`, kind: 'good', icon: 'star' });
    this.core.sfx('upgrade');
    this.core.events.emit('prestige');
    return true;
  }

  // ───────── 영구 보너스 효과 ─────────

  buildMult(): number {
    return 1 - 0.15 * this.perk('build');
  }

  researchMult(): number {
    return 1 - 0.08 * this.perk('research');
  }

  researchCost(cost: ResMap): ResMap {
    const m = this.researchMult();
    if (m >= 1) return cost;
    const out: ResMap = {};
    for (const [k, v] of Object.entries(cost)) out[k as ResourceId] = Math.ceil((v as number) * m);
    return out;
  }

  offlineCap(): number {
    return (8 + 2 * this.perk('offline')) * 3600;
  }

  marketFee(base: number): number {
    return Math.max(0, base - 0.02 * this.perk('market'));
  }

  tributeMult(): number {
    return 1 - 0.15 * this.perk('market');
  }

  /** 모디파이어에 더할 값 */
  mods(): { all: number; range: number; shipSpeed: number; hatchLuck: number } {
    const ch = this.active();
    return {
      all: 0.1 * this.perk('prod') - (ch === 'poor' ? 0.3 : 0),
      range: 40 * this.perk('explore'),
      shipSpeed: 0.1 * this.perk('explore'),
      hatchLuck: 0.1 * this.perk('slime'),
    };
  }

  // ───────── 도전 ─────────

  /** 아직 끝나지 않은 도전 */
  active(): ChallengeId | null {
    const c = this.core.state.challenge;
    return c && !c.done && !c.failed ? c.id : null;
  }

  /** 도전 규칙이 걸려 있는지 — 완료·실패 후에도 규칙은 그 판 동안 유지 */
  rule(id: ChallengeId): boolean {
    return this.core.state.challenge?.id === id && !this.core.state.challenge.done;
  }

  radiusCap(r: number): number {
    return this.rule('tiny') ? Math.min(r, STAGES[1].radius) : r;
  }

  timeLeft(): number | null {
    const c = this.core.state.challenge;
    if (!c) return null;
    const lim = CHALLENGES[c.id].limit;
    return lim ? Math.max(0, c.start + lim - this.core.state.time) : null;
  }

  step() {
    const c = this.core.state.challenge;
    if (!c || c.done || c.failed) return;
    const left = this.timeLeft();
    if (left !== null && left <= 0) {
      c.failed = true;
      this.core.toast({ text: `도전 '${CHALLENGES[c.id].name}' 실패… 시간이 다 됐어요. 게임은 계속돼요.`, kind: 'warn' });
      this.core.events.emit('prestige');
    }
  }

  onStage() {
    const st = this.core.state;
    this.meta.bestStage = Math.max(this.meta.bestStage, st.stage);
    const c = st.challenge;
    if (!c || c.done || c.failed) return;
    const def = CHALLENGES[c.id];
    if (st.stage < def.goal) return;
    c.done = true;
    const first = !this.meta.challenges.includes(c.id);
    const reward = first ? def.reward : Math.ceil(def.reward / 3);
    this.meta.seeds += reward;
    this.meta.earned += reward;
    if (first) this.meta.challenges.push(c.id);
    st.stats.challengesDone = (st.stats.challengesDone ?? 0) + 1;
    st.history.push({ t: st.time, text: `도전 '${def.name}'을(를) 해냈습니다.` });
    this.core.recomputeModifiers();
    this.core.toast({ text: `도전 '${def.name}' 성공! 별의 씨앗 +${reward}`, kind: 'epic', icon: 'trophy' });
    this.core.sfx('achievement');
    this.core.events.emit('prestige', { challenge: c.id, reward });
  }

  // ───────── 환생 ─────────

  canPrestige(): boolean {
    return this.core.state.stage >= PRESTIGE_STAGE;
  }

  seeds(): SeedBreakdown {
    const st = this.core.state;
    const parts: { label: string; n: number }[] = [];
    if (st.stage >= PRESTIGE_STAGE) parts.push({ label: `문명 ${st.stage}단계`, n: 5 + (st.stage - PRESTIGE_STAGE) * 6 });
    const megas = st.megas.filter((m) => m.done).length;
    if (megas) parts.push({ label: `거대 구조물 ${megas}개`, n: megas * 4 });
    const bosses = st.cosmos.bosses.filter((b) => b.defeated).length;
    if (bosses) parts.push({ label: `거대 천체 격파 ${bosses}`, n: bosses * 3 });
    const allies = st.cosmos.civs.filter((c) => c.treaty === 2).length;
    if (allies) parts.push({ label: `동맹 ${allies}`, n: allies * 2 });
    const cols = Math.max(0, st.planets.length - 1);
    if (cols) parts.push({ label: `식민지 ${cols}곳`, n: cols });
    const tech = Math.floor(st.techs.length / 8);
    if (tech) parts.push({ label: `연구 ${st.techs.length}개`, n: tech });
    const total = st.stage >= PRESTIGE_STAGE ? parts.reduce((a, p) => a + p.n, 0) : 0;
    return { total, parts };
  }

  /** 환생한 새 게임 상태를 만듦 (지금 상태는 건드리지 않음) */
  makeNextState(challenge: ChallengeId | null = null, seed?: number): GameState {
    const cur = this.core.state;
    const gain = this.seeds().total;
    // GameCore를 순환 참조 없이 쓰기 위해 생성자에서 받은 클래스의 정적 메서드를 사용
    const Core = this.core.constructor as unknown as { newState(seed?: number): GameState };
    const next = Core.newState(seed);
    next.meta = {
      ...cur.meta,
      perks: { ...cur.meta.perks },
      challenges: [...cur.meta.challenges],
      stories: [...cur.meta.stories],
      seeds: cur.meta.seeds + gain,
      earned: cur.meta.earned + gain,
      runs: cur.meta.runs + 1,
      bestStage: Math.max(cur.meta.bestStage, cur.stage),
    };
    next.settings = { ...cur.settings };
    next.discovered = [...cur.discovered];
    next.achievements = [...cur.achievements];
    next.seenHints = [...cur.seenHints];
    next.online = JSON.parse(JSON.stringify(cur.online));
    // 함대전 기록·하루 횟수·평화 모드, 시즌·치장·연맹은 이어짐 (함장·미끼는 새 섬에서 다시)
    next.pvp = { ...JSON.parse(JSON.stringify(cur.pvp)), captain: null, decoys: 0 };
    next.league = JSON.parse(JSON.stringify(cur.league));
    next.style = JSON.parse(JSON.stringify(cur.style));
    next.ally = JSON.parse(JSON.stringify(cur.ally));
    next.story = 'prestige';
    next.stats.rebirths = next.meta.runs;
    next.stats.tutorialOff = 1; // 다시 시작해도 튜토리얼은 다시 띄우지 않음
    next.history = [{ t: 0, text: `별의 씨앗이 새로운 섬에 떨어졌습니다. (${next.meta.runs}번째 시작)` }];
    const lv = next.meta.perks.start ?? 0;
    for (const [k, v] of Object.entries(START_BONUS)) next.resources[k as ResourceId] += (v as number) * lv;
    next.challenge = challenge ? { id: challenge, start: 0, done: false, failed: false } : null;
    return next;
  }
}
