import type { UI } from './ui';
import type { GameCore } from '../core/game';
import type { SlimeInst } from '../core/state';
import { BUILDINGS, BUILDING_LIST, CATEGORY_NAMES, CATEGORY_ORDER, SHIPS, type BuildingCategory, type BuildingDef, type BuildingId, type ShipId } from '../data/buildings';
import { TECHS, BRANCH_NAMES, BRANCH_ORDER, type TechDef, type Branch } from '../data/research';
import { SLIMES, SLIME_ORDER, FUSIONS, RARITY_NAMES, RARITY_COLORS, AFFINITY_NAMES, xpForLevel, type SlimeId } from '../data/slimes';
import { STAGES, BIOMES, ARTIFACTS, MEGASTRUCTURES, SPECIALIZATIONS, STATIONS } from '../data/planets';
import { ACHIEVEMENTS } from '../data/achievements';
import { RESOURCES, RESOURCE_ORDER, fmt, fmtRate, fmtTime } from '../data/resources';
import { SaveManager } from '../core/save';
import { accountError } from '../cloud/account';
import { renderFacilities, type FacTab } from './facilities';
import { renderMarket, type RuleDraft, type MarketSel } from './economy';
import { renderSeeds, seedsTabVisible } from './prestige';
import type { OnTab } from './online';
import { Notifier } from './notify';
import { CHALLENGES, type ChallengeId, type PerkId } from '../data/prestige';
import { renderDiplo, diploAct } from './diplo';
import { renderGalaxies, shipRow, fleetAct } from './fleetui';
import { renderDecor } from './decor';
import { BEAUTY_TIERS } from '../data/terra';
import type { ResourceId } from '../data/resources';
import { esc, ic, morph, slimeURL, buildingURL, costHTML, rateHTML, pct, bar, rarityStars } from './util';
import { slimeContribution, WORKING_PASSIVE } from '../core/managers/resources';
import type { MegaId } from '../data/research';
import { TRAITS, MASTERY, JOB_NAMES, moodTier } from '../data/life';
import { untilReset } from '../core/managers/missions';
import type { Affinity } from '../data/slimes';

/** 미션 초기화까지 남은 시간 — 하루가 넘으면 일 단위 */
function resetText(secs: number): string {
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  if (h >= 24) return `${Math.floor(h / 24)}일 ${h % 24}시간`;
  return h ? `${h}시간 ${m}분` : `${m}분`;
}

export type PanelId = 'build' | 'slimes' | 'facilities' | 'research' | 'civ' | 'explore' | 'achievements' | 'online' | 'settings';

const TITLES: Record<PanelId, [string, string]> = {
  build: ['건설', 'build'],
  slimes: ['슬라임', 'slime'],
  facilities: ['시설 현황', 'factory'],
  research: ['연구', 'research'],
  civ: ['문명', 'civ'],
  explore: ['탐사', 'explore'],
  achievements: ['미션 · 업적', 'trophy'],
  online: ['친구 · 온라인', 'friends'],
  settings: ['설정', 'gear'],
};

export class Panels {
  current: PanelId | null = null;
  dirty = false;
  /** 함대 탭에서 펼친 배 */
  private shipSel: number | null = null;
  private tab: Record<string, string> = { build: 'all', slimes: 'list', facilities: 'all', research: 'avail', civ: 'overview', explore: 'fleet', achievements: 'missions', online: 'friends' };
  /** 시설 현황: 모든 행성 보기 */
  private facAll = false;
  private ruleDraft: RuleDraft = { res: 'energy', op: 'below', pct: 25, action: 'pause', target: null };
  private mkSel: MarketSel = { sell: 'minerals', buy: 'energy', pct: 25 };
  private pchal: ChallengeId | null = null;
  private selSlime: number | null = null;
  private fuseA: number | null = null;
  private fuseB: number | null = null;
  private focusB: BuildingId | null = null;
  private lastRender = 0;
  private body: HTMLElement | null = null;
  private head: HTMLElement | null = null;
  private tabsEl: HTMLElement | null = null;
  /** 마지막으로 그린 머리·탭·본문 HTML */
  private parts = ['', '', ''];
  private lastScroll = 0;

  constructor(private ui: UI, private el: HTMLElement) {}

  get core(): GameCore {
    return this.ui.core;
  }

  techList(): TechDef[] {
    return TECHS;
  }

  open(id: PanelId) {
    if (this.current !== id) this.ui.app.sfx.play('open');
    this.current = id;
    this.el.classList.add('open');
    if (id === 'online') this.ui.online.onShow(this.tab.online as OnTab);
    this.render(true);
    this.ui.updateDock();
    this.emitSpace();
    if (window.innerWidth < 900) {
      this.ui.app.select(null);
    }
  }

  close() {
    if (!this.current) return;
    this.current = null;
    this.el.classList.remove('open');
    this.ui.updateDock();
    this.ui.app.sfx.play('close');
    this.emitSpace();
  }

  /** 넓은 화면에서 패널이 차지하는 오른쪽 폭을 알려 카메라가 섬을 왼쪽으로 비켜 주게 함 */
  private emitSpace() {
    const wide = window.innerWidth >= 900;
    this.ui.app.emit('panel', this.current && wide ? this.el.getBoundingClientRect().width + 8 : 0);
  }

  toggle(id: PanelId) {
    if (this.current === id) this.close();
    else this.open(id);
  }

  focusBuilding(id: BuildingId) {
    const def = BUILDINGS[id];
    this.tab.build = def.category;
    this.focusB = id;
    this.render(true);
    setTimeout(() => {
      const el = this.el.querySelector(`[data-bid="${id}"]`);
      el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }, 50);
  }

  tick() {
    if (!this.current) return;
    const now = performance.now();
    // 스크롤하는 동안(관성 스크롤 포함)에는 갱신을 미뤄 끊김이 없게 함
    if (now - this.lastScroll < 600) return;
    // 자원 수치가 계속 바뀌므로 주기적으로 갱신 (클릭 중에는 갱신하지 않음)
    if (this.dirty || now - this.lastRender > 1000) this.render(false);
  }

  /** 패널 뼈대(머리·탭·본문)는 한 번만 만들고 계속 재사용 — 스크롤 영역이 바뀌지 않게 */
  private skeleton() {
    if (this.body && this.el.contains(this.body)) return;
    this.el.innerHTML = `<div class="phead"></div><div class="tabs"></div><div class="pbody"></div>`;
    this.head = this.el.querySelector('.phead');
    this.tabsEl = this.el.querySelector('.tabs');
    this.body = this.el.querySelector('.pbody');
    this.parts = ['', '', ''];
    this.body!.addEventListener('scroll', () => (this.lastScroll = performance.now()), { passive: true });
    this.body!.addEventListener('wheel', () => (this.lastScroll = performance.now()), { passive: true });
    this.body!.addEventListener('touchmove', () => (this.lastScroll = performance.now()), { passive: true });
  }

  render(reset: boolean) {
    if (!this.current) return;
    this.dirty = false;
    this.lastRender = performance.now();
    const id = this.current;
    const [title, icon] = TITLES[id];
    let tabs = '';
    let content = '';
    switch (id) {
      case 'build':
        [tabs, content] = this.renderBuild();
        break;
      case 'slimes':
        [tabs, content] = this.renderSlimes();
        break;
      case 'facilities':
        [tabs, content] = renderFacilities(this.core, {
          tab: this.tab.facilities as FacTab,
          scopeAll: this.facAll,
          selected: this.ui.app.view === 'planet' ? this.ui.app.selected : null,
          tabBtn: (pn, id, label, n) => this.tabBtn(pn, id, label, n),
          draft: this.ruleDraft,
        });
        break;
      case 'research':
        [tabs, content] = this.renderResearch();
        break;
      case 'civ':
        [tabs, content] = this.renderCiv();
        break;
      case 'explore':
        [tabs, content] = this.renderExplore();
        break;
      case 'achievements':
        [tabs, content] = this.renderAchTabs();
        break;
      case 'online':
        [tabs, content] = this.ui.online.render((pn, id, label, n) => this.tabBtn(pn, id, label, n));
        break;
      case 'settings':
        content = this.renderSettings();
        break;
    }
    // 입력 중인 칸이 있으면 다시 그리지 않음
    const act = document.activeElement as HTMLElement | null;
    if (!reset && act && this.el.contains(act) && act.matches('textarea, input[type=text], input[type=email], input[type=password]')) return;
    this.skeleton();
    const head = `<h2>${ic(icon, 'ic2')}${title}</h2><button class="pclose" data-a="close">✕</button>`;
    // 바뀐 부분만 고침 (같으면 손대지 않음). 새 화면(reset)일 때만 통째로 교체
    const set = (i: number, el: HTMLElement, html: string) => {
      if (this.parts[i] === html) return;
      this.parts[i] = html;
      if (reset) el.innerHTML = html;
      else morph(el, html);
    };
    set(0, this.head!, head);
    set(1, this.tabsEl!, tabs);
    this.tabsEl!.style.display = tabs ? '' : 'none';
    set(2, this.body!, content);
    if (reset) this.body!.scrollTop = 0;
  }

  private tabBtn(panel: string, id: string, label: string, n?: number | string) {
    return `<button data-a="tab" data-v="${panel}:${id}" class="${this.tab[panel] === id ? 'on' : ''}">${label}${n ? `<span class="n">${n}</span>` : ''}</button>`;
  }

