import type { App } from '../app';
import type { PlanetScene } from '../render/planet';
import { BUILDINGS, type BuildingCategory } from '../data/buildings';
import { TERRAIN } from '../art/terrain';
import type { BuildingInst } from '../core/state';

/** 건물 분류별 미니맵 색 */
const CAT_COLOR: Record<BuildingCategory, string> = {
  gather: '#9ccc65',
  production: '#e0975f',
  energy: '#ffd34d',
  research: '#b48cff',
  habitat: '#6fe6ff',
  storage: '#a8b0c0',
  industry: '#ff8a65',
  transport: '#4dd0e1',
  space: '#f0f4f8',
  special: '#ffd56a',
};

const STORE_KEY = 'buildworld.minimap';

/**
 * 오른쪽 위 2D 미니맵 — 섬을 위에서 내려다본 지도.
 * 화면과 같은 방향이 되도록 45° 돌린 격자(마름모 칸)로 그립니다.
 * 건물을 누르면 선택 + 카메라 이동, 빈 곳을 누르면 그 자리로 카메라 이동.
 */
export class Minimap {
  private el!: HTMLDivElement;
  private cv!: HTMLCanvasElement;
  private g!: CanvasRenderingContext2D;
  private label!: HTMLDivElement;
  private size = 168;
  private c = 6;
  private ox = 0;
  private oy = 0;
  private last = 0;
  private collapsed = false;
  private hover: BuildingInst | null = null;

  constructor(private app: App) {}

