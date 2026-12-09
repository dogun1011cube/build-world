import { civCard, bossCard, diploAct, pirateBaseCard } from './diplo';
import { CIVS } from '../data/cosmos';
import { FRONTIER, THEMES } from '../data/frontier';
import type { UI } from './ui';
import type { GameCore } from '../core/game';
import type { GalaxyNode } from '../core/state';
import { BUILDINGS } from '../data/buildings';
import { SLIMES, RARITY_COLORS } from '../data/slimes';
import { BIOMES, NODE_KIND_NAMES, NODE_KIND_DESC, STATIONS, SPECIALIZATIONS, type StationKind, type SpecId } from '../data/planets';
import { RESOURCES, fmt, fmtTime, type ResourceId } from '../data/resources';
import { esc, ic, morph, slimeURL, buildingURL, costHTML, rateHTML, pct, bar, planetURL } from './util';
import { slimeContribution } from '../core/managers/resources';
import { TRAITS, moodTier } from '../data/life';

/** 선택한 건물 / 은하 노드의 정보 카드 */
export class InfoCard {
  dirty = false;
  private picking = false;
  private routePick = false;
  private lastRender = 0;
  private lastKey = '';
  private lastHTML = '';
  private lastScroll = 0;

  constructor(private ui: UI, private el: HTMLElement) {
    const mark = () => (this.lastScroll = performance.now());
    // 카드 안의 스크롤 영역(.ibody)에서 일어난 스크롤도 잡도록 캡처 단계에서 받음
    el.addEventListener('scroll', mark, { passive: true, capture: true });
    el.addEventListener('wheel', mark, { passive: true });
    el.addEventListener('touchmove', mark, { passive: true });
  }

  get core(): GameCore {
    return this.ui.core;
  }

  tick() {
    const now = performance.now();
    // 스크롤하는 동안(관성 스크롤 포함)에는 주기적 갱신을 미룸
    if (now - this.lastScroll < 600) return;
    if (this.dirty || now - this.lastRender > 500) this.render();
  }

  render() {
    this.dirty = false;
    this.lastRender = performance.now();
    const app = this.ui.app;
    const key = app.view === 'galaxy' ? `n:${app.selectedNode}` : `b:${app.selected}`;
    const fresh = key !== this.lastKey;
    if (fresh) {
      this.picking = false;
      this.routePick = false;
      this.lastKey = key;
    }
    let html = '';
    if (app.view === 'planet' && app.selected !== null && !app.building) html = this.building(app.selected);
    else if (app.view === 'galaxy' && app.selectedNode) html = this.node(app.selectedNode);
    if (!html) {
      this.el.classList.remove('open');
      this.lastHTML = '';
      return;
    }
    if (html !== this.lastHTML) {
      // 다른 대상을 고르면 새로 그리고, 같은 대상이면 바뀐 부분만 고침 (스크롤·그림 유지)
      if (fresh || !this.lastHTML) this.el.innerHTML = html;
      else morph(this.el, html);
      this.lastHTML = html;
    }
    this.el.classList.add('open');
  }