  // ───────────────────────── 건설 ─────────────────────────
  private renderBuild(): [string, string] {
    const core = this.core;
    const p = core.planets.active;
    const st = core.state;
    const visible = BUILDING_LIST.filter((d) => !d.notBuildable && (d.stage <= st.stage + 1 || (d.blueprint && st.blueprints.includes(d.id))));
    const cats = CATEGORY_ORDER.filter((c) => visible.some((d) => d.category === c));
    if (this.tab.build !== 'all' && this.tab.build !== 'decor' && !cats.includes(this.tab.build as BuildingCategory)) this.tab.build = 'all';
    const tabs = this.tabBtn('build', 'all', '전체') + cats.map((c) => this.tabBtn('build', c, CATEGORY_NAMES[c])).join('') + this.tabBtn('build', 'decor', '꾸미기');
    if (this.tab.build === 'decor') return [tabs, renderDecor(core, this.ui.app)];
    const list = visible.filter((d) => this.tab.build === 'all' || d.category === this.tab.build);
    list.sort((a, b) => {
      const la = core.buildings.lockReason(a, p) ? 1 : 0;
      const lb = core.buildings.lockReason(b, p) ? 1 : 0;
      return la - lb || a.stage - b.stage;
    });
    const cards = list.map((d) => this.buildCard(d)).join('');
    const hint = `<div class="hint">${ic('planet')} ${esc(p.name)} — ${esc(BIOMES[p.biome].identity)}. 건물을 고른 뒤 섬 위로 끌어서 놓으세요. 같은 종류도 여러 개 지을 수 있어요.</div>`;
    return [tabs, hint + (cards || '<div class="empty">아직 지을 수 있는 건물이 없어요</div>')];
  }

  private buildCard(d: BuildingDef): string {
    const core = this.core;
    const p = core.planets.active;
    const lock = core.buildings.lockReason(d, p);
    const cost = core.buildings.cost(d, p);
    const afford = core.res.canAfford(cost);
    const capHit = core.res.exceedsCap(cost);
    const count = core.buildings.count(p, d.id);
    const prod = d.produces ? rateHTML(d.produces, 'prod') : '';
    const cons = d.consumes ? rateHTML(d.consumes, 'cons') : '';
    const extra: string[] = [];
    if (d.storage) extra.push(`저장 ${Object.entries(d.storage).map(([k, v]) => `${ic(k)}+${fmt(v as number)}`).join(' ')}`);
    if (d.slimeCapacity) extra.push(`슬라임 수용 +${d.slimeCapacity}`);
    if (d.aura) extra.push(`주변 ${d.aura.radius}칸 건물 생산 +${Math.round(d.aura.bonus * 100)}%`);
    if (d.planetBonus) extra.push(`행성 전체 생산 +${Math.round(d.planetBonus * 100)}%`);
    const adj = d.adjacency?.map((r) => `${esc(r.label)} +${Math.round(r.bonus * 100)}%`).join(' · ');
    const hidden = d.stage > core.state.stage + 1;
    const sel = this.focusB === d.id ? 'sel' : '';
    return `<div class="card ${lock ? 'lock' : ''} ${sel}" data-bid="${d.id}">
      <div class="row" style="align-items:flex-start">
        <div class="thumb"><img src="${buildingURL(d.id)}" alt=""></div>
        <div style="flex:1;min-width:0">
          <div class="row" style="justify-content:space-between"><span class="tt">${hidden ? '???' : esc(d.name)}</span><span class="meta">${count}${d.limit ? '/' + d.limit : ''}개 · ${d.size}×${d.size}</span></div>
          <div class="ds">${esc(d.desc)}</div>
          <div>${prod} ${cons}</div>
          ${extra.length ? `<div class="ds" style="color:var(--cyan)">${extra.join(' · ')}</div>` : ''}
          ${adj ? `<div class="ds" style="color:var(--gold)">인접: ${adj}</div>` : ''}
          ${costHTML(core, cost)}
          ${lock ? `<div class="ds" style="color:var(--red)">${ic('lock')} ${esc(lock)}</div>` : ''}
          ${!lock && capHit ? `<div class="ds" style="color:var(--amber)">${RESOURCES[capHit].name} 저장 한도가 부족해요 — 저장고를 지으세요</div>` : ''}
        </div>
      </div>
      ${lock ? '' : `<div class="btnrow" style="justify-content:flex-end"><button class="btn small ${afford ? 'primary' : ''}" data-a="build" data-v="${d.id}" ${afford ? '' : 'disabled'}>${afford ? '건설하기' : '자원 부족'}</button></div>`}
    </div>`;
  }

  // ───────────────────────── 슬라임 ─────────────────────────
  private renderSlimes(): [string, string] {
    const core = this.core;
    const p = core.planets.active;
    const mine = core.slimes.on(p);
    const hasNursery = !!core.buildings.hasFeature('nursery', p);
    const tabs =
      this.tabBtn('slimes', 'list', '내 슬라임', mine.length) +
      this.tabBtn('slimes', 'hatch', '부화') +
      (core.mods.features.has('fusion') ? this.tabBtn('slimes', 'fuse', '융합') : '') +
      this.tabBtn('slimes', 'dex', '도감', `${core.state.discovered.length}/${SLIME_ORDER.length}`);
    let c = '';
    switch (this.tab.slimes) {
      case 'hatch':
        c = this.renderHatch(hasNursery);
        break;
      case 'fuse':
        c = this.renderFuse();
        break;
      case 'dex':
        c = this.renderDex();
        break;
      default:
        c = this.renderSlimeList(mine);
    }
    return [tabs, c];
  }

  private renderSlimeList(mine: SlimeInst[]): string {
    const core = this.core;
    const p = core.planets.active;
    const cap = core.slimes.capacity(p);
    const div = core.slimes.diversityBonus(p);
    const species = new Set(mine.map((s) => s.species)).size;
    const fams = SLIME_ORDER.filter((sp) => mine.filter((s) => s.species === sp).length >= 3);
    const shrine = core.slimes.shrineBonus(p);
    const snackAll = core.life.snackAllCost(p).bio ?? 0;
    const avgMood = mine.length ? mine.reduce((a, s) => a + s.mood, 0) / mine.length : 100;
    let html = `<div class="card"><div class="kv"><span>${esc(p.name)}의 슬라임</span><span>${mine.length} / ${cap}</span></div>${bar(mine.length / Math.max(1, cap))}
      <div class="ds" style="margin-top:6px">시너지 — 다양성 ${species}종 <b style="color:var(--green)">${div ? pct(div) : '없음'}</b> <span class="meta">(3·5·8종에서 +5·10·20% 행성 전체 생산)</span>${fams.length ? `<br>가족 보너스: ${fams.map((f) => SLIMES[f].name).join(', ')} 대기 생산 ×1.5` : '<br>같은 종 3마리 이상이면 가족 보너스 (대기 생산 ×1.5)'}${shrine ? `<br>슬라임 사당: 작업 보너스 ${pct(shrine)}` : ''}<br>행성 아름다움 <b style="color:${BEAUTY_TIERS[core.terra.beauty(p).tier].color}">${core.terra.beauty(p).score} · ${BEAUTY_TIERS[core.terra.beauty(p).tier].name}</b> <span class="meta">${BEAUTY_TIERS[core.terra.beauty(p).tier].floor ? `기분 최저선 +${BEAUTY_TIERS[core.terra.beauty(p).tier].floor}` : '건설 → 꾸미기에서 꾸미면 슬라임이 행복해져요'}</span></div>
      <div class="btnrow"><button class="btn small primary" data-a="optimize" title="빈자리를 모두 채운 뒤, 성향이 맞는 건물로 다시 배치해요">${ic('star')} 최적 배치</button><button class="btn small" data-a="snackall" title="기분이 낮은 슬라임부터 바이오 간식을 줘요 (기분 +25)">${ic('heart')} 모두 간식 ${snackAll ? fmt(snackAll) : ''}</button><button class="btn small" data-a="tab" data-v="slimes:hatch">${ic('egg')} 부화하기</button></div>
      <div class="ds">평균 기분 <b style="color:${moodTier(avgMood).color}">${Math.round(avgMood)} · ${moodTier(avgMood).name}</b> <span class="meta">— 일하면 조금씩 지치고, 쉬거나 간식을 먹으면 회복해요. 80 이상이면 작업 +10%</span></div>
      <div class="ds meta">${core.mods.features.has('autoAssign') ? '자동화 연구 완료 — 쉬는 슬라임이 빈자리에 자동 배치돼요.' : '최적 배치는 먼저 빈자리를 모두 채우고, 그다음 성향·레벨·건물 생산량·부족한 자원을 따져 자리를 정해요.'}</div></div>`;
    const sel = this.selSlime !== null ? core.slimes.get(this.selSlime) : undefined;
    if (sel && sel.planet === p.id) html += this.slimeDetail(sel);
    if (!mine.length) return html + '<div class="empty">이 행성에는 아직 슬라임이 없어요.<br>야생 슬라임을 찾거나 부화장에서 부화시키세요.</div>';
    html += `<div class="sect">슬라임 목록 <span class="meta">눌러서 자세히 보기</span></div><div class="slimegrid">`;
    const sorted = [...mine].sort((a, b) => SLIMES[b.species].rarity - SLIMES[a.species].rarity || b.level - a.level);
    for (const s of sorted) {
      const d = SLIMES[s.species];
      const b = s.building !== null ? core.buildings.find(s.building)?.b : null;
      html += `<div class="card scard ${this.selSlime === s.id ? 'sel' : ''}" data-a="selslime" data-v="${s.id}">
        <span class="rar" style="color:${RARITY_COLORS[d.rarity]}">${'★'.repeat(d.rarity + 1)}</span>
        ${b ? `<img class="job" src="${buildingURL(b.type)}" style="object-fit:contain" alt="" title="${esc(BUILDINGS[b.type].name)}">` : ''}
        <img src="${slimeURL(s.species, s.evo, 2)}" width="68" height="72" alt="">
        <div class="nm">${esc(s.name)}</div><div class="lv">Lv.${s.level} ${b ? '· 작업 중' : core.life.sleeping(s) ? '· 쿨쿨' : '· 대기'}</div>
        <div class="trt" style="color:${TRAITS[s.trait].color}">${TRAITS[s.trait].name}</div>
        <div class="mbar" title="기분 ${Math.round(s.mood)}"><i style="width:${Math.round(s.mood)}%;background:${moodTier(s.mood).color}"></i></div></div>`;
    }
    return html + '</div>';
  }

