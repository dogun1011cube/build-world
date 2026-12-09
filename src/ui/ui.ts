import { shortageCount } from './facilities';
import { Minimap } from './minimap';
import type { App } from '../app';
import type { GameCore } from '../core/game';
import type { ToastMsg } from '../core/events';
import { RESOURCES, RESOURCE_ORDER, fmt, fmtRate, fmtTime, type ResMap, type ResourceId } from '../data/resources';
import { STAGES, MEGASTRUCTURES, BIOMES, ARTIFACTS } from '../data/planets';
import { SLIMES, RARITY_NAMES, RARITY_COLORS, AFFINITY_NAMES, type SlimeId } from '../data/slimes';
import { BUILDINGS, type BuildingId } from '../data/buildings';
import { StoryPlayer } from './story';
import { stageStory } from '../data/story';
import { raidChip } from './diplo';
import { challengeChip } from './prestige';
import { OnlineHub } from './online';
import { Tutorial } from './tutorial';
import { PhotoMode } from './photo';
import { Notifier } from './notify';
import { currentObjective } from '../core/objectives';
import { iconURL, ICON_NAMES } from '../art/icons';
import { esc, ic, slimeURL, costHTML } from './util';
import { Panels, type PanelId } from './panels';
import { InfoCard } from './info';
import type { ExpeditionReport } from '../core/managers/exploration';
import type { AchievementDef } from '../data/achievements';
import { TECHS, type MegaId } from '../data/research';
import { EXP_EVENTS, DAY_EFFECT, NIGHT_EFFECT } from '../data/life';
import type { EventResult } from '../core/managers/life';
import { terraBar } from './decor';

const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector(sel) as T;

interface ModalSpec {
  html: string;
  cls?: string;
  /** 같은 key의 대기 중인 모달은 새 것으로 대체 */
  key?: string;
  onAction?: (a: string, v: string) => boolean | void;
}

export class UI {
  core: GameCore;
  root!: HTMLElement;
  panels!: Panels;
  info!: InfoCard;
  private resEls = new Map<ResourceId, { el: HTMLElement; v: HTMLElement; r: HTMLElement; bar: HTMLElement }>();
  private modalQ: ModalSpec[] = [];
  minimap!: Minimap;
  private modalCur: ModalSpec | null = null;
  private lastObjective = '';
  private pointerDown = false;
  private tipTarget: HTMLElement | null = null;
  private lastRes: Record<string, number> = {};

  constructor(public app: App) {
    this.core = app.core;
  }

  story!: StoryPlayer;
  online!: OnlineHub;
  tutorial!: Tutorial;
  photo!: PhotoMode;
  notifier!: Notifier;

  /** 컷신 재생 — 본 이야기로 기록 */
  playStory(id: string, then?: () => void) {
    const seen = this.core.state.meta.stories;
    if (!seen.includes(id)) seen.push(id);
    this.story.play(id, then);
  }

  /** 시작할 때 — 새 게임이면 프롤로그 뒤 안내, 환생 직후면 새 시작 이야기 */
  startup(isNew: boolean) {
    const id = this.core.state.story;
    this.core.state.story = null;
    const after = () => {
      if (isNew) this.welcomeModal();
    };
    if (id && this.core.state.settings.story) this.playStory(id, after);
    else after();
  }

