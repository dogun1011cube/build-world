import Phaser from 'phaser';
import type { GameCore } from '../core/game';
import type { WeatherId } from '../data/life';
import { SLIMES, SLIME_ORDER } from '../data/slimes';
import { texCanvas, texDot } from './tex';
import type { Fx } from './fx';

/** 날씨 연출이 행성 장면에서 빌려 쓰는 것들 */
export interface WeatherHost {
  scene: Phaser.Scene;
  core: GameCore;
  fx: Fx;
  /** 화면에 보이는 월드 영역 */
  viewRect(): { x: number; y: number; w: number; h: number };
  /** 번개가 떨어질 땅 위의 월드 좌표 */
  randomGround(): [number, number] | null;
  /** 이 깊이 아래의 이미지만 어둡게 칠함 */
  tintBelow: number;
  /** 빗방울 깊이 */
  depth: number;
}

interface Drop {
  img: Phaser.GameObjects.Image;
  vx: number;
  vy: number;
  life: number;
  sway: number;
  ph: number;
  splash: string | null;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const mixRGB = (c1: number, c2: number, t: number) =>
  (Math.round(lerp((c1 >> 16) & 255, (c2 >> 16) & 255, t)) << 16) |
  (Math.round(lerp((c1 >> 8) & 255, (c2 >> 8) & 255, t)) << 8) |
  Math.round(lerp(c1 & 255, c2 & 255, t));

/** 날씨별 색감 (낮 기준) */
const WEATHER_TINT: Partial<Record<WeatherId, [number, number]>> = {
  rain: [0xc8d2e6, 0.55],
  storm: [0x8e9ab8, 0.8],
  snow: [0xe2ecff, 0.5],
  sandstorm: [0xf0c890, 0.75],
  slimeRain: [0xe6d2ff, 0.4],
};

function texRain(): string {
  return texCanvas('wx:rain', () => {
    const c = document.createElement('canvas');
    c.width = 2;
    c.height = 7;
    const g = c.getContext('2d')!;
    g.fillStyle = 'rgba(170,220,255,0.35)';
    g.fillRect(1, 0, 1, 3);
    g.fillStyle = 'rgba(200,236,255,0.85)';
    g.fillRect(0, 3, 1, 4);
    return c;
  });
}

function texSand(): string {
  return texCanvas('wx:sand', () => {
    const c = document.createElement('canvas');
    c.width = 6;
    c.height = 1;
    const g = c.getContext('2d')!;
    g.fillStyle = 'rgba(240,200,140,0.35)';
    g.fillRect(0, 0, 3, 1);
    g.fillStyle = 'rgba(255,220,160,0.8)';
    g.fillRect(3, 0, 3, 1);
    return c;
  });
}

export class WeatherFx {
  private drops: Drop[] = [];
  private pool: Phaser.GameObjects.Image[] = [];
  private acc = 0;
  private tintT = 0;
  private lastTint = -1;
  private boltT = 6;
  private bolt: Phaser.GameObjects.Graphics;
  private boltLife = 0;
  /** 지금 화면 색 (건물 불빛 등 다른 연출이 참고) */
  darkness = 0;

  constructor(private h: WeatherHost) {
    this.bolt = h.scene.add.graphics().setDepth(h.depth + 1).setBlendMode(Phaser.BlendModes.ADD);
  }

  private get weather(): WeatherId {
    return this.h.core.life.weather(this.h.core.planets.active).id;
  }

  /** 행성이 바뀌거나 장면이 다시 그려질 때 */
  reset() {
    for (const d of this.drops) this.release(d.img);
    this.drops = [];
    this.lastTint = -1;
  }

  private take(key: string): Phaser.GameObjects.Image {
    let img = this.pool.pop();
    if (!img) img = this.h.scene.add.image(0, 0, key);
    else img.setTexture(key).setVisible(true).setActive(true);
    img.setDepth(this.h.depth).setAlpha(1).setScale(1).setRotation(0).clearTint().setBlendMode(Phaser.BlendModes.NORMAL);
    return img;
  }

  private release(img: Phaser.GameObjects.Image) {
    img.setVisible(false).setActive(false);
    this.pool.push(img);
  }