  // ───────────────────────── 건물 ─────────────────────────
  private building(id: number): string {
    const core = this.core;
    const f = core.buildings.find(id);
    if (!f || f.planet.id !== core.state.activePlanet) return '';
    const b = f.b;
    const p = f.planet;
    const def = BUILDINGS[b.type];
    const head = `<div class="phead"><h2><img src="${buildingURL(b.type)}" style="width:28px;height:28px;object-fit:contain" alt="">${esc(def.name)} <span class="tag y">Lv.${b.level}</span></h2><button class="pclose" data-a="iclose">✕</button></div>`;
    let body = `<div class="ds">${esc(def.desc)}</div>`;
    if (b.progress < 1) {
      body += `<div class="sect">건설 중</div>${bar(b.progress)}<div class="meta">남은 시간 ${fmtTime((1 - b.progress) * def.buildTime * core.prestige.buildMult())}</div>`;
      body += `<div class="btnrow"><button class="btn small danger" data-a="demolish" data-v="${b.id}">건설 취소</button></div>`;
      return `${head}<div class="ibody">${body}</div>`;
    }
    const rates = core.res.buildingRates(p, b);
    const entry = core.res.entryFor(b.id);
    const eff = entry ? entry.eff : 1;
    const outEff: Partial<Record<ResourceId, number>> = {};
    for (const [k, v] of Object.entries(rates.out)) outEff[k as ResourceId] = (v as number) * eff;
    const inEff: Partial<Record<ResourceId, number>> = {};
    for (const [k, v] of Object.entries(rates.inp)) inEff[k as ResourceId] = (v as number) * eff;
    const paused = core.automation.isPaused(b);
    if (paused) {
      const rule = b.held && !b.paused;
      body += `<div class="card" style="margin-top:8px;box-shadow:inset 0 0 0 2px var(--gold)"><div class="tt" style="color:var(--gold)">${ic('pause')} ${rule ? '자동화 규칙으로 멈춤' : '일시정지됨'}</div><div class="ds">생산도 소비도 하지 않아요.</div><div class="btnrow"><button class="btn small primary" data-a="ipause" data-v="${b.id}">다시 가동</button></div></div>`;
    }
    if (!paused && (Object.keys(outEff).length || Object.keys(inEff).length)) {
      body += `<div class="sect">생산</div><div>${rateHTML(outEff, 'prod')} ${rateHTML(inEff, 'cons')}</div>`;
      if (def.consumes) body += `<div class="kv"><span>가동률</span><span style="color:${eff < 0.99 ? 'var(--red)' : 'var(--green)'}">${Math.round(eff * 100)}%${eff < 0.99 ? ' (재료 부족)' : ''}</span></div>`;
      const pr = rates.parts;
      const adj = core.buildings.adjacency(p, def, b.x, b.y, b);
      body += `<div class="kv"><span>레벨 보너스</span><span>×${Math.pow(def.levelProd, b.level - 1).toFixed(2)}</span></div>`;
      body += `<div class="kv"><span>인접 보너스</span><span style="color:var(--gold)">${pct(pr.adj)}</span></div>`;
      for (const part of adj.parts) body += `<div class="kv" style="padding-left:10px"><span>· ${esc(part.label)} ×${part.count}</span><span>${pct(part.bonus)}</span></div>`;
      if (pr.aura) body += `<div class="kv"><span>물류 허브</span><span>${pct(pr.aura)}</span></div>`;
      const rb = core.terra.roadBonus(p, b);
      if (rb) body += `<div class="kv"><span>길 연결 <span class="meta">(건물 ${rb.n}채)</span></span><span style="color:var(--cyan)">${pct(rb.bonus)}</span></div>`;
      else if (def.produces && core.state.stage >= 2) body += `<div class="kv"><span>길 연결</span><span class="meta">없음 — 꾸미기에서 길을 이어 보세요</span></div>`;
      body += `<div class="kv"><span>슬라임 작업</span><span style="color:var(--cyan)">${pct(pr.slime)}</span></div>`;
      if (pr.planet) body += `<div class="kv"><span>행성 보너스</span><span>${pct(pr.planet)}</span></div>`;
    }
    const extra: string[] = [];
    if (def.storage) extra.push(`저장 한도 ${Object.entries(def.storage).map(([k, v]) => `${ic(k)}+${fmt((v as number) * Math.pow(def.levelProd, b.level - 1))}`).join(' ')}`);
    const cap = core.buildings.slimeCapacityOf(b);
    if (cap) extra.push(`슬라임 수용 +${cap}`);
    if (def.aura) extra.push(`주변 ${def.aura.radius}칸 생산 +${Math.round(def.aura.bonus * 100)}%`);
    if (extra.length) body += `<div class="ds" style="color:var(--cyan);margin-top:6px">${extra.join('<br>')}</div>`;
    // 슬라임 자리
    const slots = core.buildings.slots(b);
    if (slots > 0) {
      body += `<div class="sect">일하는 슬라임 ${b.slimes.length}/${slots} <span class="meta">${esc(def.affinity ? '' : '')}</span></div>`;
      for (const sid of b.slimes) {
        const s = core.slimes.get(sid);
        if (!s) continue;
        const mt = moodTier(s.mood);
        const v = slimeContribution(s, def.affinity) * core.life.workMult(s, def.affinity, p, b.slimes.length - 1);
        body += `<div class="row" style="justify-content:space-between;padding:2px 0"><span class="row" style="gap:6px"><img src="${slimeURL(s.species, s.evo, 1)}" width="34" height="36" alt=""><span>${esc(s.name)} <span class="meta">Lv.${s.level}</span><br><span class="meta" style="color:${TRAITS[s.trait].color}">${TRAITS[s.trait].name}</span> <span class="meta" style="color:${mt.color}">기분 ${mt.name}</span></span></span><span class="row" style="gap:6px"><span class="tag g">${pct(v)}</span><button class="btn small" data-a="iunassign" data-v="${s.id}">빼기</button></span></div>`;
      }
      if (b.slimes.length < slots) {
        const idle = core.slimes
          .on(p)
          .filter((s) => s.building !== b.id)
          .map((s) => ({ s, v: slimeContribution(s, def.affinity) * core.life.workMult(s, def.affinity, p, b.slimes.length) }))
          .sort((x, y) => (x.s.building === null ? 0 : 1) - (y.s.building === null ? 0 : 1) || y.v - x.v);
        if (this.picking) {
          body += idle.length
            ? `<div class="card">${idle
                .slice(0, 10)
                .map(({ s, v }) => `<div class="row" style="justify-content:space-between;padding:2px 0"><span class="row" style="gap:6px"><img src="${slimeURL(s.species, s.evo, 1)}" width="34" height="36" alt=""><span style="color:${RARITY_COLORS[SLIMES[s.species].rarity]}">${esc(s.name)}</span><span class="meta">${s.building !== null ? '작업 중' : '대기'}</span></span><span class="row" style="gap:6px"><span class="tag ${v >= 0.3 ? 'g' : v >= 0.15 ? 'y' : ''}">${pct(v)}</span><button class="btn small primary" data-a="iassign" data-v="${s.id}">배치</button></span></div>`)
                .join('')}</div>`
            : '<div class="ds">이 행성에 배치할 슬라임이 없어요</div>';
        } else body += `<div class="btnrow"><button class="btn small" data-a="ipick">${ic('slime')} 슬라임 배치</button><button class="btn small" data-a="ioptimize" title="빈자리를 모두 채운 뒤, 성향이 맞는 건물로 다시 배치">${ic('star')} 최적 배치</button></div>`;
      }
      if (b.slimes.length) body += `<div class="ds meta">배치된 슬라임은 건물 안에서 일하며 가끔 문 앞에 나와요.</div>`;
    }
    // 특수 기능
    const feat: string[] = [];
    if (def.feature === 'nursery') feat.push(`<button class="btn small gold" data-a="ipanel" data-v="slimes:hatch">${ic('egg')} 부화하기</button>`);
    if (def.feature === 'spaceport') feat.push(`<button class="btn small primary" data-a="ipanel" data-v="explore:fleet">${ic('explore')} 우주선 관리</button>`);
    if (def.feature === 'hq' || def.feature === 'terminal') feat.push(`<button class="btn small primary" data-a="igalaxy">${ic('galaxy')} 은하 지도</button>`);
    // 업그레이드 / 이동 / 철거
    const maxed = b.level >= def.maxLevel;
    const ucost = core.buildings.upgradeCost(b);
    const afford = core.res.canAfford(ucost);
    body += `<div class="sect">관리</div>`;
    if (!maxed) body += `<div class="ds">업그레이드 → Lv.${b.level + 1} (생산 ×${def.levelProd}${slots ? ', 2레벨마다 슬라임 자리 +1' : ''})</div>${costHTML(core, ucost)}`;
    const pauseBtn = core.automation.canPause(b) ? `<button class="btn small" data-a="ipause" data-v="${b.id}" title="멈추면 생산도 소비도 하지 않아요">${ic('pause')} ${paused ? '다시 가동' : '일시정지'}</button>` : '';
    body += `<div class="btnrow">${feat.join('')}<button class="btn small ${!maxed && afford ? 'gold' : ''}" data-a="upgrade" data-v="${b.id}" ${!maxed && afford ? '' : 'disabled'}>${ic('up')} ${maxed ? '최대 레벨' : '업그레이드'}</button>${pauseBtn}
      ${def.feature === 'hq' ? '' : `<button class="btn small" data-a="move" data-v="${b.id}">이동</button><button class="btn small danger" data-a="demolish" data-v="${b.id}">철거</button>`}</div>`;
    return `${head}<div class="ibody">${body}</div>`;
  }