  private slimeDetail(s: SlimeInst): string {
    const core = this.core;
    const p = core.planets.active;
    const d = SLIMES[s.species];
    const cap = core.slimes.levelCap(s);
    const need = xpForLevel(s.level);
    const xpPct = s.level >= cap ? 1 : s.xp / need;
    const job = s.building !== null ? core.buildings.find(s.building)?.b : null;
    const passive = core.res.slimeRates(p, s);
    const evoErr = core.slimes.canEvolve(s);
    const evoCost = core.slimes.evolveCost(s);
    const feedCost = core.slimes.feedNeed(s);
    const work = (aff: string, mates: number) => slimeContribution(s, aff) * core.life.workMult(s, aff, p, mates);
    const candidates = p.buildings
      .filter((b) => b.progress >= 1 && core.buildings.slots(b) > 0 && b.id !== s.building)
      .map((b) => ({ b, v: work(BUILDINGS[b.type].affinity, b.slimes.length), free: core.buildings.slots(b) - b.slimes.length }))
      .sort((a, b) => b.v - a.v);
    const tr = TRAITS[s.trait];
    const mt = moodTier(s.mood);
    const best = core.life.bestJob(s);
    const jobs = (Object.entries(s.jobs) as [Affinity, number][]).filter(([, v]) => v >= 60).sort((a, b) => b[1] - a[1]);
    const snackCost = core.life.snackCost(s).bio ?? 0;
    const others = core.state.planets.filter((o) => o.id !== p.id);
    return `<div class="card sel" style="margin-top:8px">
      <div class="row" style="align-items:flex-start">
        <img src="${slimeURL(s.species, s.evo, 3)}" width="102" height="108" alt="" style="flex:none">
        <div style="flex:1;min-width:0">
          <div class="tt">${esc(s.name)} <span class="meta">${esc(d.evoNames[s.evo])}</span></div>
          <div style="margin:3px 0">${rarityStars(d.rarity)} <span class="tag" style="color:${RARITY_COLORS[d.rarity]}">${RARITY_NAMES[d.rarity]}</span><span class="tag c">${AFFINITY_NAMES[d.affinity]}${d.secondary ? '·' + AFFINITY_NAMES[d.secondary] : ''}</span></div>
          <div class="ds">${best && best.tier > 0 ? `<b style="color:var(--gold)">${JOB_NAMES[best.aff as Affinity]} ${MASTERY[best.tier].name}</b> · ` : ''}종족 성향: ${esc(d.personality)}</div>
          <div class="row" style="gap:6px;margin:3px 0;align-items:flex-start"><span class="tag" style="color:${tr.color};white-space:nowrap;flex:none">${esc(tr.name)}</span><span class="meta">${esc(tr.desc)}</span></div>
          <div class="kv"><span>기분 <b style="color:${mt.color}">${mt.name}</b></span><span>${Math.round(s.mood)} / 100 ${mt.mult !== 1 ? `<span class="meta">(작업 ${mt.mult > 1 ? '+' : '−'}${Math.round(Math.abs(mt.mult - 1) * 100)}%)</span>` : ''}</span></div><div class="mbar big"><i style="width:${Math.round(s.mood)}%;background:${mt.color}"></i></div>
          <div class="kv"><span>레벨</span><span>${s.level} / ${cap}</span></div>${bar(xpPct, 'gold')}
          <div class="ds" style="margin-top:4px">대기 생산 ${rateHTML(passive, 'prod')}${job ? ` <span class="meta">(작업 중 ${Math.round(WORKING_PASSIVE * 100)}%)</span>` : ''}</div>
          <div class="ds">작업: <b style="color:var(--ink)">${job ? esc(BUILDINGS[job.type].name) + ` (${pct(work(BUILDINGS[job.type].affinity, job.slimes.length - 1))})` : core.life.sleeping(s) ? '쿨쿨 자는 중' : '대기 중'}</b></div>
        </div>
      </div>
      ${jobs.length ? `<div class="ds" style="margin-top:4px">숙련도 ${jobs.slice(0, 4).map(([a, v]) => { const t = core.life.mastery(s, a); const nx = MASTERY[t + 1]; return `<span class="tag ${t >= 3 ? 'y' : t >= 1 ? 'g' : ''}" title="${nx ? `다음 등급(${nx.name})까지 ${fmtTime(nx.secs - v)}` : '최고 등급'}">${JOB_NAMES[a]} ${MASTERY[t].name}${MASTERY[t].bonus ? ' +' + Math.round(MASTERY[t].bonus * 100) + '%' : ''}</span>`; }).join('')}</div>` : '<div class="ds meta" style="margin-top:4px">한 분야에서 오래 일하면 숙련도가 올라 작업 효율이 좋아져요 (10분·1시간·4시간·12시간)</div>'}
      <div class="btnrow">
        <button class="btn small" data-a="feed" data-v="${s.id}" ${s.level >= cap ? 'disabled' : ''} title="한 레벨 성장 + 기분 +30">${ic('gel')} 먹이 ${s.level >= cap ? '(최대)' : fmt(feedCost)}</button>
        <button class="btn small" data-a="snack" data-v="${s.id}" ${s.mood >= 100 ? 'disabled' : ''} title="기분 +${s.trait === 'glutton' ? 50 : 25}">${ic('bio')} 간식 ${fmt(snackCost)}</button>
        <button class="btn small ${evoErr ? '' : 'gold'}" data-a="evolve" data-v="${s.id}" ${evoErr ? `disabled title="${esc(evoErr)}"` : ''}>${ic('up')} 진화</button>
        ${job ? `<button class="btn small" data-a="unassign" data-v="${s.id}">작업 해제</button>` : ''}
        ${others.length ? `<button class="btn small" data-a="transfer" data-v="${s.id}">이주 (에너지 80)</button>` : ''}
        <button class="btn small danger" data-a="release" data-v="${s.id}">놓아주기</button>
      </div>
      ${s.evo < 2 ? `<div class="ds" style="margin-top:6px">진화 → <b style="color:var(--gold)">${esc(d.evoNames[s.evo + 1])}</b> ${evoErr ? `<span style="color:var(--red)">(${esc(evoErr)})</span>` : ''}</div>${costHTML(core, evoCost)}` : ''}
      <div class="sect">배치할 건물 <span class="meta">잘 맞을수록 보너스가 커요</span></div>
      ${candidates.length ? candidates.slice(0, 8).map((c) => `<div class="row" style="padding:3px 0;justify-content:space-between"><span class="row" style="gap:6px"><img src="${buildingURL(c.b.type)}" style="width:22px;height:22px;object-fit:contain" alt="">${esc(BUILDINGS[c.b.type].name)} <span class="meta">Lv.${c.b.level} · 빈자리 ${c.free}</span></span><span class="row" style="gap:6px"><span class="tag ${c.v >= 0.3 ? 'g' : c.v >= 0.15 ? 'y' : ''}">${pct(c.v)}</span><button class="btn small" data-a="assign" data-v="${s.id}:${c.b.id}" ${c.free > 0 ? '' : 'disabled'}>배치</button></span></div>`).join('') : '<div class="ds">슬라임이 일할 수 있는 건물이 없어요</div>'}
      ${others.length ? `<div class="sect">이주</div><div class="btnrow">${others.map((o) => `<button class="btn small" data-a="transferTo" data-v="${s.id}:${o.id}">${esc(o.name)}</button>`).join('')}</div>` : ''}
    </div>`;
  }

  private renderHatch(hasNursery: boolean): string {
    const core = this.core;
    const p = core.planets.active;
    if (!hasNursery) {
      const unlocked = core.state.stage >= 2;
      return `<div class="empty">${ic('egg', 'ic2')}<br>부화장이 있어야 새 슬라임을 부화시킬 수 있어요.<br>${unlocked ? '건설 메뉴에서 부화장을 지으세요.' : '부화장은 정착지(2단계)에서 지을 수 있어요.<br>그동안 야생 슬라임을 찾아보세요!'}</div>${unlocked ? '<div class="btnrow" style="justify-content:center"><button class="btn primary" data-a="gobuild" data-v="nursery">부화장 짓기</button></div>' : ''}`;
    }
    const cost = core.slimes.hatchCost(p);
    const pool = core.slimes.hatchPool(p);
    const total = pool.reduce((s, x) => s + x.w, 0);
    const room = core.slimes.hasRoom(p);
    return `<div class="card" style="text-align:center">
      <img src="${slimeURL('jelly', 0, 2)}" style="display:none" alt="">
      <div style="font-size:28px">${ic('egg', 'ic2')}</div>
      <div class="tt">신비한 슬라임 알</div>
      <div class="ds">이 행성(${BIOMES[p.biome].name})의 환경에 맞는 슬라임이 태어나요. 부화할수록 비용이 조금씩 늘어요.</div>
      <div style="display:flex;justify-content:center">${costHTML(core, cost)}</div>
      <div class="btnrow" style="justify-content:center"><button class="btn gold" data-a="hatch" ${core.res.canAfford(cost) && room ? '' : 'disabled'}>부화시키기</button></div>
      ${room ? '' : '<div class="ds" style="color:var(--red)">슬라임 수용 공간이 가득 찼어요 — 둥지·주거 건물을 지으세요</div>'}
      <div class="ds">6번 연속 새 종이 나오지 않으면 다음엔 반드시 새로운 종이 태어나요. (현재 ${core.state.stats.hatchSinceNew ?? 0}/6)</div>
    </div>
    <div class="sect">부화 확률</div>
    ${pool
      .sort((a, b) => b.w - a.w)
      .map((x) => {
        const d = SLIMES[x.id];
        const known = core.state.discovered.includes(x.id);
        return `<div class="row" style="justify-content:space-between;padding:3px 0"><span class="row" style="gap:6px"><img src="${slimeURL(x.id, 0, 1)}" width="34" height="36" style="${known ? '' : 'filter:brightness(0) opacity(.5)'}" alt="">${known ? esc(d.name) : '???'} <span class="tag" style="color:${RARITY_COLORS[d.rarity]}">${RARITY_NAMES[d.rarity]}</span></span><span>${((x.w / total) * 100).toFixed(1)}%</span></div>`;
      })
      .join('')}`;
  }

