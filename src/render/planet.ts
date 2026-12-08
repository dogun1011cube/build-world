import Phaser from 'phaser';
import type { App } from '../app';
import { GRID, CENTER, type TileInfo } from '../core/managers/planet';
import type { BuildingInst, PlanetState, SlimeInst } from '../core/state';
import { BUILDINGS, type BuildingId } from '../data/buildings';
import { BIOMES } from '../data/planets';
import { SLIMES } from '../data/slimes';
import { RESOURCES, fmt, type ResourceId } from '../data/resources';
import { tierOf } from '../art/buildings';
import {
  texTile, texCliff, texDeco, texDeposit, texBuilding, texScaffold, texBlades, texRocket, texSlime,
  texShadow, texHalo, texDot, texIcon, texShip, texOrnament, WATER_FRAMES, texPirate, type BuildingSprite,
} from './tex';
import { Fx } from './fx';
import { WeatherFx } from './weather';
import { ORNAMENTS, TOOLS, type OrnId, type TerraTool } from '../data/terra';
import type { Fragment } from '../core/managers/life';

const GROUND = -200000;
const OBJ = 0;
const UI = 800000;

/** 타일 좌표 → 월드 좌표 (타일 꼭짓점 기준) */
export function W(x: number, y: number): [number, number] {
  return [(x - y) * 16, (x + y) * 8];
}

interface BView {
  inst: BuildingInst;
  /** 그릴 때의 위치 — inst는 같은 객체라 이동하면 함께 바뀌므로 따로 기억 */
  bx: number;
  by: number;
  img: Phaser.GameObjects.Image;
  glow: Phaser.GameObjects.Image | null;
  spr: BuildingSprite;
  tier: number;
  built: boolean;
  scaffold: Phaser.GameObjects.Image | null;
  bar: Phaser.GameObjects.Graphics | null;
  blades: Phaser.GameObjects.Image | null;
  alert: Phaser.GameObjects.Image | null;
  alertK: string;
  extra: Phaser.GameObjects.Image | null;
  lights: Phaser.GameObjects.Image[];
  smokeT: number;
  phase: number;
  /** 밤에 켜지는 창문 불빛 */
  night: Phaser.GameObjects.Image | null;
}

interface SView {
  s: SlimeInst;
  img: Phaser.GameObjects.Image;
  shadow: Phaser.GameObjects.Image;
  fx: number;
  fy: number;
  sx: number;
  sy: number;
  tx: number;
  ty: number;
  hop: number;
  hopDur: number;
  hopH: number;
  prep: number;
  land: number;
  wait: number;
  blink: number;
  float: boolean;
  workT: number;
  goal: { x: number; y: number } | null;
  key: string;
  happy: number;
  /** 배치된 건물 안에 들어가 있음 */
  inside: boolean;
  /** 들어가기·나오기·문 앞에 나오기 애니메이션 중 */
  anim: boolean;
  /** 머리 위 아이콘 (우산·Zz) */
  over: Phaser.GameObjects.Image | null;
  overKey: string;
}

interface GroundObj {
  img: Phaser.GameObjects.Image;
  glow: Phaser.GameObjects.Image | null;
  t: TileInfo;
  phase: number;
  /** 어떤 그림인지 — 바뀌면 다시 그림 */
  key: string;
  /** 밤에만 켜지는 불빛 */
  light: boolean;
}

const FLOATERS = new Set(['gravity', 'cosmic', 'nebula', 'galaxy']);

export class PlanetScene extends Phaser.Scene {
  app!: App;
  fx!: Fx;
  private ground: Phaser.GameObjects.GameObject[] = [];
  private water: { img: Phaser.GameObjects.Image; t: TileInfo }[] = [];
  /** 타일 번호 → 바닥 그림 (꾸미기로 한 칸만 바뀔 때 사용) */
  private groundAt = new Map<number, Phaser.GameObjects.Image>();
  private decos = new Map<number, GroundObj>();
  private views = new Map<number, BView>();
  private slimes = new Map<number, SView>();
  private wild: { img: Phaser.GameObjects.Image; shadow: Phaser.GameObjects.Image; bubble: Phaser.GameObjects.Image; t: number; x: number; y: number } | null = null;
  private waterFrame = 0;
  private waterT = 0;
  private tt = 0;
  private planetId = '';
  private radiusShown = 0;
  private gfx!: Phaser.GameObjects.Graphics;
  private ghost: Phaser.GameObjects.Image | null = null;
  private ghostGlow: Phaser.GameObjects.Image | null = null;
  private ghostLabel!: Phaser.GameObjects.Text;
  private hoverTile: { x: number; y: number } | null = null;
  private selArrow!: Phaser.GameObjects.Image;
  private halo: Phaser.GameObjects.Image | null = null;
  private underRocks: { img: Phaser.GameObjects.Image; by: number; ph: number }[] = [];
  private spawnAt: { x: number; y: number; burst?: string } | null = null;
  // 카메라
  private cx = 0;
  /** 오른쪽 패널 폭 (현재/목표) */
  private padR = 0;
  private padTarget = 0;
  private cy = 0;
  private zoom = 3;
  private targetZoom = 3;
  // 입력
  private downs = new Map<number, { x: number; y: number; sx: number; sy: number }>();
  private dragging = false;
  private pinch: { d: number; zoom: number; mx: number; my: number } | null = null;
  private unsub: (() => void)[] = [];
  private bladeFrame = 0;
  private bladeT = 0;
  private prodT = 0;
  private keys: Record<string, Phaser.Input.Keyboard.Key> = {};
  private weatherFx!: WeatherFx;
  private frags = new Map<number, { f: Fragment; img: Phaser.GameObjects.Image; glow: Phaser.GameObjects.Image; t: number; landed: boolean }>();

  constructor() {
    super({ key: 'planet' });
  }

  init(data: { app: App }) {
    this.app = data.app;
  }

  /** 그리는 대상 — 친구 행성을 구경 중이면 그 임시 코어 */
  get core() {
    return this.app.viewCore;
  }

  get planet(): PlanetState {
    return this.core.planets.active;
  }

  create() {
    this.cameras.main.setBackgroundColor('rgba(0,0,0,0)');
    this.fx = new Fx(this, UI - 10);
    this.applySettings();
    this.gfx = this.add.graphics().setDepth(UI);
    this.ghostLabel = this.add
      .text(0, 0, '', { fontFamily: 'Galmuri11, monospace', fontSize: '12px', color: '#ffffff', stroke: '#0d0b1c', strokeThickness: 3, resolution: 1, align: 'center' })
      .setOrigin(0.5, 1)
      .setDepth(UI + 3)
      .setVisible(false);
    this.selArrow = this.add.image(0, 0, this.arrowTex()).setDepth(UI + 2).setVisible(false);
    this.weatherFx = new WeatherFx({
      scene: this,
      core: this.core,
      fx: this.fx,
      viewRect: () => {
        const [x0, y0] = this.toWorld(0, 0);
        const [x1, y1] = this.toWorld(this.scale.width, this.scale.height);
        return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
      },
      randomGround: () => {
        const p = this.planet;
        const tiles = this.core.planets.tiles(p).filter((t) => t.d <= p.radius - 0.5 && this.core.planets.isLand(p, t));
        if (!tiles.length) return null;
        const t = tiles[Math.floor(Math.random() * tiles.length)];
        return W(t.x + 0.5, t.y + 0.5);
      },
      tintBelow: UI - 100,
      depth: UI - 20,
    });
    this.rebuildAll();
    this.resetCamera(true);
    this.setupInput();

    // 내 코어의 사건 — 친구 행성을 구경하는 동안에는 화면에 반영하지 않음 (돌아오면 통째로 다시 그림)
    const real = this.app.core.events;
    const ev = { on: (n: Parameters<typeof real.on>[0], h: (p?: any) => void) => real.on(n, (p?: unknown) => { if (!this.app.visit) h(p); }) };
    const a = this.app;
    this.unsub.push(
      a.on('visit', () => {
        this.rebuildAll();
        this.resetCamera(true);
      }),
      ev.on('planet', () => {
        this.rebuildAll();
        this.resetCamera(true);
      }),
      ev.on('planetExpanded', (p: { planet: string; tiles: number[] }) => {
        if (p.planet !== this.planet.id) return;
        this.buildTerrain(new Set(p.tiles));
        this.syncBuildings();
        this.resetCamera(false);
      }),
      ev.on('terrain', (p: { planet: string; tiles: number[] }) => {
        if (p.planet !== this.planet.id) return;
        this.onTerrain(p.tiles);
      }),
      ev.on('raid', (r: { phase: string; planet?: string; won?: boolean; ships?: number }) => this.onRaid(r)),
      ev.on('buildingPlaced', (p: { planet: string; building: BuildingInst; moved?: boolean }) => {
        if (p.planet !== this.planet.id) return;
        this.refreshDecos();
        this.syncBuildings();
        const v = this.views.get(p.building.id);
        if (v) this.dust(p.building, 14);
        if (!p.moved) this.app.sfx.play('place');
      }),
      ev.on('buildingRemoved', (p: { planet: string; building: BuildingInst; moved?: boolean }) => {
        if (p.planet !== this.planet.id) return;
        this.syncBuildings();
        if (!p.moved) this.dust(p.building, 18);
      }),
      ev.on('buildingUpgraded', (p: { planet: string; building: BuildingInst }) => {
        if (p.planet !== this.planet.id) return;
        this.syncBuildings();
        const v = this.views.get(p.building.id);
        if (v) {
          this.pop(v.img);
          const [x, y] = this.bTop(v);
          this.fx.sparkle(x, y + 10, '#ffd56a', 14, 14);
          this.fx.text(x, y, `Lv.${p.building.level}`, '#ffd56a', { size: 10 });
        }
      }),
      ev.on('buildingDone', (p: { planet: string; building: BuildingInst }) => {
        if (p.planet !== this.planet.id) return;
        this.syncBuildings();
        const v = this.views.get(p.building.id);
        if (v) {
          this.pop(v.img);
          const [x, y] = this.bTop(v);
          this.fx.sparkle(x, y + 14, '#ffffff', 12, 14);
          this.dust(p.building, 8);
        }
      }),
      ev.on('buildings', () => this.syncBuildings()),
      ev.on('slimes', () => this.syncSlimes()),
      ev.on('slimeAdded', (p: { slime: SlimeInst; isNew: boolean; source?: string }) => {
        if (p.slime.planet !== this.planet.id) return;
        if (!this.spawnAt) {
          const nest = this.planet.buildings.find((b) => b.type === 'nursery' && b.progress >= 1) ?? this.planet.buildings.find((b) => b.type === 'nest');
          if (nest && p.source === 'hatch') this.spawnAt = { x: nest.x + 0.5, y: nest.y + 1.6, burst: '#fff4e0' };
        }
        this.syncSlimes();
      }),
      ev.on('slimeEvolved', (s: SlimeInst) => {
        const v = this.slimes.get(s.id);
        if (!v) return;
        this.syncSlimes();
        const [x, y] = W(v.fx, v.fy);
        this.fx.burst(x, y - 10, '#ffd56a', 26, { speed: 60, up: 40, add: true });
        this.fx.burst(x, y - 10, '#ffffff', 16, { speed: 40, up: 30, add: true });
        this.cameras.main.flash(250, 255, 240, 200, false);
      }),
      ev.on('slimeRemoved', (s: SlimeInst) => {
        const v = this.slimes.get(s.id);
        if (v) {
          const [x, y] = W(v.fx, v.fy);
          this.fx.burst(x, y - 8, SLIMES[s.species].colors[1], 16, { speed: 40, up: 30 });
        }
        this.syncSlimes();
      }),
      ev.on('gather', (p: { x: number; y: number; got: Partial<Record<ResourceId, number>> }) => this.onGather(p)),
      ev.on('wild', () => this.syncWild()),
      ev.on('fragment', (e?: { spawned?: Fragment; collected?: Fragment; got?: Partial<Record<ResourceId, number>> }) => this.onFragment(e)),
      ev.on('slimePlay', (e: { a: number; b: number }) => this.onPlay(e.a, e.b)),
      ev.on('snack', (s: SlimeInst) => {
        const v = this.slimes.get(s.id);
        if (!v || v.inside || !v.img.visible) return;
        v.happy = 1;
        const [x, y] = W(v.fx, v.fy);
        this.fx.spawn(x, y - 26, texIcon('heart'), { vy: -22, max: 0.9 });
      }),
      ev.on('stage', () => this.celebrate()),
      ev.on('expedition', () => this.launchRocket()),
      ev.on('settings', () => this.applySettings()),
      ev.on('mega', () => undefined),
      a.on('mode', () => this.onMode()),
      a.on('select', (id: number | null) => {
        this.drawOverlay();
        if (id == null) return;
        const b = this.planet.buildings.find((o) => o.id === id);
        if (!b) return;
        let k = 0;
        for (const v of this.slimes.values()) if (v.s.building === id && v.inside) this.peekSlime(v, b, 120 * k++);
      }),
      a.on('focus', (t: { x: number; y: number }) => this.focusTile(t.x, t.y)),
      a.on('panel', (w: number) => (this.padTarget = w || 0)),
      a.on('view', (v: string) => this.onView(v)),
    );
    this.events.once('shutdown', () => this.unsub.forEach((u) => u()));
    this.scale.on('resize', this.onResize, this);
  }

