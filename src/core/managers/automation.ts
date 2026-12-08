import type { GameCore } from '../game';
import type { AutoRule, BuildingInst, PlanetState } from '../state';
import { BUILDINGS, type BuildingId } from '../../data/buildings';
import { RESOURCES, type ResourceId } from '../../data/resources';

export const AUTOMATION_STAGE = 2;

/**
 * 건물 일시정지와 자동화 규칙.
 * 멈춘 건물은 생산도 소비도 하지 않습니다. 직접 멈춤(paused)과 규칙이 멈춤(held)은 따로 기억하고,
 * 둘 중 하나라도 켜져 있으면 멈춘 것으로 봅니다.
 */
export class AutomationManager {
  private acc = 0;
  /** 규칙별 마지막 작동 시각 (UI 표시용, 저장 안 함) */
  fired = new Map<number, number>();

  constructor(private core: GameCore) {}

  get unlocked(): boolean {
    return this.core.state.stage >= AUTOMATION_STAGE;
  }

  maxRules(): number {
    return 3 + this.core.state.stage;
  }

  isPaused(b: BuildingInst): boolean {
    return !!(b.paused || b.held);
  }

  /** 멈출 수 있는 건물 — 무언가를 만들거나 쓰는 건물 */
  canPause(b: BuildingInst): boolean {
    const def = BUILDINGS[b.type];
    return b.progress >= 1 && !!(def.produces || def.consumes);
  }

  togglePause(id: number): boolean {
    const f = this.core.buildings.find(id);
    if (!f || !this.canPause(f.b)) return false;
    const b = f.b;
    if (this.isPaused(b)) {
      b.paused = false;
      b.held = false;
    } else b.paused = true;
    this.core.markDirty();
    this.core.events.emit('buildings');
    this.core.sfx('click');
    return this.isPaused(b);
  }

  addRule(r: Omit<AutoRule, 'id' | 'on'>): AutoRule | null {
    const st = this.core.state;
    if (st.rules.length >= this.maxRules()) {
      this.core.toast({ text: `규칙은 ${this.maxRules()}개까지 만들 수 있어요 (문명 단계가 오르면 늘어나요)`, kind: 'warn' });
      return null;
    }
    const rule: AutoRule = { ...r, pct: Math.max(0, Math.min(100, Math.round(r.pct))), id: this.core.nextId(), on: true };
    st.rules.push(rule);
    this.core.events.emit('rules');
    this.evaluate();
    return rule;
  }

  /** 입력 자원이 모자라면 멈추고, 넉넉해지면 다시 돌리는 규칙 한 쌍 */
  addGuard(target: BuildingId, res: ResourceId, low = 15, high = 45): boolean {
    if (this.core.state.rules.length + 2 > this.maxRules()) {
      this.core.toast({ text: `규칙 자리가 2개 필요해요 (최대 ${this.maxRules()}개)`, kind: 'warn' });
      return false;
    }
    this.addRule({ res, op: 'below', pct: low, action: 'pause', target });
    this.addRule({ res, op: 'above', pct: high, action: 'resume', target });
    this.core.toast({ text: `${RESOURCES[res].name}이(가) ${low}% 아래면 ${BUILDINGS[target].name} 멈춤, ${high}% 넘으면 다시 가동`, kind: 'good', icon: 'factory' });
    return true;
  }

  removeRule(id: number) {
    const st = this.core.state;
    const r = st.rules.find((x) => x.id === id);
    if (!r) return;
    st.rules = st.rules.filter((x) => x !== r);
    this.release(r.target);
    this.core.events.emit('rules');
  }

  toggleRule(id: number) {
    const r = this.core.state.rules.find((x) => x.id === id);
    if (!r) return;
    r.on = !r.on;
    if (!r.on) this.release(r.target);
    this.core.events.emit('rules');
    this.evaluate();
  }

  /** 규칙이 걸어 둔 멈춤을 풂 — 남은 규칙이 다음 평가 때 다시 판단 */
  private release(target: BuildingId) {
    let changed = false;
    for (const b of this.targets(target)) {
      if (b.held) {
        b.held = false;
        changed = true;
      }
    }
    if (changed) {
      this.core.markDirty();
      this.core.events.emit('buildings');
    }
  }

  targets(type: BuildingId): BuildingInst[] {
    const out: BuildingInst[] = [];
    for (const p of this.core.state.planets) for (const b of p.buildings) if (b.type === type && b.progress >= 1) out.push(b);
    return out;
  }

  ratio(res: ResourceId): number {
    const cap = this.core.res.cap(res);
    return cap > 0 ? (this.core.state.resources[res] / cap) * 100 : 0;
  }

  /** 지금 조건이 맞는지 */
  active(r: AutoRule): boolean {
    const v = this.ratio(r.res);
    return r.op === 'below' ? v < r.pct : v > r.pct;
  }

  evaluate() {
    let changed = false;
    for (const r of this.core.state.rules) {
      if (!r.on || !this.active(r)) continue;
      const hold = r.action === 'pause';
      let did = false;
      for (const b of this.targets(r.target)) {
        if (!!b.held !== hold) {
          b.held = hold;
          changed = did = true;
        }
      }
      if (did) this.fired.set(r.id, this.core.state.time);
    }
    if (changed) {
      this.core.markDirty();
      this.core.events.emit('buildings');
    }
  }

  step(dt: number) {
    this.acc += dt;
    if (this.acc < 2) return;
    this.acc = 0;
    if (this.core.state.rules.length) this.evaluate();
  }

  /** 행성의 멈춘 건물 수 */
  pausedCount(p: PlanetState): number {
    return p.buildings.filter((b) => this.isPaused(b)).length;
  }
}
