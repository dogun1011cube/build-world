import type { GameCore } from '../core/game';
import type { App } from '../app';
import type { BossState, CivState, GalaxyNode } from '../core/state';
import { BOSSES, BOSS_ORDER, CIVS, CIV_ORDER, TREATIES, relLevel, type CivId } from '../data/cosmos';
import { fmt, fmtTime, type ResMap, type ResourceId } from '../data/resources';
import { SHIPS } from '../data/buildings';
import { esc, ic, costHTML, bar, slimeURL } from './util';
import { resText } from '../core/managers/cosmos';
import { FRONTIER, GROUPS, WEAPON_BEATS, WEAPON_NAMES, pirateLoot, type Weapon } from '../data/frontier';

const resChip = (r: ResourceId, n: number) => `<span class="dchip">${ic(r)}${fmt(n)}</span>`;
const mapChips = (m: ResMap) =>
  Object.entries(m)
    .filter(([, v]) => (v as number) > 0)
    .map(([k, v]) => resChip(k as ResourceId, v as number))
    .join('');

function relBar(rel: number): string {
  const l = relLevel(rel);
  const pos = ((rel + 100) / 200) * 100;
  return `<div class="relbar"><i style="left:${pos.toFixed(1)}%"></i></div><div class="kv"><span>관계 <b style="color:${l.color}">${l.name}</b></span><span>${rel >= 0 ? '+' : ''}${Math.round(rel)}</span></div>`;
}

/** 해적 습격 상태 카드 */
export function pirateCard(core: GameCore): string {
  const cs = core.state.cosmos;
  const cm = core.cosmos;
  if (!cm.piratesActive && !cs.raids && !cs.raid) return '';
  const r = cs.raid;
  let h = '';
  if (r) {
    const p = core.planets.get(r.planet) ?? core.planets.home();
    const d = cm.defense(p);
    const left = Math.max(0, r.arrive - core.state.time);
    const ok = d.total >= r.power;
    const terr = cm.tributeError();
    h += `<div class="card raid"><div class="row" style="justify-content:space-between"><span class="tt">${ic('pirate')} 해적 '${esc(r.gang)}' 접근 중</span><span class="tag ${left < 30 ? 'r' : 'y'}">${fmtTime(left)}</span></div>
      <div class="ds">목표: <b>${esc(p.name)}</b> · 해적선 ${r.ships}척</div>
      <div class="vs"><div><div class="meta">해적 전력</div><b style="color:var(--red)">${r.power}</b></div><div class="vsx">VS</div><div><div class="meta">우리 방어력</div><b style="color:${ok ? 'var(--green)' : 'var(--amber)'}">${d.total}</b></div></div>
      ${bar(Math.min(1, d.total / Math.max(1, r.power)), ok ? 'g' : 'r')}
      <div class="meta">포탑 ${Math.round(d.towers)} · 대기 함대 ${Math.round(d.fleet)} · 동맹 원군 ${Math.round(d.allies)}${d.mult > 1 ? ` · ×${d.mult.toFixed(2)}` : ''}</div>
      <div class="ds" style="color:${ok ? 'var(--green)' : 'var(--amber)'}">${ok ? '이대로면 막아낼 수 있어요!' : '방어력이 부족해요 — 포탑을 짓거나 전투함을 대기시키거나, 공물을 바쳐 돌려보낼 수 있어요.'}</div>
      <div class="sect">공물</div>${costHTML(core, r.demand)}
      <div class="btnrow"><button class="btn small ${terr ? '' : 'gold'}" data-a="tribute" ${terr ? 'disabled' : ''}>${ic('crate')} 공물 바치기</button><button class="btn small" data-a="ngo" data-v="${p.id}">${ic('planet')} 행성 보기</button></div>
      ${core.mods.features.has('defense') ? '' : `<div class="ds" style="color:var(--amber)">${ic('lock')} 연구 '행성 방위'로 방어 포탑과 전투함을 만들 수 있어요.</div>`}</div>`;
  } else {
    const next = cs.raidIn >= 0 ? `다음 습격 예상: 약 ${fmtTime(cs.raidIn)} 뒤` : '아직 해적의 낌새는 없어요';
    h += `<div class="card"><div class="tt">${ic('pirate')} 우주 해적</div><div class="ds">${next}${cs.bosses.find((b) => b.id === 'citadel')?.defeated ? ' · 요새가 무너져 해적이 약해졌어요' : ''}</div>
      <div class="kv"><span>예상 전력</span><span>${Math.round(cm.raidPower())}</span></div>
      <div class="kv"><span>막아냄 / 약탈당함 / 공물</span><span>${core.state.stats.raidsWon ?? 0} / ${core.state.stats.raidsLost ?? 0} / ${core.state.stats.tributes ?? 0}</span></div>
      ${cs.last ? `<div class="ds" style="color:${cs.last.won ? 'var(--green)' : 'var(--amber)'}">최근: ${esc(cs.last.text)}</div>` : ''}
      <div class="sect">행성별 방어력</div>${core.state.planets.map((p) => `<div class="kv"><span>${esc(p.name)}</span><span>${ic('shield')} ${cm.defense(p).total}</span></div>`).join('')}
      ${core.mods.features.has('defense') ? '' : `<div class="ds" style="color:var(--amber)">${ic('lock')} 연구 '행성 방위'로 방어 포탑과 전투함을 만들 수 있어요.</div>`}</div>`;
  }
  return h;
}

