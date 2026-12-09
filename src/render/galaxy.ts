import Phaser from 'phaser';
import type { App } from '../app';
import type { GalaxyNode } from '../core/state';
import { PAINTS } from '../data/league';
import { BIOMES } from '../data/planets';
import { texSphere, texHalo, texAsteroids, texNebula, texAnomaly, texDerelict, texUnknown, texStation, texShip, texDot, texMega, texStar, texIcon, texAlien, texBoss, texPirate, texBlackHole, texGasGiant, texSupernova, texGate, texPirateBase, texComet } from './tex';
import { CIVS, BOSSES, PIRATE } from '../data/cosmos';
import { FRONTIER } from '../data/frontier';
import { FONT, Fx } from './fx';

interface NView {
  n: GalaxyNode;
  img: Phaser.GameObjects.Image;
  halo: Phaser.GameObjects.Image | null;
  haze: Phaser.GameObjects.Image | null;
  label: Phaser.GameObjects.Text;
  station: Phaser.GameObjects.Image | null;
  sig: string;
  ph: number;
}

const PX = 2;

export class GalaxyScene extends Phaser.Scene {
  app!: App;
  private views = new Map<string, NView>();
  private gRange!: Phaser.GameObjects.Graphics;
  private gRoutes!: Phaser.GameObjects.Graphics;
  private gSel!: Phaser.GameObjects.Graphics;
  private ships = new Map<number, Phaser.GameObjects.Image>();
  private escorts = new Map<number, Phaser.GameObjects.Image[]>();
  private gHud!: Phaser.GameObjects.Graphics;
  private pirate: Phaser.GameObjects.Image | null = null;
  private freighters = new Map<string, { img: Phaser.GameObjects.Image; box: Phaser.GameObjects.Image }>();
  private dyson: Phaser.GameObjects.Image | null = null;
  private sun!: Phaser.GameObjects.Image;
  private sunHalo!: Phaser.GameObjects.Image;
  /** 테마 은하 배경 성운 */
  private backdrop: Phaser.GameObjects.Image | null = null;
  private backdropG = -1;
  private fx!: Fx;
  private k = 0.6;
  private targetK = 0.6;
  private cx = 0;
  private cy = 0;
  private tt = 0;
  private downs = new Map<number, { x: number; y: number; sx: number; sy: number }>();
  private pinch: { d: number; k: number } | null = null;
  private dragging = false;
  private dirty = true;
  private unsub: (() => void)[] = [];

  constructor() {
    super({ key: 'galaxy' });
  }

  init(data: { app: App }) {
    this.app = data.app;
  }

  get core() {
    return this.app.core;
  }