  mount() {
    const ui = document.createElement('div');
    ui.id = 'ui';
    ui.innerHTML = `
      <header id="topbar"></header>
      <div id="hudLeft">
        <div class="stagechip frame" data-a="panel" data-v="civ"></div>
        <div class="wxchip frame" data-tip="weather"></div>
        <div class="objective frame" data-a="objective"></div>
        <div class="raidchip frame" data-a="raid" style="display:none"></div>
        <div class="chalchip frame" data-a="chal" style="display:none"></div>
      </div>
      <div id="hudRight">
        <div class="viewtoggle frame">
          <button data-a="view" data-v="planet">${ic('planet')}<span>행성</span></button>
          <button data-a="view" data-v="galaxy">${ic('galaxy')}<span>은하</span></button>
        </div>
        <div class="planetsel frame" style="display:none"></div>
        <div class="zoombtns">
          <button class="btn small icon" data-a="zoom" data-v="out" title="축소 (Q)">－</button>
          <button class="btn small icon" data-a="zoom" data-v="in" title="확대 (E)">＋</button>
        </div>
      </div>
      <nav id="dock" class="frame"></nav>
      <section id="panel" class="frame"></section>
      <section id="info" class="frame"></section>
      <div id="buildbar" class="frame"></div>
      <div id="visitbar" class="frame"></div>
      <div id="toasts"></div>
      <div id="modal"></div>
      <div id="tip" class="frame"></div>
      <div id="debug" class="frame"></div>`;
    document.body.appendChild(ui);
    this.root = ui;
    this.story = new StoryPlayer(ui, (n) => this.app.sfx.play(n as never));
    this.buildTopbar();
    this.buildDock();
    this.online = new OnlineHub(this);
    this.panels = new Panels(this, $('#panel'));
    this.info = new InfoCard(this, $('#info'));
    this.minimap = new Minimap(this.app);
    this.minimap.mount($('#hudRight'));
    this.tutorial = new Tutorial(this, ui);
    this.photo = new PhotoMode(this, ui);
    this.notifier = new Notifier(this);

    ui.addEventListener('click', (e) => this.onClick(e));
    ui.addEventListener('input', (e) => this.onInput(e));
    ui.addEventListener('change', (e) => this.onInput(e));
    ui.addEventListener('pointerdown', () => {
      this.pointerDown = true;
      this.app.sfx.unlock();
    });
    window.addEventListener('pointerup', () => (this.pointerDown = false));
    window.addEventListener('pointercancel', () => (this.pointerDown = false));
    ui.addEventListener('pointerover', (e) => this.onTip(e));
    ui.addEventListener('pointerout', (e) => {
      if (this.tipTarget && !(e.relatedTarget instanceof Node && this.tipTarget.contains(e.relatedTarget))) this.hideTip();
    });
    // 패널 위에서의 휠/드래그가 게임으로 새지 않게
    for (const id of ['#panel', '#info', '#modal', '#topbar', '#dock', '#hudLeft', '#hudRight', '#buildbar', '#visitbar']) {
      const el = $(id);
      el.addEventListener('wheel', (e) => e.stopPropagation(), { passive: true });
    }
    window.addEventListener('keydown', (e) => this.onKey(e));
    // 친구 행성 구경 — 내 화면의 메뉴를 숨기고 구경 막대를 보여 줌
    this.app.on('visit', () => {
      document.body.classList.toggle('visiting', !!this.app.visit);
      this.panels.close();
      this.updateVisitBar();
      this.refresh();
    });
    setInterval(() => {
      const uid = this.app.cloud?.account.user?.uid ?? '';
      if (uid !== this.onlineUid) {
        this.onlineUid = uid;
        this.online.reset();
        if (!uid && this.app.visit) this.app.endVisit();
      }
      this.online.tick();
    }, 5000);

    const ev = this.core.events;
    ev.on('toast', (t: ToastMsg) => this.toast(t));
    ev.on('stage', (lv: number) => {
      const id = stageStory(lv);
      if (id && this.core.state.settings.story) this.playStory(id, () => this.stageModal(lv));
      else this.stageModal(lv);
    });
    ev.on('discovery', (sp: SlimeId) => this.discoveryModal(sp));
    ev.on('expeditionDone', (r: ExpeditionReport) => this.reportModal(r));
    ev.on('achievement', (a: AchievementDef) => this.achievementToast(a));
    ev.on('expEvent', () => this.showExpEvent());
    ev.on('expEventDone', (r: EventResult) => this.eventResultModal(r));
    ev.on('missions', () => this.refresh());
    ev.on('mega', (m: { id: MegaId; done?: boolean }) => m.done && this.megaModal(m.id));
    ev.on('research', () => this.refresh());
    ev.on('planet', () => this.refresh());
    ev.on('galaxy', () => this.refresh());
    ev.on('buildings', () => this.refresh());
    ev.on('slimes', () => this.refresh());
    ev.on('ships', () => this.refresh());
    ev.on('cosmos', () => this.refresh());
    ev.on('raid', (r: { phase: string; won?: boolean; power?: number; def?: number; gains?: ResMap; stolen?: ResMap; planet?: string }) => {
      if (r.phase !== 'resolve') return;
      // 지금 보고 있는 행성이면 전투 연출을 먼저 보여 줌
      const watching = this.app.view === 'planet' && r.planet === this.core.planets.active.id && !this.core.state.settings.reduceMotion;
      setTimeout(() => this.raidModal(r), watching ? 4200 : 200);
    });
    ev.on('settings', () => this.applySettings());
    this.app.on('view', () => this.refresh());
    this.app.on('galaxyIdx', () => this.refresh());
    this.app.on('mode', () => this.renderBuildbar());
    this.core.events.on('terrain', () => this.renderBuildbar());
    this.app.on('select', () => this.info.render());
    this.app.on('selectNode', () => this.info.render());
    this.applySettings();
    this.refresh();
    setInterval(() => this.tick(), 250);
    // 저장된 탐사 사건이 있으면 잠시 뒤 보여줌
    setTimeout(() => this.showExpEvent(), 1800);
  }

  get busy(): boolean {
    return this.pointerDown;
  }

  // ───────────────────────── 주기적 갱신 ─────────────────────────
  private tickN = 0;
  private tick() {
    this.tickN++;
    this.updateTopbar();
    if (this.tickN % 2 === 0) {
      this.updateHudLeft();
      this.updateDockBadges();
    }
    if (!this.busy) {
      this.panels.tick();
      this.info.tick();
      if (this.app.building) this.renderBuildbar();
    }
  }

  private onlineUid = '';

  updateVisitBar() {
    const el = $('#visitbar');
    const h = this.online.visitBar();
    el.style.display = h ? '' : 'none';
    if (h && el.innerHTML !== h) el.innerHTML = h;
  }

  refresh() {
    this.updateVisitBar();
    this.updateTopbar();
    this.updateHudLeft();
    this.updateHudRight();
    this.updateDock();
    this.panels.dirty = true;
    this.info.dirty = true;
  }

  private applySettings() {
    const s = this.core.state.settings;
    document.body.classList.toggle('reduce', s.reduceMotion);
    this.app.sfx.setVolumes(s.sfx, s.music);
  }

  // ───────────────────────── 자원 바 ─────────────────────────
  private buildTopbar() {
    const bar = $('#topbar');
    bar.innerHTML = '';
    for (const r of RESOURCE_ORDER) {
      const el = document.createElement('div');
      el.className = 'res frame';
      el.dataset.tip = 'res:' + r;
      el.style.setProperty('--c', RESOURCES[r].color);
      el.innerHTML = `<img src="${iconURL(r)}" alt=""><div class="col"><span class="v">0</span><span class="r">+0/s</span></div><div class="bar"><i></i></div>`;
      bar.appendChild(el);
      this.resEls.set(r, { el, v: $('.v', el), r: $('.r', el), bar: $('.bar i', el) });
    }
  }

