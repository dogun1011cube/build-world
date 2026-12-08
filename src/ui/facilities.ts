import type { GameCore } from '../core/game';
import type { BuildingInst, PlanetState } from '../core/state';
import { BUILDINGS, CATEGORY_NAMES, CATEGORY_ORDER, type BuildingDef } from '../data/buildings';
import { RESOURCES, RESOURCE_ORDER, fmt, fmtTime, type ResMap, type ResourceId } from '../data/resources';
import { esc, ic, buildingURL, rateHTML, bar } from './util';
import { renderFlow, renderAutomation, type RuleDraft } from './economy';

/** 시설 현황 — 건물 한 채의 지금 상태 */
export interface FacRow {
  p: PlanetState;
  b: BuildingInst;
  def: BuildingDef;
  /** build 건설 중 · paused 멈춤 · short 재료 부족 · full 저장 가득 · run 가동 중 · func 생산 없는 기능 건물 */
  status: 'build' | 'paused' | 'short' | 'full' | 'run' | 'func';
  eff: number;
  /** 실제 초당 생산/소비 (가동률 반영) */
  out: ResMap;
  inp: ResMap;
  short: ResourceId[];
  full: ResourceId[];
  slots: number;
}

export type FacTab = 'all' | 'res' | 'build' | 'issue' | 'flow' | 'auto';

const FULL = 0.999;

/** 생산이 없는 건물이 하는 일 */
function functionText(core: GameCore, r: FacRow): string[] {
  const { def, b } = r;
  const lm = Math.pow(def.levelProd, b.level - 1);
  const out: string[] = [];
  if (def.storage) out.push(`저장 한도 ${Object.entries(def.storage).map(([k, v]) => `${ic(k)}+${fmt((v as number) * lm)}`).join(' ')}`);
  const cap = core.buildings.slimeCapacityOf(b);
  if (cap) out.push(`슬라임 수용 +${cap}`);
  if (def.aura) out.push(`주변 ${def.aura.radius}칸 생산 +${Math.round(def.aura.bonus * 100)}%`);
  if (def.planetBonus) out.push(`행성 전체 생산 +${Math.round(def.planetBonus * lm * 100)}%`);
  switch (def.feature) {
    case 'nursery':
      out.push('슬라임 부화');
      break;
    case 'spaceport':
      out.push(`우주선 ${4 + 2 * (b.level - 1)}척 운용`);
      break;
    case 'comms':
      out.push(`탐사 범위 +${50 * b.level} · 우주선 속도 +10%`);
      break;
    case 'observatory':
      out.push(`탐사 행운 +${15 * b.level}%`);
      break;
    case 'elevator':
      out.push('우주선 비용 -25% · 속도 +15%');
      break;
    case 'terminal':
      out.push('교역 항로 거점');
      break;
    case 'hq':
      out.push('개척 본부');
      break;
  }
  return out;
}

/** 범위(이 행성 / 모든 행성) 안의 모든 건물 상태 계산 */
export function facilityRows(core: GameCore, planets: PlanetState[]): FacRow[] {
  const entries = new Map<number, { out: ResMap; inp: ResMap; eff: number }>();
  for (const e of core.res.getPlan()) if (e.kind === 'building') entries.set(e.id as number, e);
  const sat = core.res.satisfaction;
  const rows: FacRow[] = [];
  for (const p of planets) {
    for (const b of p.buildings) {
      const def = BUILDINGS[b.type];
      const slots = core.buildings.slots(b);
      const row: FacRow = { p, b, def, status: 'func', eff: 1, out: {}, inp: {}, short: [], full: [], slots };
      if (b.progress < 1) {
        row.status = 'build';
        rows.push(row);
        continue;
      }
      if (b.paused || b.held) {
        row.status = 'paused';
        rows.push(row);
        continue;
      }
      const e = entries.get(b.id);
      if (e) {
        row.eff = e.eff;
        for (const [k, v] of Object.entries(e.out)) if (v) row.out[k as ResourceId] = (v as number) * e.eff;
        for (const [k, v] of Object.entries(e.inp)) if (v) row.inp[k as ResourceId] = (v as number) * e.eff;
        row.short = (Object.keys(e.inp) as ResourceId[]).filter((r) => sat[r] < 0.99);
        const outs = Object.keys(e.out) as ResourceId[];
        row.full = outs.filter((r) => core.res.get(r) >= core.res.cap(r) * FULL);
        if (row.short.length && e.eff < 0.99) row.status = 'short';
        else if (outs.length && row.full.length === outs.length) row.status = 'full';
        else if (outs.length) row.status = 'run';
      }
      rows.push(row);
    }
  }
  return rows;
}

