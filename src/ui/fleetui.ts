import type { GameCore } from '../core/game';
import type { App } from '../app';
import type { Ship } from '../core/state';
import { SHIPS } from '../data/buildings';
import { RESOURCES, fmt, fmtTime } from '../data/resources';
import { ARTIFACTS } from '../data/planets';
import { CIVS } from '../data/cosmos';
import { GROUPS, MODULES, MOD_ORDER, SHIP_MAX_LV, THEMES, WARP, WEAPON_NAMES, type ModId } from '../data/frontier';
import { esc, ic, costHTML, bar } from './util';

// ───────── 대규모 업데이트 8 — 은하 탭 · 함선 강화 ─────────

/** 탐사 패널 — 은하 탭 */
export function renderGalaxies(core: GameCore, app: App): string {
  const w = core.warp;
  const ws = core.state.warp;
  let h = `<div class="hint">워프 게이트를 지으면 새 은하가 열려요. 은하마다 많이 나는 자원과 깊은 곳에 잠든 유물이 달라요. 은하 연합(8단계)이 되면 워프 게이트끼리 항로가 이어져요.</div>`;
  // 워프 게이트 건설
  if (ws.build) {
    h += `<div class="card ready"><div class="tt">${ic('mega')} 워프 게이트 건설 중</div>${bar(ws.build.progress)}<div class="meta">남은 시간 ${fmtTime((1 - ws.build.progress) * w.nextTime())}</div></div>`;
  } else if (ws.galaxies.length < WARP.maxGalaxies) {
    const err = w.canStart();
    const cost = w.nextCost();
    const afford = core.res.canAfford(cost);
    const next = THEMES[['nebula', 'frost', 'ember', 'garden', 'void'][ws.galaxies.length % 5] as keyof typeof THEMES];
    h += `<div class="card"><div class="tt">${ic('mega')} 워프 게이트 ${ws.galaxies.length + 1}호</div><div class="ds">다음 은하: <b style="color:${next.color}">${esc(next.name)}</b> — ${esc(next.desc)}</div>${costHTML(core, cost)}<div class="meta">건설 시간 ${fmtTime(w.nextTime())}</div>
      ${err ? `<div class="ds" style="color:var(--red)">${esc(err)}</div>` : ''}<div class="btnrow" style="justify-content:flex-end"><button class="btn small ${!err && afford ? 'gold' : ''}" data-a="warp" ${!err && afford ? '' : 'disabled'}>건설 시작</button></div></div>`;
  }
  h += `<div class="sect">은하 ${w.count()}/${WARP.maxGalaxies + 1}</div>`;
  const list = [0, ...ws.galaxies.map((x) => x.g)];
  for (const g of list) {
    const th = w.theme(g);
    const nodes = core.galaxy.galaxyNodes(g);
    const colonies = nodes.filter((n) => n.planetId).length;
    const explored = nodes.filter((n) => n.explored && n.kind !== 'gate').length;
    const total = nodes.filter((n) => n.kind !== 'gate' && !n.pirate && !n.expires).length;
    const relic = th.relic ? ARTIFACTS.find((a) => a.id === th.relic) : undefined;
    const pirates = core.frontier.pirateBases(g).length;
    h += `<div class="card ${app.galaxyIdx === g ? 'sel' : ''}"><div class="row" style="justify-content:space-between"><span class="tt" style="color:${th.color}">${esc(w.name(g))}</span><button class="btn small" data-a="galview" data-v="${g}">${ic('galaxy')} 지도</button></div>
      ${g ? `<div class="ds">${esc(th.desc)}</div><div class="ds" style="color:${th.color}">${th.res.map((r) => RESOURCES[r].name).join('·')} 생산 +50%</div>` : ''}
      <div class="kv"><span>탐사 / 식민지</span><span>${explored}/${total} · ${colonies}</span></div>
      ${relic ? `<div class="kv"><span>은하 유물</span><span>${core.state.artifacts.includes(relic.id) ? `<b style="color:var(--gold)">${esc(relic.name)}</b>` : '???'}</span></div>` : ''}
      ${pirates ? `<div class="kv"><span>해적 기지</span><span style="color:var(--red)">${pirates}곳</span></div>` : ''}</div>`;
  }
  // 살아 움직이는 은하
  const bases = core.frontier.pirateBases();
  const claims = core.frontier.claims();
  const comet = core.state.nodes.find((n) => n.kind === 'comet');
  if (bases.length || claims.length || comet) {
    h += `<div class="sect">은하 소식</div>`;
    for (const n of bases) h += `<div class="row" style="justify-content:space-between;padding:2px 0"><span>${ic('pirate')} ${esc(n.name)} <span class="meta">Lv.${n.pirate!.lv} · ${esc(w.name(n.g ?? 0))}</span></span><button class="btn small" data-a="galnode" data-v="${n.id}">보기</button></div>`;
    if (bases.length) h += `<div class="meta">해적 기지 때문에 해적 습격 +${Math.round((core.frontier.raidMult() - 1) * 100)}%</div>`;
    if (comet) h += `<div class="row" style="justify-content:space-between;padding:2px 0"><span>${ic('star')} ${esc(comet.name)} <span class="meta">${fmtTime(Math.max(0, (comet.expires ?? 0) - core.state.time))} 남음</span></span><button class="btn small primary" data-a="galnode" data-v="${comet.id}">보기</button></div>`;
    const byCiv = new Map<string, number>();
    for (const n of claims) byCiv.set(n.claim!, (byCiv.get(n.claim!) ?? 0) + 1);
    for (const [c, k] of byCiv) h += `<div class="ds" style="color:${CIVS[c as keyof typeof CIVS].color}">${esc(CIVS[c as keyof typeof CIVS].name)}의 영역 ${k}곳 — 조약을 맺으면 더 넓히지 않아요</div>`;
  }
  return h;
}

