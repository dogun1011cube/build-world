import type { GameCore } from '../core/game';
import type { PlanetState } from '../core/state';
import type { FacRow } from './facilities';
import { BUILDINGS, type BuildingId } from '../data/buildings';
import { RESOURCES, RESOURCE_ORDER, fmt, type ResMap, type ResourceId } from '../data/resources';
import { esc, ic, buildingURL } from './util';
import { BASE_VALUE, MARKET_FEE, MARKET_STAGE, MARKET_TICK, resourceVisible } from '../core/managers/market';
import { AUTOMATION_STAGE } from '../core/managers/automation';

const rate = (v: number) => (v < 0.1 ? v.toFixed(2) : fmt(v));

function resChips(m: ResMap, cls: 'prod' | 'cons', short?: Set<string>): string {
  const e = Object.entries(m).filter(([, v]) => (v as number) > 0);
  if (!e.length) return '<span class="meta">—</span>';
  return e.map(([k, v]) => `<span class="fchip ${cls} ${short?.has(k) ? 'bad' : ''}" title="${RESOURCES[k as ResourceId].name}">${ic(k)}${rate(v as number)}</span>`).join('');
}

// ───────────────────────── 생산 흐름 ─────────────────────────

/** 건물 종류별로 무엇을 넣어 무엇을 만드는지 — 원료 → 가공 → 고급 순서로 */
export function renderFlow(core: GameCore, rows: FacRow[], planets: PlanetState[], scopeAll: boolean): string {
  const pids = new Set(planets.map((p) => p.id));
  const groups = new Map<BuildingId, { n: number; out: ResMap; inp: ResMap; eff: number; effN: number; paused: number; short: Set<string> }>();
  for (const r of rows) {
    if (r.status === 'build' || r.status === 'func') continue;
    const def = r.def;
    if (!def.produces && !def.consumes) continue;
    let g = groups.get(r.b.type);
    if (!g) {
      g = { n: 0, out: {}, inp: {}, eff: 0, effN: 0, paused: 0, short: new Set() };
      groups.set(r.b.type, g);
    }
    g.n++;
    if (r.status === 'paused') {
      g.paused++;
      continue;
    }
    for (const [k, v] of Object.entries(r.out)) g.out[k as ResourceId] = (g.out[k as ResourceId] ?? 0) + (v as number);
    for (const [k, v] of Object.entries(r.inp)) g.inp[k as ResourceId] = (g.inp[k as ResourceId] ?? 0) + (v as number);
    g.eff += r.eff;
    g.effN++;
    for (const s of r.short) g.short.add(s);
  }
  // 슬라임·정거장
  const slimeOut: ResMap = {};
  let slimeN = 0;
  const stationOut: ResMap = {};
  let stationN = 0;
  for (const e of core.res.getPlan()) {
    if (e.kind === 'slime' && pids.has(e.planet)) {
      slimeN++;
      for (const [k, v] of Object.entries(e.out)) slimeOut[k as ResourceId] = (slimeOut[k as ResourceId] ?? 0) + (v as number);
    }
    if (e.kind === 'station' && scopeAll) {
      stationN++;
      for (const [k, v] of Object.entries(e.out)) stationOut[k as ResourceId] = (stationOut[k as ResourceId] ?? 0) + (v as number);
    }
  }
  // 자원별 합계
  const prod: ResMap = {};
  const cons: ResMap = {};
  const addTo = (t: ResMap, m: ResMap) => {
    for (const [k, v] of Object.entries(m)) t[k as ResourceId] = (t[k as ResourceId] ?? 0) + (v as number);
  };
  for (const g of groups.values()) {
    addTo(prod, g.out);
    addTo(cons, g.inp);
  }
  addTo(prod, slimeOut);
  addTo(prod, stationOut);
  const maxV = Math.max(0.001, ...RESOURCE_ORDER.map((r) => Math.max(prod[r] ?? 0, cons[r] ?? 0)));
  let bal = '';
  for (const r of RESOURCE_ORDER) {
    const p = prod[r] ?? 0;
    const c = cons[r] ?? 0;
    if (p <= 0 && c <= 0) continue;
    const net = p - c;
    const full = core.res.get(r) >= core.res.cap(r) * 0.999;
    bal += `<div class="flowbal"><span class="fname">${ic(r)} ${RESOURCES[r].name}</span><span class="fbars"><i class="p" style="width:${(p / maxV) * 100}%"></i><i class="c" style="width:${(c / maxV) * 100}%"></i></span><span class="${net >= 0 ? 'prod' : 'cons'}">${net >= 0 ? '+' : '−'}${rate(Math.abs(net))}</span>${full ? '<span class="tag y">가득</span>' : ''}</div>`;
  }
  // 단계: 원료(입력 없음) → 가공(입력 있음, 출력 등급 순)
  const tierOf = (m: ResMap) => Math.max(0, ...Object.keys(m).map((k) => RESOURCES[k as ResourceId].tier + (k === 'circuits' ? 0.5 : 0)));
  const list = [...groups.entries()].map(([type, g]) => ({ type, g, def: BUILDINGS[type] }));
  const raw = list.filter((x) => !x.def.consumes).sort((a, b) => tierOf(a.def.produces ?? {}) - tierOf(b.def.produces ?? {}) || a.def.name.localeCompare(b.def.name));
  const proc = list.filter((x) => x.def.consumes).sort((a, b) => tierOf(a.def.produces ?? {}) - tierOf(b.def.produces ?? {}) || a.def.name.localeCompare(b.def.name));
  const row = (x: (typeof list)[number]) => {
    const eff = x.g.effN ? x.g.eff / x.g.effN : 1;
    const state = x.g.paused === x.g.n ? '<span class="tag y">멈춤</span>' : x.def.consumes && eff < 0.99 ? `<span class="tag r">${Math.round(eff * 100)}%</span>` : '';
    const ins = x.def.consumes ? `<span class="fin">${resChips(x.g.inp, 'cons', x.g.short)}</span><span class="farrow">→</span>` : '';
    return `<div class="flowrow">${ins}<span class="fnode"><img src="${buildingURL(x.type)}" alt=""><span>${esc(x.def.name)}<span class="meta"> ×${x.g.n}${x.g.paused && x.g.paused < x.g.n ? ` (멈춤 ${x.g.paused})` : ''}</span></span>${state}</span><span class="farrow">→</span><span class="fout">${resChips(x.g.out, 'prod')}</span></div>`;
  };
  let html = `<div class="card"><div class="tt">자원 수지 <span class="meta">초당 · 초록 생산 / 빨강 소비</span></div>${bal || '<div class="hint">아직 생산이 없어요</div>'}</div>`;
  if (slimeN || stationN || raw.length) {
    html += `<div class="sect">원료 생산</div>`;
    if (slimeN) html += `<div class="flowrow"><span class="fnode"><span class="fdot"></span><span>슬라임 자체 생산<span class="meta"> ×${slimeN}</span></span></span><span class="farrow">→</span><span class="fout">${resChips(slimeOut, 'prod')}</span></div>`;
    if (stationN) html += `<div class="flowrow"><span class="fnode"><span class="fdot"></span><span>우주 정거장<span class="meta"> ×${stationN}</span></span></span><span class="farrow">→</span><span class="fout">${resChips(stationOut, 'prod')}</span></div>`;
    html += raw.map(row).join('');
  }
  if (proc.length) html += `<div class="sect">가공 사슬</div><div class="hint">왼쪽 재료를 써서 오른쪽 자원을 만들어요. 빨간 재료는 모자란 재료예요.</div>${proc.map(row).join('')}`;
  else if (core.state.stage >= 3) html += `<div class="hint">재료를 가공하는 건물(공장 등)을 지으면 여기에 생산 사슬이 나타나요.</div>`;
  return html;
}

