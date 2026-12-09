import type { GameCore } from '../game';
import type { LeagueState, StyleState } from '../state';
import { FLAG_PATTERNS, LEAGUES, LP, PAINTS, PAINT_ORDER, FLAG_ORDER, TITLES, LEAGUE_TITLES, leagueOf, seasonKey, seasonName, validFlag, type FlagPattern, type PaintId, type TitleId } from '../../data/league';

/** 랭크 시즌과 치장 (네트워크와 무관 — 테스트 가능) */
export class LeagueManager {
  constructor(private core: GameCore) {}

  get st(): LeagueState {
    return this.core.state.league;
  }

  get style(): StyleState {
    return this.core.state.style;
  }

  /** 시즌이 바뀌면 지난 기록을 남기고 점수를 처음으로 */
  roll(season = seasonKey()) {
    const st = this.st;
    if (st.season === season) return;
    if (st.season && (st.wins || st.losses)) {
      st.past = [{ s: st.season, lv: leagueOf(st.best), lp: st.best }, ...st.past].slice(0, 12);
      this.core.toast({ text: `${seasonName(st.season)}이 끝났어요 — 최고 ${LEAGUES[leagueOf(st.best)].name}. 새 시즌이 시작돼요!`, kind: 'epic', icon: 'trophy' });
    }
    st.season = season;
    st.lp = LP.start;
    st.best = LP.start;
    st.wins = 0;
    st.losses = 0;
    this.core.markDirty();
  }

  league(lp = this.st.lp): number {
    return leagueOf(lp);
  }

  /** 다음 리그까지 진행도 (0~1), 최고 리그면 1 */
  progress(): { next: number | null; frac: number } {
    const i = this.league();
    const nxt = LEAGUES[i + 1];
    if (!nxt) return { next: null, frac: 1 };
    const lo = LEAGUES[i].min || LP.start - 100;
    return { next: nxt.min, frac: Math.max(0, Math.min(1, (this.st.lp - lo) / (nxt.min - lo))) };
  }

  /** 함대전 결과로 점수가 바뀜 (친선전은 그대로). 바뀐 점수를 돌려줌 */
  onBattle(role: 'atk' | 'def', win: boolean, foeLp?: number): number {
    this.roll();
    const st = this.st;
    let d: number;
    if (role === 'atk') {
      if (win) {
        const diff = foeLp != null ? Math.round((foeLp - st.lp) / LP.diffStep) : 0;
        d = LP.win + Math.max(LP.diffMin, Math.min(LP.diffMax, diff));
      } else d = -LP.loss;
    } else d = win ? LP.defWin : -LP.defLoss;
    const before = this.league();
    st.lp = Math.max(0, st.lp + d);
    st.best = Math.max(st.best, st.lp);
    if (win) st.wins++;
    else st.losses++;
    this.unlock('title:bronze', true);
    const after = this.league();
    if (after > before) {
      this.core.toast({ text: `${LEAGUES[after].name} 리그로 올라갔어요! 새 치장을 얻었어요`, kind: 'epic', icon: 'trophy' });
      this.core.sfx('ready');
    }
    for (let i = 1; i <= after; i++) this.unlockLeague(i);
    this.core.state.stats.bestLeague = Math.max(this.core.state.stats.bestLeague ?? 0, after);
    if (after > before) this.core.achievements.check();
    this.core.markDirty();
    return d;
  }

  /** 리그 보상 — 한 번 얻으면 영구 */
  private unlockLeague(i: number) {
    this.unlock(`title:${LEAGUE_TITLES[i]}`, true);
    for (const p of PAINT_ORDER) if (PAINTS[p].league === i) this.unlock(`paint:${p}`, true);
    for (const f of FLAG_ORDER) if (FLAG_PATTERNS[f].league === i) this.unlock(`flag:${f}`, true);
  }

  owns(id: string): boolean {
    const [kind, v] = id.split(':');
    if (kind === 'paint') return !!PAINTS[v as PaintId] && (PAINTS[v as PaintId].league == null || this.style.owned.includes(id));
    if (kind === 'flag') return !!FLAG_PATTERNS[v as FlagPattern] && (FLAG_PATTERNS[v as FlagPattern].league == null || this.style.owned.includes(id));
    if (kind === 'title') return !!TITLES[v as TitleId] && this.style.owned.includes(id);
    return false;
  }

  unlock(id: string, quiet = false): boolean {
    if (this.style.owned.includes(id)) return false;
    const [kind, v] = id.split(':');
    const ok = (kind === 'paint' && PAINTS[v as PaintId]) || (kind === 'flag' && FLAG_PATTERNS[v as FlagPattern]) || (kind === 'title' && TITLES[v as TitleId]);
    if (!ok) return false;
    this.style.owned.push(id);
    if (!quiet || kind === 'title') {
      const name = kind === 'title' ? `칭호 '${TITLES[v as TitleId].name}'` : kind === 'paint' ? `함선 색 '${PAINTS[v as PaintId].name}'` : `깃발 무늬 '${FLAG_PATTERNS[v as FlagPattern].name}'`;
      this.core.toast({ text: `새 치장: ${name}`, kind: 'good', icon: 'star' });
    }
    this.core.markDirty();
    return true;
  }

  setPaint(p: PaintId | null): boolean {
    if (p && !this.owns(`paint:${p}`)) return false;
    this.style.paint = p;
    this.core.events.emit('ships');
    this.core.markDirty();
    return true;
  }

  setFlag(f: string): boolean {
    const v = validFlag(f);
    if (!v || !this.owns(`flag:${v.split(':')[0]}`)) return false;
    this.style.flag = v;
    this.core.markDirty();
    return true;
  }

  setTitle(t: TitleId | null): boolean {
    if (t && !this.owns(`title:${t}`)) return false;
    this.style.title = t;
    this.core.markDirty();
    return true;
  }

  titleName(t = this.style.title): string {
    return t && TITLES[t] ? TITLES[t].name : '';
  }
}