  // ───────────────────────── 은하 노드 ─────────────────────────
  private node(id: string): string {
    const core = this.core;
    const g = core.galaxy;
    const ex = core.exploration;
    const n = g.node(id);
    if (!n) return '';
    const owned = !!n.planetId;
    const kind = n.explored || n.kind === 'comet' ? (n.kind === 'planet' || n.kind === 'home' ? BIOMES[n.biome ?? 'verdant'].name : NODE_KIND_NAMES[n.kind]) : '미확인';
    const theme = core.warp.theme(n.g ?? 0);
    const inRange = g.inRange(n);
    const d = g.distToOwned(n);
    const thumb = n.explored && (n.kind === 'planet' || n.kind === 'home') ? `<img src="${planetURL(n.biome ?? 'verdant', 9, Math.abs(n.x * 7 + n.y) % 97, 2)}" width="44" height="44" alt="">` : ic(n.explored ? 'galaxy' : 'star', 'ic2');
    const head = `<div class="phead"><h2>${thumb}<span>${esc(n.explored || n.kind === 'comet' ? n.name : '미지의 신호')}<div class="meta">${kind}${owned ? ' · 우리 행성' : ''}${n.g ? ` · <span style="color:${theme.color}">${esc(core.warp.name(n.g))}</span>` : ''}</div></span></h2><button class="pclose" data-a="nclose">✕</button></div>`;
    let body = '';
    if (n.g && n.kind !== 'gate' && theme.res.length) body += `<div class="ds" style="color:${theme.color}">${esc(theme.name)} — 이곳의 식민지·정거장은 ${theme.res.map((r) => RESOURCES[r].name).join('·')} 생산 +${Math.round(50)}%</div>`;
    if (n.expires) body += `<div class="ds" style="color:var(--cyan)">${ic('star')} ${fmtTime(Math.max(0, n.expires - core.state.time))} 뒤에 멀리 사라져요</div>`;
    if (n.claim) body += `<div class="ds" style="color:${CIVS[n.claim].color}">${esc(CIVS[n.claim].name)}이(가) 자기 영역이라고 선언한 곳이에요. 식민지를 세우면 관계 ${FRONTIER.claimPenalty}, 정거장은 -10 (조약을 맺으면 영역 다툼이 멈춰요)</div>`;
    if (n.kind === 'gate') {
      body += `<div class="ds">${esc(NODE_KIND_DESC.gate)}</div><div class="ds" style="color:${theme.color}">${esc(theme.desc)}</div>`;
      body += `<div class="ds">유물: ${core.state.artifacts.includes(theme.relic) ? '찾았어요 ✓' : '이 은하 가장 먼 곳에 잠들어 있어요'}</div>`;
      body += `<div class="btnrow"><button class="btn small primary" data-a="ngal" data-v="0">${ic('galaxy')} 고향 은하로</button>${core.state.warp.galaxies.filter((w) => w.g !== n.g).map((w) => `<button class="btn small" data-a="ngal" data-v="${w.g}">${esc(w.name)}</button>`).join('')}</div>`;
      void THEMES;
    } else if (n.pirate) {
      body += `<div class="ds">${esc(NODE_KIND_DESC.pirate)}</div>` + pirateBaseCard(core, n);
    } else if (!n.explored) {
      body += `<div class="ds">정체를 알 수 없는 신호가 감지되었어요. 탐사선을 보내 확인해 보세요.</div>`;
    } else {
      if (n.kind === 'planet' || n.kind === 'home') {
        const b = BIOMES[n.biome ?? 'verdant'];
        body += `<div class="ds">${esc(b.desc)}</div><div class="ds" style="color:var(--gold)">${esc(b.identity)}</div>`;
        if (!owned) body += `<div class="ds">크기: ${'●'.repeat(n.size)}${'○'.repeat(3 - n.size)}</div>`;
      } else if (n.kind === 'alien' || n.kind === 'boss') {
        body += `<div class="ds">${esc(NODE_KIND_DESC[n.kind])}</div>`;
        const c = core.cosmos.civAt(n.id);
        const b = core.cosmos.bossAt(n.id);
        if (c) body += civCard(core, c, true) + `<div class="btnrow"><button class="btn small" data-a="ipanel" data-v="explore:diplo">${ic('galaxy')} 외교 · 교역 열기</button></div>`;
        if (b) body += bossCard(core, b, n, true);
      } else body += `<div class="ds">${esc(NODE_KIND_DESC[n.kind])}</div>`;
      if (n.natives.length) body += `<div class="ds" style="margin-top:4px">서식 슬라임: ${n.natives.map((s) => (core.state.discovered.includes(s) ? SLIMES[s].name : '???')).join(', ')}</div>`;
      if (n.treasure) body += `<div class="ds" style="color:var(--purple)">✦ 특별한 무언가의 신호가 남아 있어요</div>`;
      if (n.surveys) body += `<div class="meta">재조사 ${n.surveys}회</div>`;
    }
    if (n.explored && n.kind === 'blackhole') body += `<div class="ds" style="color:var(--gold)">근처 ${FRONTIER.slingRange} 거리 안을 오가는 원정은 ${Math.round((1 - FRONTIER.slingshot) * 100)}% 빨라져요</div>`;
    if (!owned && !n.station && n.kind !== 'gate') body += `<div class="kv"><span>탐사 범위</span><span style="color:${inRange ? 'var(--green)' : 'var(--red)'}">${inRange ? '범위 안' : `범위 밖 (${Math.ceil(d.d)} 부족)`}</span></div>`;
    if (n.station) body += `<div class="card"><div class="tt">${esc(STATIONS[n.station].name)}</div><div class="ds">${esc(STATIONS[n.station].desc)}</div><div>${rateHTML(STATIONS[n.station].produces, 'prod')}</div></div>`;
    const busy = ex.busy(n.id);
    if (busy) {
      const t = (core.state.time - busy.start) / busy.duration;
      body += `<div class="sect">원정 진행 중</div>${bar(t)}<div class="meta">도착까지 ${fmtTime(busy.start + busy.duration - core.state.time)}</div>`;
    }
    const acts: string[] = [];
    const launchBtn = (k: 'explore' | 'survey' | 'colonize', label: string, cls = 'primary') => {
      const err = ex.canLaunch(n, k);
      const ship = ex.pickShip(k);
      const dur = ship ? ex.duration(n, ship.type, k) : 0;
      return `<button class="btn small ${err ? '' : cls}" data-a="launch" data-v="${k}" ${err ? `disabled title="${esc(err)}"` : ''}>${label}${!err ? ` · ${fmtTime(dur)}` : ''}</button>${err ? `<div class="ds" style="color:var(--red);width:100%">${esc(err)}</div>` : ''}`;
    };
    if (!busy && n.kind !== 'home') {
      if (!n.explored) acts.push(launchBtn('explore', `${ic('explore')} 탐사선 보내기`));
      else if (!owned && n.kind !== 'alien' && n.kind !== 'boss' && n.kind !== 'gate' && !n.pirate) {
        if (n.kind === 'planet' && core.mods.features.has('colonization')) acts.push(launchBtn('colonize', `${ic('planet')} 식민지 건설`, 'gold'));
        acts.push(launchBtn('survey', '재조사', ''));
      }
    }
    if (owned) {
      const p = core.planets.get(n.planetId!);
      if (p) {
        acts.push(`<button class="btn small primary" data-a="ngo" data-v="${p.id}">${ic('planet')} 행성으로 가기</button>`);
        body += `<div class="kv"><span>건물 / 슬라임</span><span>${p.buildings.length} / ${core.slimes.count(p)}</span></div>`;
        if (!core.planets.isHome(p)) body += `<div class="kv"><span>항로 연결</span><span style="color:${g.delivery(p) >= 1 ? 'var(--green)' : 'var(--amber)'}">${g.delivery(p) >= 1 ? '연결됨' : '미연결 — 생산 50%'}</span></div>`;
        // 특화
        if (core.mods.features.has('specialization')) {
          body += `<div class="sect">행성 특화 ${p.spec ? `· <span style="color:var(--cyan)">${SPECIALIZATIONS[p.spec].name}</span>` : ''}</div><div class="ds">변경 비용</div>${costHTML(core, g.specCost())}<div class="btnrow">${(Object.keys(SPECIALIZATIONS) as SpecId[]).map((s) => `<button class="btn small ${p.spec === s ? 'primary' : ''}" data-a="spec" data-v="${p.id}:${s}" data-tip="txt:${esc(SPECIALIZATIONS[s].desc)}">${SPECIALIZATIONS[s].name}</button>`).join('')}</div>`;
        }
        // 테라포밍 (식민지)
        if (!core.planets.isHome(p)) {
          const tc = g.terraformCost(p);
          body += `<div class="sect">테라포밍</div><div class="ds">섬을 넓혀 더 많은 건물을 지을 수 있게 해요. (반경 ${p.radius.toFixed(1)} / ${p.maxRadius.toFixed(1)})</div>${p.radius < p.maxRadius ? costHTML(core, tc) : ''}<div class="btnrow"><button class="btn small" data-a="terraform" data-v="${p.id}" ${p.radius < p.maxRadius && core.res.canAfford(tc) ? '' : 'disabled'}>${p.radius < p.maxRadius ? '테라포밍' : '최대 크기'}</button></div>`;
        }
      }
    }
    // 정거장
    if (n.explored && !owned && !n.station && n.kind !== 'planet' && core.mods.features.has('stations')) {
      const kinds = (Object.keys(STATIONS) as StationKind[]).filter((k) => STATIONS[k].allowed.includes(n.kind));
      if (kinds.length) body += `<div class="sect">정거장 건설</div>`;
      for (const k of kinds) {
        const err = g.canBuildStation(n, k);
        const s = STATIONS[k];
        const afford = core.res.canAfford(s.cost);
        body += `<div class="card"><div class="row" style="justify-content:space-between"><span class="tt">${esc(s.name)}</span><button class="btn small ${!err && afford ? 'primary' : ''}" data-a="station" data-v="${k}" ${!err && afford ? '' : 'disabled'}>건설</button></div><div class="ds">${esc(s.desc)}</div>${rateHTML(s.produces, 'prod')}${costHTML(core, s.cost)}${err ? `<div class="ds" style="color:var(--red)">${esc(err)}</div>` : ''}</div>`;
      }
    }
    // 항로
    if ((owned || n.station || n.kind === 'gate') && core.mods.features.has('routes')) {
      const routes = core.state.routes.filter((r) => r.a === n.id || r.b === n.id);
      body += `<div class="sect">항로 ${routes.length}</div>`;
      for (const r of routes) {
        const o = g.node(r.a === n.id ? r.b : r.a);
        body += `<div class="row" style="justify-content:space-between;padding:2px 0"><span>${ic('route')} ${esc(o?.name ?? '')}</span><button class="btn small" data-a="unroute" data-v="${r.id}">해제</button></div>`;
      }
      if (!g.isTerminal(n)) body += `<div class="ds" style="color:var(--amber)">항로를 연결하려면 이 행성에 교역 터미널이 필요해요</div>`;
      else if (this.routePick) {
        const targets = g.ownedNodes(n.g ?? 0).filter((o) => o.id !== n.id && g.isTerminal(o));
        body += targets.length
          ? targets.map((o) => {
              const err = g.canRoute(n.id, o.id);
              return `<div class="row" style="justify-content:space-between;padding:2px 0"><span>${esc(o.name)}</span><button class="btn small ${err ? '' : 'primary'}" data-a="route" data-v="${o.id}" ${err ? `disabled title="${esc(err)}"` : ''}>연결</button></div>${err ? `<div class="ds" style="color:var(--red)">${esc(err)}</div>` : ''}`;
            }).join('')
          : '<div class="ds">연결할 수 있는 다른 터미널이 없어요</div>';
      } else body += `<div class="btnrow"><button class="btn small primary" data-a="routepick">${ic('route')} 항로 연결하기</button></div>`;
    }
    if (acts.length) body += `<div class="btnrow" style="margin-top:10px">${acts.join('')}</div>`;
    void RESOURCES;
    return `${head}<div class="ibody">${body}</div>`;
  }