// ───────────────────────── 자동화 ─────────────────────────

export interface RuleDraft {
  res: ResourceId;
  op: 'below' | 'above';
  pct: number;
  action: 'pause' | 'resume';
  target: BuildingId | null;
}

export function ruleText(r: { res: ResourceId; op: 'below' | 'above'; pct: number; action: 'pause' | 'resume'; target: BuildingId }): string {
  return `${ic(r.res)} ${RESOURCES[r.res].name}이(가) ${r.pct}% ${r.op === 'below' ? '아래' : '넘으면'}${r.op === 'below' ? '면' : ''} → <b>${esc(BUILDINGS[r.target].name)}</b> ${r.action === 'pause' ? '멈춤' : '다시 가동'}`;
}

export function renderAutomation(core: GameCore, d: RuleDraft): string {
  const st = core.state;
  const au = core.automation;
  if (st.stage < AUTOMATION_STAGE) return `<div class="hint">자동화 규칙은 정착지(2단계)부터 쓸 수 있어요. 건물 정보 카드에서 건물을 직접 멈출 수는 지금도 있어요.</div>`;
  const chip = (field: string, value: string, label: string, on: boolean) => `<button class="btn small ${on ? 'primary' : ''}" data-a="rd" data-v="${field}:${value}">${label}</button>`;
  // 멈출 수 있는 건물 종류
  const types = new Map<BuildingId, number>();
  for (const p of st.planets) for (const b of p.buildings) if (au.canPause(b)) types.set(b.type, (types.get(b.type) ?? 0) + 1);
  const resList = RESOURCE_ORDER.filter((r) => resourceVisible(r, st.stage, st.resources[r]));
  // 추천 규칙: 재료를 쓰는 건물마다 "재료가 모자라면 멈춤 / 넉넉하면 가동"
  const has = (t: BuildingId, r: ResourceId) => st.rules.some((x) => x.target === t && x.res === r);
  const sugg: string[] = [];
  for (const t of types.keys()) {
    const def = BUILDINGS[t];
    for (const r of Object.keys(def.consumes ?? {}) as ResourceId[]) {
      if (has(t, r)) continue;
      sugg.push(`<div class="frow plain wrap"><span class="fname">${ic(r)} ${RESOURCES[r].name} 15% 아래 → <b>${esc(def.name)}</b> 멈춤 · 45% 넘으면 가동</span><button class="btn small" data-a="rguard" data-v="${t}:${r}:15:45">추가</button></div>`);
    }
    // 만든 것이 가득 차면 재료 아끼기
    if (def.consumes) {
      for (const r of Object.keys(def.produces ?? {}) as ResourceId[]) {
        if (has(t, r)) continue;
        sugg.push(`<div class="frow plain wrap"><span class="fname">${ic(r)} ${RESOURCES[r].name} 95% 넘으면 → <b>${esc(def.name)}</b> 멈춤 · 70% 아래면 가동 <span class="meta">(재료 아끼기)</span></span><button class="btn small" data-a="rsave" data-v="${t}:${r}">추가</button></div>`);
      }
    }
  }
  const rules = st.rules
    .map((r) => {
      const now = au.active(r);
      const fired = au.fired.get(r.id);
      return `<div class="card rule ${r.on ? '' : 'off'}"><div class="row" style="justify-content:space-between;gap:8px"><span class="ds" style="color:var(--ink)">${ruleText(r)}</span><span class="row" style="gap:4px;flex:none"><button class="btn small ${r.on ? 'primary' : ''}" data-a="rtoggle" data-v="${r.id}">${r.on ? '켜짐' : '꺼짐'}</button><button class="btn small danger" data-a="rdel" data-v="${r.id}">✕</button></span></div>
        <div class="meta">지금 ${RESOURCES[r.res].name} ${Math.round(au.ratio(r.res))}% · ${now ? '<span style="color:var(--gold)">조건 충족</span>' : '대기'}${fired != null ? ` · ${Math.max(0, Math.round(st.time - fired))}초 전 작동` : ''} · 대상 ${au.targets(r.target).length}채</div></div>`;
    })
    .join('');
  const paused = st.planets.flatMap((p) => p.buildings.filter((b) => au.isPaused(b)).map((b) => ({ p, b })));
  const target = d.target && types.has(d.target) ? d.target : [...types.keys()][0] ?? null;
  return `<div class="card"><div class="tt">${ic('factory')} 자동화 규칙</div><div class="ds">자원 양(저장 한도 대비 %)에 따라 건물을 자동으로 멈추거나 다시 돌려요. 멈춘 건물은 생산도 소비도 하지 않아요.
    "아래면 멈춤 + 넘으면 가동" 두 규칙을 짝으로 쓰면 깜빡이지 않고 안정적으로 돌아가요.</div><div class="meta">규칙 ${st.rules.length} / ${au.maxRules()} · 2초마다 확인 · 모든 행성의 같은 종류 건물에 적용</div></div>
    ${rules ? `<div class="sect">내 규칙</div>${rules}` : ''}
    ${sugg.length ? `<div class="sect">추천 규칙 <span class="meta">한 번에 두 개씩 추가돼요</span></div><div class="card">${sugg.slice(0, 8).join('')}</div>` : ''}
    <div class="sect">새 규칙 만들기</div>
    ${types.size ? `<div class="card rulebuild">
      <div class="meta">자원</div><div class="btnrow">${resList.map((r) => chip('res', r, `${ic(r)}${RESOURCES[r].name}`, d.res === r)).join('')}</div>
      <div class="meta">조건</div><div class="btnrow">${chip('op', 'below', '보다 적으면', d.op === 'below')}${chip('op', 'above', '보다 많으면', d.op === 'above')}${[10, 25, 50, 75, 95].map((v) => chip('pct', String(v), v + '%', d.pct === v)).join('')}</div>
      <div class="meta">동작</div><div class="btnrow">${chip('action', 'pause', '멈춤', d.action === 'pause')}${chip('action', 'resume', '다시 가동', d.action === 'resume')}</div>
      <div class="meta">대상 건물</div><div class="btnrow">${[...types.entries()].map(([t, n]) => chip('target', t, `${esc(BUILDINGS[t].name)} ×${n}`, target === t)).join('')}</div>
      ${target ? `<div class="ds" style="margin-top:6px;color:var(--ink)">${ruleText({ res: d.res, op: d.op, pct: d.pct, action: d.action, target })}</div><div class="btnrow"><button class="btn primary" data-a="radd" data-v="${target}">규칙 추가</button></div>` : ''}
    </div>` : '<div class="hint">멈출 수 있는 건물(무언가를 만들거나 쓰는 건물)이 아직 없어요.</div>'}
    ${paused.length ? `<div class="sect">멈춘 건물 ${paused.length}</div>${paused.map(({ p, b }) => `<div class="frow plain"><img src="${buildingURL(b.type)}" alt=""><span class="fname">${esc(BUILDINGS[b.type].name)} <span class="meta">Lv.${b.level}${st.planets.length > 1 ? ' · ' + esc(p.name) : ''} · ${b.held && !b.paused ? '규칙' : '직접'}</span></span><button class="btn small" data-a="unpause" data-v="${b.id}">다시 가동</button></div>`).join('')}` : ''}`;
}