  private resVisible(r: ResourceId): boolean {
    const tier = RESOURCES[r].tier;
    const st = this.core.state;
    if (tier === 0) return r !== 'research' || st.stage >= 2 || st.resources.research > 0;
    if (r === 'exotic') return st.stage >= 5 || st.resources.exotic > 0;
    if (r === 'circuits') return st.stage >= 4 || st.resources.circuits > 0;
    return st.stage >= 3 || st.resources[r] > 0;
  }

  private updateTopbar() {
    const caps = this.core.res.caps();
    for (const r of RESOURCE_ORDER) {
      const e = this.resEls.get(r)!;
      const vis = this.resVisible(r);
      e.el.style.display = vis ? '' : 'none';
      if (!vis) continue;
      const v = this.core.res.get(r);
      const rate = this.core.res.rates[r];
      e.v.textContent = fmt(v);
      e.r.textContent = fmtRate(rate);
      e.r.className = 'r ' + (rate > 0.005 ? 'pos' : rate < -0.005 ? 'neg' : '');
      e.bar.style.width = `${Math.min(100, (v / caps[r]) * 100)}%`;
      e.el.classList.toggle('full', v >= caps[r] - 0.01);
      const prev = this.lastRes[r] ?? v;
      if (v - prev > Math.max(5, caps[r] * 0.08)) {
        e.el.classList.remove('flash');
        void e.el.offsetWidth;
        e.el.classList.add('flash');
      }
      this.lastRes[r] = v;
    }
  }

  // ───────────────────────── 좌측 HUD ─────────────────────────
  private updateHudLeft() {
    const st = this.core.state;
    const chip = $('.stagechip', this.root);
    const stage = STAGES[st.stage - 1];
    const next = this.core.nextStage();
    const reqs = this.core.stageRequirements();
    let prog = 1;
    if (next) {
      const parts = reqs.map((r) => Math.min(1, r.cur / r.need));
      const costParts = Object.entries(next.cost).map(([k, v]) => Math.min(1, this.core.res.get(k as ResourceId) / (v as number)));
      const all = [...parts, ...costParts];
      prog = all.length ? all.reduce((a, b) => a + b, 0) / all.length : 1;
    }
    const p = this.core.planets.active;
    const ready = this.core.canAdvance();
    chip.classList.toggle('ready', ready);
    chip.innerHTML = `<div class="lv">${st.stage}</div><div><div class="nm">${esc(stage.name)}</div><div class="sub">${esc(p.name)} · ${BIOMES[p.biome].name}${ready ? ' · <span style="color:var(--gold)">진화 가능!</span>' : next ? ` · 다음: ${esc(next.name)}` : ' · 최고 단계'}</div><div class="prog"><i style="width:${(prog * 100).toFixed(0)}%"></i></div></div>`;
    chip.dataset.tip = 'stage';
    const life = this.core.life;
    const wx = life.weather(p);
    const night = life.isNight();
    const wxHTML = `${ic(night ? 'moon' : 'sun')}<span class="clk">${life.clock()}</span><span class="meta">${life.timeName()}</span>${wx.id !== 'clear' ? `<span class="sep"></span>${ic(wx.icon)}<span>${wx.name}</span>` : ''}`;
    const wel = $('.wxchip', this.root);
    if (wel.innerHTML !== wxHTML) wel.innerHTML = wxHTML;
    const rel = $('.raidchip', this.root);
    const rh = raidChip(this.core);
    rel.style.display = rh ? '' : 'none';
    if (rh && rel.innerHTML !== rh) rel.innerHTML = rh;
    const cel = $('.chalchip', this.root);
    const ch = challengeChip(this.core);
    cel.style.display = ch ? '' : 'none';
    if (ch && cel.innerHTML !== ch) cel.innerHTML = ch;
    const obj = currentObjective(this.core);
    const oel = $('.objective', this.root);
    if (!obj) {
      oel.style.display = 'none';
    } else {
      oel.style.display = '';
      if (obj.id !== this.lastObjective) {
        if (this.lastObjective) {
          oel.classList.remove('done');
          void oel.offsetWidth;
          oel.classList.add('done');
          this.app.sfx.play('coin');
        }
        this.lastObjective = obj.id;
      }
      oel.innerHTML = `<span class="tag">목표</span><span>${esc(obj.text)}</span>`;
      oel.dataset.v = obj.menu ?? '';
      oel.dataset.focus = obj.focus ?? '';
    }
  }

  private updateHudRight() {
    const st = this.core.state;
    const vt = $('.viewtoggle', this.root);
    const galaxyOk = st.stage >= 5 || st.planets.length > 1;
    vt.style.display = galaxyOk ? '' : 'none';
    vt.querySelectorAll('button').forEach((b) => b.classList.toggle('on', (b as HTMLElement).dataset.v === this.app.view));
    const ps = $('.planetsel', this.root);
    if (st.planets.length > 1 && this.app.view === 'planet') {
      ps.style.display = '';
      ps.innerHTML = st.planets
        .map((p) => `<button data-a="planet" data-v="${p.id}" class="${p.id === st.activePlanet ? 'on' : ''}"><span class="dot" style="background:${BIOMES[p.biome].sphere[1]}"></span>${esc(p.name)}</button>`)
        .join('');
    } else if (st.warp.galaxies.length && this.app.view === 'galaxy') {
      // 은하 지도 — 워프 게이트로 연 은하 사이를 오감
      ps.style.display = '';
      ps.innerHTML = [0, ...st.warp.galaxies.map((w) => w.g)]
        .map((g) => `<button data-a="galsw" data-v="${g}" class="${g === this.app.galaxyIdx ? 'on' : ''}"><span class="dot" style="background:${this.core.warp.theme(g).color}"></span>${esc(this.core.warp.name(g))}</button>`)
        .join('');
    } else ps.style.display = 'none';
    $('.zoombtns', this.root).style.display = '';
  }

