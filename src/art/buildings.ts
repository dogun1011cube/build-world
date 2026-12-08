import { PixelCanvas, col, shade, mix, artRng } from './pixel';
import { Iso, glassBox, lattice } from './iso';
import { PAL, MATS, mat } from './palette';
import type { BuildingId } from '../data/buildings';
import { BUILDINGS } from '../data/buildings';

export interface BuildingArt {
  pc: PixelCanvas;
  glow: PixelCanvas;
  /** 기준점(발판 아래 꼭짓점) */
  ax: number;
  ay: number;
  meta: BuildingMeta;
}

export interface BuildingMeta {
  smoke: [number, number][];
  steam: [number, number][];
  hub?: [number, number];
  pad?: [number, number];
  lights: [number, number, string][];
  top: number;
}

const HEIGHT: Partial<Record<BuildingId, number>> = {
  arcology: 150,
  orbitalElevator: 220,
  spaceport: 110,
  windTurbine: 70,
  commsArray: 70,
  defenseTower: 64,
  miningFacility: 90,
  fusionReactor: 90,
  starForge: 90,
};

export function tierOf(level: number): number {
  return level >= 5 ? 2 : level >= 3 ? 1 : 0;
}

type Ctx = {
  iso: Iso;
  pc: PixelCanvas;
  glow: PixelCanvas;
  s: number;
  t: number;
  meta: BuildingMeta;
  rnd: () => number;
  /** 단위 → 기준점 상대 화면좌표 */
  rel: (x: number, y: number, z: number) => [number, number];
  ax: number;
  ay: number;
};

function base(c: Ctx, style: 'dirt' | 'stone' | 'concrete' | 'tech' | 'none', inset = 0.5) {
  const n = c.s * 8;
  if (style === 'none') return;
  const m = style === 'dirt' ? mat('#8a6a4a', 0.12, 0.3) : style === 'stone' ? mat('#8a8088', 0.15, 0.3) : style === 'concrete' ? mat('#8a929e', 0.12, 0.3) : mat('#c8d2de', 0.1, 0.3);
  c.iso.box(inset, inset, 0, n - inset * 2, n - inset * 2, style === 'dirt' ? 1 : 2, m, { edges: style !== 'dirt' });
  if (style === 'tech') {
    // 바닥 발광선
    const [x0, y0] = c.iso.P(inset, n - inset, 1);
    for (let i = 0; i < n - inset * 2; i++) {
      c.glow.set(x0 + i * 2, y0 + i, col('#5ae0ff', 170));
      c.glow.set(x0 + i * 2 + 1, y0 + i, col('#5ae0ff', 170));
      c.pc.set(x0 + i * 2, y0 + i, col('#7ff0ff'));
      c.pc.set(x0 + i * 2 + 1, y0 + i, col('#7ff0ff'));
    }
  }
}