/** 재료 부족으로 효율이 떨어진 건물 수 (하단 메뉴 배지) */
export function shortageCount(core: GameCore): number {
  let n = 0;
  for (const e of core.res.getPlan()) if (e.kind === 'building' && e.eff < 0.99) n++;
  return n;
}

function statusTag(r: FacRow): string {
  switch (r.status) {
    case 'build':
      return `<span class="tag c">건설 중 ${Math.floor(r.b.progress * 100)}%</span>`;
    case 'paused':
      return `<span class="tag y">${r.b.held && !r.b.paused ? '규칙으로 멈춤' : '멈춤'}</span>`;
    case 'short':
      return `<span class="tag r">재료 부족 · 가동 ${Math.round(r.eff * 100)}%</span>`;
    case 'full':
      return `<span class="tag y">저장 가득</span>`;
    case 'run':
      return `<span class="tag g">가동 중</span>`;
    default:
      return `<span class="tag">상시 효과</span>`;
  }
}

function rowHTML(core: GameCore, r: FacRow, opts: { planetName: boolean; selected: number | null }): string {
  const { b, def, p } = r;
  let detail = '';
  if (r.status === 'build') {
    detail = `${bar(r.b.progress)}<div class="meta">남은 시간 ${fmtTime((1 - b.progress) * def.buildTime * core.prestige.buildMult())}</div>`;
  } else if (r.status === 'paused') {
    detail = `<div class="fnote">생산도 소비도 멈췄어요 <button class="btn small" data-a="unpause" data-v="${b.id}">다시 가동</button></div>`;
  } else {
    const rates = `${rateHTML(r.out, 'prod')} ${rateHTML(r.inp, 'cons')}`.trim();
    const fn = functionText(core, r);
    if (rates) detail += `<div class="frates">${rates}</div>`;
    if (fn.length && (r.status === 'func' || !rates)) detail += `<div class="ffunc">${fn.join(' · ')}</div>`;
    if (r.status === 'short') detail += `<div class="fwarn">부족한 재료: ${r.short.map((x) => `${ic(x)}${RESOURCES[x].name}`).join(' ')}</div>`;
    else if (r.full.length) detail += `<div class="fnote">${r.full.map((x) => `${ic(x)}${RESOURCES[x].name}`).join(' ')} 저장 한도가 가득 차서 생산분이 버려지고 있어요</div>`;
  }
  const idleHere = r.slots > b.slimes.length;
  const slimes = r.slots > 0 ? `<span class="fslime ${idleHere ? 'free' : ''}" title="일하는 슬라임 / 자리">${ic('slime')}${b.slimes.length}/${r.slots}</span>` : '';
  const where = opts.planetName ? `<span class="meta">${esc(p.name)}</span>` : '';
  return `<div class="card fac ${opts.selected === b.id ? 'sel' : ''}" data-a="facgo" data-v="${p.id}:${b.id}" title="눌러서 이 건물로 이동">
    <img class="fthumb" src="${buildingURL(b.type)}" alt="">
    <div class="fmain"><div class="fhead"><span class="tt">${esc(def.name)} <span class="meta">Lv.${b.level}</span> ${where}</span><span class="fright">${slimes}${statusTag(r)}</span></div>${detail}</div>
  </div>`;
}

export interface FacOpts {
  tab: FacTab;
  scopeAll: boolean;
  selected: number | null;
  tabBtn: (panel: string, id: string, label: string, n?: number | string) => string;
  draft: RuleDraft;
}