  // ───────────────────────── 독 ─────────────────────────
  private dockItems(): { id: PanelId; icon: string; label: string; unlocked: boolean; why?: string }[] {
    const st = this.core.state;
    return [
      { id: 'build', icon: 'build', label: '건설', unlocked: true },
      { id: 'slimes', icon: 'slime', label: '슬라임', unlocked: true },
      { id: 'facilities', icon: 'factory', label: '시설', unlocked: true },
      { id: 'research', icon: 'research', label: '연구', unlocked: st.stage >= 2, why: '정착지(2단계)에서 열려요' },
      { id: 'civ', icon: 'civ', label: '문명', unlocked: true },
      { id: 'explore', icon: 'explore', label: '탐사', unlocked: st.stage >= 5, why: '우주 문명(5단계)에서 열려요' },
      { id: 'achievements', icon: 'trophy', label: '미션', unlocked: true },
      { id: 'online', icon: 'friends', label: '친구', unlocked: true },
      { id: 'settings', icon: 'gear', label: '설정', unlocked: true },
    ];
  }

  private buildDock() {
    this.updateDock();
  }

  updateDock() {
    const dock = $('#dock');
    const items = this.dockItems();
    dock.innerHTML = items
      .map(
        (it) =>
          `<button data-a="panel" data-v="${it.id}" class="${it.unlocked ? '' : 'locked'} ${this.panels?.current === it.id ? 'on' : ''}" ${it.unlocked ? '' : `data-tip="lock:${esc(it.why ?? '')}"`}><img src="${iconURL(it.icon)}" alt=""><span>${it.label}</span><i class="badge" data-badge="${it.id}" style="display:none"></i></button>`,
      )
      .join('');
    this.updateDockBadges();
  }

  private updateDockBadges() {
    const set = (id: string, n: number | string, gold = false) => {
      const el = this.root.querySelector(`[data-badge="${id}"]`) as HTMLElement | null;
      if (!el) return;
      const show = n !== 0 && n !== '';
      el.style.display = show ? '' : 'none';
      el.textContent = String(n);
      el.classList.toggle('gold', gold);
    };
    const st = this.core.state;
    set('research', st.stage >= 2 ? this.affordableTechs() : 0);
    const p = this.core.planets.active;
    const idle = this.core.slimes.on(p).filter((s) => s.building == null).length;
    const freeSlots = p.buildings.some((b) => b.progress >= 1 && b.slimes.length < this.core.buildings.slots(b));
    set('slimes', idle > 0 && freeSlots ? idle : 0);
    set('civ', this.core.canAdvance() ? '!' : 0, true);
    set('facilities', shortageCount(this.core));
    set('explore', st.stage >= 5 ? this.core.exploration.idleShips().length : 0);
    set('achievements', this.core.missions.claimable() + st.pendingEvents.length, true);
    set('online', this.online?.unread() ?? 0, true);
  }

  private affordableTechs(): number {
    let n = 0;
    for (const t of TECHS) if (this.core.research.status(t) === 'available' && this.core.res.canAfford(t.cost)) n++;
    return n;
  }

  // ───────────────────────── 건설 바 ─────────────────────────
  renderBuildbar() {
    const bb = $('#buildbar');
    const a = this.app;
    if (!a.building) {
      bb.classList.remove('open');
      return;
    }
    const p = this.core.planets.active;
    if (a.moveId !== null) {
      const b = p.buildings.find((o) => o.id === a.moveId);
      bb.innerHTML = `<div><div class="tt">${ic('build')} ${esc(b ? BUILDINGS[b.type].name : '')} 이동</div><div class="hint">옮길 위치를 누르세요. 우클릭·ESC로 취소</div></div><button class="btn small" data-a="cancelmode">취소</button>`;
    } else if (a.terraTool) {
      bb.innerHTML = terraBar(this.core, a);
    } else if (a.buildType) {
      const def = BUILDINGS[a.buildType];
      const cost = this.core.buildings.cost(def, p);
      bb.innerHTML = `<div><div class="tt">${ic('build')} ${esc(def.name)} 건설 중</div>${costHTML(this.core, cost)}<div class="hint">끌어서 위치를 고르고 놓으면 지어져요 · 노란 칸은 인접 보너스</div></div><button class="btn small" data-a="cancelmode">완료</button>`;
    }
    bb.classList.add('open');
  }

  // ───────────────────────── 토스트 ─────────────────────────
  toast(t: ToastMsg) {
    const box = $('#toasts');
    const el = document.createElement('div');
    el.className = `toast frame ${t.kind ?? 'info'}`;
    let icon = '';
    if (t.icon) {
      if (t.icon.startsWith('slime:')) icon = `<img src="${slimeURL(t.icon.slice(6) as SlimeId, 0, 1)}" alt="">`;
      else if (t.icon === 'stage') icon = ic('civ');
      else if (ICON_NAMES.includes(t.icon)) icon = ic(t.icon);
    } else if (t.kind === 'warn') icon = ic('bolt');
    el.innerHTML = `${icon}<span>${esc(t.text)}</span>`;
    box.appendChild(el);
    while (box.children.length > 4) box.firstElementChild?.remove();
    if (t.kind === 'warn') this.app.sfx.play('error');
    else if (t.kind === 'epic') this.app.sfx.play('achievement');
    else this.app.sfx.play('toast');
    const life = t.kind === 'epic' ? 4500 : 3000;
    setTimeout(() => {
      el.classList.add('out');
      setTimeout(() => el.remove(), 320);
    }, life);
  }