  // ───────────────────────── 동작 ─────────────────────────
  act(a: string, v: string, _el: HTMLElement) {
    const core = this.core;
    const app = this.ui.app;
    switch (a) {
      case 'iclose':
        app.select(null);
        return;
      case 'nclose':
        app.selectNode(null);
        return;
      case 'ipick':
        this.picking = true;
        app.sfx.play('click');
        break;
      case 'iassign':
        if (app.selected !== null) core.slimes.assign(Number(v), app.selected);
        this.picking = false;
        break;
      case 'iunassign':
        core.slimes.assign(Number(v), null);
        break;
      case 'ioptimize':
        this.picking = false;
        this.ui.optimizeSlimes();
        break;
      case 'upgrade':
        if (core.buildings.upgrade(Number(v))) app.sfx.play('upgrade');
        break;
      case 'ipause':
        core.automation.togglePause(Number(v));
        break;
      case 'move':
        app.setMove(Number(v));
        app.select(null);
        return;
      case 'demolish': {
        const f = core.buildings.find(Number(v));
        if (!f) return;
        this.ui.confirm('건물 철거', `${esc(BUILDINGS[f.b.type].name)}을(를) 철거할까요? 비용의 50%를 돌려받아요.`, '철거', () => {
          core.buildings.remove(Number(v));
          app.select(null);
          app.sfx.play('remove');
        }, true);
        return;
      }
      case 'ipanel': {
        const [panel, tab] = v.split(':');
        this.ui.panels.open(panel as never);
        this.ui.panels.act('tab', `${panel}:${tab}`, _el);
        return;
      }
      case 'igalaxy':
        app.setView('galaxy');
        return;
      case 'launch':
        if (app.selectedNode) core.exploration.launch(app.selectedNode, v as 'explore' | 'survey' | 'colonize');
        break;
      case 'ngo':
        core.switchPlanet(v);
        app.setView('planet');
        return;
      case 'ngal':
        app.setGalaxy(Number(v) || 0);
        return;
      case 'spec': {
        const [pid, s] = v.split(':');
        const p = core.planets.get(pid);
        if (p) core.galaxy.setSpec(p, s as SpecId);
        break;
      }
      case 'terraform': {
        const p = core.planets.get(v);
        if (p) core.galaxy.terraform(p);
        break;
      }
      case 'station':
        if (app.selectedNode) core.galaxy.buildStation(app.selectedNode, v as StationKind);
        break;
      case 'routepick':
        this.routePick = true;
        break;
      case 'route':
        if (app.selectedNode && core.galaxy.addRoute(app.selectedNode, v)) this.routePick = false;
        break;
      case 'unroute':
        core.galaxy.removeRoute(v);
        break;
      default:
        if (!diploAct(core, app, a, v)) return;
        if (a === 'cnode') return;
    }
    this.render();
  }
}

export type { GalaxyNode };
