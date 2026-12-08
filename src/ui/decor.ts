import type { GameCore } from '../core/game';
import type { App } from '../app';
import { BEAUTY_TIERS, ORNAMENTS, ORN_ORDER, PLANT_TREE, TOOLS, TOOL_ORDER, ROAD_BASE, ROAD_MAX, ROAD_PER, type OrnId, type TerraTool } from '../data/terra';
import { esc, ic, costHTML, terraURL } from './util';

/** 도구 썸네일 */
function toolThumb(core: GameCore, tool: TerraTool): string {
  const p = core.planets.active;
  switch (tool) {
    case 'tree': return terraURL('deco', PLANT_TREE[p.biome][0]);
    case 'flower': return terraURL('deco', 'flowers');
    case 'road': return terraURL('tile', 'road');
    case 'pond': return terraURL('tile', 'water');
    case 'fill': return terraURL('tile', 'dirt');
    case 'clear': return terraURL('deco', 'rock');
  }
}

/** 아름다움 요약 카드 */
export function beautyCard(core: GameCore): string {
  const p = core.planets.active;
  const b = core.terra.beauty(p);
  const t = BEAUTY_TIERS[b.tier];
  const next = BEAUTY_TIERS[b.tier + 1];
  const prog = next ? Math.max(0, Math.min(1, (b.score - t.min) / (next.min - t.min))) : 1;
  const parts = [`자연·물 ${b.nature}${b.nature >= b.cap ? ` <span class="meta">(최대 ${b.cap})</span>` : ''}`, `장식 ${b.orn}`];
  if (b.homes) parts.push(`보금자리 +${b.homes}`);
  if (b.industry) parts.push(`<span style="color:var(--coral)">산업 ${b.industry}</span>`);
  return `<div class="card beauty"><div class="row" style="justify-content:space-between"><span class="tt">${ic('heart')} ${esc(p.name)}의 아름다움</span><span class="bscore" style="color:${t.color}">${b.score} · ${t.name}</span></div>
    <div class="pbar"><i style="width:${prog * 100}%;background:${t.color}"></i></div>
    <div class="meta">${parts.join(' · ')}${next ? ` · 다음 단계 '${next.name}'까지 ${next.min - b.score}` : ' · 최고 단계'}</div>
    <div class="ds" style="color:${b.tier ? 'var(--green)' : 'var(--dim)'}">슬라임 행복: ${esc(core.terra.effectText(t))}</div></div>`;
}

export function renderDecor(core: GameCore, app: App): string {
  const st = core.state;
  const p = core.planets.active;
  const cur = app.terraTool;
  const tools = TOOL_ORDER.map((id) => {
    const d = TOOLS[id];
    const lock = st.stage < d.stage;
    const cost = core.terra.toolCost(id);
    const afford = core.res.canAfford(cost);
    const name = id === 'tree' ? `${d.name} (${core.terra.treeName(p)})` : d.name;
    return `<div class="card dcard ${lock ? 'lock' : ''} ${cur === id ? 'sel' : ''}"><img class="dthumb" src="${toolThumb(core, id)}" alt=""><div class="dbody"><div class="tt">${esc(name)}</div><div class="ds">${esc(d.desc)}</div>${Object.keys(cost).length ? costHTML(core, cost) : ''}${lock ? `<div class="ds" style="color:var(--red)">${ic('lock')} ${d.stage}단계부터</div>` : ''}</div>${lock ? '' : `<button class="btn small ${afford || !Object.keys(cost).length ? 'primary' : ''}" data-a="terra" data-v="${id}">${cur === id ? '사용 중' : '고르기'}</button>`}</div>`;
  }).join('');
  const orns = ORN_ORDER.filter((id) => ORNAMENTS[id].stage <= st.stage + 1).map((id) => {
    const d = ORNAMENTS[id];
    const lock = st.stage < d.stage;
    const cost = core.terra.ornCost(id, p);
    const afford = core.res.canAfford(cost);
    const n = core.terra.ornCount(p, id);
    return `<div class="card dcard ${lock ? 'lock' : ''} ${cur === 'o:' + id ? 'sel' : ''}"><img class="dthumb" src="${terraURL('orn', id)}" alt=""><div class="dbody"><div class="row" style="justify-content:space-between"><span class="tt">${esc(d.name)}</span><span class="meta">아름다움 +${d.beauty}${n ? ` · ${n}개` : ''}</span></div><div class="ds">${esc(d.desc)}${d.light ? ' 밤에 빛나요.' : ''}</div>${costHTML(core, cost)}${lock ? `<div class="ds" style="color:var(--red)">${ic('lock')} ${d.stage}단계부터</div>` : ''}</div>${lock ? '' : `<button class="btn small ${afford ? 'primary' : ''}" data-a="terra" data-v="o:${id}" ${afford ? '' : 'disabled'}>${cur === 'o:' + id ? '놓는 중' : afford ? '놓기' : '자원 부족'}</button>`}</div>`;
  }).join('');
  const roads = core.terra.roadCount(p);
  return `${beautyCard(core)}
    <div class="hint">도구를 고른 뒤 섬을 누르거나 끌어서 칠하세요. 꾸미기 중에는 두 손가락(마우스 오른쪽·가운데 버튼)으로 화면을 움직여요.</div>
    <div class="sect">지형 도구</div>${tools}
    <div class="ds meta">길: 닿은 건물 생산 +${Math.round(ROAD_BASE * 100)}%, 같은 길에 이어진 건물 1채마다 +${Math.round(ROAD_PER * 100)}% (최대 +${Math.round(ROAD_MAX * 100)}%) · 이 행성의 길 ${roads}칸</div>
    <div class="sect">장식물</div>${orns}`;
}

/** 꾸미기 모드의 건설 바 */
export function terraBar(core: GameCore, app: App): string {
  const tool = app.terraTool!;
  const p = core.planets.active;
  const orn = tool.startsWith('o:');
  const name = orn ? ORNAMENTS[tool.slice(2) as OrnId].name : TOOLS[tool as TerraTool].name;
  const cost = orn ? core.terra.ornCost(tool.slice(2) as OrnId, p) : core.terra.toolCost(tool as TerraTool);
  const st = core.state;
  const chips = TOOL_ORDER.filter((id) => st.stage >= TOOLS[id].stage).map((id) => `<button class="btn small ${tool === id ? 'primary' : ''}" data-a="terra" data-v="${id}" title="${esc(TOOLS[id].name)}"><img src="${toolThumb(core, id)}" alt="" class="tchip"></button>`).join('');
  const b = core.terra.beauty(p);
  return `<div style="min-width:0"><div class="tt">${ic('heart')} 꾸미기 · ${esc(name)} <span class="meta" style="color:${BEAUTY_TIERS[b.tier].color}">아름다움 ${b.score}</span></div>${Object.keys(cost).length ? costHTML(core, cost) : '<div class="hint">무료</div>'}<div class="btnrow tbar">${chips}</div></div><button class="btn small" data-a="cancelmode">완료</button>`;
}