  private achievementToast(a: AchievementDef) {
    const reward = Object.entries(a.reward)
      .map(([k, v]) => `${RESOURCES[k as ResourceId].name} +${fmt(v as number)}`)
      .join(', ');
    this.toast({ text: `업적 달성: ${a.name}${reward ? ` (보상 ${reward})` : ''}`, kind: 'epic', icon: 'trophy' });
  }

  // ───────────────────────── 모달 ─────────────────────────
  modal(spec: ModalSpec) {
    if (spec.key) {
      this.modalQ = this.modalQ.filter((m) => m.key !== spec.key);
      if (this.modalCur?.key === spec.key) {
        // 열려 있는 같은 종류의 모달은 최신 내용으로 교체
        this.modalQ.unshift(spec);
        this.nextModal();
        return;
      }
    }
    this.modalQ.push(spec);
    if (!this.modalCur) this.nextModal();
  }

  private nextModal() {
    const m = $('#modal');
    const spec = this.modalQ.shift() ?? null;
    this.modalCur = spec;
    if (!spec) {
      m.classList.remove('open');
      m.innerHTML = '';
      return;
    }
    m.innerHTML = `<div class="mbox frame ${spec.cls ?? ''}">${spec.html}</div>`;
    m.classList.add('open');
    this.app.sfx.play('open');
  }

  closeModal() {
    this.nextModal();
  }

  confirm(title: string, text: string, ok: string, cb: () => void, danger = false) {
    this.modal({
      html: `<h1>${esc(title)}</h1><p>${text}</p><div class="btnrow"><button class="btn" data-a="mclose">취소</button><button class="btn ${danger ? 'danger' : 'primary'}" data-a="mok">${esc(ok)}</button></div>`,
      onAction: (a) => {
        if (a === 'mok') cb();
        return true;
      },
    });
  }

  private stageModal(lv: number) {
    const s = STAGES[lv - 1];
    this.modal({
      key: 'stage',
      cls: 'rays',
      html: `<h3>CIVILIZATION EVOLVED</h3><h1>${lv}단계 · ${esc(s.name)}</h1><p>${esc(s.desc)}</p>
        <div class="card" style="text-align:left"><div class="tt" style="color:var(--gold)">새로 열린 것</div><div class="ds">${esc(s.unlocks)}</div><div class="ds">섬이 넓어지고 저장 한도가 늘어났어요.</div></div>
        <div class="btnrow"><button class="btn gold" data-a="mclose">계속하기</button></div>`,
    });
  }

  private discoveryModal(sp: SlimeId) {
    const d = SLIMES[sp];
    this.modal({
      cls: 'rays',
      html: `<h3>NEW SPECIES</h3><img class="big" src="${slimeURL(sp, 0, 4)}" width="${34 * 4}" height="${36 * 4}" alt=""><h1 style="color:${RARITY_COLORS[d.rarity]}">${esc(d.name)}</h1>
        <div><span class="tag" style="color:${RARITY_COLORS[d.rarity]}">${RARITY_NAMES[d.rarity]}</span><span class="tag c">${AFFINITY_NAMES[d.affinity]}</span></div>
        <p>${esc(d.desc)}</p><p style="color:var(--ink)">성격: ${esc(d.personality)}</p><p class="hint">슬라임 도감에 등록되었어요.</p>
        <div class="btnrow"><button class="btn primary" data-a="mclose">반가워!</button></div>`,
    });
  }

  private reportModal(r: ExpeditionReport) {
    const gains = Object.entries(r.gains)
      .filter(([, v]) => (v as number) > 0)
      .map(([k, v]) => `<span>${ic(k)} +${fmt(v as number)}</span>`)
      .join('');
    const slime = r.slime ? `<img class="big" src="${slimeURL(r.slime, 0, 3)}" width="102" height="108" alt="">` : '';
    const title = r.kind === 'colonize' ? '식민지 건설!' : r.first ? '탐사 성공!' : '재조사 완료';
    this.modal({
      html: `<h3>EXPEDITION REPORT</h3><h1>${title}</h1>${slime}<div class="list">${r.text.map((t) => `<div class="card"><div class="ds" style="color:var(--ink)">${esc(t)}</div></div>`).join('')}</div>
        ${gains ? `<div class="costs" style="justify-content:center">${gains}</div>` : ''}
        <div class="btnrow">${r.colony ? `<button class="btn primary" data-a="mgoto" data-v="${r.colony}">식민지로 가기</button>` : ''}<button class="btn" data-a="mclose">확인</button></div>`,
      onAction: (a, v) => {
        if (a === 'mgoto') {
          this.core.switchPlanet(v);
          this.app.setView('planet');
        }
        return true;
      },
    });
  }

  /** 선택을 기다리는 탐사 사건 하나를 보여줌 */
  showExpEvent() {
    const pe = this.core.state.pendingEvents[0];
    if (!pe) return;
    const def = EXP_EVENTS.find((e) => e.id === pe.event);
    if (!def) return;
    const node = this.core.galaxy.node(pe.node);
    const life = this.core.life;
    const luck = life.eventLuck();
    const choices = def.choices
      .map((c, i) => {
        const cost = c.cost ? life.scaled(c.cost, pe.ring) : null;
        const ok = !cost || this.core.res.canAfford(cost);
        const chance = Math.min(1, c.chance + luck);
        return `<button class="btn ${i === 0 ? 'primary' : ''} evchoice" data-a="evchoice" data-v="${i}" ${ok ? '' : 'disabled'}><b>${esc(c.label)}</b><span class="meta">${esc(c.hint)}${c.lose ? ` · 성공 ${Math.round(chance * 100)}%` : ''}</span>${cost ? `<span class="costs">${Object.entries(cost).map(([k, v]) => `<span>${ic(k)}${fmt(v as number)}</span>`).join('')}</span>` : ''}</button>`;
      })
      .join('');
    this.modal({
      key: 'expevent',
      html: `<h3>EXPEDITION EVENT${this.core.state.pendingEvents.length > 1 ? ` · ${this.core.state.pendingEvents.length}개 남음` : ''}</h3><img class="big" src="${iconURL(def.icon, 6)}" width="72" height="72" alt=""><h1>${esc(def.title)}</h1>
        ${node ? `<p class="hint">${esc(node.name)} 탐사에서 돌아오는 길</p>` : ''}<p>${esc(def.text)}</p>
        <div class="evchoices">${choices}</div>
        <div class="btnrow"><button class="btn small" data-a="mclose">나중에</button></div>`,
      onAction: (a, v) => {
        if (a !== 'evchoice') return true;
        const r = this.core.life.resolveEvent(pe.id, +v);
        return r !== null;
      },
    });
  }