export function renderFacilities(core: GameCore, o: FacOpts): [string, string] {
  const st = core.state;
  const multi = st.planets.length > 1;
  const scopeAll = multi && o.scopeAll;
  const planets = scopeAll ? st.planets : [core.planets.active];
  const rows = facilityRows(core, planets);
  const nBuild = rows.filter((r) => r.status === 'build').length;
  const nShort = rows.filter((r) => r.status === 'short').length;
  const nFull = rows.filter((r) => r.status === 'full').length;
  const nRun = rows.filter((r) => r.status === 'run').length;
  const nPaused = rows.filter((r) => r.status === 'paused').length;
  const tabs = [
    o.tabBtn('facilities', 'all', '전체', rows.length || undefined),
    o.tabBtn('facilities', 'res', '자원별'),
    o.tabBtn('facilities', 'build', '건설 중', nBuild || undefined),
    o.tabBtn('facilities', 'issue', '확인 필요', nShort + nFull || undefined),
    o.tabBtn('facilities', 'flow', '흐름'),
    o.tabBtn('facilities', 'auto', '자동화', st.rules.length || undefined),
  ].join('');
  const usedSlots = rows.reduce((s, r) => s + (r.status === 'build' ? 0 : r.b.slimes.length), 0);
  const allSlots = rows.reduce((s, r) => s + (r.status === 'build' ? 0 : r.slots), 0);
  const scope = multi
    ? `<div class="fscope"><button class="btn small ${scopeAll ? '' : 'primary'}" data-a="facscope" data-v="here">이 행성 (${esc(core.planets.active.name)})</button><button class="btn small ${scopeAll ? 'primary' : ''}" data-a="facscope" data-v="all">모든 행성</button></div>`
    : '';
  const summary = `${scope}<div class="card fsum">
    <span class="tag g">가동 중 ${nRun}</span>${nBuild ? `<span class="tag c">건설 중 ${nBuild}</span>` : ''}${nShort ? `<span class="tag r">재료 부족 ${nShort}</span>` : ''}${nFull ? `<span class="tag y">저장 가득 ${nFull}</span>` : ''}${nPaused ? `<span class="tag y">멈춤 ${nPaused}</span>` : ''}
    <span class="tag">${ic('slime')} 슬라임 ${usedSlots}/${allSlots}</span></div>`;
  if (!rows.length) {
    return [tabs, `${summary}<div class="hint">아직 지은 건물이 없어요.</div><div class="btnrow"><button class="btn primary" data-a="panel" data-v="build">${ic('build')} 건설하러 가기</button></div>`];
  }
  const ro = { planetName: scopeAll, selected: o.selected };
  let body = '';
  if (o.tab === 'flow') return [tabs, scope + renderFlow(core, rows, planets, scopeAll)];
  if (o.tab === 'auto') return [tabs, renderAutomation(core, o.draft)];
  if (o.tab === 'res') body = renderByResource(core, rows, planets, ro, scopeAll);
  else if (o.tab === 'build') {
    const list = rows.filter((r) => r.status === 'build').sort((a, b) => b.b.progress - a.b.progress);
    body = list.length ? list.map((r) => rowHTML(core, r, ro)).join('') : '<div class="hint">지금 짓고 있는 건물이 없어요.</div>';
  } else if (o.tab === 'issue') {
    const short = rows.filter((r) => r.status === 'short');
    const full = rows.filter((r) => r.status === 'full');
    if (!short.length && !full.length) body = '<div class="hint">확인이 필요한 건물이 없어요. 모두 잘 돌아가고 있어요!</div>';
    else {
      if (short.length) body += `<div class="sect">재료 부족 ${short.length}</div><div class="hint">재료가 모자라 덜 돌아가요. 부족한 재료를 만드는 건물을 더 짓거나 업그레이드하세요.</div>${short.map((r) => rowHTML(core, r, ro)).join('')}`;
      if (full.length) body += `<div class="sect">저장 가득 ${full.length}</div><div class="hint">만든 자원을 더 쌓을 곳이 없어요. 저장 건물을 짓거나 자원을 써 주세요.</div>${full.map((r) => rowHTML(core, r, ro)).join('')}`;
    }
  } else {
    for (const cat of CATEGORY_ORDER) {
      const list = rows.filter((r) => r.def.category === cat).sort((a, b) => a.def.name.localeCompare(b.def.name) || b.b.level - a.b.level);
      if (!list.length) continue;
      body += `<div class="sect">${CATEGORY_NAMES[cat]} ${list.length}</div>${list.map((r) => rowHTML(core, r, ro)).join('')}`;
    }
  }
  const hint = '<div class="hint">건물을 누르면 그 건물로 이동해 자세한 정보를 볼 수 있어요.</div>';
  return [tabs, summary + hint + body];
}