  create() {
    this.cameras.main.setBackgroundColor('rgba(0,0,0,0)');
    this.fx = new Fx(this, 50000);
    this.gRange = this.add.graphics().setDepth(1);
    this.gRoutes = this.add.graphics().setDepth(2).setBlendMode(Phaser.BlendModes.ADD);
    this.gSel = this.add.graphics().setDepth(40);
    this.gHud = this.add.graphics().setDepth(21);
    this.sunHalo = this.add.image(0, 0, texHalo(40, '#ffcf7a', 1)).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.45).setDepth(3).setScale(PX * 1.4);
    this.sun = this.add.image(0, 0, texStar(5, '#ffd56a')).setDepth(4).setScale(PX);
    const ev = this.core.events;
    this.unsub.push(
      ev.on('galaxy', () => (this.dirty = true)),
      ev.on('ships', () => (this.dirty = true)),
      ev.on('planet', () => (this.dirty = true)),
      ev.on('mega', () => (this.dirty = true)),
      ev.on('cosmos', () => (this.dirty = true)),
      ev.on('raid', () => (this.dirty = true)),
      ev.on('expeditionDone', (r: { node: GalaxyNode }) => {
        const v = this.views.get(r.node.id);
        if (v && this.app.view === 'galaxy') {
          this.fx.burst(v.img.x, v.img.y, '#7ff0ff', 24, { speed: 60, up: 0, gravity: 0, add: true, life: 0.9 });
        }
      }),
      this.app.on('view', (v: string) => this.onView(v)),
      this.app.on('selectNode', () => this.drawSel()),
      ev.on('warp', () => (this.dirty = true)),
      this.app.on('galaxyIdx', () => {
        this.dirty = true;
        const fit = this.fitK();
        this.k = fit * 0.6;
        this.targetK = fit;
        this.cx = 0;
        this.cy = 0;
        this.cameras.main.flash(260, 120, 200, 255);
      }),
    );
    this.setupInput();
    this.scene.sleep();
  }

  private sig(n: GalaxyNode) {
    const b = n.boss ? this.core.cosmos.bossAt(n.id)?.defeated : false;
    return [n.kind, n.explored, n.planetId ?? '', n.station ?? '', this.core.galaxy.inRange(n), this.core.galaxy.visible(n), b ? 1 : 0, n.pirate?.lv ?? 0, n.claim ?? ''].join('|');
  }

  /** 지금 보고 있는 은하의 천체인지 */
  private here(n: GalaxyNode | undefined): boolean {
    return !!n && (n.g ?? 0) === this.app.galaxyIdx;
  }

  private rebuild() {
    this.dirty = false;
    const g = this.core.galaxy;
    const gi = this.app.galaxyIdx;
    if (gi && !this.core.warp.galaxy(gi)) this.app.galaxyIdx = 0;
    const seen = new Set<string>();
    // 테마 은하 배경
    if (this.backdropG !== this.app.galaxyIdx) {
      this.backdrop?.destroy();
      this.backdrop = null;
      this.backdropG = this.app.galaxyIdx;
      if (this.backdropG) {
        const th = this.core.warp.theme(this.backdropG);
        this.backdrop = this.add.image(0, 0, texNebula(this.backdropG, th.color, 200)).setDepth(0).setAlpha(0.22).setBlendMode(Phaser.BlendModes.ADD);
      }
    }
    this.sun.setVisible(!this.app.galaxyIdx);
    this.sunHalo.setVisible(!this.app.galaxyIdx);
    for (const n of this.core.state.nodes) {
      if (!this.here(n) || !g.visible(n)) continue;
      seen.add(n.id);
      const s = this.sig(n);
      let v = this.views.get(n.id);
      if (v && v.sig !== s) {
        this.destroyView(v);
        v = undefined;
      }
      if (!v) {
        v = this.makeView(n, s);
        this.views.set(n.id, v);
      }
    }
    for (const [id, v] of this.views) {
      if (!seen.has(id)) {
        this.destroyView(v);
        this.views.delete(id);
      }
    }
    // 원정 우주선
    const exps = new Set(this.core.state.expeditions.map((e) => e.id));
    for (const [id, img] of this.ships) {
      if (!exps.has(id)) {
        img.destroy();
        this.ships.delete(id);
        for (const x of this.escorts.get(id) ?? []) x.destroy();
        this.escorts.delete(id);
      }
    }
    for (const e of this.core.state.expeditions) {
      if (this.ships.has(e.id) || !this.here(g.node(e.node))) continue;
      const ship = this.core.state.ships.find((s) => s.id === e.ship);
      const type = e.kind === 'colonize' ? 'colony' : ship?.type ?? 'scout';
      this.ships.set(e.id, this.add.image(0, 0, texShip(type)).setScale(PX).setDepth(30));
      // 공략 함대 — 뒤따르는 배들
      const esc = (e.fleet ?? []).slice(0, 6).map((id) => {
        const t = this.core.state.ships.find((s) => s.id === id)?.type ?? 'scout';
        return this.add.image(0, 0, texShip(t)).setScale(PX * 0.8).setDepth(29.8);
      });
      if (esc.length) this.escorts.set(e.id, esc);
    }
    // 함선 색 (랭크 시즌 치장)
    const paint = this.core.state.style?.paint;
    const tint = paint ? Phaser.Display.Color.HexStringToColor(PAINTS[paint].color).color : null;
    const dye = (img: Phaser.GameObjects.Image) => (tint != null ? img.setTint(tint) : img.clearTint());
    for (const img of this.ships.values()) dye(img);
    for (const l of this.escorts.values()) l.forEach(dye);
    // 다가오는 해적선
    const raid = this.app.galaxyIdx ? null : this.core.state.cosmos.raid;
    if (raid && !this.pirate) this.pirate = this.add.image(0, 0, texPirate()).setScale(PX).setDepth(31);
    else if (!raid && this.pirate) {
      this.pirate.destroy();
      this.pirate = null;
    }
    // 항로 화물선
    const routes = new Set(this.core.state.routes.map((r) => r.id));
    for (const [id, f] of this.freighters) {
      if (!routes.has(id)) {
        f.img.destroy();
        f.box.destroy();
        this.freighters.delete(id);
      }
    }
    for (const r of this.core.state.routes) {
      if (!this.freighters.has(r.id) && this.here(g.node(r.a))) {
        this.freighters.set(r.id, {
          img: this.add.image(0, 0, texShip('freighter')).setScale(PX).setDepth(29),
          box: this.add.image(0, 0, texIcon('crate')).setScale(1).setDepth(29.5),
        });
      }
    }
    // 다이슨 링
    const dm = this.core.state.megas.find((m) => m.id === 'dysonRing');
    this.dyson?.destroy();
    this.dyson = dm && !this.app.galaxyIdx ? this.add.image(0, 0, texMega('dysonRing', dm.done ? 1 : dm.progress)).setScale(PX * 0.7).setDepth(5).setAlpha(dm.done ? 1 : 0.7) : null;
    this.drawSel();
  }

  private makeView(n: GalaxyNode, sig: string): NView {
    const g = this.core.galaxy;
    const inRange = g.inRange(n);
    let key: string;
    let halo: Phaser.GameObjects.Image | null = null;
    let haze: Phaser.GameObjects.Image | null = null;
    const owned = !!n.planetId;
    if (!n.explored) {
      key = texUnknown();
      haze = this.add.image(0, 0, texNebula(n.id.length + n.x, '#5a4ab8', 48)).setScale(PX).setDepth(6).setAlpha(inRange ? 0.75 : 0.4);
    } else if (n.kind === 'planet' || n.kind === 'home') {
      const r = n.kind === 'home' ? 11 : 5 + n.size * 2;
      key = texSphere(n.biome ?? 'verdant', r, Math.abs(n.x * 7 + n.y) % 97, n.kind === 'planet' && n.size === 3);
      if (owned) halo = this.add.image(0, 0, texHalo(24, BIOMES[n.biome ?? 'verdant'].sphere[3], 0.9)).setBlendMode(Phaser.BlendModes.ADD).setScale(PX * (n.kind === 'home' ? 1.5 : 1.1)).setDepth(7).setAlpha(0.6);
    } else if (n.kind === 'asteroid') key = texAsteroids(Math.abs(n.x));
    else if (n.kind === 'nebula') key = texNebula(Math.abs(n.y), '#b896ff', 56);
    else if (n.kind === 'anomaly') key = texAnomaly(0);
    else if (n.kind === 'alien' && n.civ) {
      const c = CIVS[n.civ];
      key = texAlien(c.biome, c.color, n.civ.length * 13);
      halo = this.add.image(0, 0, texHalo(24, c.color, 0.8)).setBlendMode(Phaser.BlendModes.ADD).setScale(PX * 1.2).setDepth(7).setAlpha(0.5);
    } else if (n.kind === 'boss' && n.boss) {
      const dead = !!this.core.cosmos.bossAt(n.id)?.defeated;
      key = texBoss(n.boss, dead, 0);
      if (!dead) halo = this.add.image(0, 0, texHalo(26, BOSSES[n.boss].color, 0.9)).setBlendMode(Phaser.BlendModes.ADD).setScale(PX * 1.3).setDepth(7).setAlpha(0.5);
    } else if (n.kind === 'blackhole') {
      key = texBlackHole(0);
      halo = this.add.image(0, 0, texHalo(30, '#ff8a3a', 0.7)).setBlendMode(Phaser.BlendModes.ADD).setScale(PX * 1.2).setDepth(7).setAlpha(0.4);
    } else if (n.kind === 'gasgiant') key = texGasGiant(Math.abs(n.x + n.y), ['#e8b878', '#9fc8ff', '#d89ae8'][Math.abs(n.x) % 3]);
    else if (n.kind === 'supernova') {
      key = texSupernova(Math.abs(n.x));
      halo = this.add.image(0, 0, texHalo(28, '#ffe8a0', 0.8)).setBlendMode(Phaser.BlendModes.ADD).setScale(PX * 1.2).setDepth(7).setAlpha(0.45);
    } else if (n.kind === 'gate') {
      const th = this.core.warp.theme(n.g ?? 0);
      key = texGate(th.color);
      halo = this.add.image(0, 0, texHalo(30, th.color, 1)).setBlendMode(Phaser.BlendModes.ADD).setScale(PX * 1.4).setDepth(7).setAlpha(0.55);
    } else if (n.kind === 'pirate' && n.pirate) {
      key = texPirateBase(n.pirate.lv);
      halo = this.add.image(0, 0, texHalo(24, '#ff3a4a', 0.8)).setBlendMode(Phaser.BlendModes.ADD).setScale(PX * 1.1).setDepth(7).setAlpha(0.45);
    } else if (n.kind === 'comet') key = texComet();
    else key = texDerelict();
    if (!n.explored && n.kind === 'comet') {
      // 혜성은 처음부터 모양이 보임 — 지나가기 전에 서둘러 탐사하도록
      haze?.destroy();
      haze = null;
      key = texComet();
    }
    const img = this.add.image(0, 0, key).setScale(!n.explored && !inRange ? PX * 0.75 : PX).setDepth(10);
    if (!inRange && !owned) img.setAlpha(0.55);
    if (haze && !inRange) haze.setScale(PX * 0.75);
    const name = n.explored || n.kind === 'comet' ? n.name : '미지의 신호';
    const label = this.add
      .text(0, 0, name, {
        fontFamily: FONT,
        fontSize: '11px',
        color: owned || n.kind === 'gate' ? '#7ff0ff' : n.pirate ? '#ff7a7a' : n.kind === 'comet' ? '#bfe8ff' : n.explored && n.civ ? CIVS[n.civ].color : n.explored && n.boss ? BOSSES[n.boss].color : n.explored ? '#e8eef4' : '#a898e8',
        stroke: '#0b1428',
        strokeThickness: 3,
        resolution: 2,
      })
      .setOrigin(0.5, 0)
      .setDepth(20)
      .setAlpha(inRange || owned ? 1 : 0.6);
    const station = n.station ? this.add.image(0, 0, texStation(n.station)).setScale(PX).setDepth(11) : null;
    return { n, img, halo, haze, label, station, sig, ph: Math.random() * 6 };
  }

  private destroyView(v: NView) {
    v.img.destroy();
    v.halo?.destroy();
    v.haze?.destroy();
    v.label.destroy();
    v.station?.destroy();
  }

  private sp(x: number, y: number): [number, number] {
    return [x * this.k, y * this.k];
  }

  private drawSel() {
    this.gSel.clear();
    const id = this.app.selectedNode;
    if (!id) return;
    const v = this.views.get(id);
    if (!v) return;
    const r = Math.max(v.img.displayWidth, v.img.displayHeight) / 2 + 8;
    const [x, y] = [v.img.x, v.img.y];
    const s = 6;
    this.gSel.lineStyle(2, 0xffd56a, 1);
    for (const [dx, dy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const cx = x + dx * r;
      const cy = y + dy * r;
      this.gSel.beginPath();
      this.gSel.moveTo(cx, cy - dy * s);
      this.gSel.lineTo(cx, cy);
      this.gSel.lineTo(cx - dx * s, cy);
      this.gSel.strokePath();
    }
  }

  update(_t: number, dms: number) {
    const dt = Math.min(0.1, dms / 1000);
    this.tt += dt;
    if (this.dirty) this.rebuild();
    if (Math.abs(this.k - this.targetK) > 0.0005) {
      this.k += (this.targetK - this.k) * Math.min(1, dt * 10);
    }
    const g = this.core.galaxy;
    const reduce = this.core.state.settings.reduceMotion;
    // 노드 배치
    for (const v of this.views.values()) {
      const [x, y] = this.sp(v.n.x, v.n.y);
      const bob = reduce ? 0 : Math.sin(this.tt * 0.8 + v.ph) * 1.5;
      v.img.setPosition(Math.round(x), Math.round(y + bob));
      v.halo?.setPosition(x, y + bob).setAlpha(0.45 + Math.sin(this.tt * 1.4 + v.ph) * 0.12);
      if (v.haze) {
        v.haze.setPosition(x, y);
        if (!reduce) v.haze.rotation = this.tt * 0.05 + v.ph;
        v.img.setAlpha((g.inRange(v.n) ? 0.7 : 0.4) + 0.3 * Math.abs(Math.sin(this.tt * 1.2 + v.ph)));
      }
      if (v.n.kind === 'anomaly' && v.n.explored && !reduce) v.img.setTexture(texAnomaly(Math.floor(this.tt * 6) % 10));
      if (v.n.kind === 'blackhole' && v.n.explored && !reduce) v.img.setTexture(texBlackHole(Math.floor(this.tt * 5) % 12));
      if (v.n.kind === 'gate' && !reduce) v.img.rotation = Math.sin(this.tt * 0.4) * 0.05;
      if (v.n.kind === 'boss' && v.n.boss && v.n.explored && !reduce) {
        const b = this.core.cosmos.bossAt(v.n.id);
        if (b && !b.defeated) v.img.setTexture(texBoss(v.n.boss, false, Math.floor(this.tt * 1.5) % 2));
      }
      v.label.setPosition(Math.round(x), Math.round(y + v.img.displayHeight / 2 + 2));
      // 범위 밖 미지 노드는 라벨을 숨겨 지도를 깔끔하게 (선택 시 표시)
      v.label.setVisible(v.n.explored || g.inRange(v.n) || this.app.selectedNode === v.n.id);
      v.station?.setPosition(Math.round(x + v.img.displayWidth / 2 + 6), Math.round(y - v.img.displayHeight / 2 - 2));
    }
    const home = this.core.state.nodes[0];
    const [hx, hy] = this.sp(home.x, home.y);
    if (this.backdrop) {
      this.backdrop.setPosition(0, 0).setScale(Math.max(2, (1700 * this.k) / 200));
      if (!reduce) this.backdrop.rotation = this.tt * 0.01;
    }
    this.sun.setPosition(hx - 34, hy - 26);
    this.sunHalo.setPosition(hx - 34, hy - 26).setAlpha(0.4 + Math.sin(this.tt * 1.2) * 0.06);
    this.dyson?.setPosition(hx - 34, hy - 26);
    // 탐사 범위
    const gr = this.gRange;
    gr.clear();
    for (const o of g.ownedNodes(this.app.galaxyIdx)) {
      const [x, y] = this.sp(o.x, o.y);
      const r = g.reachOf(o) * this.k;
      gr.fillStyle(0x3fc4b8, 0.045).fillCircle(x, y, r);
      gr.lineStyle(1, 0x3fc4b8, 0.25);
      const segs = Math.max(24, Math.round(r / 6));
      for (let i = 0; i < segs; i += 2) {
        const a0 = (i / segs) * Math.PI * 2 + this.tt * 0.05;
        const a1 = ((i + 1) / segs) * Math.PI * 2 + this.tt * 0.05;
        gr.beginPath();
        gr.moveTo(x + Math.cos(a0) * r, y + Math.sin(a0) * r);
        gr.lineTo(x + Math.cos(a1) * r, y + Math.sin(a1) * r);
        gr.strokePath();
      }
    }
    // 항로 — 빛나는 선과 흐르는 펄스
    const rg = this.gRoutes;
    rg.clear();
    for (const r of this.core.state.routes) {
      const a = g.node(r.a);
      const b = g.node(r.b);
      if (!a || !b || !this.here(a)) continue;
      const [ax, ay] = this.sp(a.x, a.y);
      const [bx, by] = this.sp(b.x, b.y);
      rg.lineStyle(6, 0x2a8fb8, 0.18).lineBetween(ax, ay, bx, by);
      rg.lineStyle(2, 0x7ff0ff, 0.55).lineBetween(ax, ay, bx, by);
      const len = Math.hypot(bx - ax, by - ay);
      const n = Math.max(2, Math.floor(len / 40));
      for (let i = 0; i < n; i++) {
        const t = (i / n + this.tt * 0.12) % 1;
        rg.fillStyle(0xffffff, 0.9).fillRect(ax + (bx - ax) * t - 1, ay + (by - ay) * t - 1, 3, 3);
      }
      const f = this.freighters.get(r.id);
      if (f) {
        const ph = this.tt * 0.25 + r.id.length;
        const t = (Math.sin(ph) + 1) / 2;
        const dir = Math.cos(ph) >= 0;
        const x = ax + (bx - ax) * t;
        const y = ay + (by - ay) * t - 6;
        const rot = Math.atan2(by - ay, bx - ax) + (dir ? 0 : Math.PI);
        f.img.setPosition(x, y).setRotation(rot);
        // 짐을 실은 쪽(가는 길)에만 상자 표시
        f.box.setVisible(dir).setPosition(x, y - 14 + Math.sin(this.tt * 3 + r.id.length) * 1.5);
        // 끝에 가까워 느려질 때는 꼬리를 줄임
        const speed = Math.abs(Math.cos(ph));
        if (!this.app.core.state.settings.reduceMotion && Math.random() < dt * 14 * speed) {
          this.fx.spawn(x - Math.cos(rot) * 12, y - Math.sin(rot) * 12, texDot(Math.random() < 0.5 ? '#7ff0ff' : '#ffffff', 2), { vx: -Math.cos(rot) * 16, vy: -Math.sin(rot) * 16, max: 0.45, add: true, scale: PX });
        }
      }
    }
    // 거대 천체 체력 · 문명 관계
    const hud = this.gHud;
    hud.clear();
    for (const v of this.views.values()) {
      if (!v.n.explored) continue;
      const lx = v.label.x;
      const ly = v.label.y + v.label.height + 1;
      if (v.n.boss) {
        const b = this.core.cosmos.bossAt(v.n.id);
        if (!b || b.defeated) continue;
        const w = 46;
        hud.fillStyle(0x0b1428, 0.9).fillRect(lx - w / 2 - 1, ly - 1, w + 2, 6);
        hud.fillStyle(0x3a1420, 1).fillRect(lx - w / 2, ly, w, 4);
        hud.fillStyle(0xff5a6a, 1).fillRect(lx - w / 2, ly, Math.round(w * (b.hp / b.max)), 4);
        hud.fillStyle(0xffffff, 0.35).fillRect(lx - w / 2, ly, Math.round(w * (b.hp / b.max)), 1);
      } else if (v.n.pirate) {
        const p = v.n.pirate;
        const w = 40;
        hud.fillStyle(0x0b1428, 0.9).fillRect(lx - w / 2 - 1, ly - 1, w + 2, 6);
        hud.fillStyle(0x3a1420, 1).fillRect(lx - w / 2, ly, w, 4);
        hud.fillStyle(0xff7a3a, 1).fillRect(lx - w / 2, ly, Math.round(w * (p.hp / p.max)), 4);
        for (let i = 0; i < p.lv; i++) hud.fillStyle(0xff5a6a, 1).fillRect(lx - w / 2 + i * 6, ly + 6, 4, 3);
      } else if (v.n.civ) {
        const c = this.core.cosmos.civAt(v.n.id);
        if (!c || !c.met) continue;
        for (let i = 0; i < 3; i++) {
          const on = i <= c.treaty;
          hud.fillStyle(on ? 0xffd56a : 0x2d3a50, 1).fillRect(lx - 10 + i * 8, ly, 5, 5);
        }
      }
    }
    // 혜성 남은 시간 · 외계 문명 영역 표시
    for (const v of this.views.values()) {
      const n = v.n;
      if (n.expires) {
        const left = Math.max(0, (n.expires - this.core.state.time) / FRONTIER.cometLife);
        const w = 34;
        const lx = v.label.x;
        const ly = v.label.y + v.label.height + 1;
        hud.fillStyle(0x0b1428, 0.9).fillRect(lx - w / 2 - 1, ly - 1, w + 2, 5);
        hud.fillStyle(0x9fe8ff, 1).fillRect(lx - w / 2, ly, Math.round(w * left), 3);
      }
      if (n.claim) {
        const c = Phaser.Display.Color.HexStringToColor(CIVS[n.claim].color).color;
        const r = Math.max(v.img.displayWidth, v.img.displayHeight) / 2 + 5;
        hud.lineStyle(2, c, 0.55);
        const segs = 16;
        for (let i = 0; i < segs; i += 2) {
          const a0 = (i / segs) * Math.PI * 2 - this.tt * 0.3;
          const a1 = ((i + 1) / segs) * Math.PI * 2 - this.tt * 0.3;
          hud.beginPath();
          hud.moveTo(v.img.x + Math.cos(a0) * r, v.img.y + Math.sin(a0) * r);
          hud.lineTo(v.img.x + Math.cos(a1) * r, v.img.y + Math.sin(a1) * r);
          hud.strokePath();
        }
      }
    }
    const raid = this.core.state.cosmos.raid;
    if (this.pirate && raid && !this.app.galaxyIdx) {
      const p = this.core.planets.get(raid.planet);
      const target = p ? g.node(p.nodeId) : undefined;
      if (target) {
        const [tx, ty] = this.sp(target.x, target.y);
        const t = Math.min(1, Math.max(0, 1 - (raid.arrive - this.core.state.time) / PIRATE.warn));
        const ang = Math.atan2(target.y, target.x || 1) + 0.5;
        const far = 1250 * this.k;
        const sx = Math.cos(ang) * far;
        const sy = Math.sin(ang) * far * 0.78;
        const x = sx + (tx - sx) * t;
        const y = sy + (ty - sy) * t;
        this.pirate.setPosition(x, y).setRotation(Math.atan2(ty - sy, tx - sx));
        hud.lineStyle(1, 0xff5a6a, 0.35);
        const segs = 18;
        for (let i = 0; i < segs; i += 2) {
          const a = i / segs;
          const b = (i + 1) / segs;
          hud.lineBetween(x + (tx - x) * a, y + (ty - y) * a, x + (tx - x) * b, y + (ty - y) * b);
        }
        const pulse = 10 + ((this.tt * 18) % 14);
        hud.lineStyle(2, 0xff5a6a, 0.8 - (pulse - 10) / 20).strokeCircle(tx, ty, pulse + 10);
        if (!reduce && Math.random() < dt * 18) this.fx.spawn(x, y, texDot('#ff5a5a', 2), { vx: -Math.cos(this.pirate.rotation) * 18, vy: -Math.sin(this.pirate.rotation) * 18, max: 0.5, add: true, scale: PX });
      }
    }
    // 원정 중인 우주선
    const now = this.core.state.time;
    for (const e of this.core.state.expeditions) {
      const img = this.ships.get(e.id);
      const from0 = g.node(e.from);
      const to = g.node(e.node);
      if (!img || !from0 || !to) continue;
      // 다른 은하에서 출발했으면 이 은하의 워프 게이트에서 나타남
      const from = this.here(from0) ? from0 : g.galaxyNodes(this.app.galaxyIdx).find((n) => n.kind === 'gate') ?? from0;
      const t = Math.min(1, Math.max(0, (now - e.start) / e.duration));
      const [ax, ay] = this.sp(from.x, from.y);
      const [bx, by] = this.sp(to.x, to.y);
      // 부드러운 곡선 경로
      const mx = (ax + bx) / 2 - (by - ay) * 0.15;
      const my = (ay + by) / 2 + (bx - ax) * 0.15;
      const q = (u: number): [number, number] => [(1 - u) * (1 - u) * ax + 2 * (1 - u) * u * mx + u * u * bx, (1 - u) * (1 - u) * ay + 2 * (1 - u) * u * my + u * u * by];
      const [x, y] = q(t);
      const [x2, y2] = q(Math.min(1, t + 0.01));
      img.setPosition(x, y).setRotation(Math.atan2(y2 - y, x2 - x));
      const esc = this.escorts.get(e.id);
      if (esc) {
        esc.forEach((im, i) => {
          const u = Math.max(0, t - 0.025 * (Math.floor(i / 2) + 1));
          const [ex, ey] = q(u);
          const [ex2, ey2] = q(Math.min(1, u + 0.01));
          const rot = Math.atan2(ey2 - ey, ex2 - ex);
          const side = (i % 2 ? 1 : -1) * (8 + Math.floor(i / 2) * 3);
          im.setPosition(ex - Math.sin(rot) * side, ey + Math.cos(rot) * side).setRotation(rot);
        });
      }
      for (let i = 1; i < 14; i++) {
        const u = t + i * 0.035;
        if (u > 1) break;
        const [px, py] = q(u);
        rg.fillStyle(0xffd56a, 0.25).fillRect(px - 1, py - 1, 2, 2);
      }
      if (!reduce && Math.random() < dt * 20) this.fx.spawn(x, y, texDot('#ffb347', 2), { vx: -Math.cos(img.rotation) * 20, vy: -Math.sin(img.rotation) * 20, max: 0.5, add: true, scale: PX });
    }
    this.fx.update(dt);
    this.drawSel();
    const cam = this.cameras.main;
    cam.setZoom(1);
    cam.centerOn(this.cx, this.cy);
  }

  private onView(v: string) {
    if (v === 'planet') {
      this.scene.sleep();
      return;
    }
    if (v === 'galaxy') {
      // 현재 행성에서 확대된 상태로 시작해 은하 전체로 줌아웃
      const p = this.core.planets.active;
      const node = this.core.galaxy.node(p.nodeId) ?? this.core.state.nodes[0];
      this.app.galaxyIdx = node.g ?? 0;
      const fit = this.fitK();
      this.k = fit * 3;
      this.targetK = fit;
      this.cx = node.x * fit;
      this.cy = node.y * fit;
      this.dirty = true;
      this.cameras.main.resetFX();
      this.cameras.main.fadeIn(420, 11, 20, 40);
    }
  }

  private fitK(): number {
    const g = this.core.galaxy;
    const vis = this.core.state.nodes.filter((n) => this.here(n) && g.visible(n));
    let maxX = 200;
    let maxY = 160;
    for (const n of vis) {
      maxX = Math.max(maxX, Math.abs(n.x) + 80);
      maxY = Math.max(maxY, Math.abs(n.y) + 80);
    }
    return Phaser.Math.Clamp(Math.min((this.scale.width * 0.46) / maxX, (this.scale.height * 0.4) / maxY), 0.18, 1.6);
  }

  zoomBy(f: number, px?: number, py?: number) {
    const w = this.scale.width;
    const h = this.scale.height;
    px ??= w / 2;
    py ??= h / 2;
    const old = this.targetK;
    const nk = Phaser.Math.Clamp(old * f, 0.15, 2.4);
    // 포인터 아래 지점 유지
    const wx = (this.cx + px - w / 2) / old;
    const wy = (this.cy + py - h / 2) / old;
    this.targetK = this.k = nk;
    this.cx = wx * nk - (px - w / 2);
    this.cy = wy * nk - (py - h / 2);
  }

  private setupInput() {
    const input = this.input;
    input.on('wheel', (p: Phaser.Input.Pointer, _o: unknown, _dx: number, dy: number) => this.zoomBy(dy > 0 ? 1 / 1.15 : 1.15, p.x, p.y));
    input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      this.app.sfx.unlock();
      this.downs.set(p.id, { x: p.x, y: p.y, sx: p.x, sy: p.y });
      if (this.downs.size === 1) this.dragging = false;
      if (this.downs.size === 2) {
        const [a, b] = [...this.downs.values()];
        this.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), k: this.targetK };
        this.dragging = true;
      }
    });
    input.on('pointermove', (p: Phaser.Input.Pointer) => {
      const d = this.downs.get(p.id);
      if (!d) {
        this.hover(p.x, p.y);
        return;
      }
      const dx = p.x - d.x;
      const dy = p.y - d.y;
      d.x = p.x;
      d.y = p.y;
      if (this.pinch && this.downs.size >= 2) {
        const [a, b] = [...this.downs.values()];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        const f = (this.pinch.k * dist) / Math.max(10, this.pinch.d) / this.targetK;
        this.zoomBy(f, (a.x + b.x) / 2, (a.y + b.y) / 2);
        return;
      }
      if (Math.hypot(p.x - d.sx, p.y - d.sy) > 7) this.dragging = true;
      if (this.dragging) {
        this.cx -= dx;
        this.cy -= dy;
      }
    });
    const up = (p: Phaser.Input.Pointer) => {
      const d = this.downs.get(p.id);
      this.downs.delete(p.id);
      if (this.downs.size < 2) this.pinch = null;
      if (!d || this.downs.size > 0) return;
      if (!this.dragging) this.tap(p.x, p.y);
      this.dragging = false;
    };
    input.on('pointerup', up);
    input.on('pointerupoutside', up);
  }

  private pick(px: number, py: number): NView | null {
    const wx = this.cx + px - this.scale.width / 2;
    const wy = this.cy + py - this.scale.height / 2;
    let best: NView | null = null;
    let bd = Infinity;
    for (const v of this.views.values()) {
      const d = Math.hypot(v.img.x - wx, v.img.y - wy);
      const r = Math.max(18, v.img.displayWidth / 2);
      if (d < r && d < bd) {
        bd = d;
        best = v;
      }
    }
    return best;
  }

  private hover(px: number, py: number) {
    const v = this.pick(px, py);
    this.input.setDefaultCursor(v ? 'pointer' : 'default');
  }

  private tap(px: number, py: number) {
    const v = this.pick(px, py);
    this.app.selectNode(v ? v.n.id : null);
    if (v) this.app.sfx.play('click');
  }
}