  private eventResultModal(r: EventResult) {
    const gains = Object.entries(r.gains)
      .filter(([, v]) => (v as number) > 0)
      .map(([k, v]) => `<span>${ic(k)} +${fmt(v as number)}</span>`)
      .join('');
    const art = r.artifact ? ARTIFACTS.find((a) => a.id === r.artifact) : null;
    this.modal({
      key: 'evresult',
      html: `<h3>${r.win ? 'SUCCESS' : 'RESULT'}</h3>${r.slime ? `<img class="big" src="${slimeURL(r.slime, 0, 3)}" width="102" height="108" alt="">` : ''}<h1>${esc(r.title)}</h1><p style="color:var(--ink)">${esc(r.text)}</p>
        ${art ? `<div class="card"><div class="tt" style="color:var(--gold)">유물: ${esc(art.name)}</div><div class="ds">${esc(art.desc)}</div></div>` : ''}
        ${gains ? `<div class="costs" style="justify-content:center">${gains}</div>` : ''}
        <div class="btnrow">${this.core.state.pendingEvents.length ? '<button class="btn primary" data-a="mnext">다음 사건</button>' : ''}<button class="btn" data-a="mclose">확인</button></div>`,
      onAction: (a) => {
        if (a === 'mnext') setTimeout(() => this.showExpEvent(), 0);
        return true;
      },
    });
  }

  private raidModal(r: { won?: boolean; power?: number; def?: number; gains?: ResMap; stolen?: ResMap; planet?: string }) {
    const p = r.planet ? this.core.planets.get(r.planet) : undefined;
    const chips = (m: ResMap | undefined, sign: string) =>
      Object.entries(m ?? {})
        .filter(([, v]) => (v as number) >= 1)
        .map(([k, v]) => `<span>${ic(k)} ${sign}${fmt(v as number)}</span>`)
        .join('');
    const list = r.won ? chips(r.gains, '+') : chips(r.stolen, '-');
    this.modal({
      cls: r.won ? 'rays' : '',
      html: `<h3>${r.won ? 'RAID REPELLED' : 'RAIDED'}</h3><h1>${r.won ? '해적을 물리쳤어요!' : '해적에게 약탈당했어요'}</h1>
      <p>${esc(p?.name ?? '')} · 방어력 <b style="color:${r.won ? 'var(--green)' : 'var(--red)'}">${r.def}</b> vs 해적 전력 <b>${r.power}</b></p>
      ${list ? `<div class="costs" style="justify-content:center;font-size:13px;gap:6px 14px">${list}</div>` : ''}
      <p class="meta">${r.won ? (list ? '노획한 자원을 창고에 넣었어요.' : '창고가 가득 차 노획물은 담지 못했어요.') : '방어 포탑을 늘리고 레벨을 올리거나, 전투함을 대기시켜 두세요. 동맹 문명도 원군을 보내 줘요.'}</p>
      <div class="btnrow"><button class="btn ${r.won ? 'gold' : 'primary'}" data-a="mclose">확인</button></div>`,
    });
  }

  private megaModal(id: MegaId) {
    const m = MEGASTRUCTURES[id];
    this.modal({
      cls: 'rays',
      html: `<h3>MEGASTRUCTURE COMPLETE</h3><h1>${esc(m.name)}</h1><p>${esc(m.desc)}</p><div class="card"><div class="tt" style="color:var(--gold)">${esc(m.effectText)}</div></div>
      ${id === 'nexusCore' ? '<p style="color:var(--cyan)">하나의 슬라임에서 시작된 문명이 마침내 은하를 하나로 이었습니다. 축하합니다!<br>게임은 계속 진행할 수 있어요.</p>' : ''}
      <div class="btnrow"><button class="btn gold" data-a="mclose">멋져요!</button></div>`,
    });
  }

  offlineModal(secs: number, gained: ResMap) {
    const list = Object.entries(gained)
      .filter(([, v]) => (v as number) > 0)
      .map(([k, v]) => `<span>${ic(k)} +${fmt(v as number)}</span>`)
      .join('');
    if (!list) return;
    this.modal({
      html: `<h3>WELCOME BACK</h3><h1>다녀오셨군요!</h1><p>${fmtTime(secs)} 동안 슬라임들이 열심히 일했어요.</p><div class="costs" style="justify-content:center;font-size:13px;gap:6px 14px">${list}</div><div class="btnrow"><button class="btn primary" data-a="mclose">좋아요</button></div>`,
    });
  }