const DRAW: Record<BuildingId, (c: Ctx) => void> = {
  // ───── 1단계
  forager(c) {
    const { iso, t } = c;
    base(c, 'dirt');
    const b = iso.box(2, 2, 1, 4.5, 4, 5, MATS.wood);
    iso.faceRect('L', b, 1.5, 0, 1.5, 3.5, PAL.woodDark);
    iso.faceRect('R', b, 1.5, 2, 1, 1.5, t > 0 ? PAL.winWarm : '#3a2a20', t > 0 ? 0.8 : 0);
    iso.roofGable(2, 2, 6, 4.5, 4, 4, MATS.thatch, 0.7);
    // 과일 바구니
    iso.box(6, 5.5, 1, 1.5, 1.5, 1.5, mat('#b8864e'));
    const [fx, fy] = iso.P(6.7, 6.2, 3);
    for (const [dx, dy, cc] of [[0, 0, '#ff6a5a'], [1, 0, '#ffd24a'], [0, -1, '#7ad04a']] as const) c.pc.set(fx + dx, fy + dy, col(cc));
    if (t >= 1) {
      iso.box(0.8, 5.5, 1, 1, 1, 4, MATS.wood);
      iso.box(0.5, 4.8, 5, 2, 2.5, 0.6, MATS.thatch);
    }
    if (t >= 2) {
      iso.antenna(6.5, 2, 1, 7, PAL.woodDark, PAL.winWarm);
    }
  },
  miningPit(c) {
    const { iso, pc, t } = c;
    base(c, 'dirt', 0.3);
    const [cx, cy] = iso.P(4, 4, 1);
    pc.ellipse(cx, cy, 9, 4.5, col('#4a3426'));
    pc.ellipse(cx, cy + 0.5, 7, 3.2, col('#2a1c18'));
    pc.ellipse(cx, cy + 1, 4, 1.6, col('#140c0c'));
    // 나무 틀(데릭)
    const w = PAL.wood;
    const [lx, ly] = iso.P(2.5, 5.5, 1);
    const [rx, ry] = iso.P(5.5, 2.5, 1);
    const [tx, ty] = iso.P(4, 4, 13);
    pc.line(lx, ly, tx, ty, col(w));
    pc.line(rx, ry, tx, ty, col(w));
    pc.line(lx + 1, ly, tx + 1, ty, col(PAL.woodDark));
    pc.ellipse(tx, ty, 1.5, 1.5, col('#c8a070'));
    pc.line(tx, ty, cx, cy, col('#c8c0b0'));
    // 광석 더미
    const [ox, oy] = iso.P(6.5, 6, 1);
    pc.ellipse(ox, oy - 1, 3, 2, col('#a07040'));
    pc.set(ox - 1, oy - 2, col('#ffd27a'));
    pc.set(ox + 1, oy - 1, col('#e8964a'));
    if (t >= 1) {
      iso.box(0.8, 1, 1, 1.6, 1.2, 1.4, MATS.steelDark);
      iso.light(1.6, 1.6, 4, PAL.winWarm);
    }
    if (t >= 2) {
      iso.box(5.6, 0.8, 1, 1.6, 1.6, 4, MATS.steel);
      iso.light(6.4, 1.6, 6, '#ffb347');
    }
  },
  nest(c) {
    const { iso, pc, t } = c;
    const [cx, cy] = iso.P(4, 4, 0);
    const r = 8 + t * 1.5;
    pc.ellipse(cx, cy - 1, r, r / 2, col('#6a4a2e'));
    pc.ellipse(cx, cy - 2, r - 1, r / 2 - 0.5, col('#5aa04a'));
    pc.ellipse(cx, cy - 1.5, r - 3, r / 2 - 1.8, col('#3f7a3a'));
    pc.ellipse(cx, cy - 1, r - 5, r / 2 - 2.8, col('#c8f0a0'));
    // 잔가지
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const x = Math.round(cx + Math.cos(a) * r);
      const y = Math.round(cy - 1 + Math.sin(a) * r * 0.5);
      pc.set(x, y, col('#8a6040'));
      pc.set(x + 1, y - 1, col('#a07850'));
    }
    pc.set(cx - 4, cy - 4, col('#ff9ad8'));
    pc.set(cx + 5, cy - 3, col('#ffe066'));
    if (t >= 1) {
      for (const [dx, dy] of [[-6, -6], [6, -5]]) {
        pc.rect(cx + dx, cy + dy, 1, 3, col('#efe2c8'));
        pc.ellipse(cx + dx + 0.5, cy + dy, 2, 1.2, col('#ff7ab0'));
      }
    }
    if (t >= 2) {
      iso.light(2, 2, 6, '#8ff6ff');
      iso.light(6, 5, 7, '#ffe066');
    }
  },

  // ───── 2단계
  windTurbine(c) {
    const { iso, t } = c;
    base(c, 'stone');
    iso.box(2.5, 2.5, 2, 3, 3, 3, MATS.stone);
    const h = 30 + t * 6;
    iso.cyl(4, 4, 5, 0.9, h, MATS.white, { bands: [{ v: 12, c: PAL.coral }] });
    iso.box(3.2, 3.2, 5 + h, 1.6, 2.8, 2.2, MATS.white);
    c.meta.hub = c.rel(4, 6.2, 6 + h);
    if (t >= 1) iso.light(4, 4, 9, PAL.red);
    if (t >= 2) iso.antenna(4, 3.4, 7 + h, 4, PAL.steelLight);
  },
  researchHut(c) {
    const { iso, pc, t } = c;
    base(c, 'stone');
    iso.cyl(4, 4, 2, 2.6, 9 + t * 5, mat('#c8b8a0', 0.15, 0.3));
    const top = 11 + t * 5;
    const [rx, ry] = iso.P(4, 4, top);
    // 원뿔 지붕
    for (let y = 0; y < 8; y++) {
      const hw = Math.round(8.5 * (y / 8));
      for (let x = -hw; x <= hw; x++) pc.set(rx + x, ry - 8 + y, col(x < -hw / 3 ? '#8a7ac8' : x > hw / 3 ? '#4a3a88' : '#6a5ab0'));
    }
    const [wx, wy] = iso.P(4, 6.4, 6);
    pc.rect(wx - 1, wy, 2, 3, col(PAL.winWarm));
    c.glow.rect(wx - 1, wy, 2, 3, col(PAL.winWarm, 220));
    // 망원경
    pc.line(rx + 3, ry - 4, rx + 9, ry - 9, col('#d8c890'));
    pc.line(rx + 3, ry - 3, rx + 9, ry - 8, col('#a89060'));
    if (t >= 1) {
      const [dx, dy] = iso.P(1.5, 6, 4);
      pc.ellipse(dx, dy, 3, 1.5, col('#c9d5e2'));
      pc.set(dx, dy - 2, col('#8b9bb0'));
    }
    if (t >= 2) iso.antenna(4, 4, top + 8, 5, PAL.steelLight, '#7ff0ff');
  },
  storehouse(c) {
    const { iso, t } = c;
    base(c, 'stone');
    const h = 6 + t * 2;
    const b = iso.box(1.5, 2, 2, 5.5, 4.5, h, MATS.wood);
    iso.faceRect('L', b, 1.5, 0, 2.5, h - 1.5, PAL.woodDark);
    iso.faceBand('R', b, 2, 0.6, shade(PAL.wood, -0.45));
    iso.faceBand('L', b, h - 1, 0.6, shade(PAL.wood, -0.3));
    iso.roofGable(1.5, 2, 2 + h, 5.5, 4.5, 3, MATS.terracotta, 0.6);
    // 상자
    iso.box(6.6, 6.2, 2, 1.2, 1.2, 1.4, mat('#c8964e'));
    iso.box(0.4, 6.4, 2, 1, 1, 1.2, mat('#b8864e'));
    if (t >= 1) iso.faceBand('L', b, 2, 0.6, PAL.steelDark);
    if (t >= 2) iso.light(4.2, 6.5, 2 + h - 1, PAL.winWarm);
  },
  greenhouse(c) {
    const { iso, pc, t } = c;
    base(c, 'stone');
    iso.box(1, 1.5, 2, 6, 5, 1.5, MATS.stone);
    // 내부 식물
    for (let i = 0; i < 14; i++) {
      const [px, py] = iso.P(1.8 + c.rnd() * 4.5, 2.2 + c.rnd() * 4, 4 + c.rnd() * 3);
      pc.set(px, py, col(i % 4 === 0 ? '#ff9ad8' : i % 2 ? '#7ad04a' : '#3f8a40'));
      pc.set(px + 1, py, col('#5aa048'));
    }
    glassBox(iso, 1, 1.5, 3.5, 6, 5, 4 + t, '#9af0ff', '#d8f4ff');
    iso.roofGable(1, 1.5, 7.5 + t, 6, 5, 3, mat('#a8e8f0', 0.15, 0.25), 0.2);
    if (t >= 1) iso.light(1.5, 6.5, 6, '#c8ff8a');
    if (t >= 2) iso.antenna(7, 1.5, 3.5, 8, PAL.steelLight, '#7ff0ff');
  },
  nursery(c) {
    const { iso, pc, t } = c;
    base(c, 'stone');
    iso.box(1.5, 1.5, 2, 5, 5, 3, mat('#e8c8d8', 0.12, 0.3));
    iso.dome(4, 4, 5, 2.4, mat('#ffb0d0', 0.2, 0.3), { height: 7, glass: true, tint: '#ffc8e8', inside: (p, cx, cy) => {
      p.ellipse(cx - 3, cy - 2, 1.6, 2.2, col('#fff4e0'));
      p.ellipse(cx + 2, cy - 2.5, 1.6, 2.2, col('#c8f0ff'));
      p.ellipse(cx, cy - 1, 1.6, 2.2, col('#e0ffc8'));
    } });
    // 하트 간판
    const [hx, hy] = iso.P(6.5, 4, 5);
    for (const [dx, dy] of [[0, 0], [1, 0], [3, 0], [4, 0], [0, 1], [1, 1], [2, 1], [3, 1], [4, 1], [1, 2], [2, 2], [3, 2], [2, 3]]) {
      pc.set(hx + dx - 2, hy + dy - 3, col('#ff5a8a'));
      c.glow.set(hx + dx - 2, hy + dy - 3, col('#ff5a8a', 200));
    }
    if (t >= 1) iso.box(0.5, 5.8, 2, 1.5, 1.5, 2, mat('#c8e8f8'));
    if (t >= 2) iso.light(1.2, 6.5, 5, '#ffe066');
  },

  // ───── 3단계
  miningFacility(c) {
    const { iso, pc, t } = c;
    base(c, 'concrete');
    // 호퍼 건물
    const b = iso.box(1.5, 7, 2, 7, 7.5, 12 + t * 2, MATS.steelDark);
    iso.windows('L', b, { v0: 4, rows: 2, du: 3, lit: 0.7, seed: 3 });
    iso.windows('R', b, { v0: 6, rows: 1, du: 3, lit: 0.6, seed: 4 });
    iso.faceBand('L', b, 1, 1, PAL.amber);
    // 드릴 탑
    lattice(iso, 9.5, 2, 2, 4, 4, 40 + t * 6, '#c8a050');
    iso.box(9, 1.5, 42 + t * 6, 5, 5, 3, mat('#d8a040'));
    const [dx, dy] = iso.P(11.5, 4, 2);
    pc.rect(dx - 1, dy - 30, 2, 30, col('#8b9bb0'));
    // 컨베이어
    iso.pipe(5, 5, 8, 6, 'x', '#5a5a5a', 2);
    // 굴뚝
    iso.cyl(3, 9, 14 + t * 2, 1, 10, MATS.steel, { bands: [{ v: 6, c: PAL.red }] });
    c.meta.smoke.push(c.rel(3, 9, 26 + t * 2));
    // 광석 더미
    const [ox, oy] = iso.P(12, 13, 2);
    pc.ellipse(ox, oy - 2, 6, 3, col('#a07040'));
    pc.ellipse(ox - 1, oy - 3, 4, 2, col('#c08850'));
    pc.set(ox, oy - 4, col('#ffd27a'));
    iso.light(14, 2, 45 + t * 6, PAL.red);
    iso.light(9.5, 6, 20, PAL.amber);
    if (t >= 2) iso.cyl(14, 10, 2, 1.5, 8, MATS.steel);
  },
  geothermal(c) {
    const { iso, pc, t } = c;
    base(c, 'concrete');
    // 냉각탑 (아래가 넓음)
    const [cx, cy] = iso.P(3.5, 4, 2);
    const h = 16 + t * 3;
    for (let y = 0; y < h; y++) {
      const k = y / h;
      const r = 2.6 - Math.sin(k * Math.PI * 0.8) * 0.7 - k * 0.3;
      const rx = r * 2.83;
      for (let x = Math.floor(-rx); x <= Math.ceil(rx); x++) {
        const tt = x / rx;
        const cc = tt < -0.5 ? '#d0d4d8' : tt < 0.3 ? '#a8aeb6' : '#7a8290';
        pc.set(cx + x, cy - y + Math.round(r * 1.41 * Math.sqrt(Math.max(0, 1 - tt * tt))), col(cc));
      }
    }
    pc.ellipse(cx, cy - h, 2.2 * 2.83 - 1, 2.2 * 1.41, col('#4a5060'));
    pc.ellipse(cx, cy - h + 1, 1.6 * 2.83, 1.2, col('#ff8a3a'));
    c.glow.ellipse(cx, cy - h + 1, 1.6 * 2.83, 1.4, col('#ff8a3a', 160));
    c.meta.steam.push([cx - c.ax, cy - h - c.ay]);
    const b = iso.box(5.5, 4, 2, 2, 3.5, 6, MATS.steelDark);
    iso.faceRect('L', b, 0.5, 2, 1, 2, '#ff9a4a', 0.9);
    iso.pipe(4, 6.5, 4, 3, 'x', '#c87a3a', 2);
    if (t >= 1) iso.light(7, 4.5, 9, PAL.red);
  },
  factory(c) {
    const { iso, t } = c;
    base(c, 'concrete');
    const h = 8 + t * 2;
    const b = iso.box(1, 1.5, 2, 6.5, 5.5, h, mat('#9a5a48', 0.15, 0.32));
    iso.windows('L', b, { v0: 2.5, rows: 1 + (t > 0 ? 1 : 0), dv: 3.5, du: 2, lit: 0.85, seed: 11 });
    iso.windows('R', b, { v0: 2.5, rows: 1, du: 2, lit: 0.8, seed: 12 });
    // 톱니 지붕
    for (let i = 0; i < 3; i++) iso.roofGable(1 + i * 2.2, 1.5, 2 + h, 1.8, 5.5, 2.5, mat('#6a7484', 0.2, 0.3), 0);
    iso.cyl(6, 2.5, 2 + h, 0.7, 6 + t * 2, MATS.steelDark, { bands: [{ v: 3, c: PAL.amber }] });
    c.meta.smoke.push(c.rel(6, 2.5, 9 + h + t * 2));
    if (t >= 2) {
      iso.cyl(2, 2.5, 2 + h, 0.6, 5, MATS.steelDark);
      c.meta.smoke.push(c.rel(2, 2.5, 8 + h));
    }
  },
  warehouse(c) {
    const { iso, t } = c;
    base(c, 'concrete');
    const h = 8 + t * 2;
    const b = iso.box(1, 1, 2, 6.5, 6.5, h, MATS.steel);
    // 셔터 문
    iso.faceRect('L', b, 1, 0, 3, 5, '#5a6676');
    for (let v = 1; v < 5; v += 1) iso.faceRect('L', b, 1, v, 3, 0.4, '#3a4454');
    iso.faceRect('R', b, 1, 0, 2.5, 4.5, '#5a6676');
    iso.faceBand('L', b, h - 1.2, 0.8, PAL.amber);
    iso.faceBand('R', b, h - 1.2, 0.8, shade(PAL.amber, -0.3));
    iso.box(2.5, 2.5, 2 + h, 1.5, 1.5, 1.2, MATS.steelDark);
    iso.light(7.5, 7.5, h + 1, PAL.winWarm);
    if (t >= 1) iso.box(5, 2, 2 + h, 2, 2, 2.5, mat('#4f9a50'));
  },
  transitHub(c) {
    const { iso, pc, t } = c;
    base(c, 'tech');
    // 플랫폼
    iso.box(1, 1, 2, 6, 6, 1.5, MATS.white);
    // 아치 고리
    const [cx, cy] = iso.P(4, 4, 3.5);
    for (let a = Math.PI; a <= Math.PI * 2; a += 0.03) {
      const x = Math.round(cx + Math.cos(a) * 10);
      const y = Math.round(cy - 2 + Math.sin(a) * (11 + t * 2));
      pc.set(x, y, col('#d8e2ec'));
      pc.set(x, y + 1, col('#8b9bb0'));
      c.glow.set(x, y + 1, col('#5ae0ff', 120));
    }
    // 레일
    const [rx, ry] = iso.P(0.5, 4, 3.5);
    for (let i = 0; i < 14; i++) {
      pc.set(rx + i * 2, ry + i, col('#7ff0ff'));
      c.glow.set(rx + i * 2, ry + i, col('#7ff0ff', 220));
    }
    iso.box(3, 3, 3.5, 2, 2, 3, mat('#3fc4b8'));
    iso.light(4, 4, 8, '#7ff0ff', 2);
    if (t >= 2) iso.antenna(1.5, 1.5, 3.5, 12, PAL.steelLight, '#7ff0ff');
  },
  condo(c) {
    const { iso, t } = c;
    base(c, 'concrete');
    const floors = 3 + t;
    for (let f = 0; f < floors; f++) {
      const off = f % 2 ? 0.4 : 0;
      const b = iso.box(1.2 + off, 1.2, 2 + f * 5, 5.6, 5.6, 5, f % 2 ? MATS.cream : mat('#e0a888', 0.12, 0.3));
      iso.windows('L', b, { v0: 1.5, rows: 1, du: 2, lit: 0.75, seed: 20 + f, litC: f % 3 === 0 ? PAL.winPink : PAL.winWarm });
      iso.windows('R', b, { v0: 1.5, rows: 1, du: 2, lit: 0.7, seed: 30 + f });
    }
    const top = 2 + floors * 5;
    iso.box(1.5, 1.5, top, 5, 5, 0.6, mat('#5aa04a'));
    iso.light(2.5, 3, top + 1.5, '#a8e070');
    if (t >= 2) iso.antenna(6, 2, top, 6, PAL.steelLight);
  },

  // ───── 4단계
  researchComplex(c) {
    const { iso, t } = c;
    base(c, 'tech');
    const b = iso.box(1, 1, 2, 6, 6, 4, MATS.white);
    iso.faceBand('L', b, 1.5, 1, '#3fc4b8');
    iso.faceBand('R', b, 1.5, 1, '#2a8a88');
    iso.windows('L', b, { v0: 1.6, rows: 1, du: 1.6, ww: 1, wh: 0.8, lit: 1, litC: PAL.winCool, seed: 5 });
    iso.dome(4, 4, 6, 2.6 + t * 0.2, mat('#7fe8ff'), { height: 8 + t, glass: true, tint: '#7fe8ff', glowRim: '#5ae0ff', inside: (p, cx, cy) => {
      p.rect(cx - 1, cy - 5, 2, 5, col('#c8d4e0'));
      p.ellipse(cx, cy - 6, 2, 1.5, col('#3fc4b8'));
    } });
    if (t >= 1) iso.antenna(1.5, 6, 6, 10, PAL.steelLight, '#7ff0ff');
    if (t >= 2) iso.box(6, 1, 6, 1.5, 1.5, 3, MATS.white);
  },
  biodome(c) {
    const { iso, t } = c;
    base(c, 'tech');
    iso.box(0.6, 0.6, 2, 6.8, 6.8, 1.5, MATS.white);
    iso.dome(4, 4, 3.5, 3.4, mat('#8af0d0'), { height: 12 + t * 2, glass: true, tint: '#9af8e0', ribs: 4, glowRim: '#8affd0', inside: (p, cx, cy, rx) => {
      const g = ['#a8e070', '#5cb04c', '#2f7a42'];
      for (let i = 0; i < 6; i++) {
        const x = cx - rx * 0.6 + i * rx * 0.24;
        const h = 3 + ((i * 7) % 5);
        p.rect(Math.round(x), Math.round(cy - h), 1, h, col('#6a4630'));
        p.ellipse(x, cy - h - 1, 2.6, 2.2, col(g[i % 3]));
      }
      p.set(cx - 2, cy - 8, col('#ff9ad8'));
    } });
    if (t >= 2) iso.light(7, 4, 4, '#8affd0');
  },
  refinery(c) {
    const { iso, pc, t } = c;
    base(c, 'concrete');
    iso.cyl(2.5, 2.5, 2, 1.8, 10 + t * 2, MATS.steel, { bands: [{ v: 3, c: PAL.steelDark }, { v: 8, c: PAL.steelDark }] });
    iso.cyl(6, 5.5, 2, 1.4, 7, MATS.steelDark);
    // 크리스탈 관
    const [tx, ty] = iso.P(5.5, 2, 2);
    const h = 14 + t * 2;
    for (let y = 0; y < h; y++) {
      for (let x = -2; x <= 2; x++) {
        const edge = Math.abs(x) === 2;
        pc.set(tx + x, ty - y, col(edge ? '#c8d4e0' : y % 4 < 2 ? '#7ff0ff' : '#3fc4b8'));
        if (!edge) c.glow.set(tx + x, ty - y, col('#5ae0ff', 150));
      }
    }
    pc.rect(tx - 3, ty - h - 1, 7, 2, col('#8b9bb0'));
    iso.pipe(2.5, 4.5, 6, 3, 'x', '#7a8898', 2);
    iso.light(2.5, 2.5, 13 + t * 2, '#7ff0ff');
  },
  circuitFab(c) {
    const { iso, pc, t } = c;
    base(c, 'tech');
    const b = iso.box(1, 1, 2, 6, 6, 7 + t * 2, MATS.white);
    iso.faceBand('L', b, 2, 0.8, '#57e88f');
    iso.faceBand('R', b, 2, 0.8, '#3aa868');
    iso.windows('L', b, { v0: 4, rows: 1 + t, dv: 2.5, du: 1.5, ww: 1, wh: 1, lit: 0.9, litC: '#a8ffc8', seed: 9 });
    // 태양광 패널
    const top = 9 + t * 2;
    for (let i = 0; i < 2; i++) iso.box(1.5 + i * 3, 1.5, top, 2.5, 5, 0.6, mat('#2a3a6a', 0.3, 0.2));
    // 칩 로고
    const [lx, ly] = iso.P(7, 4, 5 + t);
    pc.rect(lx - 2, ly - 2, 4, 3, col('#1a2a3a'));
    pc.rect(lx - 1, ly - 1, 2, 1, col('#57e88f'));
    c.glow.rect(lx - 1, ly - 1, 2, 1, col('#57e88f', 240));
  },
  fusionReactor(c) {
    const { iso, pc, t } = c;
    base(c, 'tech');
    iso.cyl(8, 8, 2, 6, 6, MATS.white, { bands: [{ v: 3, c: '#c45ad8' }] });
    // 토러스 고리
    const [cx, cy] = iso.P(8, 8, 9);
    for (let a = 0; a < Math.PI * 2; a += 0.015) {
      const x = Math.round(cx + Math.cos(a) * 20);
      const y = Math.round(cy + Math.sin(a) * 9);
      for (const dy of [0, 1, 2]) {
        pc.set(x, y + dy, col(dy === 0 ? '#ffb0ff' : '#c45ad8'));
        c.glow.set(x, y + dy, col('#ff7aff', 140));
      }
    }
    // 중심 핵
    pc.ellipse(cx, cy - 6, 5, 5, (_x, _y, nx, ny) => col(nx * nx + ny * ny < 0.35 ? '#ffffff' : -nx - ny > 0 ? '#ffd0ff' : '#ff8aff'));
    c.glow.ellipse(cx, cy - 6, 9, 9, col('#ff9aff', 110));
    c.glow.ellipse(cx, cy - 6, 5, 5, col('#ffffff', 220));
    // 냉각탑
    for (const [x, y] of [[2, 13], [13, 2]]) {
      iso.cyl(x, y, 2, 1.4, 12 + t * 3, MATS.steel, { bands: [{ v: 5, c: '#c45ad8' }] });
      c.meta.steam.push(c.rel(x, y, 15 + t * 3));
    }
    c.meta.lights.push([cx - c.ax, cy - 6 - c.ay, '#ff9aff']);
  },
  arcology(c) {
    const { iso, t } = c;
    base(c, 'tech');
    // 넓은 받침 + 테라스
    const podium = iso.box(1, 1, 2, 14, 14, 8, mat('#4a4a7a', 0.15, 0.3));
    iso.windows('L', podium, { v0: 2, rows: 2, du: 2, dv: 3, lit: 0.8, seed: 41, litC: PAL.winWarm });
    iso.windows('R', podium, { v0: 2, rows: 2, du: 2, dv: 3, lit: 0.7, seed: 42, litC: PAL.winPink });
    iso.box(1.5, 1.5, 10, 13, 13, 0.8, mat('#4f9a50'));
    // 나무 테라스
    for (const [x, y] of [[2.5, 11], [11, 2.5], [12.5, 12.5]]) iso.dome(x, y, 10.8, 1.1, mat('#5cb04c'), { height: 3 });
    // 주 타워 (단계적으로 좁아짐)
    const tiers = [
      { o: 3.5, h: 34, m: mat('#e0d8f0', 0.1, 0.3), lit: PAL.winPink },
      { o: 5, h: 30 + t * 10, m: mat('#f0c8a0', 0.1, 0.32), lit: PAL.winWarm },
      { o: 6.2, h: 18 + t * 6, m: mat('#c8d8f0', 0.1, 0.3), lit: PAL.winCool },
    ];
    let z = 10.8;
    tiers.forEach((tr, i) => {
      const w = 16 - tr.o * 2;
      const b = iso.box(tr.o, tr.o, z, w, w, tr.h, tr.m);
      iso.windows('L', b, { v0: 2, rows: Math.floor((tr.h - 3) / 3), dv: 3, du: 1.6, ww: 1, wh: 1.6, lit: 0.85, litC: tr.lit, seed: 50 + i });
      iso.windows('R', b, { v0: 2, rows: Math.floor((tr.h - 3) / 3), dv: 3, du: 1.6, ww: 1, wh: 1.6, lit: 0.75, litC: tr.lit, seed: 60 + i });
      z += tr.h;
      iso.box(tr.o - 0.4, tr.o - 0.4, z, w + 0.8, w + 0.8, 1, mat('#5aa04a'));
      z += 1;
    });
    // 첨탑
    iso.cyl(8, 8, z, 1.2, 6, mat('#ffd56a'));
    iso.antenna(8, 8, z + 6, 12 + t * 4, PAL.steelLight, '#ff5aff');
    iso.light(8, 8, z + 3, '#ffd56a', 2);
    c.meta.lights.push([...c.rel(8, 8, z + 18 + t * 4), '#ff5aff']);
  },

  // ───── 5단계
  spaceport(c) {
    const { iso, pc, t } = c;
    base(c, 'tech');
    // 발사대
    const [px, py] = iso.P(8, 9, 2.5);
    pc.ellipse(px, py, 24, 12, col('#4a5468'));
    pc.ellipse(px, py, 22, 11, col('#5e6a80'));
    pc.ellipse(px, py, 14, 7, col('#3a4458'));
    for (let a = 0; a < Math.PI * 2; a += Math.PI / 6) {
      const x = Math.round(px + Math.cos(a) * 18);
      const y = Math.round(py + Math.sin(a) * 9);
      pc.set(x, y, col('#ffd56a'));
      c.glow.set(x, y, col('#ffd56a', 220));
    }
    c.meta.pad = [px - c.ax, py - c.ay];
    // 격납고
    const hb = iso.box(10.5, 1, 2, 5, 5, 8 + t * 2, MATS.white);
    iso.faceRect('L', hb, 0.8, 0, 3.4, 6, '#3a4458');
    iso.faceBand('R', hb, 6 + t * 2, 0.8, '#ff7a5a');
    iso.dome(13, 3.5, 10 + t * 2, 1.4, MATS.white, { height: 4 });
    // 발사 지지탑
    lattice(iso, 1.5, 6, 2, 2.5, 2.5, 46, '#d8a040');
    iso.box(1, 5.5, 48, 3.5, 3.5, 2, mat('#d8a040'));
    iso.light(2.7, 7.2, 51, PAL.red);
    iso.light(2.7, 7.2, 30, PAL.amber);
    if (t >= 1) iso.antenna(14, 14, 2, 18, PAL.steelLight, '#7ff0ff');
  },
  commsArray(c) {
    const { iso, pc, t } = c;
    base(c, 'tech');
    lattice(iso, 2.5, 2.5, 2, 3, 3, 30 + t * 6, '#c9d5e2');
    const top = 32 + t * 6;
    const [dx, dy] = iso.P(4, 4, top);
    pc.ellipse(dx, dy, 9, 5, (_x, _y, nx, ny) => col(-nx - ny > 0.4 ? '#ffffff' : nx + ny > 0.6 ? '#8b9bb0' : '#c9d5e2'));
    pc.ellipse(dx + 1, dy, 6, 3, col('#a8b4c4'));
    pc.line(dx, dy, dx + 4, dy - 6, col('#5a6676'));
    pc.set(dx + 4, dy - 7, col('#ff5a5a'));
    c.glow.set(dx + 4, dy - 7, col('#ff5a5a', 255));
    c.meta.lights.push([dx + 4 - c.ax, dy - 7 - c.ay, '#ff5a5a']);
    iso.box(1, 5.5, 2, 2.5, 2, 3, MATS.white);
    iso.light(5.5, 5.5, 18, '#7ff0ff');
  },
  defenseTower(c) {
    const { iso, pc, t } = c;
    base(c, 'concrete');
    // 받침대
    iso.box(1.2, 1.2, 2, 5.6, 5.6, 4, MATS.steelDark, { edges: true });
    iso.cyl(4, 4, 6, 2.4, 3 + t, MATS.steel, { bands: [{ v: 0.5, c: '#ff5a5a' }] });
    // 포탑 머리
    const hz = 9 + t;
    iso.dome(4, 4, hz, 2.6, mat('#a8b4c4'), { height: 5 });
    const [hx, hy] = iso.P(4, 4, hz + 3);
    // 포신 (오른쪽 위를 겨눔)
    const len = 9 + t * 2;
    for (let i = 0; i < len; i++) {
      pc.set(hx + 2 + i, hy - 1 - Math.round(i * 0.55), col('#d8e2ec'));
      pc.set(hx + 2 + i, hy - Math.round(i * 0.55), col('#5a6676'));
      if (t >= 1) pc.set(hx + 1 + i, hy + 2 - Math.round(i * 0.55), col('#8b9bb0'));
    }
    const mx = hx + 2 + len;
    const my = hy - 1 - Math.round(len * 0.55);
    pc.set(mx, my, col('#ff7a7a'));
    c.glow.set(mx, my, col('#ff5a5a', 255));
    c.meta.lights.push([mx - c.ax, my - c.ay, '#ff5a5a']);
    // 조준 렌즈
    pc.set(hx - 1, hy, col('#7ff0ff'));
    c.glow.set(hx - 1, hy, col('#7ff0ff', 220));
    if (t >= 2) iso.light(1.6, 6.8, 6, '#ff5a5a');
  },
  observatory(c) {
    const { iso, pc, t } = c;
    base(c, 'tech');
    const b = iso.box(1.2, 1.2, 2, 5.6, 5.6, 6 + t * 2, MATS.white);
    iso.windows('L', b, { v0: 2, rows: 1, du: 2, lit: 0.9, litC: PAL.winCool, seed: 77 });
    const d = iso.dome(4, 4, 8 + t * 2, 2.6, mat('#c8d4e0'), { height: 8 });
    // 관측 슬릿
    for (let y = 0; y < 7; y++) {
      pc.set(Math.round(d.Cx) + 1, Math.round(d.Cy - 7 + y), col('#141d3a'));
      pc.set(Math.round(d.Cx) + 2, Math.round(d.Cy - 7 + y), col('#141d3a'));
    }
    pc.line(d.Cx + 2, d.Cy - 4, d.Cx + 7, d.Cy - 10, col('#d8c890'));
    iso.light(1.6, 6.8, 4, '#7ff0ff');
  },
  orbitalElevator(c) {
    const { iso, pc, t } = c;
    base(c, 'tech');
    const b = iso.box(2, 2, 2, 12, 12, 10, MATS.white);
    iso.windows('L', b, { v0: 3, rows: 2, du: 2, dv: 3, lit: 0.8, litC: PAL.winCool, seed: 88 });
    iso.windows('R', b, { v0: 3, rows: 2, du: 2, dv: 3, lit: 0.8, litC: PAL.winCool, seed: 89 });
    iso.box(5, 5, 12, 6, 6, 8, mat('#a8b4c4'));
    // 하늘로 이어지는 케이블
    const [cx, cy] = iso.P(8, 8, 20);
    for (let y = 0; y < 190; y++) {
      const a = Math.max(0, 255 - y * 1.1);
      pc.set(cx - 1, cy - y, col('#d8e2ec', Math.round(a)));
      pc.set(cx, cy - y, col('#7ff0ff', Math.round(a)));
      pc.set(cx + 1, cy - y, col('#8b9bb0', Math.round(a)));
      c.glow.set(cx, cy - y, col('#7ff0ff', Math.round(a * 0.8)));
    }
    // 승강기 캡슐
    for (const yy of [40, 95 + t * 10]) {
      pc.rect(cx - 3, cy - yy, 7, 4, col('#e8eef4'));
      pc.rect(cx - 2, cy - yy + 1, 5, 1, col(PAL.winCool));
      c.glow.rect(cx - 2, cy - yy + 1, 5, 1, col(PAL.winCool, 230));
    }
    c.meta.lights.push([cx - c.ax, cy - 120 - c.ay, '#7ff0ff']);
  },
  tradeTerminal(c) {
    const { iso, t } = c;
    base(c, 'tech');
    iso.box(1, 1, 2, 6, 3, 5, MATS.steel);
    const colors = ['#d85a4a', '#3f8ad8', '#e8b040', '#4fb05a'];
    for (let i = 0; i < 4 + t * 2; i++) {
      const x = 1 + (i % 3) * 2;
      const y = 4.5 + Math.floor(i / 3) * 0 + (i >= 3 ? 0 : 0);
      const z = 2 + Math.floor(i / 3) * 2;
      iso.box(x, y, z, 1.8, 2.5, 2, mat(colors[i % 4], 0.15, 0.3));
    }
    // 크레인
    iso.box(6.5, 1, 2, 1, 1, 14, mat('#e8b040'));
    iso.box(2, 1, 16, 5.5, 1, 1, mat('#e8b040'));
    iso.light(7, 1.5, 17, PAL.red);
  },

  // ───── 6단계
  exoticCollector(c) {
    const { iso, pc, t } = c;
    base(c, 'tech');
    iso.box(2.5, 2.5, 2, 3, 3, 16 + t * 3, mat('#2a2040', 0.2, 0.3));
    iso.roofPyramid(2.5, 2.5, 18 + t * 3, 3, 3, 5, mat('#3a2a5a'));
    const [cx, cy] = iso.P(4, 4, 14);
    for (let a = 0; a < Math.PI * 2; a += 0.02) {
      const x = Math.round(cx + Math.cos(a) * 11);
      const y = Math.round(cy + Math.sin(a) * 4);
      if (Math.sin(a) > -0.2 || pc.alpha(x, y) === 0) {
        pc.set(x, y, col('#ff74dc'));
        c.glow.set(x, y, col('#ff74dc', 200));
      }
    }
    for (let i = 0; i < 4; i++) {
      const [sx, sy] = iso.P(4 + Math.cos(i * 1.6) * 4, 4 + Math.sin(i * 1.6) * 4, 20 + i * 2);
      pc.rect(sx, sy, 1, 2, col('#ffb0f0'));
      c.glow.rect(sx, sy, 1, 2, col('#ff74dc', 230));
    }
    const [gx, gy] = iso.P(4, 6.5, 10);
    pc.rect(gx - 1, gy, 2, 4, col('#ff74dc'));
    c.glow.rect(gx - 1, gy, 2, 4, col('#ff74dc', 240));
  },
  quantumLab(c) {
    const { iso, pc, t } = c;
    base(c, 'tech');
    const b = iso.box(1, 1, 2, 6, 6, 8 + t * 2, mat('#2c2c48', 0.2, 0.3));
    iso.faceBand('L', b, 2, 0.6, '#7ff0ff');
    iso.faceBand('R', b, 2, 0.6, '#3a9ab8');
    iso.windows('L', b, { v0: 4, rows: 1 + t, dv: 2.5, du: 1.5, ww: 1, wh: 1, lit: 1, litC: '#b896ff', seed: 99 });
    const top = 10 + t * 2;
    // 떠 있는 큐브
    iso.box(3, 3, top + 4, 2, 2, 3.5, mat('#7ff0ff', 0.25, 0.3));
    const [cx, cy] = iso.P(4, 4, top + 5.5);
    c.glow.ellipse(cx, cy, 6, 5, col('#7ff0ff', 120));
    for (let a = 0; a < Math.PI * 2; a += 0.03) {
      const x = Math.round(cx + Math.cos(a) * 8);
      const y = Math.round(cy + Math.sin(a) * 3);
      if (Math.sin(a) > 0 || !pc.alpha(x, y)) pc.set(x, y, col('#b896ff'));
    }
  },
  colonyHQ(c) {
    const { iso, t } = c;
    base(c, 'concrete');
    const b = iso.box(1, 1.5, 2, 4, 5, 5, MATS.white);
    iso.windows('L', b, { v0: 2, rows: 1, du: 1.5, ww: 1, wh: 1, lit: 1, litC: PAL.winCool, seed: 3 });
    iso.dome(5.5, 4, 2, 2, MATS.white, { height: 6 });
    iso.antenna(2, 2, 7, 10, PAL.steelLight, '#7ff0ff');
    // 깃발
    const [fx, fy] = iso.P(6.8, 6.8, 2);
    c.pc.rect(fx, fy - 12, 1, 12, col('#c9d5e2'));
    c.pc.rect(fx + 1, fy - 12, 4, 3, col('#3fc4b8'));
    c.pc.set(fx + 2, fy - 11, col('#ffd56a'));
    if (t >= 1) iso.box(5, 0.5, 2, 2.5, 2, 3, MATS.steel);
    if (t >= 2) iso.light(5.5, 4, 9, '#7ff0ff');
  },
  ancientAmplifier(c) {
    const { iso, pc } = c;
    base(c, 'stone');
    iso.box(2.5, 2.5, 2, 3, 3, 20, mat('#8a8a9a', 0.15, 0.3));
    iso.roofPyramid(2.5, 2.5, 22, 3, 3, 4, mat('#ffd56a'));
    for (const z of [8, 15]) {
      const [cx, cy] = iso.P(4, 4, z);
      for (let a = 0; a < Math.PI * 2; a += 0.03) {
        const x = Math.round(cx + Math.cos(a) * 9);
        const y = Math.round(cy + Math.sin(a) * 3.5);
        if (Math.sin(a) > -0.1 || !pc.alpha(x, y)) pc.set(x, y, col('#ffd56a'));
      }
    }
    for (let i = 0; i < 5; i++) {
      const [gx, gy] = iso.P(4, 5.5, 4 + i * 3);
      pc.set(gx, gy, col('#7ff0ff'));
      c.glow.set(gx, gy, col('#7ff0ff', 255));
    }
    c.meta.lights.push([...c.rel(4, 4, 27), '#ffd56a']);
  },
  slimeShrine(c) {
    const { iso, pc } = c;
    base(c, 'stone');
    iso.box(1.5, 1.5, 2, 5, 5, 2, MATS.stone);
    iso.box(2.2, 2.2, 4, 3.6, 3.6, 5, mat('#c85a4a'));
    iso.roofPyramid(1.4, 1.4, 9, 5.2, 5.2, 3, mat('#3a6a5a'));
    iso.box(3.2, 3.2, 12, 1.6, 1.6, 1, MATS.stone);
    // 황금 슬라임 석상
    const [sx, sy] = iso.P(4, 4, 13);
    pc.ellipse(sx, sy - 3, 4, 3.5, (_x, _y, nx, ny) => (ny > 0.6 ? null : col(-nx - ny > 0.4 ? '#fff3b0' : nx + ny > 0.5 ? '#c8861a' : '#ffcc3a')));
    pc.set(sx - 1, sy - 3, col('#5a3008'));
    pc.set(sx + 2, sy - 3, col('#5a3008'));
    c.glow.ellipse(sx, sy - 3, 6, 5, col('#ffd56a', 70));
    for (const [x, y] of [[1, 7], [7, 1]]) {
      iso.box(x - 0.3, y - 0.3, 2, 0.6, 0.6, 4, MATS.wood);
      iso.light(x, y, 6.5, '#ffb347', 1);
    }
  },
  starForge(c) {
    const { iso, pc, t } = c;
    base(c, 'concrete');
    const b = iso.box(1.5, 1.5, 2, 13, 13, 14, mat('#3a3040', 0.15, 0.3));
    iso.faceRect('L', b, 4, 0, 5, 8, '#ff7a2a', 0.9);
    iso.faceRect('L', b, 5, 1, 3, 6, '#ffe066', 0.9);
    iso.windows('R', b, { v0: 6, rows: 2, du: 2.5, dv: 3, lit: 1, litC: '#ff9a4a', seed: 14 });
    iso.cyl(5, 5, 16, 2.2, 20 + t * 4, mat('#4a4050'), { bands: [{ v: 6, c: '#ff7a2a' }] });
    c.meta.smoke.push(c.rel(5, 5, 38 + t * 4));
    const [cx, cy] = iso.P(11, 11, 16);
    pc.ellipse(cx, cy - 4, 4, 4, col('#ffb347'));
    c.glow.ellipse(cx, cy - 4, 7, 6, col('#ff8a3a', 150));
  },
};