export function civCard(core: GameCore, c: CivState, compact = false): string {
  const cm = core.cosmos;
  const def = CIVS[c.id];
  if (!c.met) {
    return `<div class="card lock civ"><div class="row"><span class="cport unknown">?</span><div><div class="tt">미확인 문명 신호</div><div class="ds">은하 지도의 '미지의 신호' 중 하나에서 규칙적인 전파가 잡혀요. 탐사선을 보내 보세요.</div></div></div></div>`;
  }
  const t = TREATIES[c.treaty];
  const nextT = TREATIES[c.treaty + 1];
  const gerr = cm.giftError(c);
  const terr = cm.treatyError(c);
  let h = `<div class="card civ" style="--civ:${def.color}"><div class="row"><span class="cport"><img src="${slimeURL(def.species, 1, 2)}" alt=""></span><div style="flex:1"><div class="tt" style="color:${def.color}">${esc(def.name)}</div><div class="meta">${esc(def.people)} · ${t.name}</div></div>${compact ? '' : `<button class="btn small" data-a="cnode" data-v="${c.node}">${ic('galaxy')}</button>`}</div>
    ${compact ? '' : `<div class="ds">${esc(def.desc)}</div>`}${relBar(c.rel)}
    <div class="ds">조약 혜택 — 친선: ${esc(def.friend.text)} · 동맹: ${esc(def.ally.text)}</div>
    <div class="btnrow"><button class="btn small ${gerr ? '' : 'primary'}" data-a="gift" data-v="${c.id}" ${gerr ? `disabled title="${esc(gerr)}"` : ''}>${ic('heart')} 선물 ${mapChips(cm.giftCost(c))}</button>
    ${nextT ? `<button class="btn small ${terr ? '' : 'gold'}" data-a="treaty" data-v="${c.id}" ${terr ? `disabled title="${esc(terr)}"` : ''}>${ic('star')} ${nextT.name}</button>` : '<span class="tag g">동맹</span>'}</div>
    ${gerr && gerr.includes('초') ? `<div class="meta">${esc(gerr)}</div>` : ''}
    ${nextT ? `<div class="meta">${nextT.name}: 관계 ${nextT.need} 이상 · ${resText(nextT.cost)}</div>` : ''}`;
  if (c.request) {
    const rq = c.request;
    const rerr = cm.requestError(c);
    h += `<div class="creq"><div class="row" style="justify-content:space-between"><span>${ic('mission')} <b>부탁</b> ${resChip(rq.res, rq.amt)}</span><span class="meta">${fmtTime(Math.max(0, rq.until - core.state.time))}</span></div><div class="row" style="justify-content:space-between"><span class="meta">보답 ${mapChips(rq.reward)} · 관계 +10</span><button class="btn small ${rerr ? '' : 'primary'}" data-a="creq" data-v="${c.id}" ${rerr ? 'disabled' : ''}>들어주기</button></div></div>`;
  }
  if (!compact) {
    const rate = cm.rate(c);
    h += `<div class="sect">교역 제안 <span class="meta">· 비율 ×${rate.toFixed(2)} · 새 제안까지 ${fmtTime(Math.max(0, c.dealsAt - core.state.time))}</span></div>`;
    c.deals.forEach((d, i) => {
      const err = cm.dealError(c, d);
      h += `<div class="cdeal ${d.left <= 0 ? 'off' : ''}"><span>${resChip(d.give, d.giveAmt)}<span class="farrow">→</span>${resChip(d.get, cm.dealGet(c, d))}</span><span class="row" style="gap:6px"><span class="meta">${d.left}회</span><button class="btn small ${err ? '' : 'primary'}" data-a="cdeal" data-v="${c.id}:${i}" ${err ? `disabled title="${esc(err)}"` : ''}>교환</button></span></div>`;
    });
  }
  return h + '</div>';
}

