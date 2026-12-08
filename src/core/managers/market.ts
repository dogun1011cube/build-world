import type { GameCore } from '../game';
import { RESOURCES, RESOURCE_ORDER, type ResourceId } from '../../data/resources';

/** 자원 1단위의 기준 가치 (광물 = 1) */
export const BASE_VALUE: Record<ResourceId, number> = {
  minerals: 1,
  bio: 1,
  energy: 1.2,
  gel: 2,
  research: 2.5,
  alloy: 6,
  crystal: 12,
  circuits: 25,
  exotic: 300,
};

/** 거래 수수료 */
export const MARKET_FEE = 0.12;
/** 시세가 바뀌는 간격 (게임 초) */
export const MARKET_TICK = 30;
export const MARKET_STAGE = 2;
const HIST = 24;

export interface TradeQuote {
  sell: ResourceId;
  buy: ResourceId;
  /** 실제로 팔 양 (받을 곳의 저장 한도에 맞춰 줄어들 수 있음) */
  amount: number;
  got: number;
  /** 저장 한도 때문에 줄었는지 */
  capped: boolean;
}

/** 자원 시장 — 시세가 오르내리고, 사고팔면 그 자원 값이 움직임 */
export class MarketManager {
  constructor(private core: GameCore) {}

  /** 수수료 — 영구 보너스 '상인의 눈'으로 줄어듦 */
  fee(): number {
    return this.core.prestige ? this.core.prestige.marketFee(MARKET_FEE) : MARKET_FEE;
  }

  get unlocked(): boolean {
    return this.core.state.stage >= MARKET_STAGE;
  }

  /** 시장에서 다룰 수 있는 자원 — 이미 공개된 자원만 */
  tradable(): ResourceId[] {
    const st = this.core.state;
    return RESOURCE_ORDER.filter((r) => resourceVisible(r, st.stage, st.resources[r]));
  }

  mult(r: ResourceId): number {
    const m = this.core.state.market;
    let v = m.mult[r] ?? 1;
    if (m.boom && m.boom.res === r && m.boom.until > this.core.state.time) v *= 1.6;
    return v;
  }

  price(r: ResourceId): number {
    return BASE_VALUE[r] * this.mult(r);
  }

  /** 직전 대비 변화 (+0.05 = 5% 상승) */
  trend(r: ResourceId): number {
    const h = this.core.state.market.hist[r] ?? [];
    if (h.length < 2) return 0;
    return h[h.length - 1] / h[h.length - 2] - 1;
  }

  quote(sell: ResourceId, buy: ResourceId, amount: number): TradeQuote {
    const res = this.core.res;
    let amt = Math.max(0, Math.min(amount, this.core.state.resources[sell]));
    let got = (amt * this.price(sell) * (1 - this.fee())) / this.price(buy);
    const space = Math.max(0, res.cap(buy) - this.core.state.resources[buy]);
    let capped = false;
    if (got > space) {
      capped = true;
      amt *= space / Math.max(1e-9, got);
      got = space;
    }
    return { sell, buy, amount: Math.floor(amt), got: Math.floor(got), capped };
  }

  trade(sell: ResourceId, buy: ResourceId, amount: number): TradeQuote | null {
    if (!this.unlocked || sell === buy) return null;
    const q = this.quote(sell, buy, amount);
    if (q.amount <= 0 || q.got <= 0) {
      this.core.toast({ text: q.capped ? `${RESOURCES[buy].name} 저장 공간이 가득 찼어요` : '교환할 양이 없어요', kind: 'warn' });
      return null;
    }
    const st = this.core.state;
    st.resources[sell] -= q.amount;
    st.resources[buy] += q.got;
    // 많이 팔수록 값이 떨어지고, 많이 살수록 오름
    const value = q.amount * this.price(sell);
    const depth = 400 * Math.pow(st.stage, 2.2);
    const k = Math.min(0.2, value / depth);
    const m = st.market.mult;
    m[sell] = clamp((m[sell] ?? 1) * (1 - k));
    m[buy] = clamp((m[buy] ?? 1) * (1 + k));
    st.stats.trades = (st.stats.trades ?? 0) + 1;
    this.core.events.emit('resources');
    this.core.events.emit('market');
    this.core.sfx('coin');
    return q;
  }

  step(quiet: boolean) {
    const st = this.core.state;
    const m = st.market;
    if (m.boom && m.boom.until <= st.time) m.boom = null;
    if (st.time < m.next) return;
    m.next = st.time + MARKET_TICK;
    for (const r of RESOURCE_ORDER) {
      const cur = m.mult[r] ?? 1;
      // 평균으로 돌아가려는 힘 + 무작위 흔들림
      const noise = (Math.random() + Math.random() + Math.random() - 1.5) * 0.09;
      m.mult[r] = clamp(cur + (1 - cur) * 0.12 + noise);
      const h = (m.hist[r] ??= []);
      h.push(+m.mult[r].toFixed(3));
      if (h.length > HIST) h.splice(0, h.length - HIST);
    }
    if (!m.boom && this.unlocked && Math.random() < 0.06) {
      const list = this.tradable().filter((r) => r !== 'exotic');
      const r = list[Math.floor(Math.random() * list.length)];
      if (r) {
        m.boom = { res: r, until: st.time + 180 };
        if (!quiet) this.core.toast({ text: `시장 소식: ${RESOURCES[r].name} 수요 급증! 3분 동안 값이 1.6배예요`, kind: 'good', icon: r });
      }
    }
    this.core.events.emit('market');
  }
}

/** 단계에 따라 공개되는 자원 (상단 바와 같은 규칙) */
export function resourceVisible(r: ResourceId, stage: number, have: number): boolean {
  if (have > 0) return true;
  const tier = RESOURCES[r].tier;
  if (tier === 0) return r !== 'research' || stage >= 2;
  if (r === 'exotic') return stage >= 5;
  if (r === 'circuits') return stage >= 4;
  return stage >= 3;
}

function clamp(v: number) {
  return Math.min(2, Math.max(0.5, v));
}