  private applySettings() {
    const s = this.core.state.settings;
    this.fx.low = s.particles === 'low';
    this.fx.floaters = s.floaters;
  }

  private arrowTex(): string {
    const key = 'ui:arrow';
    if (!this.textures.exists(key)) {
      const c = document.createElement('canvas');
      c.width = 9;
      c.height = 7;
      const g = c.getContext('2d')!;
      g.fillStyle = '#0d0b1c';
      g.fillRect(0, 0, 9, 3);
      g.fillRect(1, 3, 7, 1);
      g.fillRect(2, 4, 5, 1);
      g.fillRect(3, 5, 3, 1);
      g.fillRect(4, 6, 1, 1);
      g.fillStyle = '#ffd56a';
      g.fillRect(1, 1, 7, 1);
      g.fillRect(2, 2, 5, 1);
      g.fillRect(3, 3, 3, 1);
      g.fillRect(4, 4, 1, 1);
      this.textures.addCanvas(key, c);
    }
    return key;
  }

  // ───────────────────────── 지형 ─────────────────────────

  private rebuildAll() {
    this.planetId = this.planet.id;
    for (const v of this.views.values()) this.destroyView(v);
    this.views.clear();
    for (const v of this.slimes.values()) this.destroySlime(v);
    this.slimes.clear();
    this.fx.clear();
    this.weatherFx?.reset();
    for (const fv of this.frags.values()) {
      fv.img.destroy();
      fv.glow.destroy();
    }
    this.frags.clear();
    this.cargo?.img.destroy();
    this.cargo = null;
    this.cargoT = 6 + Math.random() * 6;
    for (const pr of this.pirates) pr.img.destroy();
    this.pirates = [];
    this.battle = null;
    this.beams = [];
    this.buildTerrain();
    this.syncBuildings();
    this.syncSlimes();
    this.syncWild();
    this.onFragment();
    this.drawOverlay();
  }

  private land(p: PlanetState, x: number, y: number) {
    const t = this.core.planets.tile(p, x, y);
    return !!t && t.d <= p.radius;
  }

  private cliffDepth(p: PlanetState, t: TileInfo): number {
    const R = p.radius;
    const raw = 10 + (R * 1.7 - Math.abs(t.x - t.y) * 1.15) * 5.2 + (t.variant % 2) * 4;
    return Math.max(8, Math.min(72, Math.round(raw / 4) * 4));
  }

  buildTerrain(fresh?: Set<number>) {
    for (const g of this.ground) g.destroy();
    this.ground = [];
    this.water = [];
    this.groundAt.clear();
    for (const d of this.decos.values()) {
      d.img.destroy();
      d.glow?.destroy();
    }
    this.decos.clear();
    for (const r of this.underRocks) r.img.destroy();
    this.underRocks = [];
    const p = this.planet;
    const biome = BIOMES[p.biome];
    this.radiusShown = p.radius;
    const tiles = this.core.planets.tiles(p);
    // 섬 아래 은은한 광채
    const [hx, hy] = W(CENTER + 0.5, CENTER + 0.5);
    this.halo?.destroy();
    const hr = 48;
    this.halo = this.add
      .image(hx, hy + p.radius * 5, texHalo(hr, biome.sphere[3], 0.9))
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0.22)
      .setScale((p.radius * 16 * 2.1) / hr, (p.radius * 16 * 1.5) / hr)
      .setDepth(GROUND - 1000);
    // 섬 아래 떠다니는 바위
    const rnd = Phaser.Math.RND;
    rnd.sow([String(p.seed)]);
    for (let i = 0; i < 6 + Math.round(p.radius); i++) {
      const a = rnd.realInRange(0.15, Math.PI - 0.15);
      const r = p.radius * 16 * rnd.realInRange(0.5, 1.1);
      const x = hx + Math.cos(a) * r * 1.4;
      const y = hy + 40 + Math.sin(a) * r * 0.6 + rnd.realInRange(20, 60);
      const size = rnd.pick([2, 3, 3, 4]);
      const key = texDot(rnd.pick(biome.cliff.slice(0, 3)), size * 2);
      const img = this.add.image(x, y, key).setDepth(GROUND - 500).setAlpha(0.9);
      this.underRocks.push({ img, by: y, ph: rnd.realInRange(0, 6) });
    }