  welcomeModal() {
    this.modal({
      cls: 'rays',
      html: `<h3>BUILD WORLD</h3><img class="big" src="${slimeURL('jelly', 0, 4)}" width="136" height="144" alt=""><h1>하나의 슬라임에서 은하까지</h1>
      <p>우주 한가운데 떠 있는 작은 섬에서 첫 슬라임이 눈을 떴어요.<br>자원을 모으고, 건물을 짓고, 슬라임 친구들과 함께<br>작은 섬을 은하 문명으로 키워 보세요.</p>
      <div class="card" style="text-align:left"><div class="ds" style="color:var(--ink)">
      · 나무·바위를 <b>눌러서</b> 자원 채집<br>· <b>건설</b> 메뉴에서 건물을 고르고 끌어다 놓기<br>· 화면을 <b>드래그</b>해서 이동, <b>휠/핀치</b>로 확대<br>· 건물을 눌러 업그레이드·슬라임 배치</div></div>
      <div class="btnrow"><button class="btn gold" data-a="mclose">시작하기</button></div>`,
    });
  }

  // ───────────────────────── 툴팁 ─────────────────────────
  private onTip(e: PointerEvent) {
    if (e.pointerType === 'touch') return;
    const t = (e.target as HTMLElement).closest('[data-tip]') as HTMLElement | null;
    if (!t) return;
    const html = this.tipHTML(t.dataset.tip!);
    if (!html) return;
    this.tipTarget = t;
    const tip = $('#tip');
    tip.innerHTML = html;
    tip.classList.add('open');
    const r = t.getBoundingClientRect();
    const tw = tip.offsetWidth;
    const th = tip.offsetHeight;
    let x = r.left + r.width / 2 - tw / 2;
    let y = r.bottom + 8;
    if (y + th > innerHeight - 8) y = r.top - th - 8;
    x = Math.max(8, Math.min(innerWidth - tw - 8, x));
    tip.style.left = `${x}px`;
    tip.style.top = `${y}px`;
  }

  hideTip() {
    this.tipTarget = null;
    $('#tip').classList.remove('open');
  }

  private tipHTML(key: string): string {
    if (key.startsWith('res:')) {
      const r = key.slice(4) as ResourceId;
      const d = RESOURCES[r];
      const { prod, cons } = this.core.res.theoreticalRates();
      return `<div style="color:${d.color}">${ic(r)} ${d.name}</div><div class="hint" style="margin:4px 0">${esc(d.desc)}</div>
        <div class="kv"><span>보유 / 한도</span><span>${fmt(this.core.res.get(r))} / ${fmt(this.core.res.cap(r))}</span></div>
        <div class="kv"><span>생산</span><span style="color:var(--green)">${fmtRate(prod[r])}</span></div>
        <div class="kv"><span>소비</span><span style="color:var(--coral)">${fmtRate(-cons[r])}</span></div>`;
    }
    if (key === 'stage') {
      const next = this.core.nextStage();
      if (!next) return '최고 문명 단계에 도달했어요.';
      const reqs = this.core.stageRequirements();
      return `<div style="color:var(--gold)">다음 단계: ${esc(next.name)}</div>${reqs.map((r) => `<div class="kv"><span>${r.done ? '✔' : '·'} ${esc(r.text)}</span><span>${fmt(Math.min(r.cur, r.need))}/${r.need}</span></div>`).join('')}${costHTML(this.core, next.cost)}`;
    }
    if (key === 'weather') {
      const life = this.core.life;
      const p = this.core.planets.active;
      const w = life.weather(p);
      const ws = life.weatherOf(p);
      const night = life.isNight();
      const tod = life.effectText(night ? NIGHT_EFFECT : DAY_EFFECT);
      const eff = life.effectText(w.effect);
      return `<div style="color:var(--gold)">${ic(night ? 'moon' : 'sun')} ${life.timeName()} ${life.clock()}</div><div class="hint" style="margin:3px 0">${night ? '밤' : '낮'} 효과: ${esc(tod)} · ${isFinite(life.untilSwitch()) ? `${fmtTime(life.untilSwitch())} 뒤 ${night ? '해가 떠요' : '해가 져요'}` : '도전이 끝날 때까지 해가 뜨지 않아요'}</div>
        <div style="color:var(--cyan);margin-top:6px">${ic(w.icon)} ${esc(p.name)}의 날씨: ${esc(w.name)}</div><div class="hint" style="margin:3px 0">${esc(w.desc)}</div>${eff ? `<div class="kv"><span>효과</span><span>${esc(eff)}</span></div>` : ''}<div class="kv"><span>남은 시간</span><span>약 ${fmtTime(Math.max(0, ws.until - this.core.state.time))}</span></div>${w.wet ? '<div class="hint">슬라임들이 우산을 써요</div>' : ''}${w.harsh ? '<div class="hint">궂은 날씨 — 일하는 슬라임의 기분이 조금 더 떨어져요 (용감한 슬라임은 오히려 힘이 나요)</div>' : ''}`;
    }
    if (key.startsWith('lock:')) return esc(key.slice(5));
    if (key.startsWith('txt:')) return esc(key.slice(4));
    return '';
  }

  // ───────────────────────── 입력 처리 ─────────────────────────
  private onKey(e: KeyboardEvent) {
    if ((e.target as HTMLElement)?.tagName === 'TEXTAREA' || (e.target as HTMLElement)?.tagName === 'INPUT') return;
    const k = e.key.toLowerCase();
    if (this.photo.active) {
      if (k === 'escape' || k === 'p') this.photo.exit();
      return;
    }
    if (k === 'p' && !this.modalCur && !e.ctrlKey && !e.metaKey) {
      this.photo.enter();
      return;
    }
    if (this.app.visit) {
      if (k === 'escape' && !this.modalCur) this.app.endVisit();
      else if (k === 'escape') this.closeModal();
      return;
    }
    if (k === 'escape') {
      if (this.modalCur) this.closeModal();
      else if (this.app.cancelMode()) void 0;
      else if (this.app.selected !== null || this.app.selectedNode) {
        this.app.select(null);
        this.app.selectNode(null);
      } else this.panels.close();
      return;
    }
    if (this.modalCur) return;
    const map: Record<string, PanelId> = { b: 'build', z: 'slimes', f: 'facilities', r: 'research', c: 'civ', x: 'explore', h: 'achievements' };
    if (map[k]) {
      this.panels.toggle(map[k]);
      return;
    }
    if (k === 'g' || k === 'tab') {
      e.preventDefault();
      this.toggleView();
    }
  }