  private renderFuse(): string {
    const core = this.core;
    const p = core.planets.active;
    const mine = core.slimes.on(p).filter((s) => s.level >= 5);
    const a = this.fuseA !== null ? core.slimes.get(this.fuseA) : undefined;
    const b = this.fuseB !== null ? core.slimes.get(this.fuseB) : undefined;
    const result = a && b ? core.slimes.fusionResult(a, b) : null;
    const err = a && b ? core.slimes.canFuse(a, b) : '두 슬라임을 고르세요';
    const cost = core.slimes.fusionCost();
    const slot = (s: SlimeInst | undefined, k: string) =>
      `<div class="card" style="text-align:center;flex:1">${s ? `<img src="${slimeURL(s.species, s.evo, 2)}" width="68" height="72" alt=""><div class="nm">${esc(s.name)}</div><div class="meta">Lv.${s.level}</div><button class="btn small" data-a="fuseclear" data-v="${k}">빼기</button>` : '<div style="height:72px;display:flex;align-items:center;justify-content:center;color:var(--dim)">?</div><div class="meta">아래에서 선택</div>'}</div>`;
    const known = FUSIONS.map((f) => {
      const seen = core.state.discovered.includes(f.result);
      return `<div class="row" style="justify-content:space-between;padding:3px 0;font-size:11px"><span>${SLIMES[f.a].name} + ${SLIMES[f.b].name}</span><span style="color:${seen ? RARITY_COLORS[SLIMES[f.result].rarity] : 'var(--dim)'}">→ ${seen ? SLIMES[f.result].name : '???'}</span></div>`;
    }).join('');
    return `<div class="hint">레벨 5 이상인 두 슬라임을 융합해 희귀한 새 종을 만들어요. 재료 슬라임은 사라지지만, 결과물은 둘의 레벨을 이어받아요.</div>
      <div class="row" style="gap:6px;align-items:stretch">${slot(a, 'a')}<div style="align-self:center;font-size:18px;color:var(--gold)">+</div>${slot(b, 'b')}<div style="align-self:center;font-size:18px;color:var(--gold)">=</div>
      <div class="card" style="text-align:center;flex:1">${result ? `<img src="${slimeURL(result, 0, 2)}" width="68" height="72" style="${core.state.discovered.includes(result) ? '' : 'filter:brightness(0) opacity(.6)'}" alt=""><div class="nm">${core.state.discovered.includes(result) ? SLIMES[result].name : '새로운 종!'}</div>` : `<div style="height:72px;display:flex;align-items:center;justify-content:center;color:var(--dim)">${a && b ? '✕' : '?'}</div><div class="meta">${a && b ? '알려지지 않은 조합' : ''}</div>`}</div></div>
      ${costHTML(core, cost)}
      <div class="btnrow"><button class="btn gold" data-a="fuse" ${!err && result && core.res.canAfford(cost) ? '' : 'disabled'}>융합하기</button>${err && a && b ? `<span class="ds" style="color:var(--red)">${esc(err)}</span>` : ''}</div>
      <div class="sect">재료 고르기 (Lv.5+)</div>
      ${mine.length ? `<div class="slimegrid">${mine.map((s) => `<div class="card scard ${s.id === this.fuseA || s.id === this.fuseB ? 'sel' : ''}" data-a="fusepick" data-v="${s.id}"><img src="${slimeURL(s.species, s.evo, 2)}" width="68" height="72" alt=""><div class="nm">${esc(s.name)}</div><div class="lv">Lv.${s.level}</div></div>`).join('')}</div>` : '<div class="empty">레벨 5 이상인 슬라임이 없어요. 젤리를 먹여 키워보세요.</div>'}
      <div class="sect">융합 레시피</div>${known}`;
  }

  private renderDex(): string {
    const core = this.core;
    const cells = SLIME_ORDER.map((sp) => {
      const d = SLIMES[sp];
      const known = core.state.discovered.includes(sp);
      return `<div class="card cell ${known ? '' : 'unknown'}" data-a="dex" data-v="${sp}" data-tip="txt:${known ? `${d.name} — ${d.desc} (${AFFINITY_NAMES[d.affinity]})` : `힌트: ${d.hint ?? (d.fusionOnly ? '융합으로만 만날 수 있어요' : '어딘가의 행성에 살고 있어요')}`}">
        <img src="${slimeURL(sp, 0, 2)}" width="68" height="72" style="${known ? '' : 'filter:brightness(0) opacity(.45)'}" alt="">
        <div style="color:${known ? RARITY_COLORS[d.rarity] : 'var(--dim)'}">${known ? esc(d.name) : '???'}</div></div>`;
    }).join('');
    const sel = this.selDex ? SLIMES[this.selDex] : null;
    const known = sel && core.state.discovered.includes(sel.id);
    const detail = sel
      ? `<div class="card sel" style="margin-bottom:8px">${known ? `<div class="row" style="align-items:flex-start"><img src="${slimeURL(sel.id, 2, 2)}" width="68" height="72" alt=""><div><div class="tt" style="color:${RARITY_COLORS[sel.rarity]}">${esc(sel.name)}</div><div class="ds">${esc(sel.desc)}</div><div class="ds">성격: ${esc(sel.personality)} · 특기: ${AFFINITY_NAMES[sel.affinity]}${sel.secondary ? ', ' + AFFINITY_NAMES[sel.secondary] : ''}</div><div class="ds">진화: ${sel.evoNames.join(' → ')}</div><div class="ds">대기 생산: ${rateHTML(sel.passive, 'prod')}</div></div></div>` : `<div class="ds">아직 만나지 못한 슬라임이에요.<br>힌트: ${esc(sel.hint ?? (sel.fusionOnly ? '융합으로만 만날 수 있어요' : '어딘가의 행성에 살고 있어요'))}</div>`}</div>`
      : '';
    return `<div class="hint">발견한 슬라임 ${core.state.discovered.length} / ${SLIME_ORDER.length}종. 눌러서 자세히 보기.</div>${detail}<div class="dex">${cells}</div>`;
  }
  private selDex: SlimeId | null = null;

  // ───────────────────────── 연구 ─────────────────────────
  private renderResearch(): [string, string] {
    const core = this.core;
    const avail = TECHS.filter((t) => core.research.status(t) === 'available');
    const tabs =
      this.tabBtn('research', 'avail', '연구 가능', avail.length) +
      BRANCH_ORDER.map((b) => this.tabBtn('research', b, BRANCH_NAMES[b])).join('') +
      this.tabBtn('research', 'done', '완료', core.state.techs.length);
    let list: TechDef[];
    if (this.tab.research === 'avail') list = avail;
    else if (this.tab.research === 'done') list = TECHS.filter((t) => core.research.has(t.id));
    else list = TECHS.filter((t) => t.branch === (this.tab.research as Branch) && t.stage <= core.state.stage + 1);
    list = [...list].sort((a, b) => (a.key === b.key ? 0 : a.key ? -1 : 1) || a.stage - b.stage);
    const rate = core.res.rates.research;
    const head = `<div class="card"><div class="kv"><span>${ic('research')} 연구 포인트</span><span>${fmt(core.res.get('research'))} / ${fmt(core.res.cap('research'))} <span style="color:var(--green)">${fmtRate(rate)}</span></span></div><div class="ds">연구소를 짓고 연구 특기 슬라임을 배치하면 연구가 빨라져요. <span style="color:var(--gold)">★핵심</span> 기술은 다음 문명 단계에 필요해요.</div></div>`;
    const cards = list
      .map((t) => {
        const s = core.research.status(t);
        const lock = core.research.lockReason(t);
        const tcost = core.research.cost(t);
        const afford = core.res.canAfford(tcost);
        const capHit = core.res.exceedsCap(tcost);
        return `<div class="card tech ${s === 'done' ? 'done' : s === 'available' ? 'avail' : 'lock'}">
          <div class="ico">${ic(s === 'done' ? 'star' : s === 'available' ? 'research' : 'lock')}</div>
          <div style="flex:1;min-width:0">
            <div class="row" style="justify-content:space-between"><span class="tt">${t.key ? '<span style="color:var(--gold)">★</span> ' : ''}${esc(t.name)}</span><span><span class="tag">${BRANCH_NAMES[t.branch]}</span><span class="tag">${t.stage}단계</span></span></div>
            <div class="ds">${esc(t.desc)}</div>
            ${s === 'done' ? '<div class="ds" style="color:var(--green)">연구 완료</div>' : costHTML(core, tcost)}
            ${s === 'locked' && lock ? `<div class="ds" style="color:var(--red)">${esc(lock)}</div>` : ''}
            ${s === 'available' && capHit ? `<div class="ds" style="color:var(--amber)">${RESOURCES[capHit].name} 저장 한도 부족</div>` : ''}
          </div>
          ${s === 'available' ? `<button class="btn small ${afford ? 'primary' : ''}" data-a="research" data-v="${t.id}" ${afford ? '' : 'disabled'} style="align-self:center">연구</button>` : ''}
        </div>`;
      })
      .join('');
    const empty = this.tab.research === 'avail' ? '<div class="empty">지금 연구할 수 있는 기술이 없어요.<br>문명을 진화시키면 새 기술이 열려요.</div>' : '<div class="empty">아직 없어요</div>';
    return [tabs, head + (cards || empty)];
  }

  // ───────────────────────── 문명 ─────────────────────────
  private renderCiv(): [string, string] {
    const tabs = this.tabBtn('civ', 'overview', '진화') + this.tabBtn('civ', 'economy', '생산 현황') + (this.core.market.unlocked ? this.tabBtn('civ', 'market', '시장') : '') + this.tabBtn('civ', 'planets', '행성') + (seedsTabVisible(this.core) ? this.tabBtn('civ', 'seeds', '별의 씨앗', this.core.state.meta.seeds || undefined) : '') + this.tabBtn('civ', 'history', '기록');
    let c = '';
    if (this.tab.civ === 'seeds') c = renderSeeds(this.core, this.pchal);
    else
    if (this.tab.civ === 'market') c = renderMarket(this.core, this.mkSel);
    else if (this.tab.civ === 'economy') c = this.renderEconomy();
    else if (this.tab.civ === 'history') c = this.renderHistory();
    else if (this.tab.civ === 'planets') c = this.renderPlanets();
    else c = this.renderStage();
    return [tabs, c];
  }