// ───────────────────────── 시장 ─────────────────────────

export interface MarketSel {
  sell: ResourceId;
  buy: ResourceId;
  pct: number;
}

function spark(h: number[]): string {
  if (h.length < 2) return '<svg class="spark" viewBox="0 0 60 16"></svg>';
  const lo = Math.min(...h, 0.9);
  const hi = Math.max(...h, 1.1);
  const pts = h.map((v, i) => `${((i / (h.length - 1)) * 60).toFixed(1)},${(15 - ((v - lo) / (hi - lo)) * 14).toFixed(1)}`).join(' ');
  const up = h[h.length - 1] >= h[0];
  const base = (15 - ((1 - lo) / (hi - lo)) * 14).toFixed(1);
  return `<svg class="spark" viewBox="0 0 60 16" preserveAspectRatio="none"><line x1="0" y1="${base}" x2="60" y2="${base}" stroke="rgba(255,255,255,.15)" stroke-width="1"/><polyline points="${pts}" fill="none" stroke="${up ? '#7ee08a' : '#ff8a7a'}" stroke-width="1.5"/></svg>`;
}

export function renderMarket(core: GameCore, sel: MarketSel): string {
  const st = core.state;
  const mk = core.market;
  if (st.stage < MARKET_STAGE) return `<div class="hint">자원 시장은 정착지(2단계)부터 열려요.</div>`;
  const list = mk.tradable();
  const sell = list.includes(sel.sell) ? sel.sell : list[0];
  const buy = list.includes(sel.buy) && sel.buy !== sell ? sel.buy : list.find((r) => r !== sell)!;
  const boom = st.market.boom && st.market.boom.until > st.time ? st.market.boom : null;
  const rows = list
    .map((r) => {
      const m = mk.mult(r);
      const tr = mk.trend(r);
      const arrow = tr > 0.005 ? `<span class="prod">▲${Math.round(tr * 100)}%</span>` : tr < -0.005 ? `<span class="cons">▼${Math.round(-tr * 100)}%</span>` : '<span class="meta">—</span>';
      const perMin = mk.price(r) / mk.price('minerals');
      return `<div class="mkrow ${boom?.res === r ? 'boom' : ''}"><span class="fname">${ic(r)} ${RESOURCES[r].name}${boom?.res === r ? ' <span class="tag y">수요 급증</span>' : ''}</span>${spark(st.market.hist[r] ?? [])}<span class="mkx" style="color:${m >= 1.15 ? 'var(--green)' : m <= 0.85 ? 'var(--coral)' : 'var(--ink)'}">×${m.toFixed(2)}</span>${arrow}<span class="meta mkv">${r === 'minerals' ? '기준' : `광물 ${perMin >= 100 ? fmt(perMin) : perMin.toFixed(1)}`}</span></div>`;
    })
    .join('');
  const chip = (a: string, r: ResourceId, on: boolean, dis = false) => `<button class="btn small ${on ? 'primary' : ''}" data-a="${a}" data-v="${r}" ${dis ? 'disabled' : ''}>${ic(r)}${RESOURCES[r].name}</button>`;
  const have = st.resources[sell];
  const q = mk.quote(sell, buy, (have * sel.pct) / 100);
  const ratePer = (mk.price(sell) * (1 - MARKET_FEE)) / mk.price(buy);
  return `<div class="card"><div class="tt">${ic('market')} 자원 시장</div><div class="ds">남는 자원을 모자란 자원으로 바꿔요. 수수료 ${Math.round(MARKET_FEE * 100)}%.
    시세는 ${MARKET_TICK}초마다 오르내리고, 한꺼번에 많이 팔면 그 자원 값이 떨어져요(많이 사면 오름). 시간이 지나면 기준가(×1.00)로 돌아가요.</div>
    ${boom ? `<div class="ds" style="color:var(--gold)">${ic(boom.res)} ${RESOURCES[boom.res].name} 수요 급증 — 값 1.6배 (${Math.ceil(boom.until - st.time)}초 남음)</div>` : ''}</div>
    <div class="sect">교환</div>
    <div class="card mkbox">
      <div class="meta">팔 자원</div><div class="btnrow">${list.map((r) => chip('mksell', r, r === sell, st.resources[r] < 1)).join('')}</div>
      <div class="meta">받을 자원</div><div class="btnrow">${list.map((r) => chip('mkbuy', r, r === buy, r === sell)).join('')}</div>
      <div class="meta">양 (보유량 대비)</div><div class="btnrow">${[10, 25, 50, 100].map((v) => `<button class="btn small ${sel.pct === v ? 'primary' : ''}" data-a="mkpct" data-v="${v}">${v}%</button>`).join('')}</div>
      <div class="mkquote">${ic(sell)} <b>${fmt(q.amount)}</b> <span class="farrow">→</span> ${ic(buy)} <b class="prod">${fmt(q.got)}</b></div>
      <div class="meta" style="text-align:center">1 ${RESOURCES[sell].name} = ${ratePer >= 100 ? fmt(ratePer) : ratePer.toFixed(ratePer < 0.1 ? 3 : 2)} ${RESOURCES[buy].name} (수수료 포함)${q.capped ? ` · <span style="color:var(--gold)">${RESOURCES[buy].name} 저장 한도에 맞춰 줄였어요</span>` : ''}</div>
      <div class="btnrow" style="justify-content:center"><button class="btn gold" data-a="mktrade" ${q.amount > 0 && q.got > 0 ? '' : 'disabled'}>교환하기</button></div>
    </div>
    <div class="sect">시세 <span class="meta">기준가 대비 · 최근 ${(st.market.hist.minerals ?? []).length}회</span></div>
    <div class="card">${rows}</div>
    <div class="ds meta">기준 가치(광물 1): ${list.map((r) => `${RESOURCES[r].name} ${BASE_VALUE[r]}`).join(' · ')}</div>`;
}