/** 함선 한 척 — 목록 줄 */
export function shipRow(core: GameCore, s: Ship, open: boolean): string {
  const exp = core.state.expeditions.find((e) => e.ship === s.id || e.fleet?.includes(s.id));
  const route = core.state.routes.find((r) => r.ship === s.id);
  const status = exp ? `원정 중 → ${esc(core.galaxy.node(exp.node)?.name ?? '')}` : route ? '항로 운항 중' : '대기 중';
  const st = core.fleet.stats(s);
  const power = core.fleet.power(s);
  const lv = s.lv ?? 1;
  const tags = `${power ? `<span class="meta">${ic('sword')}${fmt(Math.round(power))}${st.weapon ? ` · ${WEAPON_NAMES[st.weapon]}` : ''}</span>` : ''}${s.group ? ` <span class="tag y">${s.group}편대</span>` : ''}`;
  let h = `<div class="row" style="justify-content:space-between;padding:4px 0"><span><button class="linkbtn" data-a="shipsel" data-v="${s.id}">${ic('ship')} ${SHIPS[s.type].name}${lv > 1 ? ` Lv.${lv}` : ''}</button> ${tags}</span><span class="row" style="gap:6px"><span class="tag ${s.status === 'idle' ? 'g' : 'c'}">${status}</span>${s.status === 'idle' ? `<button class="btn small" data-a="scrap" data-v="${s.id}">해체</button>` : ''}</span></div>`;
  if (open) h += shipDetail(core, s);
  return h;
}