export function drawBuilding(type: BuildingId, tier: number): BuildingArt {
  const def = BUILDINGS[type];
  const s = def.size;
  const maxH = HEIGHT[type] ?? (s === 2 ? 80 : 56);
  const W = 32 * s + 10;
  const H = 16 * s + maxH + 8;
  const pc = new PixelCanvas(W, H);
  const glow = new PixelCanvas(W, H);
  const ox = Math.floor(W / 2);
  const oy = H - 16 * s - 4;
  const iso = new Iso(pc, ox, oy, glow);
  const ax = ox;
  const ay = H - 4;
  const meta: BuildingMeta = { smoke: [], steam: [], lights: [], top: 0 };
  const ctx: Ctx = {
    iso,
    pc,
    glow,
    s,
    t: tier,
    meta,
    rnd: artRng(type.length * 1009 + tier * 7),
    rel: (x, y, z) => {
      const [sx, sy] = iso.P(x, y, z);
      return [sx - ax, sy - ay];
    },
    ax,
    ay,
  };
  DRAW[type](ctx);
  pc.outline(col(PAL.outline, 230));
  const bb = pc.bounds();
  meta.top = bb ? bb.y - ay : -40;
  return { pc, glow, ax, ay, meta };
}

/** 건설 중 비계 */
export function drawScaffold(size: number): { pc: PixelCanvas; ax: number; ay: number } {
  const W = 32 * size + 10;
  const H = 16 * size + 40;
  const pc = new PixelCanvas(W, H);
  const ox = Math.floor(W / 2);
  const oy = H - 16 * size - 4;
  const iso = new Iso(pc, ox, oy);
  const n = size * 8;
  iso.box(0.5, 0.5, 0, n - 1, n - 1, 1, mat('#8a6a4a', 0.1, 0.3));
  lattice(iso, 1, 1, 1, n - 2, n - 2, 12 + size * 6, '#d8a040');
  const [x0, y0] = iso.P(1, n - 1, 12 + size * 6);
  const [x1, y1] = iso.P(n - 1, n - 1, 12 + size * 6);
  pc.line(x0, y0, x1, y1, col('#d8a040'));
  const [x2, y2] = iso.P(n - 1, 1, 12 + size * 6);
  pc.line(x1, y1, x2, y2, col('#d8a040'));
  // 경고 표지
  const [sx, sy] = iso.P(n / 2, n - 1, 3);
  for (let i = 0; i < 8; i++) pc.set(sx - 4 + i, sy, col(i % 2 ? '#1a1a1a' : '#ffd24a'));
  return { pc, ax: ox, ay: H - 4 };
}

