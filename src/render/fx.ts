import Phaser from 'phaser';
import { texDot, texIcon } from './tex';

/** 가벼운 자체 파티클 — 개수와 수명 제어가 쉬움 */
interface P {
  img: Phaser.GameObjects.Image;
  vx: number;
  vy: number;
  ax: number;
  ay: number;
  life: number;
  max: number;
  grow: number;
  fade: boolean;
  spin: number;
  baseScale: number;
}

export const FONT = 'Galmuri9, Galmuri11, monospace';

export class Fx {
  private ps: P[] = [];
  private pool: Phaser.GameObjects.Image[] = [];
  enabled = true;
  low = false;
  floaters = true;

  constructor(private scene: Phaser.Scene, private depth = 900000) {}

  get count() {
    return this.ps.length;
  }

  spawn(x: number, y: number, key: string, o: Partial<Omit<P, 'img'>> & { add?: boolean; tint?: number; scale?: number; alpha?: number; depth?: number } = {}) {
    if (!this.enabled) return;
    if (this.ps.length > (this.low ? 120 : 400)) return;
    let img = this.pool.pop();
    if (!img) img = this.scene.add.image(x, y, key);
    else img.setTexture(key).setPosition(x, y).setVisible(true).setActive(true);
    img.setDepth(o.depth ?? this.depth);
    img.setBlendMode(o.add ? Phaser.BlendModes.ADD : Phaser.BlendModes.NORMAL);
    img.setAlpha(o.alpha ?? 1);
    img.setScale(o.scale ?? 1);
    img.setRotation(0);
    if (o.tint !== undefined) img.setTint(o.tint);
    else img.clearTint();
    const max = o.max ?? o.life ?? 1;
    this.ps.push({ img, vx: o.vx ?? 0, vy: o.vy ?? 0, ax: o.ax ?? 0, ay: o.ay ?? 0, life: max, max, grow: o.grow ?? 0, fade: o.fade ?? true, spin: o.spin ?? 0, baseScale: o.scale ?? 1 });
  }

  /** 색 점 폭발 */
  burst(x: number, y: number, color: string, n: number, o: { speed?: number; up?: number; gravity?: number; size?: number; life?: number; add?: boolean; depth?: number } = {}) {
    if (!this.enabled) return;
    const k = this.low ? Math.ceil(n / 2) : n;
    const key = texDot(color, o.size ?? 2);
    for (let i = 0; i < k; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (o.speed ?? 40) * (0.4 + Math.random() * 0.8);
      this.spawn(x, y, key, {
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp * 0.6 - (o.up ?? 30),
        ay: o.gravity ?? 80,
        max: (o.life ?? 0.7) * (0.6 + Math.random() * 0.6),
        add: o.add,
        depth: o.depth,
      });
    }
  }

  smoke(x: number, y: number, light = false, depth?: number) {
    if (!this.enabled) return;
    const key = texDot(light ? '#eef4fa' : '#8a8a9a', 4 + Math.floor(Math.random() * 2) * 2, true);
    this.spawn(x + (Math.random() - 0.5) * 2, y, key, {
      vx: 4 + Math.random() * 4,
      vy: -10 - Math.random() * 6,
      ax: 2,
      max: light ? 1.4 : 2.2,
      grow: light ? 0.9 : 1.2,
      alpha: light ? 0.7 : 0.55,
      depth,
    });
  }

  sparkle(x: number, y: number, color = '#ffffff', n = 6, spread = 10, depth?: number) {
    if (!this.enabled) return;
    const key = texDot(color, 2);
    for (let i = 0; i < (this.low ? Math.ceil(n / 2) : n); i++) {
      this.spawn(x + (Math.random() - 0.5) * spread * 2, y + (Math.random() - 0.5) * spread, key, {
        vy: -8 - Math.random() * 10,
        max: 0.6 + Math.random() * 0.6,
        add: true,
        depth,
      });
    }
  }

  icon(x: number, y: number, name: string, depth?: number) {
    if (!this.floaters) return;
    this.spawn(x, y, texIcon(name), { vy: -16, ay: 6, max: 1.3, depth: depth ?? this.depth + 2 });
  }

  /** 떠오르는 글자 */
  text(x: number, y: number, str: string, color = '#ffffff', o: { size?: number; dur?: number; rise?: number; icon?: string } = {}) {
    if (!this.floaters) return;
    const t = this.scene.add
      .text(x, y, str, { fontFamily: FONT, fontSize: `${o.size ?? 10}px`, color, stroke: '#0d0b1c', strokeThickness: 3, resolution: 2 })
      .setOrigin(0.5, 1)
      .setDepth(this.depth + 5);
    let ic: Phaser.GameObjects.Image | null = null;
    if (o.icon) {
      ic = this.scene.add.image(x - t.width / 2 - 6, y - 5, texIcon(o.icon)).setDepth(this.depth + 5);
    }
    const targets = ic ? [t, ic] : [t];
    this.scene.tweens.add({ targets, y: `-=${o.rise ?? 18}`, duration: (o.dur ?? 1.1) * 1000, ease: 'Cubic.easeOut' });
    this.scene.tweens.add({
      targets,
      alpha: 0,
      delay: (o.dur ?? 1.1) * 600,
      duration: (o.dur ?? 1.1) * 400,
      onComplete: () => targets.forEach((g) => g.destroy()),
    });
  }

  update(dt: number) {
    for (let i = this.ps.length - 1; i >= 0; i--) {
      const p = this.ps[i];
      p.life -= dt;
      if (p.life <= 0) {
        p.img.setVisible(false).setActive(false);
        this.pool.push(p.img);
        this.ps.splice(i, 1);
        continue;
      }
      p.vx += p.ax * dt;
      p.vy += p.ay * dt;
      p.img.x += p.vx * dt;
      p.img.y += p.vy * dt;
      const t = 1 - p.life / p.max;
      if (p.grow) p.img.setScale(p.baseScale * (1 + p.grow * t));
      if (p.fade) p.img.setAlpha((p.img.alpha > 0 ? Math.min(1, p.life / (p.max * 0.5)) : 0) * (p.grow ? 0.6 : 1));
      if (p.spin) p.img.rotation += p.spin * dt;
    }
  }

  clear() {
    for (const p of this.ps) {
      p.img.setVisible(false).setActive(false);
      this.pool.push(p.img);
    }
    this.ps = [];
  }
}