    for (const t of tiles) {
      if (t.d > p.radius) continue;
      const [wx, wy] = W(t.x, t.y);
      const kind = t.water ? 'water' : t.terrain;
      const tex = texTile(kind, t.variant, 0);
      const img = this.add.image(wx - 16, wy, tex.key).setOrigin(0, 0).setDepth(GROUND + (t.x + t.y) * 10);
      this.ground.push(img);
      this.groundAt.set(t.idx, img);
      if (t.water) this.water.push({ img, t });
      const objs: Phaser.GameObjects.Image[] = [img];
      if (!this.land(p, t.x, t.y + 1)) {
        const c = this.add
          .image(wx - 16, wy + 8, texCliff(p.biome, 'L', this.cliffDepth(p, t), t.variant, kind))
          .setOrigin(0, 0)
          .setDepth(GROUND + (t.x + t.y) * 10 + 5);
        this.ground.push(c);
        objs.push(c);
      }
      if (!this.land(p, t.x + 1, t.y)) {
        const c = this.add
          .image(wx, wy + 8, texCliff(p.biome, 'R', this.cliffDepth(p, t), (t.variant + 1) % 4, kind))
          .setOrigin(0, 0)
          .setDepth(GROUND + (t.x + t.y) * 10 + 5);
        this.ground.push(c);
        objs.push(c);
      }
      if (fresh?.has(t.idx)) {
        for (const o of objs) {
          const ty = o.y;
          o.y += 40;
          o.alpha = 0;
          this.tweens.add({ targets: o, y: ty, alpha: 1, duration: 500 + Math.random() * 400, delay: Math.random() * 500, ease: 'Back.easeOut' });
        }
      }
    }
    this.refreshDecos(fresh);
  }

  private refreshDecos(fresh?: Set<number>) {
    const p = this.planet;
    const occ = this.core.planets.occupancy(p);
    const want = new Set<number>();
    const tiles = this.core.planets.tiles(p);
    const keyOf = (t: TileInfo) => (t.dep ? `dep:${t.dep}` : t.orn ? `orn:${t.orn}` : `deco:${t.deco}`);
    for (const t of tiles) {
      if (t.d > p.radius || occ.has(t.idx)) continue;
      if (t.dep || t.orn || this.core.planets.hasDeco(p, t)) want.add(t.idx);
    }
    for (const [idx, d] of this.decos) {
      if (!want.has(idx) || d.key !== keyOf(tiles[idx])) {
        this.fx.burst(d.img.x, d.img.y - 6, '#7a6a4a', 6, { speed: 30 });
        d.img.destroy();
        d.glow?.destroy();
        this.decos.delete(idx);
      }
    }
    for (const idx of want) {
      if (this.decos.has(idx)) continue;
      const t = tiles[idx];
      const spr = t.dep ? texDeposit(t.dep, t.variant) : t.orn ? texOrnament(t.orn) : texDeco(t.deco!, t.variant);
      const [wx, wy] = W(t.x + 0.5, t.y + 0.5);
      const depth = OBJ + (t.x + t.y + 1) * 10;
      const img = this.add.image(wx, wy, spr.key).setOrigin(spr.ox, spr.oy).setDepth(depth);
      const glow = spr.glow ? this.add.image(wx, wy, spr.glow).setOrigin(spr.ox, spr.oy).setDepth(depth + 1).setBlendMode(Phaser.BlendModes.ADD) : null;
      if (fresh?.has(idx)) {
        img.setScale(0);
        this.tweens.add({ targets: img, scale: 1, duration: 400, delay: 600 + Math.random() * 400, ease: 'Back.easeOut' });
      }
      const light = !!t.orn && !!ORNAMENTS[t.orn].light;
      if (light) glow?.setName('lit');
      if (t.orn && !fresh?.has(idx) && !this.core.state.settings.reduceMotion) {
        img.setScale(0.3);
        this.tweens.add({ targets: img, scale: 1, duration: 320, ease: 'Back.easeOut' });
      }
      this.decos.set(idx, { img, glow, t, phase: Math.random() * 6, key: keyOf(t), light });
    }
  }

  /** 꾸미기로 몇 칸만 바뀌었을 때 — 바닥 그림만 바꾸고 장식을 다시 맞춤 */
  private onTerrain(idxs: number[]) {
    const p = this.planet;
    const tiles = this.core.planets.tiles(p);
    for (const idx of idxs) {
      const t = tiles[idx];
      const img = this.groundAt.get(idx);
      // 섬 가장자리(절벽이 붙은 칸)는 절벽 색도 바뀌므로 통째로 다시 그림
      if (!img || !this.land(p, t.x, t.y + 1) || !this.land(p, t.x + 1, t.y)) {
        this.buildTerrain();
        this.syncBuildings();
        return;
      }
      const kind = t.water ? 'water' : t.terrain;
      img.setTexture(texTile(kind, t.variant, t.water ? this.waterFrame : 0).key);
      this.water = this.water.filter((w) => w.img !== img);
      if (t.water) this.water.push({ img, t });
      const [x, y] = W(t.x + 0.5, t.y + 0.5);
      if (this.fx.enabled) this.fx.burst(x, y - 2, t.water ? '#94e0ff' : t.terrain === 'road' ? '#d8c8a4' : '#9cff8a', 6, { speed: 26, up: 20 });
    }
    this.refreshDecos();
  }

  // ───────────────────────── 건물 ─────────────────────────

  private bTop(v: BView): [number, number] {
    return [v.img.x, v.img.y + v.spr.meta.top];
  }

  syncBuildings() {
    const p = this.planet;
    if (p.id !== this.planetId) return;
    const seen = new Set<number>();
    for (const b of p.buildings) {
      seen.add(b.id);
      let v = this.views.get(b.id);
      const tier = tierOf(b.level);
      const built = b.progress >= 1;
      if (v && (v.tier !== tier || v.bx !== b.x || v.by !== b.y || v.built !== built || v.inst.type !== b.type)) {
        this.destroyView(v);
        v = undefined;
      }
      if (!v) {
        v = this.makeView(b, tier, built);
        this.views.set(b.id, v);
      }
      v.inst = b;
    }
    for (const [id, v] of this.views) {
      if (!seen.has(id)) {
        this.destroyView(v);
        this.views.delete(id);
      }
    }
    this.drawOverlay();
  }

  private makeView(b: BuildingInst, tier: number, built: boolean): BView {
    const def = BUILDINGS[b.type];
    const s = def.size;
    const spr = texBuilding(b.type, tier);
    const [wx, wy] = W(b.x + s, b.y + s);
    const depth = OBJ + (b.x + b.y + s) * 10 + 2;
    const img = this.add.image(wx, wy, spr.key).setOrigin(spr.ox, spr.oy).setDepth(depth);
    const v: BView = { inst: b, bx: b.x, by: b.y, img, glow: null, spr, tier, built, scaffold: null, bar: null, blades: null, alert: null, alertK: '', extra: null, lights: [], smokeT: Math.random() * 2, phase: Math.random() * 6, night: null };
    if (!built) {
      img.setAlpha(0.85);
      const sc = texScaffold(s);
      v.scaffold = this.add.image(wx, wy, sc.key).setOrigin(sc.ox, sc.oy).setDepth(depth + 1);
      v.bar = this.add.graphics().setDepth(UI - 20);
      this.updateConstruction(v);
    } else {
      v.glow = this.add.image(wx, wy, spr.glow!).setOrigin(spr.ox, spr.oy).setDepth(depth + 1).setBlendMode(Phaser.BlendModes.ADD);
      const m = spr.meta;
      v.night = this.add.image(wx, wy + m.top * 0.45, texHalo(Math.round(9 + s * 5), '#ffcf8a', 0.9)).setDepth(depth + 1.4).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0);
      if (b.type === 'windTurbine' && m.hub) {
        v.blades = this.add.image(wx + m.hub[0], wy + m.hub[1], texBlades(0)).setDepth(depth + 1.5);
      }
      for (const [lx, ly, c] of m.lights) {
        v.lights.push(this.add.image(wx + lx, wy + ly, texDot(c, 3, true)).setDepth(depth + 1.6).setBlendMode(Phaser.BlendModes.ADD));
      }
      if (b.type === 'orbitalElevator') {
        v.extra = this.add.image(wx, wy - 30, texDot('#7ff0ff', 4)).setDepth(depth + 1.7);
      }
      if (b.type === 'spaceport' && m.pad) {
        v.extra = this.add.image(wx + m.pad[0], wy + m.pad[1], texRocket()).setOrigin(0.5, 1).setDepth(depth + 1.7);
      }
    }
    return v;
  }

  private updateConstruction(v: BView) {
    const p = Math.max(0.02, v.inst.progress);
    const h = v.spr.h;
    const top = Math.floor(h * (1 - p));
    v.img.setCrop(0, top, v.spr.w, h - top);
    if (v.bar) {
      const [x, y] = [v.img.x, v.img.y - 10 - BUILDINGS[v.inst.type].size * 8];
      v.bar.clear();
      v.bar.fillStyle(0x0d0b1c, 0.9).fillRect(x - 13, y - 1, 26, 5);
      v.bar.fillStyle(0x2d596a, 1).fillRect(x - 12, y, 24, 3);
      v.bar.fillStyle(0x7ff0ff, 1).fillRect(x - 12, y, Math.round(24 * v.inst.progress), 3);
    }
  }

  private destroyView(v: BView) {
    v.img.destroy();
    v.glow?.destroy();
    v.scaffold?.destroy();
    v.bar?.destroy();
    v.blades?.destroy();
    v.alert?.destroy();
    v.extra?.destroy();
    v.night?.destroy();
    for (const l of v.lights) l.destroy();
  }

  private pop(img: Phaser.GameObjects.Image) {
    if (this.core.state.settings.reduceMotion) return;
    this.tweens.add({ targets: img, scaleY: { from: 0.8, to: 1 }, scaleX: { from: 1.15, to: 1 }, duration: 380, ease: 'Back.easeOut' });
  }

  private dust(b: BuildingInst, n: number) {
    const s = BUILDINGS[b.type].size;
    const [x, y] = W(b.x + s / 2, b.y + s / 2);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      this.fx.spawn(x + Math.cos(a) * s * 10, y + Math.sin(a) * s * 5, texDot('#c8b490', 4, true), {
        vx: Math.cos(a) * 20,
        vy: Math.sin(a) * 8 - 6,
        max: 0.8,
        grow: 1.2,
        alpha: 0.7,
      });
    }
  }

  // ───────────────────────── 슬라임 ─────────────────────────

  syncSlimes() {
    const p = this.planet;
    const list = this.core.slimes.on(p);
    const seen = new Set<number>();
    for (const s of list) {
      seen.add(s.id);
      let v = this.slimes.get(s.id);
      const key = `${s.species}:${s.evo}`;
      if (v && v.key !== key) {
        v.key = key;
        v.s = s;
      }
      if (!v) {
        v = this.makeSlime(s);
        this.slimes.set(s.id, v);
      }
      v.s = s;
    }
    for (const [id, v] of this.slimes) {
      if (!seen.has(id)) {
        this.destroySlime(v);
        this.slimes.delete(id);
      }
    }
  }

  private destroySlime(v: SView) {
    this.tweens.killTweensOf(v.img);
    this.tweens.killTweensOf(v.shadow);
    v.img.destroy();
    v.shadow.destroy();
    v.over?.destroy();
  }

  /** 슬라임이 배치된 건물 (이 행성에 있을 때) */
  private workplace(v: SView): BuildingInst | undefined {
    if (v.s.building === null) return undefined;
    return this.planet.buildings.find((o) => o.id === v.s.building);
  }

  /** 건물 입구 — 화면 앞쪽(아래)의 빈 칸을 우선 */
  private doorOf(b: BuildingInst): { x: number; y: number } | null {
    const p = this.planet;
    const size = BUILDINGS[b.type].size;
    const cands = this.core.planets.neighbors(p, b.x, b.y, size).filter((t) => this.walkable(p, t.x, t.y));
    if (!cands.length) return null;
    cands.sort((a, c) => c.x + c.y - (a.x + a.y));
    const t = cands[Math.floor(Math.random() * Math.min(2, cands.length))];
    return { x: t.x + 0.35 + Math.random() * 0.3, y: t.y + 0.35 + Math.random() * 0.3 };
  }

  /** 건물 안으로 들어감 */
  private enterBuilding(v: SView, b: BuildingInst) {
    v.anim = true;
    v.goal = null;
    const size = BUILDINGS[b.type].size;
    const [cx, cy] = W(b.x + size / 2, b.y + size / 2);
    const [x, y] = W(v.fx, v.fy);
    this.fx.burst(x, y - 4, '#ffffff', 5, { speed: 18, up: 10 });
    this.tweens.add({
      targets: v.img,
      x: x + (cx - x) * 0.4,
      y: y + (cy - y) * 0.4 - 4,
      scale: 0.35,
      alpha: 0,
      duration: 340,
      ease: 'Quad.easeIn',
      onComplete: () => {
        v.img.setVisible(false).setScale(1).setAlpha(1);
        v.anim = false;
        v.inside = true;
        v.workT = 4 + Math.random() * 8;
      },
    });
    this.tweens.add({ targets: v.shadow, alpha: 0, duration: 260, onComplete: () => v.shadow.setVisible(false) });
  }

  /** 건물 밖으로 나옴 (배치 해제·건물 철거) */
  private exitBuilding(v: SView) {
    this.tweens.killTweensOf(v.img);
    this.tweens.killTweensOf(v.shadow);
    v.inside = false;
    v.anim = false;
    if (!this.walkable(this.planet, Math.floor(v.fx), Math.floor(v.fy))) {
      const pos = this.randomSpot({ x: v.fx, y: v.fy }, 2);
      v.fx = pos.x;
      v.fy = pos.y;
    }
    v.sx = v.tx = v.fx;
    v.sy = v.ty = v.fy;
    v.hop = -1;
    v.prep = 0;
    v.goal = null;
    v.wait = 0.5 + Math.random();
    v.img.setVisible(true).setAlpha(1).setScale(0.4);
    v.shadow.setVisible(true).setAlpha(1);
    this.placeSlime(v, 0, 0);
    this.tweens.add({ targets: v.img, scale: 1, duration: 320, ease: 'Back.easeOut' });
  }

  /** 일하던 슬라임이 잠깐 문 앞에 나와 생산물을 보여 주고 다시 들어감 */
  peekSlime(v: SView, b: BuildingInst, delay = 0) {
    if (v.anim || !v.inside) return;
    const d = this.doorOf(b);
    if (!d) return;
    v.anim = true;
    v.fx = d.x;
    v.fy = d.y;
    this.placeSlime(v, 0, 0);
    v.img.setVisible(true).setAlpha(0).setScale(0.45);
    v.shadow.setVisible(true).setAlpha(0);
    const out = BUILDINGS[b.type].produces;
    this.tweens.add({ targets: v.img, alpha: 1, scale: 1, delay, duration: 240, ease: 'Back.easeOut' });
    this.tweens.add({ targets: v.shadow, alpha: 1, delay, duration: 240 });
    this.tweens.addCounter({
      from: 0,
      to: 1,
      delay: delay + 280,
      duration: 380,
      onStart: () => {
        if (out && b.progress >= 1 && v.inside) {
          const [x, y] = W(v.fx, v.fy);
          this.fx.icon(x, y - 22, Object.keys(out)[0] as ResourceId);
        }
      },
      onUpdate: (tw) => {
        if (!v.inside || !v.anim) return; // 도중에 배치 해제됨
        const t = tw.getValue() ?? 0;
        this.placeSlime(v, Math.sin(t * Math.PI) * (this.core.state.settings.reduceMotion ? 1 : 5), t < 0.85 ? 3 : 0);
      },
      onComplete: () => {
        if (!v.inside || !v.anim) return;
        this.tweens.add({
          targets: v.img,
          alpha: 0,
          scale: 0.45,
          delay: 650,
          duration: 260,
          onComplete: () => {
            v.img.setVisible(false).setScale(1).setAlpha(1);
            v.anim = false;
          },
        });
        this.tweens.add({ targets: v.shadow, alpha: 0, delay: 650, duration: 220, onComplete: () => v.shadow.setVisible(false) });
      },
    });
  }

  private walkable(p: PlanetState, x: number, y: number) {
    const t = this.core.planets.tile(p, x, y);
    return !!t && t.d <= p.radius && !t.water && !this.core.planets.buildingAt(p, x, y);
  }

  private randomSpot(near?: { x: number; y: number }, r = 3): { x: number; y: number } {
    const p = this.planet;
    for (let i = 0; i < 40; i++) {
      const cx = near ? near.x : CENTER;
      const cy = near ? near.y : CENTER;
      const x = Math.floor(cx + (Math.random() - 0.5) * r * 2);
      const y = Math.floor(cy + (Math.random() - 0.5) * r * 2);
      if (this.walkable(p, x, y)) return { x: x + 0.2 + Math.random() * 0.6, y: y + 0.2 + Math.random() * 0.6 };
    }
    return { x: CENTER + 0.5, y: CENTER + 0.5 };
  }

  private makeSlime(s: SlimeInst): SView {
    let pos = this.spawnAt ? { x: this.spawnAt.x, y: this.spawnAt.y } : this.randomSpot();
    const burst = this.spawnAt?.burst;
    this.spawnAt = null;
    if (!this.walkable(this.planet, Math.floor(pos.x), Math.floor(pos.y))) pos = this.randomSpot(pos, 2);
    const tex = texSlime(s.species, s.evo, 0);
    const shadow = this.add.image(0, 0, texShadow(6 + s.evo, 2)).setDepth(OBJ);
    const img = this.add.image(0, 0, tex.key).setOrigin(tex.ox, tex.oy);
    const v: SView = {
      s, img, shadow, fx: pos.x, fy: pos.y, sx: pos.x, sy: pos.y, tx: pos.x, ty: pos.y,
      hop: -1, hopDur: 0.38, hopH: 5, prep: 0, land: 0, wait: Math.random() * 2, blink: 2 + Math.random() * 3,
      float: FLOATERS.has(SLIMES[s.species].shape), workT: 3 + Math.random() * 6, goal: null, key: `${s.species}:${s.evo}`, happy: 0,
      inside: false, anim: false, over: null, overKey: '',
    };
    const wb = burst ? undefined : this.workplace(v);
    if (wb && wb.progress >= 1) {
      const d = this.doorOf(wb);
      if (d) {
        v.fx = v.sx = v.tx = d.x;
        v.fy = v.sy = v.ty = d.y;
      }
      v.inside = true;
      v.workT = 2 + Math.random() * 10;
      img.setVisible(false);
      shadow.setVisible(false);
      this.placeSlime(v, 0);
      return v;
    }
    this.placeSlime(v, 0);
    if (burst) {
      const [x, y] = W(v.fx, v.fy);
      this.fx.burst(x, y - 8, burst, 18, { speed: 50, up: 40 });
      this.fx.sparkle(x, y - 10, '#ffffff', 10, 10);
      img.setScale(0);
      this.tweens.add({ targets: img, scale: 1, duration: 420, ease: 'Back.easeOut' });
    } else if (this.tt > 1) {
      img.setAlpha(0);
      this.tweens.add({ targets: img, alpha: 1, duration: 400 });
    }
    return v;
  }

  private slimeGoal(v: SView): { x: number; y: number } {
    const p = this.planet;
    const b = this.workplace(v);
    if (b) {
      const d = this.doorOf(b);
      if (d) return d;
      const s = BUILDINGS[b.type].size;
      return this.randomSpot({ x: b.x + s / 2, y: b.y + s / 2 }, 2.5);
    }
    void p;
    return this.randomSpot({ x: v.fx, y: v.fy }, 3);
  }

  private updateSlime(v: SView, dt: number) {
    this.moveSlime(v, dt);
    this.updateOver(v);
  }

  /** 밤에 밖에서 쉬는 슬라임은 제자리에서 잠듦 */
  private asleep(v: SView): boolean {
    return !v.inside && !v.anim && v.happy <= 0 && this.core.life.sleeping(v.s);
  }

  /** 머리 위 아이콘 — 자는 슬라임은 Zz, 비·눈이 오면 우산 */
  private updateOver(v: SView) {
    const visible = v.img.visible && !v.inside && v.img.alpha > 0.3;
    const asleep = visible && this.asleep(v);
    const key = !visible ? '' : asleep ? 'zz' : this.core.life.weather(this.planet).wet ? 'umbrella' : '';
    if (key !== v.overKey) {
      v.overKey = key;
      v.over?.destroy();
      v.over = key ? this.add.image(0, 0, texIcon(key)).setOrigin(key === 'zz' ? 0 : 0.5, 1).setName(key === 'zz' ? 'lit' : '') : null;
    }
    if (!v.over) return;
    const size = [1, 1.2, 1.4][v.s.evo] ?? 1;
    const top = v.img.y - 12.5 * size - (v.float ? 3 : 0);
    if (key === 'zz') {
      const k = (this.tt * 0.6 + v.s.id * 0.37) % 1;
      v.over.setPosition(v.img.x + 4 + k * 4, top - 1 - k * 7).setAlpha(Math.sin(k * Math.PI)).setDepth(v.img.depth + 0.5);
    } else {
      v.over.setPosition(v.img.x, top + 4).setAlpha(1).setDepth(v.img.depth + 0.5);
    }
  }

  private moveSlime(v: SView, dt: number) {
    const wb = this.workplace(v);
    if (v.inside) {
      if (!wb) this.exitBuilding(v);
      else {
        v.workT -= dt;
        if (v.workT <= 0) {
          v.workT = 9 + Math.random() * 12;
          if (wb.progress >= 1) this.peekSlime(v, wb);
        }
        return;
      }
    }
    if (v.anim) return;
    // 배치된 건물 입구에 도착하면 안으로 들어감
    if (wb && wb.progress >= 1 && v.goal && v.hop < 0 && v.prep <= 0 && v.land <= 0 && Math.hypot(v.goal.x - v.fx, v.goal.y - v.fy) < (v.float ? 0.15 : 0.45)) {
      this.enterBuilding(v, wb);
      return;
    }
    const reduce = this.core.state.settings.reduceMotion;
    let frame = 0;
    let h = 0;
    v.blink -= dt;
    if (v.happy > 0) v.happy -= dt;
    if (this.asleep(v) && v.hop < 0 && v.prep <= 0) {
      // 새근새근 — 숨 쉴 때마다 살짝 눌림
      v.goal = null;
      v.land = 0;
      const breath = Math.sin(this.tt * 1.6 + v.s.id) > 0.55;
      this.placeSlime(v, v.float ? 2 : 0, breath ? 1 : 4);
      return;
    }
    if (v.float) {
      // 부유형 — 부드럽게 이동
      if (!v.goal || Math.hypot(v.goal.x - v.fx, v.goal.y - v.fy) < 0.1) {
        v.wait -= dt;
        if (v.wait <= 0) {
          v.goal = this.slimeGoal(v);
          v.wait = wb ? 0.2 : 1 + Math.random() * 3;
        }
      } else {
        const dx = v.goal.x - v.fx;
        const dy = v.goal.y - v.fy;
        const d = Math.hypot(dx, dy);
        const sp = Math.min(d, dt * 0.9);
        v.fx += (dx / d) * sp;
        v.fy += (dy / d) * sp;
      }
      h = 4 + (reduce ? 0 : Math.sin(this.tt * 2.2 + v.s.id) * 2);
      frame = Math.sin(this.tt * 2.2 + v.s.id) > 0.6 ? 3 : 0;
    } else if (v.prep > 0) {
      v.prep -= dt;
      frame = 1;
      if (v.prep <= 0) v.hop = 0;
    } else if (v.hop >= 0) {
      v.hop += dt / v.hopDur;
      const t = Math.min(1, v.hop);
      v.fx = v.sx + (v.tx - v.sx) * t;
      v.fy = v.sy + (v.ty - v.sy) * t;
      h = Math.sin(t * Math.PI) * v.hopH;
      frame = t < 0.85 ? 3 : 0;
      if (t >= 1) {
        v.hop = -1;
        v.land = 0.09;
      }
    } else if (v.land > 0) {
      v.land -= dt;
      frame = 1;
    } else {
      v.wait -= dt;
      if (v.wait <= 0) {
        if (!v.goal || Math.hypot(v.goal.x - v.fx, v.goal.y - v.fy) < 0.2) {
          v.goal = this.slimeGoal(v);
          v.wait = v.s.building !== null ? 0.2 + Math.random() * 0.4 : 0.8 + Math.random() * 3.5;
          if (!wb && Math.hypot(v.goal.x - v.fx, v.goal.y - v.fy) < 0.2) v.goal = null;
        } else {
          const dx = v.goal.x - v.fx;
          const dy = v.goal.y - v.fy;
          const d = Math.hypot(dx, dy);
          const step = Math.min(d, 0.7 + Math.random() * 0.25);
          const nx = v.fx + (dx / d) * step;
          const ny = v.fy + (dy / d) * step;
          if (!this.walkable(this.planet, Math.floor(nx), Math.floor(ny))) {
            v.goal = null;
            v.wait = 0.3;
          } else {
            v.sx = v.fx;
            v.sy = v.fy;
            v.tx = nx;
            v.ty = ny;
            v.prep = reduce ? 0.01 : 0.08;
            v.hopDur = 0.34 + Math.random() * 0.08;
            v.hopH = reduce ? 1 : 4 + v.s.evo;
            v.wait = 0.05 + Math.random() * 0.25;
          }
        }
      }
      if (v.blink < 0.12) frame = 4;
      if (v.blink < 0) v.blink = 2 + Math.random() * 4;
    }
    if (v.happy > 0 && !v.float) frame = 4;
    this.placeSlime(v, h, frame);
  }

  private placeSlime(v: SView, h: number, frame = 0) {
    const [x, y] = W(v.fx, v.fy);
    const tex = texSlime(v.s.species, v.s.evo, frame);
    if (v.img.texture.key !== tex.key) v.img.setTexture(tex.key);
    v.img.setPosition(Math.round(x), Math.round(y - h));
    v.img.setDepth(OBJ + (v.fx + v.fy) * 10 + 5);
    v.shadow.setPosition(Math.round(x), Math.round(y));
    v.shadow.setDepth(OBJ + (v.fx + v.fy) * 10 + 4);
    v.shadow.setAlpha(Math.max(0.3, 1 - h / 12));
  }

  // ───────────────────────── 함께 놀기 ─────────────────────────

  private onPlay(a: number, b: number) {
    const va = this.slimes.get(a);
    const vb = this.slimes.get(b);
    if (!va || !vb || va.inside || vb.inside || va.anim || vb.anim) return;
    // 서로에게 다가가 하트를 날림
    const mx = (va.fx + vb.fx) / 2;
    const my = (va.fy + vb.fy) / 2;
    va.goal = { x: mx - 0.35, y: my };
    vb.goal = { x: mx + 0.35, y: my };
    va.wait = vb.wait = 0;
    this.later(1600, () => {
      for (const v of [va, vb]) {
        if (!this.slimes.has(v.s.id) || v.inside) continue;
        v.happy = 1.4;
        const [x, y] = W(v.fx, v.fy);
        this.fx.spawn(x, y - 24, texIcon('heart'), { vy: -20, vx: (Math.random() - 0.5) * 12, max: 1.1 });
      }
      const [x, y] = W(mx, my);
      this.fx.sparkle(x, y - 14, '#ffd56a', 6, 10);
    });
  }

  // ───────────────────────── 운석 조각 ─────────────────────────

  private fragTex(f: Fragment): string {
    return texIcon(f.kind === 'star' ? 'star' : f.kind === 'crystal' ? 'crystal' : 'minerals');
  }

  private fragColor(f: Fragment): string {
    return f.kind === 'star' ? '#ffe680' : f.kind === 'crystal' ? '#7ff0ff' : '#ffb27a';
  }

  private onFragment(e?: { spawned?: Fragment; collected?: Fragment; got?: Partial<Record<ResourceId, number>> }) {
    const p = this.planet;
    if (e?.collected) {
      const fv = this.frags.get(e.collected.id);
      if (fv) {
        const { x, y } = fv.img;
        this.fx.burst(x, y - 4, this.fragColor(fv.f), 14, { speed: 50, up: 40, add: true });
        let i = 0;
        for (const [r, v] of Object.entries(e.got ?? {})) {
          if (!v || v < 0.01) continue;
          this.fx.text(x + 4, y - 14 - i * 11, `+${fmt(v)}`, RESOURCES[r as ResourceId].color, { icon: r });
          i++;
        }
        fv.img.destroy();
        fv.glow.destroy();
        this.frags.delete(e.collected.id);
      }
    }
    const live = this.core.life.fragments.filter((f) => f.planet === p.id);
    const ids = new Set(live.map((f) => f.id));
    for (const [id, fv] of this.frags) {
      if (ids.has(id)) continue;
      this.frags.delete(id);
      this.tweens.add({ targets: [fv.img, fv.glow], alpha: 0, duration: 500, onComplete: () => [fv.img, fv.glow].forEach((o) => o.destroy()) });
    }
    for (const f of live) {
      if (this.frags.has(f.id)) continue;
      const [x, y] = W(f.x + 0.5, f.y + 0.5);
      const fresh = e?.spawned?.id === f.id && !this.core.state.settings.reduceMotion;
      const img = this.add.image(x, fresh ? y - 140 : y, this.fragTex(f)).setOrigin(0.5, 0.9).setDepth(OBJ + (f.x + f.y + 1) * 10 + 6).setName('lit');
      const glow = this.add.image(x, y - 4, texHalo(10, this.fragColor(f), 1)).setBlendMode(Phaser.BlendModes.ADD).setDepth(img.depth - 0.5).setAlpha(fresh ? 0 : 0.7);
      this.frags.set(f.id, { f, img, glow, t: fresh ? 0 : 1, landed: !fresh });
      if (fresh) img.setX(x + 70);
    }
  }

  private updateFragments(dt: number) {
    for (const fv of this.frags.values()) {
      const [x, y] = W(fv.f.x + 0.5, fv.f.y + 0.5);
      if (!fv.landed) {
        fv.t = Math.min(1, fv.t + dt / 0.55);
        const k = fv.t * fv.t;
        fv.img.setPosition(x + 70 * (1 - k), y - 140 * (1 - k));
        if (Math.random() < 0.9) this.fx.spawn(fv.img.x, fv.img.y - 4, texDot(this.fragColor(fv.f), 2), { max: 0.35, add: true, depth: UI - 12 });
        if (fv.t >= 1) {
          fv.landed = true;
          this.fx.burst(x, y - 2, this.fragColor(fv.f), 16, { speed: 60, up: 30, add: true });
          this.fx.burst(x, y, '#c8b490', 10, { speed: 30, up: 20 });
          this.app.sfx.play('place');
        }
        continue;
      }
      const left = fv.f.expires - this.core.state.time;
      fv.glow.setAlpha((0.5 + 0.3 * Math.sin(this.tt * 3 + fv.f.id)) * (left < 10 ? Math.abs(Math.sin(this.tt * 6)) : 1));
      fv.img.setY(y - Math.abs(Math.sin(this.tt * 2.2 + fv.f.id)) * 2);
      if (Math.random() < dt * 1.5) this.fx.sparkle(x, y - 8, this.fragColor(fv.f), 1, 6);
    }
  }

  // ───────────────────────── 야생 슬라임 ─────────────────────────

  private syncWild() {
    const w = this.core.state.wild;
    if (this.wild && (!w || w.planet !== this.planet.id)) {
      const old = this.wild;
      this.wild = null;
      this.tweens.add({ targets: [old.img, old.shadow, old.bubble], alpha: 0, duration: 400, onComplete: () => [old.img, old.shadow, old.bubble].forEach((o) => o.destroy()) });
    }
    if (w && w.planet === this.planet.id && !this.wild) {
      const x = w.x + 0.5;
      const y = w.y + 0.5;
      const [wx, wy] = W(x, y);
      const tex = texSlime(w.species, 0, 0);
      const img = this.add.image(wx, wy, tex.key).setOrigin(tex.ox, tex.oy).setDepth(OBJ + (x + y) * 10 + 5);
      const shadow = this.add.image(wx, wy, texShadow(6, 2)).setDepth(OBJ + (x + y) * 10 + 4);
      const bubble = this.add.image(wx, wy - 30, texIcon('heart')).setDepth(UI - 5);
      img.setAlpha(0);
      this.tweens.add({ targets: img, alpha: 1, duration: 500 });
      this.fx.sparkle(wx, wy - 10, '#ffffff', 10, 12);
      this.wild = { img, shadow, bubble, t: 0, x, y };
      this.app.sfx.play('wild');
    }
  }

  private updateWild(dt: number) {
    const w = this.wild;
    const st = this.core.state.wild;
    if (!w || !st) return;
    w.t += dt;
    const cyc = w.t % 1.6;
    const hop = cyc < 0.4 ? Math.sin((cyc / 0.4) * Math.PI) * 6 : 0;
    const frame = cyc < 0.05 || (cyc > 0.4 && cyc < 0.48) ? 1 : cyc < 0.4 ? 3 : 0;
    const [x, y] = W(w.x, w.y);
    w.img.setTexture(texSlime(st.species, 0, frame).key);
    w.img.setPosition(x, Math.round(y - hop));
    w.bubble.setPosition(x, Math.round(y - 30 - Math.sin(w.t * 3) * 2));
    // 사라지기 직전 깜빡임
    const left = st.expires - this.core.state.time;
    w.img.setAlpha(left < 8 ? 0.5 + 0.5 * Math.abs(Math.sin(w.t * 6)) : 1);
    if (Math.random() < dt * 2) this.fx.sparkle(x, y - 12, '#ffd56a', 1, 10);
  }

  // ───────────────────────── 이펙트 ─────────────────────────

  private onGather(p: { x: number; y: number; got: Partial<Record<ResourceId, number>> }) {
    const [x, y] = W(p.x + 0.5, p.y + 0.5);
    const d = this.decos.get(p.y * GRID + p.x);
    if (d && !this.core.state.settings.reduceMotion) {
      this.tweens.killTweensOf(d.img);
      d.img.setScale(1);
      this.tweens.add({ targets: d.img, scaleX: { from: 1.18, to: 1 }, scaleY: { from: 0.86, to: 1 }, duration: 260, ease: 'Back.easeOut' });
    }
    let i = 0;
    for (const [r, v] of Object.entries(p.got)) {
      if (!v || v < 0.01) continue;
      const def = RESOURCES[r as ResourceId];
      this.fx.text(x + 4, y - 16 - i * 11, `+${fmt(v)}`, def.color, { icon: r });
      this.fx.burst(x, y - 6, def.color, 6, { speed: 35, up: 35 });
      i++;
    }
  }

  private celebrate() {
    const [cx, cy] = W(CENTER + 0.5, CENTER + 0.5);
    const colors = ['#ffd56a', '#7ff0ff', '#ff8a7a', '#9cff8a', '#b896ff'];
    for (let k = 0; k < 6; k++) {
      this.later(k * 260, () => {
        const x = cx + (Math.random() - 0.5) * 160;
        const y = cy - 60 - Math.random() * 60;
        this.fx.burst(x, y, colors[k % colors.length], 30, { speed: 80, up: 10, gravity: 40, life: 1.2, add: true });
      });
    }
    this.cameras.main.flash(400, 255, 250, 220, false);
  }

  private later(ms: number, f: () => void) {
    this.laterQ.push({ at: this.tt + ms / 1000, f });
  }
  private laterQ: { at: number; f: () => void }[] = [];

  private launchRocket() {
    if (this.core.state.settings.reduceMotion) return;
    const sp = [...this.views.values()].find((v) => v.inst.type === 'spaceport' && v.built && v.extra);
    if (!sp || !sp.extra) return;
    const r = sp.extra;
    const sx = r.x;
    const sy = r.y;
    const rocket = this.add.image(sx, sy, texRocket()).setOrigin(0.5, 1).setDepth(UI - 30);
    r.setVisible(false);
    this.rockets.push({ img: rocket, t: 0, sx, sy, home: r });
  }
  private rockets: { img: Phaser.GameObjects.Image; t: number; sx: number; sy: number; home: Phaser.GameObjects.Image }[] = [];

  // ── 항로 화물선: 연결된 행성의 교역 터미널(없으면 우주항)에 가끔 내려앉아 짐을 내림
  private cargoT = 8;
  private cargo: { img: Phaser.GameObjects.Image; t: number; sx: number; sy: number; tx: number; ty: number; ex: number; ey: number; res: ResourceId; dropped: boolean } | null = null;

  private updateCargo(dt: number) {
    const c = this.cargo;
    if (c) {
      c.t += dt;
      const t = c.t;
      let x: number, y: number;
      if (t < 2.4) {
        const k = 1 - Math.pow(1 - t / 2.4, 3);
        x = c.sx + (c.tx - c.sx) * k;
        y = c.sy + (c.ty - c.sy) * k;
        c.img.setFlipX(c.tx < c.sx).setRotation((c.tx < c.sx ? -1 : 1) * 0.12 * (1 - k));
      } else if (t < 4) {
        x = c.tx;
        y = c.ty + Math.sin((t - 2.4) * 5) * 0.8;
        c.img.setRotation(0);
        // 하역 빔: 배에서 터미널로 내려가는 빛 알갱이
        if (this.fx.enabled && Math.random() < dt * 30) {
          this.fx.spawn(c.tx + (Math.random() - 0.5) * 6, c.ty + 5, texDot(Math.random() < 0.6 ? '#7ff0ff' : '#ffd56a', 2), { vy: 34, max: 0.45, add: true, depth: UI - 31 });
        }
        if (!c.dropped) {
          c.dropped = true;
          this.later(500, () => this.fx.icon(c.tx - 5, c.ty + 20, 'crate', UI - 29));
          this.later(950, () => this.fx.icon(c.tx + 6, c.ty + 18, c.res, UI - 29));
        }
      } else {
        const k = Math.pow((t - 4) / 2.4, 2);
        x = c.tx + (c.ex - c.tx) * k;
        y = c.ty + (c.ey - c.ty) * k;
        c.img.setFlipX(c.ex < c.tx).setRotation((c.ex < c.tx ? 1 : -1) * 0.15 * k);
      }
      c.img.setPosition(Math.round(x), Math.round(y));
      if (this.fx.enabled && Math.random() < dt * 14) {
        const back = c.img.flipX ? 1 : -1;
        this.fx.spawn(x + back * 9, y + 1, texDot(Math.random() < 0.5 ? '#7ff0ff' : '#ffffff', 2), { vx: back * 18, vy: 4, max: 0.35, add: true, depth: UI - 31 });
      }
      if (t > 6.4) {
        c.img.destroy();
        this.cargo = null;
      }
      return;
    }
    this.cargoT -= dt;
    if (this.cargoT > 0) return;
    this.cargoT = 20 + Math.random() * 15;
    if (this.core.state.settings.reduceMotion) return;
    const node = this.planet.nodeId;
    if (!this.core.state.routes.some((r) => r.a === node || r.b === node)) return;
    const vs = [...this.views.values()].filter((v) => v.built);
    const pad = vs.find((v) => v.inst.type === 'tradeTerminal') ?? vs.find((v) => v.inst.type === 'spaceport');
    if (!pad) return;
    const [tx, ty0] = this.bTop(pad);
    const ty = ty0 - 24;
    const wv = this.cameras.main.worldView;
    const left = Math.random() < 0.5;
    const sx = left ? wv.x - 30 : wv.right + 30;
    const ex = left ? wv.right + 30 : wv.x - 30;
    const pool = (['minerals', 'bio', 'energy', 'gel', 'alloy', 'crystal', 'circuits'] as ResourceId[]).filter((r) => this.core.state.resources[r] > 0);
    const res = pool[Math.floor(Math.random() * pool.length)] ?? 'minerals';
    const img = this.add.image(sx, wv.y - 20, texShip('freighter')).setDepth(UI - 30);
    this.cargo = { img, t: 0, sx, sy: wv.y - 20, tx, ty, ex, ey: wv.y - 30, res, dropped: false };
  }


  // ───────────────────────── 해적 습격 ─────────────────────────

  private pirates: { img: Phaser.GameObjects.Image; ox: number; oy: number; k: number; ph: number; dead: boolean; leave: number }[] = [];
  private battle: { t: number; won: boolean; fireT: number; killT: number } | null = null;
  private beams: { x1: number; y1: number; x2: number; y2: number; life: number; max: number; color: number; w: number }[] = [];
  private gBeam: Phaser.GameObjects.Graphics | null = null;

  private spawnPirates(n: number, arrived: boolean) {
    for (const pr of this.pirates) pr.img.destroy();
    this.pirates = [];
    const wv = this.cameras.main.worldView;
    for (let i = 0; i < n; i++) {
      const ox = (i - (n - 1) / 2) * 58 + (Math.random() - 0.5) * 10;
      const oy = (i % 2) * 22 + (Math.random() - 0.5) * 6;
      const img = this.add.image(wv.right + 60, wv.y - 30, texPirate()).setDepth(UI - 27).setFlipX(true).setScale(1.6);
      this.pirates.push({ img, ox, oy, k: arrived ? 1 : -i * 0.12, ph: Math.random() * 6, dead: false, leave: 0 });
    }
  }

  private onRaid(r: { phase: string; planet?: string; won?: boolean; ships?: number }) {
    if (r.phase === 'tribute' && r.planet === this.planet.id) {
      for (const pr of this.pirates) pr.leave = 0.001;
      return;
    }
    if (r.phase !== 'resolve' || r.planet !== this.planet.id) return;
    if (this.core.state.settings.reduceMotion) {
      for (const pr of this.pirates) pr.img.destroy();
      this.pirates = [];
      return;
    }
    if (!this.pirates.length) this.spawnPirates(r.ships ?? 2, true);
    for (const pr of this.pirates) pr.k = Math.max(pr.k, 1);
    this.battle = { t: 0, won: !!r.won, fireT: 0, killT: 1.7 };
  }

  private beam(x1: number, y1: number, x2: number, y2: number, color: number, w: number, life = 0.16) {
    this.beams.push({ x1, y1, x2, y2, life, max: life, color, w });
  }

  private updateRaid(dt: number) {
    const raid = this.core.state.cosmos.raid;
    const mine = !!raid && raid.planet === this.planet.id;
    if (!this.battle) {
      if (mine && !this.pirates.length && raid!.arrive - this.core.state.time < 70 && !this.core.state.settings.reduceMotion) this.spawnPirates(raid!.ships, false);
      if (!mine && this.pirates.length && this.pirates.every((p) => !p.leave)) for (const pr of this.pirates) pr.leave = 0.001;
    }
    if (!this.pirates.length && !this.beams.length) return;
    const wv = this.cameras.main.worldView;
    const hoverY = wv.y + wv.height * 0.2;
    for (const pr of this.pirates) {
      if (pr.dead) continue;
      pr.ph += dt;
      const tx = wv.centerX + pr.ox;
      const ty = hoverY + pr.oy + Math.sin(pr.ph * 2) * 2;
      let x: number;
      let y: number;
      if (pr.leave > 0) {
        pr.leave += dt;
        const k = Math.pow(Math.min(1, pr.leave / 2.2), 2);
        x = tx + (wv.x - 80 - tx) * k;
        y = ty + (wv.y - 60 - ty) * k + Math.sin(k * Math.PI) * 30;
        pr.img.setFlipX(true);
      } else {
        pr.k = Math.min(1, pr.k + dt / 5);
        const k = 1 - Math.pow(1 - Math.max(0, pr.k), 3);
        x = wv.right + 60 + (tx - wv.right - 60) * k;
        y = wv.y - 30 + (ty - wv.y + 30) * k;
      }
      pr.img.setPosition(Math.round(x), Math.round(y));
      if (this.fx.enabled && Math.random() < dt * 10) this.fx.spawn(x + 18, y + 1, texDot('#ff5a5a', 2), { vx: 16, vy: 2, max: 0.35, add: true, depth: UI - 28 });
    }
    // 전투
    const b = this.battle;
    if (b) {
      b.t += dt;
      b.fireT -= dt;
      const alive = this.pirates.filter((p) => !p.dead && !p.leave);
      const towers = [...this.views.values()].filter((v) => v.built && v.inst.type === 'defenseTower');
      if (b.fireT <= 0 && b.t < 3.4 && alive.length) {
        b.fireT = 0.2;
        for (const tw of towers) {
          if (Math.random() < 0.3) continue;
          const [x0, y0] = this.bTop(tw);
          const tg = alive[Math.floor(Math.random() * alive.length)];
          this.beam(x0 + 6, y0 + 4, tg.img.x, tg.img.y, 0x7ff0ff, 2);
          this.fx.burst(tg.img.x, tg.img.y, '#bff8ff', 4, { speed: 40, up: 0, gravity: 0, add: true, life: 0.3, depth: UI - 26 });
        }
        const vs = [...this.views.values()].filter((v) => v.built);
        for (const pr of alive) {
          if (Math.random() < 0.6 || !vs.length) continue;
          const v = vs[Math.floor(Math.random() * vs.length)];
          const [bx, by] = this.bTop(v);
          this.beam(pr.img.x - 14, pr.img.y + 4, bx + (Math.random() - 0.5) * 10, by + 10, 0xff5a5a, 1, 0.12);
          if (Math.random() < 0.5) this.fx.burst(bx, by + 10, '#ffb347', 5, { speed: 50, up: 30, add: true, life: 0.4, depth: UI - 26 });
        }
        if (Math.random() < 0.4) this.app.sfx.play('click');
      }
      if (b.won && b.t >= b.killT && alive.length) {
        b.killT = b.t + 0.38;
        const pr = alive[0];
        pr.dead = true;
        this.fx.burst(pr.img.x, pr.img.y, '#ffb347', 22, { speed: 90, up: 10, gravity: 40, add: true, life: 0.8, depth: UI - 26 });
        this.fx.burst(pr.img.x, pr.img.y, '#ffffff', 8, { speed: 50, up: 0, gravity: 0, add: true, life: 0.4, depth: UI - 26 });
        this.cameras.main.shake(120, 0.004);
        this.app.sfx.play('remove');
        pr.img.destroy();
      }
      if (!b.won && b.t > 3.2) {
        for (const pr of alive) {
          if (pr.leave) continue;
          pr.leave = 0.001;
          this.fx.icon(pr.img.x - 6, pr.img.y + 10, 'crate', UI - 26);
        }
      }
      if (b.t > 5.8) this.battle = null;
    }
    this.pirates = this.pirates.filter((p) => {
      if (p.dead) return false;
      if (p.leave > 2.3) {
        p.img.destroy();
        return false;
      }
      return true;
    });
    // 레이저
    if (!this.gBeam) this.gBeam = this.add.graphics().setDepth(UI - 26).setBlendMode(Phaser.BlendModes.ADD);
    const g = this.gBeam;
    g.clear();
    for (const bm of this.beams) {
      bm.life -= dt;
      const a = Math.max(0, bm.life / bm.max);
      g.lineStyle(bm.w + 3, bm.color, 0.25 * a).lineBetween(bm.x1, bm.y1, bm.x2, bm.y2);
      g.lineStyle(bm.w, bm.color, a).lineBetween(bm.x1, bm.y1, bm.x2, bm.y2);
      g.lineStyle(1, 0xffffff, a * 0.9).lineBetween(bm.x1, bm.y1, bm.x2, bm.y2);
    }
    this.beams = this.beams.filter((bm) => bm.life > 0);
  }

  // ───────────────────────── 업데이트 ─────────────────────────

  update(_t: number, dms: number) {
    const dt = Math.min(0.1, dms / 1000);
    this.tt += dt;
    if (this.planet.id !== this.planetId) this.rebuildAll();
    if (this.planet.radius !== this.radiusShown) this.buildTerrain();
    if (Math.abs(this.padR - this.padTarget) > 0.5) {
      this.padR += (this.padTarget - this.padR) * Math.min(1, dt * 9);
      if (Math.abs(this.padR - this.padTarget) <= 0.5) this.padR = this.padTarget;
      this.applyCam();
    }
    for (let i = this.laterQ.length - 1; i >= 0; i--) {
      if (this.tt >= this.laterQ[i].at) {
        this.laterQ[i].f();
        this.laterQ.splice(i, 1);
      }
    }
    // 물결
    this.waterT += dt;
    if (this.waterT > 0.45) {
      this.waterT = 0;
      this.waterFrame = (this.waterFrame + 1) % WATER_FRAMES;
      for (const w of this.water) w.img.setTexture(texTile('water', w.t.variant, this.waterFrame).key);
    }
    // 떠다니는 바위
    for (const r of this.underRocks) r.img.y = r.by + Math.sin(this.tt * 0.8 + r.ph) * 3;
    // 장식 발광 깜빡임
    const dark = this.weatherFx.darkness;
    for (const d of this.decos.values()) {
      if (!d.glow) continue;
      if (d.light) d.glow.setAlpha(Math.min(1, 0.25 + dark * 1.1) * (0.85 + 0.15 * Math.sin(this.tt * 2 + d.phase)));
      else d.glow.setAlpha(0.65 + 0.35 * Math.sin(this.tt * 2 + d.phase));
      // 분수 물보라
      if (d.t.orn === 'fountain' && this.fx.enabled && Math.random() < dt * 4) {
        this.fx.spawn(d.img.x + (Math.random() - 0.5) * 4, d.img.y - 18, texDot(Math.random() < 0.5 ? '#c8f0ff' : '#ffffff', 1), { vx: (Math.random() - 0.5) * 16, vy: -14, ay: 40, max: 0.6, depth: d.img.depth + 2 });
      }
    }
    // 풍차 날개
    this.bladeT += dt;
    if (this.bladeT > 0.09) {
      this.bladeT = 0;
      this.bladeFrame = (this.bladeFrame + 1) % 4;
    }
    this.updateBuildings(dt);
    for (const v of this.slimes.values()) this.updateSlime(v, dt);
    this.updateWild(dt);
    this.updateFragments(dt);
    this.updateRockets(dt);
    this.updateCargo(dt);
    this.updateRaid(dt);
    this.weatherFx.update(dt);
    this.fx.update(dt);
    this.updateCamera(dt);
    this.updateGhost();
    if (this.app.selected !== null) {
      const v = this.views.get(this.app.selected);
      if (v) {
        const [x, y] = this.bTop(v);
        this.selArrow.setVisible(true).setPosition(x, y - 8 - Math.abs(Math.sin(this.tt * 4)) * 4);
      } else this.selArrow.setVisible(false);
    } else this.selArrow.setVisible(false);
  }

  private updateBuildings(dt: number) {
    const plan = this.core.res;
    const reduce = this.core.state.settings.reduceMotion;
    this.prodT -= dt;
    const doFloat = this.prodT <= 0;
    if (doFloat) this.prodT = 2.2;
    const working: BView[] = [];
    for (const v of this.views.values()) {
      const b = v.inst;
      if (!v.built) {
        this.updateConstruction(v);
        if (Math.random() < dt * 3) {
          const s = BUILDINGS[b.type].size;
          const [x, y] = W(b.x + Math.random() * s, b.y + Math.random() * s);
          this.fx.spawn(x, y - 4, texDot('#ffd56a', 2), { vy: -20, ay: 60, vx: (Math.random() - 0.5) * 30, max: 0.5, add: true });
        }
        continue;
      }
      const entry = plan.entryFor(b.id);
      const eff = entry ? entry.eff : 1;
      const def = BUILDINGS[b.type];
      const paused = !!(b.paused || b.held);
      const active = !paused && eff > 0.05;
      if (v.glow) v.glow.setAlpha(active ? 0.75 + 0.25 * Math.sin(this.tt * 2.5 + v.phase) : 0.25);
      if (v.night) v.night.setAlpha(this.weatherFx.darkness * (active ? 0.42 : 0.14) * (0.88 + 0.12 * Math.sin(this.tt * 1.7 + v.phase)));
      for (let i = 0; i < v.lights.length; i++) v.lights[i].setAlpha(active ? (Math.sin(this.tt * 3 + i * 1.7 + v.phase) > 0 ? 1 : 0.35) : 0.15);
      if (v.blades) v.blades.setTexture(texBlades(active && !reduce ? (this.bladeFrame + Math.floor(v.phase)) % 4 : 0));
      if (v.extra && b.type === 'orbitalElevator') {
        const span = Math.max(40, -v.spr.meta.top - 40);
        const k = (Math.sin(this.tt * 0.5 + v.phase) + 1) / 2;
        v.extra.setPosition(v.img.x, v.img.y - 26 - k * span);
      }
      // 연기와 증기
      v.smokeT -= dt * (active ? 1 : 0);
      if (v.smokeT <= 0 && active && this.fx.enabled) {
        v.smokeT = this.fx.low ? 1.4 : 0.7;
        for (const [sx, sy] of v.spr.meta.smoke) this.fx.smoke(v.img.x + sx, v.img.y + sy, false, v.img.depth + 3);
        for (const [sx, sy] of v.spr.meta.steam) this.fx.smoke(v.img.x + sx, v.img.y + sy, true, v.img.depth + 3);
      }
      // 입력 부족 경고 · 일시정지 표시
      const ak = paused ? 'pause' : entry && def.consumes && eff < 0.5 ? 'bolt' : '';
      if (ak !== v.alertK) {
        v.alert?.destroy();
        v.alert = ak ? this.add.image(0, 0, texIcon(ak)).setDepth(UI - 15).setName('lit') : null;
        if ((ak === 'pause') !== (v.alertK === 'pause')) v.img.setAlpha(paused ? 0.78 : 1);
        v.alertK = ak;
      }
      if (v.alert) {
        const [x, y] = this.bTop(v);
        if (paused) v.alert.setPosition(x, y - 6).setAlpha(0.85);
        else v.alert.setPosition(x, y - 6 + Math.sin(this.tt * 5) * 2).setAlpha(0.6 + 0.4 * Math.abs(Math.sin(this.tt * 4)));
      }
      if (active && def.produces) working.push(v);
    }
    // 생산 표시: 가끔 한 건물에서 아이콘이 떠오름
    if (doFloat && working.length) {
      const v = working[Math.floor(Math.random() * working.length)];
      const r = Object.keys(BUILDINGS[v.inst.type].produces!)[0];
      const [x, y] = this.bTop(v);
      this.fx.icon(x, y + 4, r);
    }
  }

  private updateRockets(dt: number) {
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i];
      r.t += dt;
      const t = r.t;
      const y = r.sy - (t < 0.6 ? t * 6 : 3.6 + Math.pow(t - 0.6, 2) * 220);
      r.img.setPosition(r.sx + (t < 0.6 ? Math.sin(t * 60) * 0.6 : 0), y);
      this.fx.spawn(r.sx, y + 2, texDot(Math.random() < 0.5 ? '#ffd56a' : '#ff8a3a', 3), { vy: 30, vx: (Math.random() - 0.5) * 20, max: 0.4, add: true, depth: UI - 31 });
      if (Math.random() < 0.5) this.fx.smoke(r.sx + (Math.random() - 0.5) * 6, y + 6, true, UI - 32);
      if (t > 3.2) {
        r.img.destroy();
        r.home.setVisible(true);
        r.home.setAlpha(0);
        this.tweens.add({ targets: r.home, alpha: 1, duration: 600, delay: 1500 });
        this.rockets.splice(i, 1);
      }
    }
  }

  // ───────────────────────── 카메라 ─────────────────────────

  private fitZoom(): number {
    const p = this.planet;
    const w = this.scale.width;
    const h = this.scale.height;
    const islandW = p.radius * 2 * 22.6 + 40;
    const islandH = p.radius * 2 * 11.3 + 110;
    const z = Math.min((w * (w < 600 ? 0.96 : 0.86)) / islandW, (h * 0.7) / islandH);
    return Phaser.Math.Clamp(Math.floor(z * 2) / 2, 1, 6);
  }

  resetCamera(instant: boolean) {
    const [x, y] = W(CENTER + 0.5, CENTER + 0.5);
    this.cx = x;
    this.cy = y - 10;
    this.targetZoom = this.fitZoom();
    if (instant) this.zoom = this.targetZoom;
    this.applyCam();
  }

  private focusTile(x: number, y: number) {
    const [wx, wy0] = W(x + 0.5, y + 0.5);
    let wy = wy0;
    // 좁은 화면에서 건물을 고르면 아래쪽 정보 카드(최대 46vh)가 가리므로, 카드 위의 보이는 영역 가운데로 올림
    const h = this.scale.height;
    if (this.scale.width < 900 && this.app.selected !== null) {
      const visTop = 110;
      const visBottom = h - h * 0.46 - 70;
      if (visBottom > visTop) wy += (h / 2 - (visTop + visBottom) / 2) / this.zoom;
    }
    this.tweens.addCounter({
      from: 0,
      to: 1,
      duration: 450,
      ease: 'Cubic.easeOut',
      onUpdate: (tw) => {
        const k = tw.getValue() ?? 0;
        this.cx += (wx - this.cx) * k * 0.3;
        this.cy += (wy - 10 - this.cy) * k * 0.3;
      },
    });
  }

  private clampCam() {
    const p = this.planet;
    const [ox, oy] = W(CENTER + 0.5, CENTER + 0.5);
    const rx = p.radius * 24;
    const ry = p.radius * 12 + 30;
    this.cx = Phaser.Math.Clamp(this.cx, ox - rx, ox + rx);
    this.cy = Phaser.Math.Clamp(this.cy, oy - ry - 40, oy + ry);
  }

  private applyCam() {
    const cam = this.cameras.main;
    this.clampCam();
    cam.setZoom(this.zoom);
    cam.centerOn(this.cx + (this.scale.width / 2 - this.sx()) / this.zoom, this.cy);
  }

  private updateCamera(dt: number) {
    const k = this.keys;
    const sp = (420 / this.zoom) * dt;
    if (k.left?.isDown || k.a?.isDown) this.cx -= sp;
    if (k.right?.isDown || k.d?.isDown) this.cx += sp;
    if (k.up?.isDown || k.w?.isDown) this.cy -= sp;
    if (k.down?.isDown || k.s?.isDown) this.cy += sp;
    if (Math.abs(this.zoom - this.targetZoom) > 0.001) {
      this.zoom += (this.targetZoom - this.zoom) * Math.min(1, dt * 12);
      if (Math.abs(this.zoom - this.targetZoom) < 0.01) this.zoom = this.targetZoom;
    }
    this.applyCam();
  }

  private onResize() {
    this.cameras.main.setSize(this.scale.width, this.scale.height);
    this.targetZoom = Phaser.Math.Clamp(this.targetZoom, 1, 6);
  }

  /** 미니맵용: 화면 네 모서리를 타일 좌표(소수)로 */
  viewCorners(): [number, number][] {
    const w = this.scale.width;
    const h = this.scale.height;
    return ([[0, 0], [w, 0], [w, h], [0, h]] as const).map(([px, py]) => {
      const [wx, wy] = this.toWorld(px, py);
      const u = wx / 16;
      const v = wy / 8;
      return [(u + v) / 2, (v - u) / 2] as [number, number];
    });
  }

  /** 미니맵용: 밖에 나와 있는 슬라임 위치와 색 */
  slimeDots(): { x: number; y: number; c: string }[] {
    const out: { x: number; y: number; c: string }[] = [];
    for (const v of this.slimes.values()) if (!v.inside && v.img.visible) out.push({ x: v.fx, y: v.fy, c: SLIMES[v.s.species].colors[0] });
    return out;
  }

  /** 화면 좌표 → 월드 좌표 */
  private toWorld(px: number, py: number): [number, number] {
    const h = this.scale.height;
    return [this.cx + (px - this.sx()) / this.zoom, this.cy + (py - h / 2) / this.zoom];
  }

  /** 월드 → 화면 좌표 */
  toScreen(wx: number, wy: number): [number, number] {
    return [(wx - this.cx) * this.zoom + this.sx(), (wy - this.cy) * this.zoom + this.scale.height / 2];
  }

  /** 튜토리얼 — 눌러 볼 곳의 화면 좌표 (채집할 나무·바위, 야생 슬라임) */
  hintPoint(kind: 'gather' | 'wild'): { x: number; y: number } | null {
    if (this.app.view !== 'planet' || this.app.visit || !this.sys.isActive()) return null;
    if (kind === 'wild') {
      if (!this.wild || !this.wild.img.visible) return null;
      const [x, y] = this.toScreen(this.wild.img.x, this.wild.img.y - 10);
      return { x, y };
    }
    const p = this.planet;
    const core = this.core;
    let best: { x: number; y: number; d: number } | null = null;
    for (const t of core.planets.tiles(p)) {
      if (t.d > p.radius - 0.5 || !core.planets.isLand(p, t) || core.planets.buildingAt(p, t.x, t.y)) continue;
      if (!core.gatherYield(t, p)) continue;
      // 타일 한가운데(살짝 위)를 짚음 — 누르면 그 타일이 채집되도록. 슬라임이 가리고 있으면 건너뜀
      const [wx, wy0] = W(t.x + 0.5, t.y + 0.5);
      const wy = wy0 - 2;
      if ([...this.slimes.values()].some((v) => v.img.visible && !v.inside && this.hitImage(v.img, wx, wy, 6))) continue;
      if (this.wild && this.hitImage(this.wild.img, wx, wy, 8)) continue;
      const [x, y] = this.toScreen(wx, wy);
      const d = Math.hypot(x - this.sx(), y - this.scale.height / 2);
      if (!best || d < best.d) best = { x, y, d };
    }
    return best ? { x: best.x, y: best.y } : null;
  }

  /** 화면에서 섬을 보여 줄 중심 x (오른쪽 패널이 열리면 왼쪽으로) */
  private sx(): number {
    return (this.scale.width - this.padR) / 2;
  }

  private toTile(wx: number, wy: number): { x: number; y: number } {
    const u = wx / 16;
    const v = wy / 8;
    return { x: Math.floor((u + v) / 2), y: Math.floor((v - u) / 2) };
  }

  zoomBy(f: number, px?: number, py?: number) {
    const h = this.scale.height;
    px ??= this.sx();
    py ??= h / 2;
    const [bx, by] = this.toWorld(px, py);
    const nz = Phaser.Math.Clamp(this.targetZoom * f, 1, 6);
    this.targetZoom = nz;
    this.zoom = nz;
    this.cx = bx - (px - this.sx()) / nz;
    this.cy = by - (py - h / 2) / nz;
    this.applyCam();
  }

  // ───────────────────────── 입력 ─────────────────────────

  private setupInput() {
    const input = this.input;
    input.mouse?.disableContextMenu();
    input.addPointer(2);
    const kb = input.keyboard;
    if (kb) {
      const K = Phaser.Input.Keyboard.KeyCodes;
      this.keys = kb.addKeys({ left: K.LEFT, right: K.RIGHT, up: K.UP, down: K.DOWN, w: K.W, a: K.A, s: K.S, d: K.D }, false) as Record<string, Phaser.Input.Keyboard.Key>;
      kb.on('keydown-Q', () => this.zoomBy(1 / 1.25));
      kb.on('keydown-E', () => this.zoomBy(1.25));
    }
    input.on('wheel', (p: Phaser.Input.Pointer, _o: unknown, _dx: number, dy: number) => {
      if (this.app.view !== 'planet') return;
      this.zoomBy(dy > 0 ? 1 / 1.15 : 1.15, p.x, p.y);
    });
    input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      this.app.sfx.unlock();
      this.downs.set(p.id, { x: p.x, y: p.y, sx: p.x, sy: p.y });
      if (this.downs.size === 1) {
        this.dragging = false;
      }
      if (this.downs.size === 2) {
        const [a, b] = [...this.downs.values()];
        this.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), zoom: this.targetZoom, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
        this.dragging = true;
      }
      if (this.app.building) this.hoverAt(p.x, p.y);
      if (this.app.terraTool && this.downs.size === 1 && !(p.rightButtonDown() || p.middleButtonDown())) {
        this.lastPaint = -1;
        this.strokeN = 0;
        if (this.isPaintTool()) this.paint(false);
      }
    });
    input.on('pointermove', (p: Phaser.Input.Pointer) => {
      const d = this.downs.get(p.id);
      if (!d) {
        if (!p.wasTouch) this.hoverAt(p.x, p.y);
        return;
      }
      const dx = p.x - d.x;
      const dy = p.y - d.y;
      d.x = p.x;
      d.y = p.y;
      if (this.pinch && this.downs.size >= 2) {
        const [a, b] = [...this.downs.values()];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        const mx = (a.x + b.x) / 2;
        const my = (a.y + b.y) / 2;
        const nz = Phaser.Math.Clamp((this.pinch.zoom * dist) / Math.max(10, this.pinch.d), 1, 6);
        const [wx, wy] = this.toWorld(this.pinch.mx, this.pinch.my);
        this.zoom = this.targetZoom = nz;
        this.cx = wx - (mx - this.sx()) / nz;
        this.cy = wy - (my - this.scale.height / 2) / nz;
        this.pinch.mx = mx;
        this.pinch.my = my;
        this.applyCam();
        return;
      }
      const moved = Math.hypot(p.x - d.sx, p.y - d.sy) > 7;
      const panButton = p.rightButtonDown() || p.middleButtonDown();
      if (this.app.building && !panButton) {
        // 건설 모드: 끌어서 위치 지정 (꾸미기 도구는 끄는 대로 칠함)
        this.hoverAt(p.x, p.y);
        if (moved) this.dragging = true;
        if (this.isPaintTool()) this.paint(false);
        return;
      }
      if (moved || this.dragging) {
        this.dragging = true;
        this.cx -= dx / this.zoom;
        this.cy -= dy / this.zoom;
        this.applyCam();
      }
    });
    const up = (p: Phaser.Input.Pointer) => {
      const d = this.downs.get(p.id);
      this.downs.delete(p.id);
      if (this.downs.size < 2) this.pinch = null;
      if (!d) return;
      const wasPinch = this.downs.size > 0;
      if (wasPinch) return;
      if (p.rightButtonReleased?.() && !this.dragging) {
        if (!this.app.cancelMode()) this.app.select(null);
        return;
      }
      if (this.app.building) {
        this.hoverAt(p.x, p.y);
        this.tryPlace();
        return;
      }
      if (!this.dragging) this.tap(p.x, p.y);
      this.dragging = false;
    };
    input.on('pointerup', up);
    input.on('pointerupoutside', up);
  }

  /** 구경 중 — 슬라임 쓰다듬기와 건물 이름 보기만 */
  private tapVisit(wx: number, wy: number) {
    const sl = [...this.slimes.values()].sort((a, b) => b.img.depth - a.img.depth).find((v) => v.img.visible && !v.inside && this.hitImage(v.img, wx, wy, 2));
    if (sl) {
      sl.happy = 0.8;
      const [x, y] = W(sl.fx, sl.fy);
      this.fx.spawn(x, y - 24, texIcon('heart'), { vy: -22, max: 0.9 });
      this.fx.text(x, y - 28, `${sl.s.name} Lv.${sl.s.level}`, SLIMES[sl.s.species].colors[0], { size: 10, dur: 1.6, rise: 10 });
      this.app.sfx.play('wild');
      return;
    }
    const bv = this.pickBuilding(wx, wy);
    if (bv) {
      const [x, y] = W(bv.inst.x + 0.5, bv.inst.y + 0.5);
      this.fx.text(x, y - 30, `${BUILDINGS[bv.inst.type].name} Lv.${bv.inst.level}`, '#ffe9a8', { size: 10, dur: 1.6, rise: 10 });
      this.app.sfx.play('click');
    }
  }

  private tap(px: number, py: number) {
    if (this.app.view !== 'planet') return;
    const [wx, wy] = this.toWorld(px, py);
    if (this.app.visit) {
      this.tapVisit(wx, wy);
      return;
    }
    // 0) 운석 조각
    for (const fv of this.frags.values()) {
      if (!fv.landed) continue;
      if (Math.abs(fv.img.x - wx) <= 9 && wy <= fv.img.y + 4 && wy >= fv.img.y - 14) {
        this.core.life.collect(fv.f.id);
        return;
      }
    }
    // 1) 야생 슬라임
    if (this.wild && this.hitImage(this.wild.img, wx, wy, 4)) {
      const { x, y } = this.wild.img;
      if (this.core.slimes.befriendWild()) {
        this.spawnAt = { x: this.wild?.x ?? 0, y: this.wild?.y ?? 0 };
        for (let i = 0; i < 6; i++) this.fx.spawn(x + (Math.random() - 0.5) * 16, y - 14, texIcon('heart'), { vy: -24 - Math.random() * 10, vx: (Math.random() - 0.5) * 20, max: 1 });
        this.fx.burst(x, y - 10, '#ff8a9a', 16, { speed: 50, up: 30 });
      } else this.app.sfx.play('error');
      return;
    }
    // 2) 내 슬라임
    const sl = [...this.slimes.values()].sort((a, b) => b.img.depth - a.img.depth).find((v) => v.img.visible && !v.inside && this.hitImage(v.img, wx, wy, 2));
    if (sl) {
      sl.happy = 0.8;
      if (!sl.float && sl.hop < 0) {
        sl.sx = sl.tx = sl.fx;
        sl.sy = sl.ty = sl.fy;
        sl.prep = 0.05;
        sl.hopH = 9;
      }
      const [x, y] = W(sl.fx, sl.fy);
      this.fx.spawn(x, y - 24, texIcon('heart'), { vy: -22, max: 0.9 });
      const b = sl.s.building !== null ? this.planet.buildings.find((o) => o.id === sl.s.building) : null;
      this.fx.text(x, y - 28, `${sl.s.name} Lv.${sl.s.level}${b ? ' · ' + BUILDINGS[b.type].name : ''}`, SLIMES[sl.s.species].colors[0], { size: 10, dur: 1.6, rise: 10 });
      this.app.sfx.play('wild');
      return;
    }
    // 3) 건물
    const bv = this.pickBuilding(wx, wy);
    if (bv) {
      this.app.select(this.app.selected === bv.inst.id ? null : bv.inst.id);
      this.app.sfx.play('click');
      return;
    }
    // 4) 채집
    const t = this.toTile(wx, wy);
    const got = this.core.gather(t.x, t.y);
    if (got) return;
    this.app.select(null);
  }

  private hitImage(img: Phaser.GameObjects.Image, wx: number, wy: number, pad = 0): boolean {
    const w = img.width;
    const h = img.height;
    const lx = wx - (img.x - w * img.originX);
    const ly = wy - (img.y - h * img.originY);
    if (lx < -pad || ly < -pad || lx >= w + pad || ly >= h + pad) return false;
    if (pad > 0) return true;
    return this.textures.getPixelAlpha(Math.floor(lx), Math.floor(ly), img.texture.key) > 30;
  }

  private pickBuilding(wx: number, wy: number): BView | null {
    const list = [...this.views.values()].sort((a, b) => b.img.depth - a.img.depth);
    for (const v of list) {
      if (v.built && this.hitImage(v.img, wx, wy)) return v;
    }
    const t = this.toTile(wx, wy);
    const b = this.core.planets.buildingAt(this.planet, t.x, t.y);
    return b ? this.views.get(b.id) ?? null : null;
  }

  // ───────────────────────── 건설 모드 ─────────────────────────

  private placingType(): BuildingId | null {
    if (this.app.buildType) return this.app.buildType;
    if (this.app.moveId !== null) return this.planet.buildings.find((b) => b.id === this.app.moveId)?.type ?? null;
    return null;
  }

  private onMode() {
    this.ghost?.destroy();
    this.ghostGlow?.destroy();
    this.ghost = null;
    this.ghostGlow = null;
    const type = this.placingType();
    if (type) {
      const spr = texBuilding(type, 0);
      this.ghost = this.add.image(0, 0, spr.key).setOrigin(spr.ox, spr.oy).setDepth(UI + 1).setAlpha(0.8);
      this.ghostGlow = this.add.image(0, 0, spr.glow!).setOrigin(spr.ox, spr.oy).setDepth(UI + 1.5).setBlendMode(Phaser.BlendModes.ADD);
      if (!this.hoverTile) {
        const s = BUILDINGS[type].size;
        this.hoverTile = this.findFreeSpot(s) ?? { x: CENTER, y: CENTER };
      }
      if (this.app.moveId !== null) {
        const b = this.planet.buildings.find((o) => o.id === this.app.moveId);
        if (b) this.hoverTile = { x: b.x, y: b.y };
      }
    }
    const tool = this.app.terraTool;
    if (tool) {
      if (tool.startsWith('o:')) {
        const spr = texOrnament(tool.slice(2));
        this.ghost = this.add.image(0, 0, spr.key).setOrigin(spr.ox, spr.oy).setDepth(UI + 1).setAlpha(0.8);
      }
      if (!this.hoverTile) this.hoverTile = this.findFreeSpot(1) ?? { x: CENTER, y: CENTER };
    }
    this.drawOverlay();
  }

  // ── 꾸미기 모드: 누르거나 끌어서 칠함
  private lastPaint = -1;
  private strokeN = 0;

  private terraError(): string | null {
    const tool = this.app.terraTool;
    const t = this.hoverTile;
    if (!tool || !t) return '위치를 고르세요';
    if (tool.startsWith('o:')) return this.core.terra.ornError(tool.slice(2) as OrnId, this.planet, t.x, t.y);
    return this.core.terra.toolError(tool as TerraTool, this.planet, t.x, t.y);
  }

  /** 지금 칸에 도구 적용 — 끄는 중에는 같은 칸에 두 번 쓰지 않음 */
  private paint(final: boolean) {
    const tool = this.app.terraTool;
    const t = this.hoverTile;
    if (!tool || !t) return;
    const idx = t.y * GRID + t.x;
    const orn = tool.startsWith('o:');
    if (orn && !final) return;
    if (idx === this.lastPaint) return;
    this.lastPaint = idx;
    const quiet = this.strokeN > 0;
    const ok = orn ? this.core.terra.placeOrnament(tool.slice(2) as OrnId, this.planet, t.x, t.y) : this.core.terra.apply(tool as TerraTool, this.planet, t.x, t.y, quiet);
    this.strokeN++;
    if (!ok && !quiet) {
      this.app.sfx.play('error');
    }
    this.drawOverlay();
  }

  private isPaintTool(): boolean {
    const tool = this.app.terraTool;
    return !!tool && !tool.startsWith('o:');
  }

  private findFreeSpot(size: number): { x: number; y: number } | null {
    const p = this.planet;
    let best: { x: number; y: number } | null = null;
    let bd = Infinity;
    for (let y = 0; y < GRID; y++) {
      for (let x = 0; x < GRID; x++) {
        if (this.core.planets.canPlaceAt(p, x, y, size)) continue;
        const d = Math.hypot(x - CENTER, y - CENTER);
        if (d < bd) {
          bd = d;
          best = { x, y };
        }
      }
    }
    return best;
  }

  private hoverAt(px: number, py: number) {
    if (!this.app.building) {
      this.hoverTile = null;
      return;
    }
    const type = this.placingType();
    if (!type && !this.app.terraTool) return;
    const s = type ? BUILDINGS[type].size : 1;
    const [wx, wy] = this.toWorld(px, py);
    const t = this.toTile(wx, wy - (s === 2 ? 8 : 0));
    const nx = t.x - (s === 2 ? 0 : 0);
    const ny = t.y;
    if (!this.hoverTile || this.hoverTile.x !== nx || this.hoverTile.y !== ny) {
      this.hoverTile = { x: nx, y: ny };
      this.drawOverlay();
    }
  }

  private placeError(): string | null {
    if (this.app.terraTool) return this.terraError();
    const type = this.placingType();
    const t = this.hoverTile;
    if (!type || !t) return '위치를 고르세요';
    const p = this.planet;
    const def = BUILDINGS[type];
    if (this.app.moveId !== null) {
      const b = p.buildings.find((o) => o.id === this.app.moveId);
      return this.core.planets.canPlaceAt(p, t.x, t.y, def.size, b);
    }
    return this.core.buildings.canPlace(def, p, t.x, t.y);
  }

  private tryPlace() {
    if (this.app.terraTool) {
      this.paint(true);
      this.lastPaint = -1;
      this.strokeN = 0;
      return;
    }
    const t = this.hoverTile;
    const type = this.placingType();
    if (!t || !type) return;
    const err = this.placeError();
    if (err) {
      this.core.toast({ text: err, kind: 'warn' });
      this.app.sfx.play('error');
      this.cameras.main.shake(120, 0.002);
      return;
    }
    if (this.app.moveId !== null) {
      const id = this.app.moveId;
      if (this.core.buildings.move(id, t.x, t.y)) {
        this.app.sfx.play('place');
        this.app.setMove(null);
        this.app.select(id);
      }
      return;
    }
    const b = this.core.buildings.place(type, t.x, t.y);
    if (!b) return;
    // 계속 지을 수 있으면 건설 모드 유지
    const def = BUILDINGS[type];
    const can = this.core.res.canAfford(this.core.buildings.cost(def, this.planet)) && !this.core.buildings.lockReason(def, this.planet);
    if (!can) this.app.setBuild(null);
    else this.drawOverlay();
  }

  private diamond(g: Phaser.GameObjects.Graphics, x: number, y: number, s: number, fill: number, fa: number, line: number, la: number) {
    const [x0, y0] = W(x, y);
    const [x1, y1] = W(x + s, y);
    const [x2, y2] = W(x + s, y + s);
    const [x3, y3] = W(x, y + s);
    const pts = [new Phaser.Math.Vector2(x0, y0), new Phaser.Math.Vector2(x1, y1), new Phaser.Math.Vector2(x2, y2), new Phaser.Math.Vector2(x3, y3)];
    if (fa > 0) g.fillStyle(fill, fa).fillPoints(pts, true);
    if (la > 0) g.lineStyle(1, line, la).strokePoints(pts, true, true);
  }

  drawOverlay() {
    const g = this.gfx;
    if (!g) return;
    g.clear();
    const p = this.planet;
    const type = this.placingType();
    this.ghostLabel.setVisible(false);
    if (type && this.hoverTile) {
      const def = BUILDINGS[type];
      const s = def.size;
      const t = this.hoverTile;
      const err = this.placeError();
      const ok = !err;
      // 놓을 수 있는 칸 희미하게 표시
      for (const tile of this.core.planets.tiles(p)) {
        if (tile.d > p.radius) continue;
        if (!this.core.planets.canPlaceAt(p, tile.x, tile.y, 1)) this.diamond(g, tile.x, tile.y, 1, 0x7ff0ff, 0.05, 0x7ff0ff, 0.12);
      }
      // 인접 보너스 미리보기
      if (def.adjacency) {
        const nb = this.core.planets.neighbors(p, t.x, t.y, s);
        const occ = this.core.planets.occupancy(p);
        for (const n of nb) {
          const ob = occ.get(n.idx);
          const hit = def.adjacency.some((r) => {
            if (r.target.startsWith('deposit:')) return n.dep === r.target.slice(8);
            if (r.target === 'nature') return !ob && this.core.planets.isNature(p, n);
            if (r.target === 'open') return !ob && !n.water && !n.dep;
            if (!ob || (this.app.moveId !== null && ob.id === this.app.moveId)) return false;
            const od = BUILDINGS[ob.type];
            return r.target.startsWith('building:') ? od.id === r.target.slice(9) : od.category === r.target.slice(4);
          });
          if (hit) this.diamond(g, n.x, n.y, 1, 0xffd56a, 0.28, 0xffd56a, 0.8);
        }
      }
      if (def.aura) {
        const r = def.aura.radius;
        this.diamond(g, t.x - r, t.y - r, s + r * 2, 0x7ff0ff, 0.06, 0x7ff0ff, 0.5);
      }
      this.diamond(g, t.x, t.y, s, ok ? 0x5fdf7a : 0xff5a5a, 0.35, ok ? 0x9cff8a : 0xff8a8a, 1);
      if (this.ghost) {
        const [gx, gy] = W(t.x + s, t.y + s);
        this.ghost.setPosition(gx, gy).setTint(ok ? 0xffffff : 0xff8080).setAlpha(ok ? 0.85 : 0.6);
        this.ghostGlow?.setPosition(gx, gy).setAlpha(ok ? 0.8 : 0);
        const adj = this.core.buildings.adjacency(p, def, t.x, t.y, this.app.moveId !== null ? p.buildings.find((b) => b.id === this.app.moveId) : undefined);
        const aura = this.core.buildings.aura(p, t, s);
        const bonus = adj.total + aura;
        const label = err ? err : bonus > 0 ? `인접 보너스 +${Math.round(bonus * 100)}%` : def.adjacency ? '인접 보너스 없음' : '';
        if (label) {
          const spr = texBuilding(type, 0);
          this.ghostLabel.setText(label).setColor(err ? '#ff9a9a' : bonus > 0 ? '#ffd56a' : '#c9d5e2').setPosition(gx, gy + spr.meta.top - 6).setScale(1 / this.zoom).setVisible(true);
        }
      }
    }
    const tool = this.app.terraTool;
    if (tool && this.hoverTile) {
      const t = this.hoverTile;
      const err = this.terraError();
      // 길 도구: 길에 이어진 건물 표시
      if (tool === 'road') {
        for (const b of p.buildings) {
          const rb = this.core.terra.roadBonus(p, b);
          if (rb) this.diamond(g, b.x, b.y, BUILDINGS[b.type].size, 0x7ff0ff, 0.18, 0x7ff0ff, 0.7);
        }
      }
      this.diamond(g, t.x, t.y, 1, err ? 0xff5a5a : 0x5fdf7a, 0.35, err ? 0xff8a8a : 0x9cff8a, 1);
      const [gx, gy] = W(t.x + 1, t.y + 1);
      if (this.ghost) this.ghost.setPosition(gx, gy).setTint(err ? 0xff8080 : 0xffffff).setAlpha(err ? 0.55 : 0.85);
      const name = tool.startsWith('o:') ? ORNAMENTS[tool.slice(2) as OrnId].name : TOOLS[tool as TerraTool].name;
      const label = err && err !== '이미 길이에요' ? err : name;
      this.ghostLabel.setText(label).setColor(err ? '#ff9a9a' : '#c9ffd0').setPosition(gx, gy - (tool.startsWith('o:') ? 30 : 14)).setScale(1 / this.zoom).setVisible(true);
    }
    // 선택된 건물
    if (this.app.selected !== null) {
      const b = p.buildings.find((o) => o.id === this.app.selected);
      if (b) {
        const def = BUILDINGS[b.type];
        this.diamond(g, b.x, b.y, def.size, 0xffd56a, 0.12, 0xffd56a, 1);
        if (def.aura) {
          const r = def.aura.radius;
          this.diamond(g, b.x - r, b.y - r, def.size + r * 2, 0x7ff0ff, 0.05, 0x7ff0ff, 0.45);
        }
      }
    }
  }

  private updateGhost() {
    if (!this.ghost) return;
    this.ghostGlow?.setAlpha(this.ghostGlow.alpha > 0 ? 0.6 + 0.3 * Math.sin(this.tt * 5) : 0);
  }

  // ───────────────────────── 화면 전환 ─────────────────────────

  /** 행성 → 은하 줌아웃 전환 (진행 중일 때만 있음) */
  private viewTween: Phaser.Tweens.Tween | null = null;

  /** 은하로 넘어가는 전환 효과가 진행 중인지 */
  inTransition(): boolean {
    return this.viewTween !== null;
  }

  private onView(v: string) {
    // 전환 도중에 다시 화면을 바꾸면 이전 전환을 취소 — 끝나는 순간 엉뚱한 화면으로 넘어가지 않게
    this.viewTween?.remove();
    this.viewTween = null;
    const cam = this.cameras.main;
    if (v === 'galaxy') {
      if (this.sys.isSleeping()) {
        this.scene.wake('galaxy');
        return;
      }
      this.viewTween = this.tweens.addCounter({
        from: this.zoom,
        to: Math.max(0.5, this.zoom * 0.35),
        duration: 420,
        ease: 'Cubic.easeIn',
        onUpdate: (tw) => {
          this.zoom = this.targetZoom = tw.getValue() ?? 1;
          this.applyCamRaw();
        },
        onComplete: () => {
          this.viewTween = null;
          if (this.app.view !== 'galaxy') return;
          this.scene.sleep();
          this.scene.wake('galaxy');
        },
      });
      cam.fadeOut(420, 11, 20, 40);
    } else {
      this.scene.wake();
      cam.resetFX();
      cam.fadeIn(380, 11, 20, 40);
      const z = this.fitZoom();
      this.zoom = z * 0.4;
      this.targetZoom = z;
    }
  }

  private applyCamRaw() {
    const cam = this.cameras.main;
    cam.setZoom(this.zoom);
    cam.centerOn(this.cx + (this.scale.width / 2 - this.sx()) / this.zoom, this.cy);
  }
}