function shipDetail(core: GameCore, s: Ship): string {
  const f = core.fleet;
  const def = SHIPS[s.type];
  const st = f.stats(s);
  let h = `<div class="card" style="margin:2px 0 6px">`;
  if (def.combat) {
    h += `<div class="kv"><span>공격 / 내구</span><span>${fmt(Math.round(st.atk))} / ${fmt(Math.round(st.hp))}</span></div>
      <div class="kv"><span>방패 · 속도</span><span>${Math.round(st.shield * 100)}% · +${Math.round(st.speed * 100)}%</span></div>
      <div class="kv"><span>무기</span><span>${st.weapon ? WEAPON_NAMES[st.weapon] : '—'} <span class="meta">레이저 › 전투기 › 미사일 › 레이저</span></span></div>`;
  } else h += `<div class="ds">싸우지 않는 배예요. 엔진·스캐너 모듈을 달 수 있어요.</div>`;
  if (!f.unlocked) return h + `<div class="ds" style="color:var(--amber)">${ic('lock')} 연구 '함대 교리'를 마치면 강화·모듈·편대를 쓸 수 있어요</div></div>`;
  const lv = s.lv ?? 1;
  if (def.combat) {
    const err = f.canUpgrade(s);
    const cost = f.upgradeCost(s);
    h += `<div class="sect">강화 Lv.${lv}/${SHIP_MAX_LV}</div>`;
    if (lv < SHIP_MAX_LV) h += `<div class="ds">공격·내구 +20%</div>${costHTML(core, cost)}<div class="btnrow"><button class="btn small ${!err && core.res.canAfford(cost) ? 'gold' : ''}" data-a="shipup" data-v="${s.id}" ${!err && core.res.canAfford(cost) ? '' : 'disabled'} ${err ? `title="${esc(err)}"` : ''}>${ic('up')} 강화</button></div>`;
    h += `<div class="sect">편대</div><div class="btnrow">${Array.from({ length: GROUPS + 1 }, (_, g) => `<button class="btn small ${(s.group ?? 0) === g ? 'primary' : ''}" data-a="shipgroup" data-v="${s.id}:${g}">${g ? `${g}편대` : '없음'}</button>`).join('')}</div>`;
  }
  const slots = f.slots(s);
  const mods = s.mods ?? [];
  h += `<div class="sect">모듈 ${mods.length}/${slots}</div>`;
  h += mods.length ? `<div class="btnrow">${mods.map((m, i) => `<button class="btn small" data-a="shipunmod" data-v="${s.id}:${i}" data-tip="txt:${esc(MODULES[m].desc)} — 누르면 떼어 내요 (재료 절반 돌려받음)">${esc(MODULES[m].name)} ✕</button>`).join('')}</div>` : '<div class="ds">달린 모듈이 없어요</div>';
  if (mods.length < slots && s.status === 'idle') {
    for (const id of MOD_ORDER) {
      const m = MODULES[id];
      if (m.weapon && !def.combat) continue;
      if (!def.combat && !m.speed && !m.luck) continue;
      const afford = core.res.canAfford(m.cost);
      h += `<div class="row" style="justify-content:space-between;gap:6px;padding:2px 0"><span><b>${esc(m.name)}</b> <span class="meta">${esc(m.desc)}</span></span><button class="btn small ${afford ? 'primary' : ''}" data-a="shipmod" data-v="${s.id}:${id}" ${afford ? '' : 'disabled'}>달기</button></div>${costHTML(core, m.cost)}`;
    }
  }
  return h + '</div>';
}

/** 은하 탭·함선 버튼 — 처리했으면 true */
export function fleetAct(core: GameCore, app: App, a: string, v: string): boolean {
  switch (a) {
    case 'warp':
      core.warp.start();
      return true;
    case 'galview':
      app.setView('galaxy');
      app.setGalaxy(Number(v) || 0);
      return true;
    case 'galnode': {
      const n = core.galaxy.node(v);
      if (!n) return true;
      app.setView('galaxy');
      app.setGalaxy(n.g ?? 0);
      app.selectNode(n.id);
      return true;
    }
    case 'shipup':
      core.fleet.upgrade(Number(v));
      return true;
    case 'shipgroup': {
      const [id, g] = v.split(':').map(Number);
      core.fleet.setGroup(id, g);
      return true;
    }
    case 'shipmod': {
      const [id, m] = v.split(':');
      core.fleet.equip(Number(id), m as ModId);
      return true;
    }
    case 'shipunmod': {
      const [id, i] = v.split(':').map(Number);
      core.fleet.unequip(id, i);
      return true;
    }
  }
  return false;
}
