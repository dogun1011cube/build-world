import type { GameCore } from '../game';
import type { MissionInst } from '../state';
import { MISSIONS, DAILY_COUNT, WEEKLY_COUNT, missionReward, type MissionDef } from '../../data/life';
import type { ResMap } from '../../data/resources';
import { SLIMES } from '../../data/slimes';
import { pickWeighted } from '../rng';

const pad = (n: number) => String(n).padStart(2, '0');

/** 기기 시각 기준 날짜 키 (YYYY-MM-DD) */
export function dayKey(d = new Date()): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** 이번 주 월요일 날짜 키 */
export function weekKey(d = new Date()): string {
  const m = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  m.setDate(m.getDate() - ((m.getDay() + 6) % 7));
  return 'W' + dayKey(m);
}

/** 다음 자정 / 다음 월요일 자정까지 남은 초 */
export function untilReset(weekly: boolean, d = new Date()): number {
  const next = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
  if (weekly) next.setDate(next.getDate() + ((8 - next.getDay()) % 7));
  return Math.max(0, (next.getTime() - d.getTime()) / 1000);
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seeded(seed: number) {
  let a = seed || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class MissionManager {
  constructor(private core: GameCore) {}

  def(m: MissionInst): MissionDef | undefined {
    return MISSIONS.find((d) => d.id === m.id);
  }

  text(m: MissionInst): string {
    const d = this.def(m);
    return d ? d.text.replace('{n}', m.need >= 1000 ? Math.round(m.need).toLocaleString('ko-KR') : String(m.need)) : m.id;
  }

  progress(m: MissionInst): number {
    const d = this.def(m);
    if (!d) return 0;
    return Math.max(0, Math.min(m.need, (this.core.state.stats[d.stat] ?? 0) - m.base));
  }

  done(m: MissionInst): boolean {
    return this.progress(m) >= m.need;
  }

  reward(weekly: boolean): ResMap {
    return missionReward(this.core.state.stage, weekly);
  }

  claimable(): number {
    const ms = this.core.state.missions;
    return [...ms.daily, ...ms.weekly].filter((m) => !m.claimed && this.done(m)).length;
  }

  private generate(weekly: boolean, key: string): MissionInst[] {
    const st = this.core.state;
    const rnd = seeded(hash(key + ':' + st.seed));
    const pool = MISSIONS.filter((d) => !!d.weekly === weekly && (d.minStage ?? 1) <= st.stage).map((d) => ({ d, w: 1 }));
    const out: MissionInst[] = [];
    const usedStats = new Set<string>();
    const n = weekly ? WEEKLY_COUNT : DAILY_COUNT;
    while (out.length < n && pool.length) {
      const pick = pickWeighted(pool, rnd());
      pool.splice(pool.indexOf(pick), 1);
      if (usedStats.has(pick.d.stat)) continue;
      usedStats.add(pick.d.stat);
      out.push({ id: pick.d.id, need: pick.d.need(st.stage), base: st.stats[pick.d.stat] ?? 0, claimed: false });
    }
    return out;
  }

  /** 날짜가 바뀌었으면 새 미션을 받음 */
  refresh(now = new Date()): boolean {
    const ms = this.core.state.missions;
    const dk = dayKey(now);
    const wk = weekKey(now);
    let changed = false;
    if (ms.day !== dk) {
      ms.day = dk;
      ms.daily = this.generate(false, dk);
      changed = true;
    }
    if (ms.week !== wk) {
      ms.week = wk;
      ms.weekly = this.generate(true, wk);
      changed = true;
    }
    if (changed) this.core.events.emit('missions');
    return changed;
  }

  claim(weekly: boolean, idx: number): ResMap | null {
    const ms = this.core.state.missions;
    const m = (weekly ? ms.weekly : ms.daily)[idx];
    if (!m || m.claimed || !this.done(m)) return null;
    m.claimed = true;
    const got = this.core.res.add(this.reward(weekly), { ignoreCap: true });
    let text = `미션 완료 보상을 받았어요!`;
    // 주간 미션은 슬라임 알도 하나 줌
    if (weekly) {
      const p = this.core.planets.active;
      const target = this.core.slimes.hasRoom(p) ? p : this.core.state.planets.find((x) => this.core.slimes.hasRoom(x));
      if (target) {
        const pool = this.core.slimes.hatchPool(target);
        const sp = pickWeighted(pool, Math.random()).id;
        this.core.slimes.create(sp, target, { source: 'mission', announce: false });
        text = `주간 미션 완료! ${SLIMES[sp].name}이(가) 알에서 태어났어요`;
      } else {
        this.core.res.add({ gel: 200 * this.core.state.stage }, { ignoreCap: true });
        text = '주간 미션 완료! (슬라임 자리가 없어 젤리로 받았어요)';
      }
    }
    this.core.toast({ text, kind: 'epic', icon: 'mission' });
    this.core.sfx('achievement');
    this.core.events.emit('missions');
    return got;
  }
}