  private renderStage(): string {
    const core = this.core;
    const st = core.state;
    const cur = STAGES[st.stage - 1];
    const next = core.nextStage();
    const steps = STAGES.map((s) => `<div title="${esc(s.name)}" style="flex:1;height:6px;background:${s.level <= st.stage ? 'var(--gold)' : 'rgba(255,255,255,.08)'};box-shadow:0 0 0 1px var(--out)"></div>`).join('');
    let html = `<div class="card"><div class="row" style="gap:3px">${steps}</div><div class="tt" style="margin-top:8px;color:var(--gold)">${st.stage}단계 · ${esc(cur.name)}</div><div class="ds">${esc(cur.desc)}</div></div>`;
    if (!next) {
      html += `<div class="card"><div class="tt">최고 문명 단계에 도달했어요!</div><div class="ds">이제 거대 구조물을 완성해 은하 문명을 이루세요. (탐사 메뉴 → 거대 구조물)</div></div>`;
      return html;
    }
    const reqs = core.stageRequirements();
    const ready = core.canAdvance();
    html += `<div class="sect">다음 단계 · ${esc(next.name)}</div><div class="card"><div class="ds" style="color:var(--ink)">${esc(next.desc)}</div>
      ${reqs.map((r) => `<div class="kv" style="margin-top:6px"><span style="color:${r.done ? 'var(--green)' : 'var(--ink)'}">${r.done ? '✔' : '○'} ${esc(r.text)}</span><span>${fmt(Math.min(r.cur, r.need))} / ${r.need}</span></div>${bar(Math.min(1, r.cur / r.need))}`).join('')}
      <div class="ds" style="margin-top:8px">진화 비용</div>${costHTML(core, next.cost)}
      <div class="ds" style="margin-top:6px;color:var(--cyan)">해금: ${esc(next.unlocks)}</div>
      <div class="btnrow"><button class="btn ${ready ? 'gold' : ''}" data-a="advance" ${ready ? '' : 'disabled'} style="flex:1">${ready ? `${esc(next.name)}(으)로 진화!` : '조건을 채우세요'}</button></div></div>`;
    return html;
  }

  private renderEconomy(): string {
    const core = this.core;
    const { prod, cons } = core.res.theoreticalRates();
    const rows = RESOURCE_ORDER.filter((r) => prod[r] > 0 || cons[r] > 0 || core.res.get(r) > 0)
      .map((r) => {
        const net = core.res.rates[r];
        const sat = core.res.satisfaction[r];
        return `<div class="card"><div class="row" style="justify-content:space-between"><span>${ic(r)} ${RESOURCES[r].name}</span><span style="color:${net >= 0 ? 'var(--green)' : 'var(--red)'}">${fmtRate(net)}</span></div>
          <div class="kv"><span>생산 / 소비</span><span><span style="color:var(--green)">+${fmt(prod[r])}</span> / <span style="color:var(--coral)">-${fmt(cons[r])}</span></span></div>
          <div class="kv"><span>보유 / 한도</span><span>${fmt(core.res.get(r))} / ${fmt(core.res.cap(r))}</span></div>${bar(core.res.get(r) / core.res.cap(r))}
          ${sat < 0.99 ? `<div class="ds" style="color:var(--red)">공급 부족 — 소비 건물 효율 ${Math.round(sat * 100)}%</div>` : ''}</div>`;
      })
      .join('');
    const m = core.mods;
    const g = core.galaxy;
    return `<div class="hint">초당 생산량은 건물 레벨, 인접 보너스, 슬라임, 연구, 행성 환경, 은하 연결망의 영향을 받아요.</div>
      <div class="card"><div class="kv"><span>연구·유물 전체 보너스</span><span>${pct(m.all)}</span></div><div class="kv"><span>은하 연결망 보너스</span><span>${pct(g.networkBonus())}</span></div><div class="kv"><span>슬라임 작업 보너스</span><span>${pct(m.slimeBonus)}</span></div><div class="kv"><span>건설 비용 감소</span><span>${pct(-m.costReduction)}</span></div></div>${rows}`;
  }

  private renderPlanets(): string {
    const core = this.core;
    return core.state.planets
      .map((p) => {
        const b = BIOMES[p.biome];
        const conn = core.galaxy.delivery(p);
        return `<div class="card ${p.id === core.state.activePlanet ? 'sel' : ''}"><div class="row" style="justify-content:space-between"><span class="tt">${esc(p.name)}</span><span class="tag">${b.name}</span></div>
          <div class="ds">${esc(b.identity)}</div>
          <div class="kv"><span>건물 / 슬라임</span><span>${p.buildings.length} / ${core.slimes.count(p)}</span></div>
          <div class="kv"><span>특화</span><span>${p.spec ? SPECIALIZATIONS[p.spec].name : '없음'}</span></div>
          <div class="kv"><span>아름다움</span><span style="color:${BEAUTY_TIERS[core.terra.beauty(p).tier].color}">${core.terra.beauty(p).score} · ${BEAUTY_TIERS[core.terra.beauty(p).tier].name}</span></div>
          ${core.planets.isHome(p) ? '' : `<div class="kv"><span>항로 연결</span><span style="color:${conn >= 1 ? 'var(--green)' : 'var(--amber)'}">${conn >= 1 ? '연결됨 (100%)' : '미연결 (생산 50%)'}</span></div>`}
          <div class="btnrow">${p.id !== core.state.activePlanet ? `<button class="btn small" data-a="goplanet" data-v="${p.id}">이동</button>` : '<span class="meta">현재 보고 있는 행성</span>'}</div></div>`;
      })
      .join('');
  }

  private renderHistory(): string {
    const st = this.core.state;
    return `<div class="hint">문명의 발자취</div>${[...st.history]
      .reverse()
      .map((h) => `<div class="card"><div class="meta">${fmtTime(h.t)}</div><div class="ds" style="color:var(--ink)">${esc(h.text)}</div></div>`)
      .join('')}`;
  }

  // ───────────────────────── 탐사 ─────────────────────────
  private renderExplore(): [string, string] {
    const core = this.core;
    const tabs =
      this.tabBtn('explore', 'fleet', '함대', core.state.ships.length) +
      this.tabBtn('explore', 'missions', '원정', core.state.expeditions.length) +
      this.tabBtn('explore', 'artifacts', '유물', `${core.state.artifacts.length}/${ARTIFACTS.length}`) +
      (core.cosmos.unlocked ? this.tabBtn('explore', 'diplo', '외교', core.state.cosmos.raid ? '!' : core.state.cosmos.civs.filter((c) => c.request).length || undefined) : '') +
      (core.state.stage >= 7 || core.state.megas.length ? this.tabBtn('explore', 'megas', '거대 구조물') : '') +
      (core.mods.features.has('warp') || core.state.warp.galaxies.length ? this.tabBtn('explore', 'galaxies', '은하', core.warp.count()) : '');
    let c = '';
    if (this.tab.explore === 'galaxies') c = renderGalaxies(core, this.ui.app);
    else if (this.tab.explore === 'diplo') c = renderDiplo(core);
    else if (this.tab.explore === 'missions') c = this.renderMissions();
    else if (this.tab.explore === 'artifacts') c = this.renderArtifacts();
    else if (this.tab.explore === 'megas') c = this.renderMegas();
    else c = this.renderFleet();
    return [tabs, c];
  }

  private renderFleet(): string {
    const core = this.core;
    const ex = core.exploration;
    const cap = ex.hangarCap();
    if (!cap) {
      return `<div class="empty">${ic('explore', 'ic2')}<br>우주항이 있어야 우주선을 만들 수 있어요.</div><div class="btnrow" style="justify-content:center"><button class="btn primary" data-a="gobuild" data-v="spaceport">우주항 짓기</button></div>`;
    }
    const ships = core.state.ships;
    const shipCards = (Object.keys(SHIPS) as ShipId[])
      .map((t) => {
        const d = SHIPS[t];
        const err = ex.canBuildShip(t);
        const cost = ex.shipCost(t);
        const afford = core.res.canAfford(cost);
        const unlocked = core.mods.ships.has(t);
        return `<div class="card ${unlocked ? '' : 'lock'}"><div class="row" style="justify-content:space-between"><span class="tt">${esc(d.name)}</span><span class="meta">속도 ×${d.speed}${d.luck ? ` · 행운 +${Math.round(d.luck * 100)}%` : ''}</span></div><div class="ds">${esc(d.desc)}</div>${costHTML(core, cost)}
          ${err && unlocked ? `<div class="ds" style="color:var(--red)">${esc(err)}</div>` : ''}${unlocked ? '' : `<div class="ds" style="color:var(--red)">${ic('lock')} 연구가 필요해요</div>`}
          ${unlocked ? `<div class="btnrow" style="justify-content:flex-end"><button class="btn small ${afford && !err ? 'primary' : ''}" data-a="ship" data-v="${t}" ${afford && !err ? '' : 'disabled'}>건조</button></div>` : ''}</div>`;
      })
      .join('');
    const list = ships.length ? ships.map((s) => shipRow(core, s, this.shipSel === s.id)).join('') : '<div class="ds">아직 우주선이 없어요.</div>';
    const power = Math.round(core.cosmos.idleFleetPower());
    return `<div class="card"><div class="kv"><span>격납고</span><span>${ships.length} / ${cap}</span></div>${bar(ships.length / cap)}${power ? `<div class="kv"><span>${ic('sword')} 대기 함대 전투력</span><span>${fmt(power)}</span></div>` : ''}${core.fleet.unlocked ? '<div class="meta">배 이름을 누르면 강화·모듈·편대를 정할 수 있어요</div>' : ''}${list}
      <div class="btnrow"><button class="btn small primary" data-a="opengalaxy">${ic('galaxy')} 은하 지도 열기</button></div></div><div class="sect">우주선 건조</div>${shipCards}`;
  }