  mount(parent: HTMLElement) {
    try {
      this.collapsed = localStorage.getItem(STORE_KEY) === 'off';
    } catch {
      /* 저장소를 못 쓰면 기본값 */
    }
    this.el = document.createElement('div');
    this.el.className = 'minimap frame';
    this.el.innerHTML = `<div class="mmhead"><span>지도</span><button class="mmtoggle" title="지도 접기/펼치기"></button></div><canvas></canvas><div class="mmlabel"></div>`;
    parent.appendChild(this.el);
    this.cv = this.el.querySelector('canvas')!;
    this.g = this.cv.getContext('2d')!;
    this.label = this.el.querySelector('.mmlabel')!;
    this.el.querySelector('.mmtoggle')!.addEventListener('click', (e) => {
      e.stopPropagation();
      this.collapsed = !this.collapsed;
      try {
        localStorage.setItem(STORE_KEY, this.collapsed ? 'off' : 'on');
      } catch {
        /* 무시 */
      }
      this.app.sfx.play('click');
      this.layout();
    });
    this.cv.addEventListener('click', (e) => this.onClick(e));
    this.cv.addEventListener('pointermove', (e) => this.onMove(e));
    this.cv.addEventListener('pointerleave', () => {
      this.hover = null;
      this.label.textContent = '';
      this.label.classList.remove('on');
    });
    window.addEventListener('resize', () => this.layout());
    this.layout();
    const loop = (t: number) => {
      if (t - this.last > 100) {
        this.last = t;
        this.draw();
      }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  private layout() {
    this.size = innerWidth < 600 ? 112 : innerWidth < 900 ? 136 : 168;
    const dpr = Math.min(2, devicePixelRatio || 1);
    this.cv.width = Math.round(this.size * dpr);
    this.cv.height = Math.round(this.size * dpr);
    this.cv.style.width = this.cv.style.height = `${this.size}px`;
    this.g.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.el.classList.toggle('collapsed', this.collapsed);
    this.draw();
  }

  private scene(): PlanetScene | null {
    const s = this.app.game?.scene?.getScene('planet') as unknown as PlanetScene | undefined;
    return s && typeof s.viewCorners === 'function' ? s : null;
  }

  /** 타일 좌표 → 미니맵 픽셀 */
  private P(x: number, y: number): [number, number] {
    return [this.ox + (x - y) * this.c, this.oy + (x + y) * this.c];
  }

  /** 미니맵 픽셀 → 타일 좌표(소수) */
  private T(px: number, py: number): [number, number] {
    const a = (px - this.ox) / this.c;
    const b = (py - this.oy) / this.c;
    return [(a + b) / 2, (b - a) / 2];
  }

  private diamond(x: number, y: number, s: number) {
    const g = this.g;
    const [ax, ay] = this.P(x, y);
    const [bx, by] = this.P(x + s, y);
    const [cx, cy] = this.P(x + s, y + s);
    const [dx, dy] = this.P(x, y + s);
    g.beginPath();
    g.moveTo(ax, ay);
    g.lineTo(bx, by);
    g.lineTo(cx, cy);
    g.lineTo(dx, dy);
    g.closePath();
  }

  private draw() {
    const show = this.app.view === 'planet' && !this.collapsed;
    this.el.style.display = this.app.view === 'planet' ? '' : 'none';
    if (!show) return;
    const core = this.app.viewCore;
    const p = core.planets.active;
    const tiles = core.planets.tiles(p).filter((t) => t.d <= p.radius);
    if (!tiles.length) return;
    // 섬 전체가 들어가도록 칸 크기 계산
    let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
    for (const t of tiles) {
      minU = Math.min(minU, t.x - (t.y + 1));
      maxU = Math.max(maxU, t.x + 1 - t.y);
      minV = Math.min(minV, t.x + t.y);
      maxV = Math.max(maxV, t.x + t.y + 2);
    }
    const S = this.size;
    const pad = 8;
    this.c = Math.min((S - pad * 2) / (maxU - minU), (S - pad * 2) / (maxV - minV));
    this.ox = S / 2 - ((minU + maxU) / 2) * this.c;
    this.oy = S / 2 - ((minV + maxV) / 2) * this.c;
    const g = this.g;
    g.clearRect(0, 0, S, S);
    // 지형
    for (const t of tiles) {
      const pal = TERRAIN[t.water ? 'water' : t.terrain];
      this.diamond(t.x, t.y, 1);
      g.fillStyle = pal[t.variant % 2];
      g.fill();
      if (!t.water && t.deco && !core.planets.buildingAt(p, t.x, t.y) && !p.cleared.includes(t.idx)) {
        // 나무·바위 같은 장식은 작은 점
        const [cx, cy] = this.P(t.x + 0.5, t.y + 0.5);
        g.fillStyle = 'rgba(20, 40, 30, 0.45)';
        g.fillRect(Math.round(cx - 1), Math.round(cy - 1), 2, 2);
      }
    }
    // 건물
    const sel = this.app.selected;
    for (const b of p.buildings) {
      const def = BUILDINGS[b.type];
      this.diamond(b.x + 0.08, b.y + 0.08, def.size - 0.16);
      g.globalAlpha = b.progress >= 1 ? 1 : 0.5;
      g.fillStyle = CAT_COLOR[def.category];
      g.fill();
      g.globalAlpha = 1;
      g.lineWidth = 1;
      g.strokeStyle = 'rgba(11, 20, 40, 0.75)';
      g.stroke();
      // 일하는 슬라임이 있으면 가운데 작은 하얀 점
      if (b.slimes.length) {
        const [cx, cy] = this.P(b.x + def.size / 2, b.y + def.size / 2);
        g.fillStyle = '#ffffff';
        g.fillRect(Math.round(cx - 1), Math.round(cy - 1), 2, 2);
      }
    }
    // 선택·마우스 올린 건물 강조
    for (const [b, color] of [[this.hover, 'rgba(255,255,255,0.9)'], [sel != null ? p.buildings.find((o) => o.id === sel) ?? null : null, '#ffd56a']] as const) {
      if (!b) continue;
      const s = BUILDINGS[b.type].size;
      this.diamond(b.x - 0.1, b.y - 0.1, s + 0.2);
      g.lineWidth = 2;
      g.strokeStyle = color;
      g.stroke();
    }
    const scene = this.scene();
    if (!scene) return;
    // 밖에 나와 있는 슬라임
    for (const d of scene.slimeDots()) {
      const [x, y] = this.P(d.x, d.y);
      g.fillStyle = '#0b1428';
      g.fillRect(Math.round(x - 2), Math.round(y - 2), 4, 4);
      g.fillStyle = d.c;
      g.fillRect(Math.round(x - 1), Math.round(y - 1), 2, 2);
    }
    // 지금 보고 있는 화면 범위
    const corners = scene.viewCorners().map(([x, y]) => this.P(x, y));
    g.save();
    g.beginPath();
    g.rect(1, 1, S - 2, S - 2);
    g.clip();
    g.beginPath();
    corners.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.closePath();
    g.fillStyle = 'rgba(127, 240, 255, 0.07)';
    g.fill();
    g.lineWidth = 1;
    g.strokeStyle = 'rgba(127, 240, 255, 0.85)';
    g.stroke();
    g.restore();
  }

  private pick(e: MouseEvent): { x: number; y: number; b: BuildingInst | undefined } {
    const r = this.cv.getBoundingClientRect();
    const [fx, fy] = this.T(e.clientX - r.left, e.clientY - r.top);
    const x = Math.floor(fx);
    const y = Math.floor(fy);
    const core = this.app.viewCore;
    return { x, y, b: core.planets.buildingAt(core.planets.active, x, y) };
  }

  private onMove(e: PointerEvent) {
    const { b } = this.pick(e);
    this.hover = b ?? null;
    this.cv.style.cursor = b ? 'pointer' : 'crosshair';
    if (b) {
      const def = BUILDINGS[b.type];
      this.label.textContent = `${def.name} Lv.${b.level}${b.slimes.length ? ` · 슬라임 ${b.slimes.length}` : ''}`;
      this.label.classList.add('on');
    } else {
      this.label.textContent = '';
      this.label.classList.remove('on');
    }
  }

  private onClick(e: MouseEvent) {
    const { x, y, b } = this.pick(e);
    const core = this.app.viewCore;
    const p = core.planets.active;
    if (b && !this.app.building) {
      const s = BUILDINGS[b.type].size;
      this.app.select(b.id);
      this.app.focus(b.x + (s - 1) / 2, b.y + (s - 1) / 2);
      this.app.sfx.play('click');
      return;
    }
    const t = core.planets.tile(p, x, y);
    if (t && t.d <= p.radius + 1) {
      this.app.focus(x, y);
      this.app.sfx.play('click');
    }
  }
}