export function bossCard(core: GameCore, b: BossState, node: GalaxyNode | undefined, compact = false): string {
  const def = BOSSES[b.id];
  if (!node?.explored) {
    return `<div class="card lock"><div class="tt">${ic('warn')} 거대한 신호</div><div class="ds">무언가 아주 큰 것이 은하 어딘가에서 움직여요. 탐사로 찾아내세요.</div></div>`;
  }
  const cm = core.cosmos;
  const fleet = cm.assaultFleet();
  const power = cm.fleetPower(fleet);
  const err = core.exploration.canLaunch(node, 'assault');
  const busy = core.exploration.busy(node.id);
  const hp = b.hp / b.max;
  let h = `<div class="card boss ${b.defeated ? 'dead' : ''}" style="--boss:${def.color}"><div class="row" style="justify-content:space-between"><div><div class="tt" style="color:${def.color}">${esc(def.name)}</div><div class="meta">${esc(def.title)}</div></div>${compact ? '' : `<button class="btn small" data-a="cnode" data-v="${node.id}">${ic('galaxy')}</button>`}</div>`;
  if (!compact) h += `<div class="ds">${esc(def.desc)}</div>`;
  if (b.defeated) {
    h += `<div class="ds" style="color:var(--gold)">${ic('trophy')} 격파! 전리품 '${esc(def.trophy.name)}' — ${esc(def.trophy.text)}</div></div>`;
    return h;
  }
  h += `<div class="kv"><span>체력</span><span>${fmt(Math.ceil(b.hp))} / ${fmt(b.max)}</span></div>${bar(hp, 'r')}
    <div class="meta">분당 ${Math.round(def.regen * 100)}% 회복 · 공격 ${b.hits}회</div>
    <div class="ds">보상 ${mapChips(def.reward)}${def.slime ? ' · 희귀 슬라임' : ''}${def.artifact ? ' · 유물' : ''}</div>
    <div class="ds" style="color:var(--gold)">${ic('trophy')} 전리품 '${esc(def.trophy.name)}': ${esc(def.trophy.text)}</div>`;
  if (busy) {
    h += `<div class="sect">함대 공격 중</div>${bar((core.state.time - busy.start) / busy.duration)}<div class="meta">도착까지 ${fmtTime(busy.start + busy.duration - core.state.time)}</div>`;
  } else {
    const list = fleet.length ? fleet.map((s) => SHIPS[s.type].name).reduce<Record<string, number>>((a, n) => ((a[n] = (a[n] ?? 0) + 1), a), {}) : {};
    void err;
    h += `<div class="kv"><span>${ic('sword')} 공략 함대</span><span>${fleet.length ? Object.entries(list).map(([n, k]) => `${n} ${k}`).join(', ') : '없음'}</span></div>
      <div class="kv"><span>예상 피해</span><span>${power ? `${Math.round(power * 0.85)}~${Math.round(power * 1.2)}` : '—'}</span></div>
      ${assaultButtons(core, node)}${!core.mods.ships.has('warship') ? `<div class="meta">연구 '행성 방위'로 강력한 전투함을 만들 수 있어요.</div>` : ''}`;
  }
  return h + '</div>';
}

/** 편대별 출격 버튼 — 편대를 짜 두었으면 편대마다 따로 보낼 수 있음 */
export function assaultButtons(core: GameCore, node: GalaxyNode, vs: Weapon | null = null): string {
  const ex = core.exploration;
  const groups = [0, ...Array.from({ length: GROUPS }, (_, i) => i + 1).filter((g) => core.state.ships.some((s) => s.group === g))];
  let h = '';
  for (const g of groups) {
    const fleet = core.cosmos.assaultFleet(g);
    const err = ex.canLaunch(node, 'assault', g);
    const power = Math.round(fleet.reduce((a, s) => a + core.fleet.power(s, vs), 0) * core.cosmos.assaultMult());
    const slow = fleet.length ? fleet.reduce((a, f) => (ex.speedMult(f.type, f) < ex.speedMult(a.type, a) ? f : a), fleet[0]) : null;
    const dur = slow ? ex.duration(node, slow.type, 'assault', slow) : 0;
    const label = g ? `${g}편대` : '전체 함대';
    h += `<div class="row" style="justify-content:space-between;padding:2px 0"><span>${ic('sword')} ${label} <span class="meta">${fleet.length}척 · 전투력 ${fmt(power)}</span></span><button class="btn small ${err ? '' : 'primary'}" data-a="assault" data-v="${node.id}:${g}" ${err ? `disabled title="${esc(err)}"` : ''}>출격${!err ? ` · ${fmtTime(dur)}` : ''}</button></div>`;
  }
  const err0 = ex.canLaunch(node, 'assault');
  if (err0) h += `<div class="ds" style="color:var(--red)">${esc(err0)}</div>`;
  return h;
}