  private renderMissions(): string {
    const core = this.core;
    const now = core.state.time;
    const exps = core.state.expeditions;
    const routes = core.state.routes;
    let html = exps.length
      ? exps
          .map((e) => {
            const n = core.galaxy.node(e.node);
            const t = Math.min(1, (now - e.start) / e.duration);
            const kind = e.kind === 'explore' ? '탐사' : e.kind === 'survey' ? '재조사' : e.kind === 'assault' ? '공략' : '개척';
            return `<div class="card"><div class="row" style="justify-content:space-between"><span class="tt">${esc(n?.explored ? n.name : '미지의 신호')}</span><span class="tag c">${kind}</span></div>${bar(t)}<div class="meta" style="margin-top:3px">남은 시간 ${fmtTime(e.start + e.duration - now)}</div></div>`;
          })
          .join('')
      : '<div class="empty">진행 중인 원정이 없어요.<br>은하 지도에서 목적지를 골라 탐사선을 보내세요.</div>';
    html += `<div class="sect">항로 (${routes.length})</div>`;
    html += routes.length
      ? routes.map((r) => `<div class="row" style="justify-content:space-between;padding:3px 0"><span>${ic('route')} ${esc(core.galaxy.node(r.a)?.name ?? '')} ↔ ${esc(core.galaxy.node(r.b)?.name ?? '')}</span><button class="btn small" data-a="unroute" data-v="${r.id}">해제</button></div>`).join('')
      : '<div class="ds">항로가 없어요. 교역 터미널이 있는 두 행성(또는 중계 정거장)을 수송선으로 연결하세요.</div>';
    const stations = core.state.nodes.filter((n) => n.station);
    html += `<div class="sect">정거장 (${stations.length})</div>${stations.length ? stations.map((n) => `<div class="ds" style="color:var(--ink)">${esc(n.name)} — ${STATIONS[n.station!].name}</div>`).join('') : '<div class="ds">정거장이 없어요.</div>'}`;
    return html;
  }

  private renderArtifacts(): string {
    const core = this.core;
    return `<div class="hint">고대 잔해와 이상 현상을 탐사하면 강력한 유물을 발견할 수 있어요. 유물 효과는 영구적이에요.</div>${ARTIFACTS.map((a) => {
      const has = core.state.artifacts.includes(a.id);
      return `<div class="card ${has ? '' : 'lock'}"><div class="row" style="gap:8px"><span>${ic(has ? 'star' : 'lock')}</span><span class="tt">${has ? esc(a.name) : '???'}</span>${a.relic ? '<span class="tag y">은하 유물</span>' : ''}</div><div class="ds">${has ? esc(a.desc) : a.relic ? '워프 게이트 너머 은하의 가장 먼 곳에 잠들어 있어요' : '아직 발견하지 못한 유물'}</div></div>`;
    }).join('')}`;
  }

  private renderMegas(): string {
    const core = this.core;
    const g = core.galaxy;
    return `<div class="hint">항성 문명의 증거. 거대 구조물은 건설에 시간이 걸리며, 완성되면 문명 전체를 강화해요. 넥서스 코어를 완성하면 은하 문명이 완성됩니다.</div>${(Object.keys(MEGASTRUCTURES) as MegaId[])
      .map((id) => {
        const m = MEGASTRUCTURES[id];
        const st = g.mega(id);
        const err = g.canStartMega(id);
        const afford = core.res.canAfford(m.cost);
        return `<div class="card ${st?.done ? 'sel' : ''}"><div class="row" style="justify-content:space-between"><span class="tt">${esc(m.name)}</span>${st?.done ? '<span class="tag y">완성</span>' : st ? '<span class="tag c">건설 중</span>' : ''}</div>
          <div class="ds">${esc(m.desc)}</div><div class="ds" style="color:var(--gold)">${esc(m.effectText)}</div>
          ${st && !st.done ? `${bar(st.progress)}<div class="meta">남은 시간 ${fmtTime((1 - st.progress) * m.buildTime)}</div>` : ''}
          ${!st ? `${costHTML(core, m.cost)}<div class="meta">건설 시간 ${fmtTime(m.buildTime)}</div>${err ? `<div class="ds" style="color:var(--red)">${esc(err)}</div>` : ''}<div class="btnrow" style="justify-content:flex-end"><button class="btn small ${!err && afford ? 'gold' : ''}" data-a="mega" data-v="${id}" ${!err && afford ? '' : 'disabled'}>건설 시작</button></div>` : ''}</div>`;
      })
      .join('')}`;
  }

  // ───────────────────────── 미션·업적 ─────────────────────────
  private renderAchTabs(): [string, string] {
    const core = this.core;
    const tabs = this.tabBtn('achievements', 'missions', '미션', core.missions.claimable() || undefined) + this.tabBtn('achievements', 'ach', '업적', `${core.state.achievements.length}/${ACHIEVEMENTS.length}`);
    return [tabs, this.tab.achievements === 'ach' ? this.renderAchievements() : this.renderMissionList()];
  }

  private renderMissionList(): string {
    const core = this.core;
    core.missions.refresh();
    const ms = core.state.missions;
    const row = (m: (typeof ms.daily)[number], i: number, weekly: boolean) => {
      const pr = core.missions.progress(m);
      const done = pr >= m.need;
      return `<div class="card mission ${m.claimed ? 'claimed' : done ? 'ready' : ''}"><div class="row" style="justify-content:space-between;gap:8px"><span class="tt">${ic(m.claimed ? 'trophy' : 'mission')} ${esc(core.missions.text(m))}</span>${m.claimed ? '<span class="tag g">완료</span>' : done ? `<button class="btn small gold" data-a="mclaim" data-v="${weekly ? 'w' : 'd'}:${i}">보상 받기</button>` : `<span class="meta">${fmt(pr)} / ${fmt(m.need)}</span>`}</div>${m.claimed ? '' : bar(pr / m.need, done ? 'gold' : '')}</div>`;
    };
    const rw = (weekly: boolean) => Object.entries(core.missions.reward(weekly)).map(([k, v]) => `<span>${ic(k)}${fmt(v as number)}</span>`).join('');
    const pending = core.state.pendingEvents;
    return `${pending.length ? `<div class="card ready"><div class="row" style="justify-content:space-between"><span class="tt">${ic('explore')} 선택을 기다리는 탐사 사건 ${pending.length}개</span><button class="btn small primary" data-a="expevent">확인하기</button></div></div>` : ''}
      <div class="sect">오늘의 미션 <span class="meta">${resetText(untilReset(false))} 뒤 새 미션</span></div>
      <div class="ds meta">미션마다 보상 <span class="costs" style="display:inline-flex">${rw(false)}</span></div>
      ${ms.daily.map((m, i) => row(m, i, false)).join('') || '<div class="empty">미션을 준비하고 있어요</div>'}
      <div class="sect">이번 주 미션 <span class="meta">${resetText(untilReset(true))} 뒤 새 미션</span></div>
      <div class="ds meta">미션마다 보상 <span class="costs" style="display:inline-flex">${rw(true)}</span> + 슬라임 알</div>
      ${ms.weekly.map((m, i) => row(m, i, true)).join('')}
      <div class="ds meta" style="margin-top:8px">미션은 기기 시각 기준으로 매일 자정, 매주 월요일에 바뀌어요. 보상은 문명 단계가 오를수록 커져요.</div>`;
  }

  private renderAchievements(): string {
    const core = this.core;
    const done = core.state.achievements.length;
    return `<div class="card"><div class="kv"><span>달성한 업적</span><span>${done} / ${ACHIEVEMENTS.length}</span></div>${bar(done / ACHIEVEMENTS.length, 'gold')}</div>${ACHIEVEMENTS.map((a) => {
      const has = core.achievements.has(a.id);
      const pr = core.achievements.progress(a.cond);
      const reward = Object.entries(a.reward)
        .map(([k, v]) => `${ic(k)}${fmt(v as number)}`)
        .join(' ');
      return `<div class="card ${has ? '' : ''}" style="${has ? '' : 'opacity:.8'}"><div class="row" style="justify-content:space-between"><span class="tt" style="color:${has ? 'var(--gold)' : 'var(--ink)'}">${ic(has ? 'trophy' : 'star')} ${esc(a.name)}${a.major ? ' <span class="tag y">주요</span>' : ''}</span><span class="meta">${reward}</span></div><div class="ds">${esc(a.desc)}</div>${has ? '' : `${bar(pr.cur / pr.need)}<div class="meta">${fmt(Math.min(pr.cur, pr.need))} / ${fmt(pr.need)}</div>`}</div>`;
    }).join('')}`;
  }

