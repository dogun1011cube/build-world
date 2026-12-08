import Phaser from 'phaser';
import type { App } from '../app';
import { drawStarfield } from '../art/space';
import { texCanvas, texTwinkle, texStar, texHalo, texSphere, texMega, texShip, texDot, removeTex } from './tex';
import type { MegaId } from '../data/research';

/** 배경: 별밭, 반짝이는 별, 고향 별, 다른 행성, 거대 구조물 */
export class SkyScene extends Phaser.Scene {
  app!: App;
  private field: Phaser.GameObjects.Image | null = null;
  private fieldKey = '';
  private twinkles: { img: Phaser.GameObjects.Image; ph: number; sp: number; x: number; y: number }[] = [];
  private sun!: Phaser.GameObjects.Image;
  private sunHalo!: Phaser.GameObjects.Image;
  private planetsLayer: { img: Phaser.GameObjects.Image; x: number; y: number; ph: number }[] = [];
  private megas = new Map<MegaId, Phaser.GameObjects.Image>();
  private megaGlow = new Map<MegaId, Phaser.GameObjects.Image>();
  private ships: { img: Phaser.GameObjects.Image; vx: number; vy: number }[] = [];
  private shoot: { img: Phaser.GameObjects.Image; vx: number; vy: number; life: number }[] = [];
  private tt = 0;
  private resizeTimer = 0;
  private shipT = 4;
  private unsub: (() => void)[] = [];
  private nightRect!: Phaser.GameObjects.Rectangle;
  private auroras: { img: Phaser.GameObjects.Image; ph: number; x: number }[] = [];
  private auroraA = 0;

  constructor() {
    super({ key: 'sky' });
  }

  init(data: { app: App }) {
    this.app = data.app;
  }