  update(dt: number) {
    const core = this.h.core;
    const settings = core.state.settings;
    const reduce = settings.reduceMotion;
    const low = settings.particles === 'low';
    const w = this.weather;
    this.darkness = core.life.darkness();
    // ── 색감 (낮·밤·날씨)
    this.tintT -= dt;
    if (this.tintT <= 0) {
      this.tintT = 0.25;
      const d = this.darkness;
      let c = 0xffffff;
      const wt = WEATHER_TINT[w];
      if (wt) c = mixRGB(c, wt[0], wt[1]);
      // 해질녘·새벽의 노을빛
      c = mixRGB(c, 0xffb07a, Math.sin(Math.PI * d) * 0.35);
      c = mixRGB(c, 0x4a5590, d * 0.78);
      if (w === 'aurora') c = mixRGB(c, 0x7affd0, 0.12 * d);
      if (c !== this.lastTint) {
        this.lastTint = c;
        this.applyTint(c);
      } else this.applyTint(c, true);
    }
    // ── 빗방울·눈송이·모래
    if (!reduce) {
      const v = this.h.viewRect();
      const rate = this.spawnRate(w) * (low ? 0.4 : 1) * Math.min(2.2, (v.w * v.h) / 90000);
      this.acc += dt * rate;
      while (this.acc >= 1) {
        this.acc -= 1;
        this.spawn(w, v);
      }
    }
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      d.life -= dt;
      d.ph += dt;
      d.img.x += (d.vx + (d.sway ? Math.sin(d.ph * 2.4) * d.sway : 0)) * dt;
      d.img.y += d.vy * dt;
      if (d.life <= 0) {
        if (d.splash && Math.random() < 0.5) this.h.fx.spawn(d.img.x, d.img.y, texDot(d.splash, 1), { vy: -12, ay: 60, vx: (Math.random() - 0.5) * 20, max: 0.25, depth: this.h.depth - 1 });
        this.release(d.img);
        this.drops.splice(i, 1);
      } else if (d.life < 0.3 && !d.splash) d.img.setAlpha(d.life / 0.3);
    }
    // ── 번개
    if (this.boltLife > 0) {
      this.boltLife -= dt;
      this.bolt.setAlpha(Math.max(0, this.boltLife / 0.25));
      if (this.boltLife <= 0) this.bolt.clear();
    }
    if (w === 'storm' && !reduce) {
      this.boltT -= dt;
      if (this.boltT <= 0) {
        this.boltT = 4 + Math.random() * 8;
        this.strike();
      }
    }
  }

  private spawnRate(w: WeatherId): number {
    switch (w) {
      case 'rain': return 70;
      case 'storm': return 120;
      case 'snow': return 30;
      case 'sandstorm': return 90;
      case 'slimeRain': return 26;
      default: return 0;
    }
  }

  private spawn(w: WeatherId, v: { x: number; y: number; w: number; h: number }) {
    if (this.drops.length > 360) return;
    const x = v.x + Math.random() * v.w;
    const y = v.y + Math.random() * v.h * 0.85;
    if (w === 'rain' || w === 'storm') {
      const img = this.take(texRain());
      const vy = 260 + Math.random() * 60;
      const vx = w === 'storm' ? -70 : -25;
      img.setPosition(x + 40, y - 80).setRotation(Math.atan2(-vx, vy)).setAlpha(0.85);
      this.drops.push({ img, vx, vy, life: 0.35 + Math.random() * 0.3, sway: 0, ph: 0, splash: '#bfe8ff' });
    } else if (w === 'snow') {
      const img = this.take(texDot('#ffffff', Math.random() < 0.3 ? 2 : 1));
      img.setPosition(x, y - 40).setAlpha(0.9);
      this.drops.push({ img, vx: -6, vy: 22 + Math.random() * 14, life: 1.8 + Math.random() * 1.6, sway: 10, ph: Math.random() * 6, splash: null });
    } else if (w === 'sandstorm') {
      const img = this.take(texSand());
      img.setPosition(v.x + v.w + 10, y).setAlpha(0.8);
      this.drops.push({ img, vx: -(160 + Math.random() * 90), vy: 10 + Math.random() * 10, life: 1 + Math.random() * 0.8, sway: 6, ph: Math.random() * 6, splash: null });
    } else if (w === 'slimeRain') {
      const sp = SLIME_ORDER[Math.floor(Math.random() * 6)];
      const col = SLIMES[sp].colors[1];
      const img = this.take(texDot(col, 2));
      img.setPosition(x, y - 60);
      this.drops.push({ img, vx: 0, vy: 120 + Math.random() * 40, life: 0.5 + Math.random() * 0.4, sway: 4, ph: Math.random() * 6, splash: col });
    }
  }

  /** 행성 장면의 지형·건물·슬라임 이미지를 한꺼번에 물들임 (불빛·이펙트는 제외) */
  private applyTint(c: number, onlyNew = false) {
    const list = this.h.scene.children.list;
    for (const o of list) {
      const img = o as Phaser.GameObjects.Image;
      if (!(img instanceof Phaser.GameObjects.Image)) continue;
      if (img.depth >= this.h.tintBelow || img.blendMode !== Phaser.BlendModes.NORMAL || img.name === 'lit') continue;
      if (onlyNew && img.tintTopLeft === c) continue;
      if (c === 0xffffff) img.clearTint();
      else img.setTint(c);
    }
  }

  private strike() {
    const g = this.h.randomGround();
    if (!g) return;
    const [tx, ty] = g;
    const v = this.h.viewRect();
    let x = tx + (Math.random() - 0.5) * 40;
    let y = v.y - 10;
    this.bolt.clear();
    this.bolt.lineStyle(2, 0xfff6c8, 1);
    this.bolt.beginPath();
    this.bolt.moveTo(x, y);
    const steps = 9;
    for (let i = 1; i <= steps; i++) {
      const k = i / steps;
      x = lerp(x, tx, 1 / (steps - i + 1)) + (i < steps ? (Math.random() - 0.5) * 14 : 0);
      y = lerp(v.y - 10, ty, k);
      this.bolt.lineTo(x, y);
    }
    this.bolt.strokePath();
    this.bolt.setAlpha(1);
    this.boltLife = 0.25;
    this.h.scene.cameras.main.flash(140, 200, 215, 255, false);
    this.h.fx.burst(tx, ty, '#fff6c8', 10, { speed: 50, up: 30, add: true });
  }

  destroy() {
    this.reset();
    for (const p of this.pool) p.destroy();
    this.pool = [];
    this.bolt.destroy();
  }
}