/** 풍력 날개 회전 프레임 */
export function drawBlades(frame: number): PixelCanvas {
  const pc = new PixelCanvas(25, 25);
  const cx = 12;
  const cy = 12;
  for (let k = 0; k < 3; k++) {
    const a = frame * (Math.PI / 6) + (k * Math.PI * 2) / 3;
    for (let r = 1; r < 11; r++) {
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r * 0.9;
      pc.set(Math.round(x), Math.round(y), col(r > 8 ? '#ff8a7a' : '#eef4fa'));
      if (r < 8) pc.set(Math.round(x + Math.cos(a + 1.57)), Math.round(y + Math.sin(a + 1.57)), col('#b8c4d0'));
    }
  }
  pc.circle(cx + 0.5, cy + 0.5, 1.5, col('#8b9bb0'));
  pc.outline(col(PAL.outline, 160));
  return pc;
}

export function drawRocket(): PixelCanvas {
  const pc = new PixelCanvas(14, 34);
  const cx = 7;
  for (let y = 6; y < 28; y++) {
    for (let x = -3; x <= 3; x++) {
      const c = x < -1 ? '#ffffff' : x < 2 ? '#d8e2ec' : '#9aa8b8';
      pc.set(cx + x, y, col(y > 12 && y < 15 ? (x < 0 ? '#ff8a7a' : '#d85a4a') : c));
    }
  }
  for (let y = 0; y < 6; y++) {
    const hw = Math.round((y / 6) * 3);
    for (let x = -hw; x <= hw; x++) pc.set(cx + x, y, col(x < 0 ? '#ff8a7a' : '#d85a4a'));
  }
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) pc.set(cx + s * (4 + Math.floor(i / 2)), 24 + i, col('#d85a4a'));
  pc.rect(cx - 2, 28, 5, 2, col('#5a6676'));
  pc.set(cx - 1, 9, col('#7ff0ff'));
  pc.set(cx, 9, col('#7ff0ff'));
  pc.outline(col(PAL.outline, 220));
  return pc;
}

export { mix };