/** 자원별 — 어떤 건물이 무엇을 얼마나 만들고 쓰는지 */
function renderByResource(core: GameCore, rows: FacRow[], planets: PlanetState[], ro: { planetName: boolean; selected: number | null }, scopeAll: boolean): string {
  const pids = new Set(planets.map((p) => p.id));
  const slimeOut: ResMap = {};
  const stationOut: ResMap = {};
  for (const e of core.res.getPlan()) {
    if (e.kind === 'slime' && pids.has(e.planet)) for (const [k, v] of Object.entries(e.out)) slimeOut[k as ResourceId] = (slimeOut[k as ResourceId] ?? 0) + (v as number);
    if (e.kind === 'station' && scopeAll) for (const [k, v] of Object.entries(e.out)) stationOut[k as ResourceId] = (stationOut[k as ResourceId] ?? 0) + (v as number);
  }
  const mini = (r: FacRow, v: number, total: number, cls: 'prod' | 'cons') =>
    `<div class="frow" data-a="facgo" data-v="${r.p.id}:${r.b.id}"><img src="${buildingURL(r.b.type)}" alt=""><span class="fname">${esc(r.def.name)} <span class="meta">Lv.${r.b.level}${ro.planetName ? ` · ${esc(r.p.name)}` : ''}</span>${r.status === 'short' ? ' <span class="tag r">부족</span>' : ''}</span><span class="${cls}">${cls === 'prod' ? '+' : '-'}${v < 0.1 ? v.toFixed(2) : fmt(v)}/초</span><span class="meta fpct">${total > 0 ? Math.round((v / total) * 100) : 0}%</span></div>`;
  const other = (label: string, v: number, total: number) => `<div class="frow plain"><span class="fdot"></span><span class="fname">${label}</span><span class="prod">+${v < 0.1 ? v.toFixed(2) : fmt(v)}/초</span><span class="meta fpct">${total > 0 ? Math.round((v / total) * 100) : 0}%</span></div>`;
  let html = '';
  for (const res of RESOURCE_ORDER) {
    const prod = rows.filter((r) => (r.out[res] ?? 0) > 0).sort((a, b) => (b.out[res] ?? 0) - (a.out[res] ?? 0));
    const cons = rows.filter((r) => (r.inp[res] ?? 0) > 0).sort((a, b) => (b.inp[res] ?? 0) - (a.inp[res] ?? 0));
    const sl = slimeOut[res] ?? 0;
    const stn = stationOut[res] ?? 0;
    if (!prod.length && !cons.length && sl <= 0 && stn <= 0) continue;
    const pTotal = prod.reduce((s, r) => s + (r.out[res] ?? 0), 0) + sl + stn;
    const cTotal = cons.reduce((s, r) => s + (r.inp[res] ?? 0), 0);
    const net = pTotal - cTotal;
    const full = core.res.get(res) >= core.res.cap(res) * FULL;
    html += `<div class="card fres"><div class="fhead"><span class="tt">${ic(res)} ${RESOURCES[res].name}${full ? ' <span class="tag y">가득</span>' : ''}</span><span style="color:${net >= 0 ? 'var(--green)' : 'var(--red)'}">${net >= 0 ? '+' : '-'}${fmt(Math.abs(net))}/초</span></div>
      <div class="meta">생산 +${fmt(pTotal)}${cTotal > 0 ? ` · 소비 -${fmt(cTotal)}` : ''} · 보유 ${fmt(core.res.get(res))}/${fmt(core.res.cap(res))}</div>
      ${prod.length || sl > 0 || stn > 0 ? `<div class="fsub">만드는 곳</div>${prod.map((r) => mini(r, r.out[res] ?? 0, pTotal, 'prod')).join('')}${sl > 0 ? other('슬라임 자체 생산', sl, pTotal) : ''}${stn > 0 ? other('우주 정거장', stn, pTotal) : ''}` : ''}
      ${cons.length ? `<div class="fsub">쓰는 곳</div>${cons.map((r) => mini(r, r.inp[res] ?? 0, cTotal, 'cons')).join('')}` : ''}</div>`;
  }
  return html || '<div class="hint">아직 자원을 만들거나 쓰는 건물이 없어요.</div>';
}