  // ───────────────────────── 설정 ─────────────────────────
  private renderSettings(): string {
    const s = this.core.state.settings;
    const sw = (key: string, label: string, desc: string, on: boolean) => `<label class="switch"><span>${label}<div class="ds">${desc}</div></span><input type="checkbox" data-a="set" data-v="${key}" ${on ? 'checked' : ''}></label>`;
    return `${this.renderAccount()}<div class="sect">소리</div>
      <div class="switch"><span>효과음</span><input type="range" min="0" max="1" step="0.05" value="${s.sfx}" data-a="set" data-v="sfx" style="width:50%"></div>
      <div class="switch"><span>배경 음악</span><input type="range" min="0" max="1" step="0.05" value="${s.music}" data-a="set" data-v="music" style="width:50%"></div>
      <div class="sect">화면</div>
      ${sw('particlesHigh', '파티클 효과 많이', '끄면 연기·반짝임이 줄어 저사양 기기에서 부드러워요', s.particles === 'high')}
      ${sw('floaters', '떠오르는 숫자·아이콘', '채집·생산 시 떠오르는 표시', s.floaters)}
      ${sw('reduceMotion', '움직임 줄이기', '화면 흔들림과 큰 애니메이션을 줄여요', s.reduceMotion)}
      <div class="switch"><span>언어 · Language<div class="ds">바꾸면 저장한 뒤 새로 불러와요 · Saves and reloads</div></span><select data-a="lang"><option value="ko" ${s.lang !== 'en' ? 'selected' : ''}>한국어</option><option value="en" ${s.lang === 'en' ? 'selected' : ''}>English</option></select></div>
      <div class="sect">편의</div>
      ${sw('notify', '브라우저 알림', Notifier.supported ? '창을 내려 둔 동안 건물 완공·탐사 귀환·저장고 가득 참을 알려 줘요 (브라우저가 열려 있을 때만)' : '이 브라우저는 알림을 지원하지 않아요', s.notify && Notifier.permission === 'granted')}
      <div class="btnrow"><button class="btn small" data-a="photo">${ic('star')} 사진 모드 (P)</button><button class="btn small" data-a="tutreset">${ic('book')} 튜토리얼 다시 보기</button></div>
      <div class="sect">저장</div>
      ${sw('autosave', '자동 저장', '15초마다, 그리고 창을 닫을 때 저장해요', s.autosave)}
      ${sw('story', '이야기 컷신', '문명이 진화할 때 짧은 그림 이야기를 보여 줘요', s.story)}
      <div class="btnrow"><button class="btn small primary" data-a="savenow">지금 저장</button><button class="btn small" data-a="export">내보내기</button><button class="btn small" data-a="import">불러오기</button></div>
      <textarea id="saveText" placeholder="내보내기를 누르면 저장 코드가 여기에 나타나요. 다른 기기에서 붙여넣고 불러오기를 누르세요."></textarea>
      <div class="btnrow"><button class="btn small danger" data-a="reset">새 게임 (모든 진행 삭제)</button></div>
      <div class="sect">조작법</div>
      <div class="ds" style="line-height:1.8">
      · 클릭/탭: 채집 · 건물 선택 · 슬라임 쓰다듬기<br>· 드래그: 화면 이동 (건설 중에는 위치 지정)<br>· 휠 / 핀치 / Q·E: 확대·축소<br>· WASD·방향키: 화면 이동<br>· 우클릭 / ESC: 취소<br>· 단축키: B 건설 · Z 슬라임 · F 시설 · R 연구 · C 문명 · X 탐사 · H 업적 · G 은하 지도 · P 사진 모드</div>
      <div class="sect">정보</div><div class="ds">Build World v0.1 — From One Slime to a Galaxy.<br>모든 그래픽과 사운드는 코드로 즉석 생성됩니다.</div>`;
  }

  private renderAccount(): string {
    const cloud = this.ui.app.cloud;
    const acc = cloud?.account;
    let body: string;
    if (!acc || !acc.configured) {
      body = `<div class="ds">온라인 계정 기능이 아직 설정되지 않았어요. 진행은 이 브라우저에 저장돼요.</div>`;
    } else if (!acc.ready) {
      body = `<div class="ds">로그인 상태를 확인하는 중…</div>`;
    } else if (acc.user) {
      const u = acc.user;
      const last = acc.lastCloudSave ? `마지막 클라우드 저장: ${new Date(acc.lastCloudSave).toLocaleTimeString('ko-KR')}` : '아직 클라우드에 저장하지 않았어요';
      body = `<div class="card"><div class="tt">${ic('heart')}${esc(u.name)}</div>
        <div class="ds">${esc(u.email)}${u.provider === 'google' ? ' · Google 계정' : ''}</div>
        <div class="ds">진행이 30초마다, 그리고 창을 닫을 때 클라우드에 자동 저장돼요. ${last}</div>${acc.lastError ? `<div class="ds" style="color:var(--red)">저장 실패: ${esc(acc.lastError)} — 곧 다시 시도해요</div>` : ''}</div>
        <div class="btnrow"><button class="btn small primary" data-a="csave" ${acc.busy ? 'disabled' : ''}>클라우드에 저장</button><button class="btn small" data-a="cload" ${acc.busy ? 'disabled' : ''}>클라우드에서 불러오기</button><button class="btn small ghost" data-a="logout">로그아웃</button></div>`;
    } else {
      body = `<div class="ds">로그인하면 진행이 클라우드에 저장되어 다른 기기에서도 이어서 할 수 있어요.</div>
        <div class="btnrow"><button class="btn small gold" data-a="glogin" ${acc.busy ? 'disabled' : ''}>Google로 로그인</button></div>
        <div class="loginform">
          <input id="accEmail" type="email" autocomplete="email" placeholder="이메일">
          <input id="accPw" type="password" autocomplete="current-password" placeholder="비밀번호 (6자 이상)">
        </div>
        <div class="btnrow"><button class="btn small primary" data-a="elogin" ${acc.busy ? 'disabled' : ''}>이메일 로그인</button><button class="btn small" data-a="esignup" ${acc.busy ? 'disabled' : ''}>회원가입</button><button class="btn small ghost" data-a="ereset">비밀번호 찾기</button></div>`;
    }
    return `<div class="sect">계정</div>${body}`;
  }

  /** 계정 동작 — 결과를 토스트로 알림 */
  private accountAct(a: string) {
    const cloud = this.ui.app.cloud;
    const acc = cloud.account;
    const core = this.core;
    const email = (this.el.querySelector('#accEmail') as HTMLInputElement | null)?.value.trim() ?? '';
    const pw = (this.el.querySelector('#accPw') as HTMLInputElement | null)?.value ?? '';
    const fail = (e: unknown) => {
      core.toast({ text: accountError(e), kind: 'warn' });
      this.render(false);
    };
    const done = () => this.render(false);
    if ((a === 'elogin' || a === 'esignup') && (!email || !pw)) {
      core.toast({ text: '이메일과 비밀번호를 입력하세요', kind: 'warn' });
      return;
    }
    switch (a) {
      case 'glogin':
        acc.loginGoogle().then(done, fail);
        break;
      case 'elogin':
        acc.loginEmail(email, pw).then(done, fail);
        break;
      case 'esignup':
        acc.signUpEmail(email, pw).then(() => {
          core.toast({ text: '가입을 환영해요!', kind: 'good' });
          done();
        }, fail);
        break;
      case 'ereset':
        if (!email) {
          core.toast({ text: '비밀번호를 재설정할 이메일을 입력하세요', kind: 'warn' });
          return;
        }
        acc.resetPassword(email).then(() => core.toast({ text: '비밀번호 재설정 메일을 보냈어요', kind: 'good' }), fail);
        break;
      case 'logout':
        this.ui.confirm('로그아웃', '로그아웃해도 이 기기의 진행은 그대로 남아요. 로그아웃할까요?', '로그아웃', () => {
          void cloud.upload(true).finally(() => acc.logout().then(() => {
            core.toast({ text: '로그아웃했어요', kind: 'info' });
            done();
          }, fail));
        });
        return;
      case 'csave':
        void cloud.upload().then(done);
        break;
      case 'cload':
        void cloud.download();
        return;
    }
    this.render(false);
  }

  onInput(a: string, t: HTMLInputElement) {
    if (a === 'onslime' || a === 'onwant' || a === 'pvpcap') {
      this.ui.online.onInput(a, t);
      return;
    }
    if (a === 'lang') {
      const l = t.value === 'en' ? 'en' : 'ko';
      if (l === this.core.state.settings.lang) return;
      this.core.state.settings.lang = l;
      this.core.save();
      location.reload();
      return;
    }
    if (a !== 'set') return;
    const s = this.core.state.settings;
    const k = t.dataset.v!;
    if (k === 'notify') {
      if (!t.checked) s.notify = false;
      else
        void this.ui.notifier.enable().then((ok) => {
          s.notify = ok;
          t.checked = ok;
          this.render(false);
        });
      return;
    }
    if (k === 'sfx' || k === 'music') s[k] = parseFloat(t.value);
    else if (k === 'particlesHigh') s.particles = t.checked ? 'high' : 'low';
    else if (k === 'floaters' || k === 'reduceMotion' || k === 'autosave' || k === 'story') s[k] = t.checked;
    this.core.events.emit('settings');
  }