/** 해적 기지 카드 */
export function pirateBaseCard(core: GameCore, node: GalaxyNode): string {
  const p = node.pirate;
  if (!p) return '';
  const busy = core.exploration.busy(node.id);
  const weak = (Object.keys(WEAPON_BEATS) as Weapon[]).find((w) => WEAPON_BEATS[w] === p.weapon)!;
  let h = `<div class="card boss" style="--boss:#ff5a5a"><div class="row" style="justify-content:space-between"><div><div class="tt" style="color:#ff7a7a">${esc(node.name)} · Lv.${p.lv}</div><div class="meta">해적 기지 — 내버려 두면 ${Math.round(FRONTIER.pirateGrow / 60)}분마다 커져요 (최대 Lv.${FRONTIER.pirateMaxLv})</div></div></div>
    <div class="kv"><span>체력</span><span>${fmt(Math.ceil(p.hp))} / ${fmt(p.max)}</span></div>${bar(p.hp / p.max, 'r')}
    <div class="kv"><span>해적 무기</span><span>${WEAPON_NAMES[p.weapon]} <span class="meta">— ${WEAPON_NAMES[weak]} 함선이 강해요</span></span></div>
    <div class="ds">격파 보상 ${mapChips(pirateLoot(p.lv, node.g ?? 0))}</div>
    <div class="meta">해적 기지가 있으면 해적 습격이 거세져요 (지금 +${Math.round((core.frontier.raidMult() - 1) * 100)}%)</div>`;
  if (busy) h += `<div class="sect">함대 공격 중</div>${bar((core.state.time - busy.start) / busy.duration)}<div class="meta">도착까지 ${fmtTime(busy.start + busy.duration - core.state.time)}</div>`;
  else h += assaultButtons(core, node, p.weapon);
  return h + '</div>';
}

/** 탐사 패널 — 외교 탭 */
export function renderDiplo(core: GameCore): string {
  const cs = core.state.cosmos;
  let h = pirateCard(core);
  h += `<div class="sect">외계 문명 · 만남 ${cs.civs.filter((c) => c.met).length}/${CIV_ORDER.length}</div>`;
  for (const id of CIV_ORDER) {
    const c = cs.civs.find((x) => x.id === id);
    if (c) h += civCard(core, c);
  }
  h += `<div class="sect">거대 천체 · 격파 ${cs.bosses.filter((b) => b.defeated).length}/${BOSS_ORDER.length}</div>`;
  for (const id of BOSS_ORDER) {
    const b = cs.bosses.find((x) => x.id === id);
    if (b) h += bossCard(core, b, core.galaxy.node(b.node));
  }
  return h;
}

/** 외교 관련 버튼 — 처리했으면 true */
export function diploAct(core: GameCore, app: App, a: string, v: string): boolean {
  switch (a) {
    case 'gift':
      core.cosmos.gift(v as CivId);
      return true;
    case 'treaty':
      core.cosmos.sign(v as CivId);
      return true;
    case 'creq':
      core.cosmos.fulfill(v as CivId);
      return true;
    case 'cdeal': {
      const [id, i] = v.split(':');
      core.cosmos.trade(id as CivId, Number(i));
      return true;
    }
    case 'tribute':
      core.cosmos.payTribute();
      return true;
    case 'assault': {
      const [id, g] = v.split(':');
      core.exploration.launch(id, 'assault', Number(g) || 0);
      return true;
    }
    case 'cnode':
      app.setView('galaxy');
      app.selectNode(v);
      return true;
  }
  return false;
}

/** HUD 해적 알림 칩 */
export function raidChip(core: GameCore): string {
  const r = core.state.cosmos.raid;
  if (!r) return '';
  const p = core.planets.get(r.planet);
  const left = Math.max(0, r.arrive - core.state.time);
  const d = p ? core.cosmos.defense(p).total : 0;
  const ok = d >= r.power;
  return `${ic('pirate')}<span><b>해적 습격</b> ${esc(p?.name ?? '')} · ${fmtTime(left)}<br><span class="meta">방어 <b style="color:${ok ? 'var(--green)' : 'var(--red)'}">${d}</b> / 해적 ${r.power}</span></span>`;
}