  create() {
    this.cameras.main.setBackgroundColor('#0b1428');
    this.makeField();
    this.sunHalo = this.add.image(0, 0, texHalo(40, '#ffcf7a', 1)).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.5).setDepth(2);
    this.sun = this.add.image(0, 0, texStar(7, '#ffd56a')).setDepth(3);
    this.nightRect = this.add.rectangle(0, 0, this.scale.width, this.scale.height, 0x020616).setOrigin(0, 0).setDepth(0.5).setAlpha(0);
    this.layout();
    this.refreshPlanets();
    this.refreshMegas();
    const ev = this.app.core.events;
    this.unsub.push(
      ev.on('planet', () => this.refreshPlanets()),
      ev.on('galaxy', () => this.refreshPlanets()),
      ev.on('mega', () => this.refreshMegas()),
      ev.on('loaded', () => {
        this.refreshPlanets();
        this.refreshMegas();
      }),
      this.app.on('view', () => this.layout()),
      this.app.on('visit', () => {
        this.refreshPlanets();
        this.refreshMegas();
      }),
    );
    this.scale.on('resize', () => {
      this.resizeTimer = 0.25;
      this.layout();
    });
  }

  private makeField() {
    const w = Math.ceil(this.scale.width / 2) + 40;
    const h = Math.ceil(this.scale.height / 2) + 40;
    const key = `starfield:${w}x${h}`;
    if (key === this.fieldKey) return;
    const old = this.fieldKey;
    texCanvas(key, () => drawStarfield(w, h, this.app.viewCore.state.seed));
    this.field?.destroy();
    this.field = this.add.image(-40, -40, key).setOrigin(0, 0).setScale(2).setDepth(0);
    this.fieldKey = key;
    if (old) removeTex(old);
    for (const t of this.twinkles) t.img.destroy();
    this.twinkles = [];
    const n = Math.round((this.scale.width * this.scale.height) / 26000);
    const colors = ['#ffffff', '#bfe8ff', '#ffe8b0', '#d8c8ff'];
    for (let i = 0; i < n; i++) {
      const big = Math.random() < 0.18;
      const x = Math.random() * this.scale.width;
      const y = Math.random() * this.scale.height;
      const img = this.add.image(x, y, texTwinkle(colors[i % colors.length], big)).setScale(2).setBlendMode(Phaser.BlendModes.ADD).setDepth(1);
      this.twinkles.push({ img, ph: Math.random() * 6, sp: 0.6 + Math.random() * 1.8, x, y });
    }
  }

  private layout() {
    const w = this.scale.width;
    const h = this.scale.height;
    this.nightRect?.setSize(w, h);
    const planet = this.app.view === 'planet';
    this.sun.setPosition(w * 0.84, h * 0.16).setScale(2).setVisible(planet);
    this.sunHalo.setPosition(w * 0.84, h * 0.16).setScale(3).setVisible(planet);
    for (const p of this.planetsLayer) p.img.setVisible(planet);
    for (const m of this.megas.values()) m.setVisible(planet);
    for (const m of this.megaGlow.values()) m.setVisible(planet);
    this.placeMegas();
  }

  refreshPlanets() {
    for (const p of this.planetsLayer) p.img.destroy();
    this.planetsLayer = [];
    const st = this.app.viewCore.state;
    const others = st.planets.filter((p) => p.id !== st.activePlanet).slice(0, 5);
    const w = this.scale.width;
    const h = this.scale.height;
    // HUD(좌상단·우상단)를 피한 하늘 자리
    const spots: [number, number][] = [[0.15, 0.36], [0.36, 0.2], [0.66, 0.26], [0.9, 0.44], [0.07, 0.62]];
    others.forEach((p, i) => {
      const r = i === 0 ? 9 : 5 + (i % 3);
      const x = spots[i][0] * w;
      const y = spots[i][1] * h;
      const img = this.add.image(x, y, texSphere(p.biome, r, p.seed % 97, i === 1)).setScale(2).setDepth(4).setAlpha(0.95);
      this.planetsLayer.push({ img, x, y, ph: Math.random() * 6 });
    });
    this.layout();
  }

  refreshMegas() {
    const core = this.app.viewCore;
    for (const m of this.megas.values()) m.destroy();
    for (const m of this.megaGlow.values()) m.destroy();
    this.megas.clear();
    this.megaGlow.clear();
    for (const m of core.state.megas) {
      const key = texMega(m.id, m.done ? 1 : m.progress);
      const img = this.add.image(0, 0, key).setScale(2).setDepth(5).setAlpha(m.done ? 1 : 0.7);
      this.megas.set(m.id, img);
      if (m.done) {
        const glow = this.add.image(0, 0, texHalo(32, m.id === 'dysonRing' ? '#ffd56a' : m.id === 'nexusCore' ? '#ffffff' : '#7ff0ff', 0.8)).setBlendMode(Phaser.BlendModes.ADD).setScale(3).setDepth(4.5).setAlpha(0.5);
        this.megaGlow.set(m.id, glow);
      }
    }
    this.layout();
  }

  private placeMegas() {
    const w = this.scale.width;
    const h = this.scale.height;
    const pos: Record<MegaId, [number, number]> = {
      dysonRing: [w * 0.84, h * 0.16],
      orbitalMegacity: [w * 0.5, h * 0.1],
      stellarGate: [w * 0.12, h * 0.42],
      nexusCore: [w * 0.66, h * 0.26],
    };
    for (const [id, img] of this.megas) {
      const [x, y] = pos[id];
      img.setPosition(x, y);
      this.megaGlow.get(id)?.setPosition(x, y);
    }
  }

  private auroraTex(): string {
    return texCanvas('wx:aurora', () => {
      const W = 180;
      const H = 70;
      const c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      const g = c.getContext('2d')!;
      const img = g.createImageData(W, H);
      for (let x = 0; x < W; x++) {
        const t = x / W;
        const top = 8 + Math.sin(t * 9) * 5 + Math.sin(t * 23) * 3;
        const len = 34 + Math.sin(t * 5 + 1) * 12;
        const r = Math.round(120 + 90 * Math.max(0, Math.sin(t * 6 + 2)));
        const gg = Math.round(255 - 60 * Math.max(0, Math.sin(t * 6 + 2)));
        const b = Math.round(170 + 80 * Math.sin(t * 4));
        const edge = Math.min(1, t * 6, (1 - t) * 6);
        for (let y = 0; y < H; y++) {
          const k = (y - top) / len;
          if (k < 0 || k > 1) continue;
          const a = (k < 0.15 ? k / 0.15 : Math.pow(1 - k, 1.6)) * edge * (0.72 + 0.28 * Math.sin(x * 0.31) * Math.sin(x * 0.07 + 1));
          const i = (y * W + x) * 4;
          img.data[i] = r;
          img.data[i + 1] = gg;
          img.data[i + 2] = b;
          img.data[i + 3] = Math.round(Math.max(0, a) * 200);
        }
      }
      g.putImageData(img, 0, 0);
      return c;
    });
  }

  private updateAurora(dt: number, on: boolean) {
    this.auroraA = Math.max(0, Math.min(1, this.auroraA + (on ? dt : -dt) * 0.5));
    if (this.auroraA <= 0) {
      for (const a of this.auroras) a.img.destroy();
      this.auroras = [];
      return;
    }
    if (!this.auroras.length) {
      const w = this.scale.width;
      for (let i = 0; i < 3; i++) {
        const x = w * (0.2 + i * 0.32);
        const img = this.add.image(x, this.scale.height * (0.04 + i * 0.05), this.auroraTex()).setOrigin(0.5, 0).setScale(w / 220, 2.4).setBlendMode(Phaser.BlendModes.ADD).setDepth(2.5).setFlipX(i === 1);
        this.auroras.push({ img, ph: i * 2.1, x });
      }
    }
    for (const a of this.auroras) {
      a.img.setAlpha(this.auroraA * (0.55 + 0.25 * Math.sin(this.tt * 0.7 + a.ph)));
      a.img.x = a.x + Math.sin(this.tt * 0.15 + a.ph) * 30;
      a.img.scaleY = 2.4 + Math.sin(this.tt * 0.5 + a.ph) * 0.35;
    }
  }

  update(_t: number, dms: number) {
    const dt = Math.min(0.1, dms / 1000);
    this.tt += dt;
    if (this.resizeTimer > 0) {
      this.resizeTimer -= dt;
      if (this.resizeTimer <= 0) {
        this.makeField();
        this.refreshPlanets();
      }
    }
    const reduce = this.app.viewCore.state.settings.reduceMotion;
    for (const t of this.twinkles) t.img.setAlpha(0.35 + 0.65 * Math.abs(Math.sin(this.tt * t.sp + t.ph)));
    for (const p of this.planetsLayer) p.img.y = p.y + (reduce ? 0 : Math.sin(this.tt * 0.3 + p.ph) * 3);
    const gate = this.megas.get('stellarGate');
    if (gate && !reduce) gate.rotation = Math.sin(this.tt * 0.2) * 0.05;
    for (const g of this.megaGlow.values()) g.setAlpha(0.35 + Math.sin(this.tt * 1.5) * 0.12);
    // 밤·날씨
    const core = this.app.viewCore;
    const dark = core.life.darkness();
    const wx = core.life.weather(core.planets.active).id;
    const planetView = this.app.view === 'planet';
    const gloom = wx === 'storm' ? 0.28 : wx === 'rain' || wx === 'sandstorm' ? 0.14 : wx === 'snow' ? 0.08 : 0;
    this.nightRect.setAlpha(planetView ? Math.min(0.75, dark * 0.5 + gloom) : 0);
    this.nightRect.setFillStyle(wx === 'sandstorm' ? 0x2a1a08 : 0x020616);
    this.sun.setAlpha(1 - dark * 0.88);
    this.sunHalo.setAlpha((0.42 + Math.sin(this.tt * 1.3) * 0.08) * (1 - dark * 0.85));
    this.updateAurora(dt, planetView && wx === 'aurora');
    // 유성
    const meteorRate = planetView && wx === 'meteor' ? 1.4 : 0.06;
    if (!reduce && Math.random() < dt * meteorRate && this.app.view === 'planet') {
      const img = this.add.image(Math.random() * this.scale.width, Math.random() * this.scale.height * 0.4, texDot('#ffffff', 2)).setScale(2).setDepth(6).setBlendMode(Phaser.BlendModes.ADD);
      this.shoot.push({ img, vx: -260 - Math.random() * 120, vy: 120 + Math.random() * 60, life: 0.8 });
    }
    for (let i = this.shoot.length - 1; i >= 0; i--) {
      const s = this.shoot[i];
      s.life -= dt;
      s.img.x += s.vx * dt;
      s.img.y += s.vy * dt;
      s.img.setAlpha(Math.max(0, s.life));
      if (Math.random() < 0.8) {
        const tr = this.add.image(s.img.x, s.img.y, texDot('#bfe8ff', 2)).setScale(2).setDepth(6).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.6);
        this.tweens.add({ targets: tr, alpha: 0, duration: 300, onComplete: () => tr.destroy() });
      }
      if (s.life <= 0) {
        s.img.destroy();
        this.shoot.splice(i, 1);
      }
    }
    // 항로 위를 오가는 화물선 (행성간 문명부터)
    const st = this.app.viewCore.state;
    this.shipT -= dt;
    if (this.shipT <= 0 && this.app.view === 'planet' && !reduce && (st.routes.length > 0 || st.ships.length > 0)) {
      this.shipT = 6 + Math.random() * 10;
      const ltr = Math.random() < 0.5;
      const type = st.routes.length && Math.random() < 0.7 ? 'freighter' : st.ships[0]?.type ?? 'scout';
      const y = this.scale.height * (0.08 + Math.random() * 0.3);
      const img = this.add.image(ltr ? -30 : this.scale.width + 30, y, texShip(type)).setScale(2).setDepth(5).setFlipX(!ltr);
      this.ships.push({ img, vx: (ltr ? 1 : -1) * (40 + Math.random() * 30), vy: (Math.random() - 0.5) * 6 });
    }
    for (let i = this.ships.length - 1; i >= 0; i--) {
      const s = this.ships[i];
      s.img.x += s.vx * dt;
      s.img.y += s.vy * dt;
      if (s.img.x < -60 || s.img.x > this.scale.width + 60 || this.app.view !== 'planet') {
        s.img.destroy();
        this.ships.splice(i, 1);
      }
    }
  }
}