  // ───────────────────────── 동작 ─────────────────────────
  act(a: string, v: string, el: HTMLElement) {
    const core = this.core;
    const app = this.ui.app;
    const sfx = app.sfx;
    switch (a) {
      case 'close':
        this.close();
        return;
      case 'tab': {
        const [panel, id] = v.split(':');
        if (this.current !== panel) this.open(panel as PanelId);
        this.tab[panel] = id;
        if (panel === 'online') this.ui.online.onShow(id as OnTab);
        sfx.play('click');
        this.render(true);
        return;
      }
      case 'facgo': {
        // 시설 현황에서 건물을 누르면 그 행성·건물로 이동해 선택
        const [pid, bidS] = v.split(':');
        const bid = Number(bidS);
        const p = core.planets.get(pid);
        const b = p?.buildings.find((o) => o.id === bid);
        if (!p || !b) return;
        if (core.state.activePlanet !== pid) core.switchPlanet(pid);
        if (app.view !== 'planet') app.setView('planet');
        app.cancelMode();
        const size = BUILDINGS[b.type].size;
        app.select(bid);
        app.focus(b.x + (size - 1) / 2, b.y + (size - 1) / 2);
        sfx.play('click');
        // 좁은 화면에서는 정보 카드가 보이도록 패널을 닫음
        if (window.innerWidth < 900) this.close();
        else this.render(false);
        return;
      }
      case 'photo':
        this.close();
        this.ui.photo.enter();
        return;
      case 'tutreset':
        this.ui.tutorial.restart();
        this.close();
        return;
      case 'facscope':
        this.facAll = v === 'all';
        sfx.play('click');
        this.render(true);
        return;
      case 'build': {
        app.setBuild(v as BuildingId);
        this.focusB = null;
        this.close();
        sfx.play('click');
        return;
      }
      case 'terra': {
        app.setTerra(app.terraTool === v && el.closest('#panel') ? null : v);
        if (el.closest('#panel')) this.close();
        sfx.play('click');
        return;
      }
      case 'gobuild':
        this.tab.build = 'all';
        this.open('build');
        this.focusBuilding(v as BuildingId);
        return;
      case 'selslime':
        this.selSlime = this.selSlime === Number(v) ? null : Number(v);
        sfx.play('click');
        this.render(false);
        if (this.selSlime !== null) setTimeout(() => this.body?.scrollTo({ top: 0, behavior: 'smooth' }), 10);
        return;
      // ── 자동화
      case 'rd': {
        const [field, val] = v.split(':');
        const d = this.ruleDraft as unknown as Record<string, unknown>;
        d[field] = field === 'pct' ? +val : val;
        break;
      }
      case 'radd': {
        const d = this.ruleDraft;
        this.core.automation.addRule({ res: d.res, op: d.op, pct: d.pct, action: d.action, target: v as BuildingId });
        break;
      }
      case 'rguard': {
        const [t, r, lo, hi] = v.split(':');
        this.core.automation.addGuard(t as BuildingId, r as ResourceId, +lo, +hi);
        break;
      }
      case 'rsave': {
        const [t, r] = v.split(':');
        const au = this.core.automation;
        if (this.core.state.rules.length + 2 > au.maxRules()) this.core.toast({ text: `규칙 자리가 2개 필요해요 (최대 ${au.maxRules()}개)`, kind: 'warn' });
        else {
          au.addRule({ res: r as ResourceId, op: 'above', pct: 95, action: 'pause', target: t as BuildingId });
          au.addRule({ res: r as ResourceId, op: 'below', pct: 70, action: 'resume', target: t as BuildingId });
        }
        break;
      }
      case 'rtoggle':
        this.core.automation.toggleRule(+v);
        break;
      case 'rdel':
        this.core.automation.removeRule(+v);
        break;
      case 'unpause': {
        const f = this.core.buildings.find(+v);
        if (f && this.core.automation.isPaused(f.b)) this.core.automation.togglePause(+v);
        break;
      }
      // ── 시장
      case 'mksell':
        this.mkSel.sell = v as ResourceId;
        if (this.mkSel.buy === v) this.mkSel.buy = (v === 'minerals' ? 'energy' : 'minerals') as ResourceId;
        break;
      case 'mkbuy':
        this.mkSel.buy = v as ResourceId;
        break;
      case 'mkpct':
        this.mkSel.pct = +v;
        break;
      case 'mktrade': {
        const s = this.mkSel;
        const q = this.core.market.trade(s.sell, s.buy, (this.core.state.resources[s.sell] * s.pct) / 100);
        if (q) this.core.toast({ text: `${RESOURCES[s.sell].name} ${fmt(q.amount)} → ${RESOURCES[s.buy].name} ${fmt(q.got)}`, kind: 'good', icon: s.buy });
        break;
      }
      case 'snack':
        this.core.life.snack(+v);
        break;
      case 'snackall':
        this.core.life.snackAll(this.core.planets.active);
        break;
      case 'mclaim': {
        const [k, i] = v.split(':');
        this.core.missions.claim(k === 'w', +i);
        break;
      }
      case 'expevent':
        this.ui.showExpEvent();
        break;
      case 'feed':
        if (core.slimes.feed(Number(v))) sfx.play('coin');
        break;
      case 'evolve':
        core.slimes.evolve(Number(v));
        break;
      case 'unassign':
        core.slimes.assign(Number(v), null);
        break;
      case 'assign': {
        const [sid, bid] = v.split(':').map(Number);
        core.slimes.assign(sid, bid);
        break;
      }
      case 'autoassign': {
        const n = core.slimes.autoAssign(core.planets.active);
        core.toast({ text: n ? `${n}마리를 알맞은 건물에 배치했어요` : '배치할 슬라임이나 빈자리가 없어요', kind: n ? 'good' : 'info' });
        break;
      }
      case 'optimize':
        this.ui.optimizeSlimes();
        break;
      case 'transfer':
        this.render(false);
        return;
      case 'transferTo': {
        const [sid, pid] = v.split(':');
        if (core.slimes.transfer(Number(sid), pid)) this.selSlime = null;
        break;
      }
      case 'release': {
        const s = core.slimes.get(Number(v));
        if (!s) return;
        if (core.state.slimes.length <= 1) {
          core.toast({ text: '마지막 슬라임은 놓아줄 수 없어요', kind: 'warn' });
          return;
        }
        this.ui.confirm('슬라임 놓아주기', `${esc(s.name)}을(를) 자연으로 돌려보낼까요?<br>되돌릴 수 없어요.`, '놓아주기', () => {
          core.slimes.release(s.id);
          this.selSlime = null;
          this.render(false);
        }, true);
        return;
      }
      case 'hatch': {
        const s = core.slimes.hatch(core.planets.active);
        if (s) {
          this.tab.slimes = 'list';
          this.selSlime = s.id;
          this.render(true);
        }
        return;
      }
      case 'fusepick': {
        const id = Number(v);
        if (this.fuseA === id) this.fuseA = null;
        else if (this.fuseB === id) this.fuseB = null;
        else if (this.fuseA === null) this.fuseA = id;
        else this.fuseB = id;
        sfx.play('click');
        break;
      }
      case 'fuseclear':
        if (v === 'a') this.fuseA = null;
        else this.fuseB = null;
        break;
      case 'fuse': {
        if (this.fuseA === null || this.fuseB === null) return;
        const s = core.slimes.fuse(this.fuseA, this.fuseB);
        if (s) {
          this.fuseA = this.fuseB = null;
          this.tab.slimes = 'list';
          this.selSlime = s.id;
          this.render(true);
        }
        return;
      }
      case 'dex':
        this.selDex = this.selDex === v ? null : (v as SlimeId);
        sfx.play('click');
        break;
      case 'research':
        core.research.research(v);
        break;
      case 'advance':
        if (core.advanceStage()) this.close();
        return;
      case 'goplanet':
        core.switchPlanet(v);
        app.setView('planet');
        break;
      case 'ship':
        if (core.exploration.buildShip(v as ShipId)) {
          sfx.play('upgrade');
          core.toast({ text: `${SHIPS[v as ShipId].name} 건조 완료!`, kind: 'good', icon: 'ship' });
        }
        break;
      case 'scrap':
        core.exploration.scrapShip(Number(v));
        break;
      case 'shipsel':
        this.shipSel = this.shipSel === Number(v) ? null : Number(v);
        break;
      case 'opengalaxy':
        this.close();
        app.setView('galaxy');
        return;
      case 'unroute':
        core.galaxy.removeRoute(v);
        break;
      case 'mega':
        core.galaxy.startMega(v as MegaId);
        break;
      case 'glogin':
      case 'elogin':
      case 'esignup':
      case 'ereset':
      case 'logout':
      case 'csave':
      case 'cload':
        this.accountAct(a);
        return;
      case 'savenow':
        if (core.save()) core.toast({ text: '저장했어요', kind: 'good' });
        return;
      case 'export': {
        const ta = this.el.querySelector('#saveText') as HTMLTextAreaElement;
        core.save();
        ta.value = SaveManager.exportString(core.state);
        ta.select();
        navigator.clipboard?.writeText(ta.value).then(
          () => core.toast({ text: '저장 코드를 클립보드에 복사했어요', kind: 'good' }),
          () => core.toast({ text: '저장 코드를 복사해 두세요', kind: 'info' }),
        );
        return;
      }
      case 'import': {
        const ta = this.el.querySelector('#saveText') as HTMLTextAreaElement;
        const st = SaveManager.importString(ta.value.trim());
        if (!st) {
          core.toast({ text: '올바른 저장 코드가 아니에요', kind: 'warn' });
          return;
        }
        this.ui.confirm('저장 불러오기', '현재 진행을 덮어쓰고 이 저장을 불러올까요?', '불러오기', () => {
          SaveManager.save(st);
          location.reload();
        });
        return;
      }
      case 'pchal':
        this.pchal = (v || null) as ChallengeId | null;
        break;
      case 'perk':
        core.prestige.buyPerk(v as PerkId);
        break;
      case 'story':
        this.close();
        this.ui.playStory(v);
        return;
      case 'prestige': {
        if (!core.prestige.canPrestige()) return;
        const gain = core.prestige.seeds().total;
        const ch = this.pchal;
        this.ui.confirm(
          '새로운 시작',
          `문명을 별빛으로 돌려보내고 새 은하에서 처음부터 시작할까요?<br>별의 씨앗 <b style="color:var(--gold)">+${gain}</b>${ch ? `<br>도전: <b>${esc(CHALLENGES[ch].name)}</b> — ${esc(CHALLENGES[ch].rule)}` : ''}<br><span class="hint">행성·건물·자원·슬라임·연구는 사라지고, 별의 씨앗·영구 보너스·도감·업적은 남아요.</span>`,
          '새로 시작하기',
          () => {
            const next = core.prestige.makeNextState(ch);
            SaveManager.save(next);
            (window as unknown as { __noSave?: boolean }).__noSave = true;
            location.reload();
          },
          true,
        );
        return;
      }
      case 'reset':
        this.ui.confirm('새 게임', '모든 진행이 삭제됩니다. 정말 처음부터 시작할까요?', '삭제하고 새로 시작', () => {
          SaveManager.clear();
          (window as unknown as { __noSave?: boolean }).__noSave = true;
          location.reload();
        }, true);
        return;
      default:
        void el;
        if (this.ui.online.act(a, v)) return;
        if (fleetAct(core, app, a, v)) {
          if (a === 'galview' || a === 'galnode') this.close();
          else this.render(false);
          return;
        }
        if (diploAct(core, app, a, v)) {
          if (a === 'cnode') this.close();
          else this.render(false);
        }
        return;
    }
    this.render(false);
  }
}