  toggleView() {
    const st = this.core.state;
    if (!(st.stage >= 5 || st.planets.length > 1)) {
      this.toast({ text: '은하 지도는 우주 문명(5단계)에서 열려요', kind: 'info' });
      return;
    }
    this.app.setView(this.app.view === 'planet' ? 'galaxy' : 'planet');
    this.app.sfx.play('open');
  }

  private onInput(e: Event) {
    const t = e.target as HTMLInputElement;
    const a = t.dataset.a;
    if (!a) return;
    this.panels.onInput(a, t);
  }

  private onClick(e: MouseEvent) {
    const el = (e.target as HTMLElement).closest('[data-a]') as HTMLElement | null;
    if (!el) return;
    if (el instanceof HTMLButtonElement && el.disabled) return;
    const a = el.dataset.a!;
    const v = el.dataset.v ?? '';
    if (el.closest('#photobar')) {
      this.photo.act(a);
      return;
    }
    if (a === 'tutskip') {
      this.tutorial.skip();
      return;
    }
    // 모달
    if (el.closest('#visitbar')) {
      this.online.act(a, v);
      return;
    }
    if (this.modalCur && el.closest('#modal')) {
      const close = a === 'mclose' || this.modalCur.onAction?.(a, v) !== false;
      if (close) {
        this.app.sfx.play('close');
        this.closeModal();
      }
      return;
    }
    switch (a) {
      case 'panel': {
        const it = this.dockItems().find((d) => d.id === v);
        if (it && !it.unlocked) {
          this.toast({ text: `${it.label} 메뉴는 ${it.why}`, kind: 'info' });
          return;
        }
        this.panels.toggle(v as PanelId);
        return;
      }
      case 'raid':
        this.panels.open('explore');
        this.panels.act('tab', 'explore:diplo', el);
        return;
      case 'chal':
        this.panels.open('civ');
        this.panels.act('tab', 'civ:seeds', el);
        return;
      case 'objective': {
        const menu = el.dataset.v;
        const focus = el.dataset.focus as BuildingId | '';
        if (menu === 'galaxy') {
          this.app.setView('galaxy');
          return;
        }
        if (menu) {
          this.panels.open(menu as PanelId);
          if (focus && menu === 'build') this.panels.focusBuilding(focus);
        }
        return;
      }
      case 'view':
        if (v !== this.app.view) this.toggleView();
        return;
      case 'planet':
        this.core.switchPlanet(v);
        this.app.sfx.play('open');
        return;
      case 'galsw':
        this.app.setGalaxy(Number(v) || 0);
        this.app.sfx.play('open');
        return;
      case 'zoom':
        this.zoom(v === 'in' ? 1.25 : 0.8);
        return;
      case 'cancelmode':
        this.app.cancelMode();
        this.app.sfx.play('close');
        return;
    }
    if (el.closest('#info')) this.info.act(a, v, el);
    else this.panels.act(a, v, el);
  }

  zoomHandler: ((f: number) => void) | null = null;
  private zoom(f: number) {
    this.zoomHandler?.(f);
  }

  /** 현재 행성의 슬라임 최적 배치 + 결과 안내 */
  optimizeSlimes() {
    const core = this.core;
    const p = core.planets.active;
    if (!core.slimes.on(p).length) {
      core.toast({ text: '이 행성에는 슬라임이 없어요', kind: 'info' });
      return;
    }
    const r = core.slimes.optimize(p);
    if (!r.changed) {
      core.toast({ text: '이미 최적 배치예요', kind: 'info', icon: 'star' });
      return;
    }
    const gain = r.before > 0.001 && r.after > r.before ? ` · 작업 효율 +${Math.round(((r.after - r.before) / r.before) * 100)}%` : '';
    core.toast({ text: `최적 배치 완료! ${r.changed}마리 이동, ${r.assigned}마리 근무 중${gain}`, kind: 'good', icon: 'star' });
    this.refresh();
  }

  // ───────────────────────── 디버그 ─────────────────────────
  debugPanel() {
    const d = $('#debug');
    d.classList.add('open');
    const btns: [string, () => void][] = [
      ['×1', () => (this.core.speed = 1)],
      ['×10', () => (this.core.speed = 10)],
      ['×60', () => (this.core.speed = 60)],
      ['+자원', () => {
        for (const r of RESOURCE_ORDER) this.core.state.resources[r] = this.core.res.cap(r);
        this.core.events.emit('resources');
      }],
      ['+10분', () => this.core.simulate(600)],
      ['단계↑', () => {
        const n = this.core.nextStage();
        if (!n) return;
        this.core.state.stage = n.level;
        this.core.recomputeModifiers();
        this.core.planets.expand(this.core.planets.home(), n.radius);
        this.core.events.emit('stage', n.level);
      }],
      ['야생', () => {
        this.core.state.wildNext = 0;
        this.core.state.wild = null;
      }],
    ];
    d.innerHTML = '';
    for (const [label, f] of btns) {
      const b = document.createElement('button');
      b.className = 'btn small';
      b.textContent = label;
      b.onclick = () => {
        f();
        this.refresh();
      };
      d.appendChild(b);
    }
  }
}
