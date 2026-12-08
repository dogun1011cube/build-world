import { PixelCanvas, col, shade, mix, artRng, dither } from './pixel';
import { Iso } from './iso';
import { mat } from './palette';
import { BIOMES, type BiomeId, type DecoKind, type TerrainKind } from '../data/planets';

export const TW = 32;
export const TH = 16;
/** 타일 1칸 = 8 단위 */
export const U = 8;

export const TERRAIN: Record<TerrainKind, [string, string, string, string]> = {
  grass: ['#86c95e', '#64ad4c', '#468a42', '#a6dc72'],
  moss: ['#70b45e', '#56984e', '#3e7a44', '#90cc72'],
  dirt: ['#b48460', '#986a44', '#704c34', '#cca072'],
  rock: ['#8e8c96', '#706e7c', '#52505f', '#acaab4'],
  sand: ['#ecd29a', '#d8b878', '#b8945a', '#fff0c4'],
  snow: ['#f0f8ff', '#d6e6f8', '#b0c6e2', '#ffffff'],
  ash: ['#5e4e54', '#4a3e44', '#342a30', '#76666e'],
  lava: ['#4a3030', '#3a2424', '#281818', '#5e3a36'],
  crystalGround: ['#8e7ed4', '#6e5eb4', '#4e3e8c', '#b4a4f4'],
  metal: ['#7e8c9c', '#626e7e', '#465060', '#9eacbc'],
  water: ['#3fa0d4', '#2c7cb4', '#1e5a8c', '#94e0ff'],
  road: ['#d8c8a4', '#bba886', '#7e6e58', '#f0e4c6'],
};

export function terrainColors(k: TerrainKind) {
  return TERRAIN[k];
}

function hash(x: number, y: number, s: number) {
  let h = (x * 374761393 + y * 668265263 + s * 2246822519) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** 다이아몬드 내부 여부 (32×16) */
export function inDiamond(x: number, y: number): boolean {
  const cx = x + 0.5 - 16;
  const cy = y + 0.5 - 8;
  return Math.abs(cx) / 16 + Math.abs(cy) / 8 <= 1;
}

export function drawTile(kind: TerrainKind, variant: number, frame = 0): { pc: PixelCanvas; glow: PixelCanvas | null } {
  const pc = new PixelCanvas(TW, TH);
  let glow: PixelCanvas | null = null;
  const [l, b, d, hi] = TERRAIN[kind];
  const seed = variant * 31 + kind.length * 7 + frame * 101;
  const tint = (variant - 1.5) * 0.025;
  const base = shade(b, tint);
  for (let y = 0; y < TH; y++) {
    for (let x = 0; x < TW; x++) {
      if (!inDiamond(x, y)) continue;
      const r = hash(x, y, seed);
      let c = base;
      if (kind === 'water') {
        const w = Math.sin((x * 0.5 + y * 1.1 + frame * 2.1) * 0.9) + Math.sin((x * 0.23 - y * 0.8 - frame * 1.3) * 1.3);
        c = w > 1.25 ? hi : w > 0.6 ? l : w < -1.2 ? d : b;
      } else if (r < 0.14) c = shade(l, tint);
      else if (r < 0.26) c = shade(d, tint);
      else if (r > 0.985) c = hi;
      pc.set(x, y, col(c));
    }
  }
  const rnd = artRng(seed + 17);
  const spot = () => {
    for (let i = 0; i < 20; i++) {
      const x = Math.floor(rnd() * TW);
      const y = Math.floor(rnd() * TH);
      if (inDiamond(x, y) && inDiamond(x, y - 2) && inDiamond(x + 1, y)) return [x, y];
    }
    return [16, 8];
  };
  switch (kind) {
    case 'road': {
      // 아이소 방향으로 엇갈려 깐 돌길
      for (let y = 0; y < TH; y++) {
        for (let x = 0; x < TW; x++) {
          if (!inDiamond(x, y)) continue;
          const S = 5.4;
          const u = (x + 2 * y) / 2 + 0.3;
          const v = (x - 2 * y + 32) / 2;
          const cu = Math.floor(u / S);
          const vv = v / S + (cu % 2) * 0.5;
          const cv = Math.floor(vv);
          const fu = (u / S) % 1;
          const fv = vv % 1;
          if (fu < 0.12 || fv < 0.1) {
            pc.set(x, y, col(shade(d, -0.08)));
            continue;
          }
          const r = hash(cu, cv, variant + 5);
          const c0 = shade(b, (r - 0.5) * 0.12);
          // 돌 위쪽 모서리는 밝게, 아래쪽은 어둡게
          const c1 = fu < 0.26 || fv < 0.22 ? shade(c0, 0.1) : fu > 0.88 || fv > 0.9 ? shade(c0, -0.1) : c0;
          pc.set(x, y, col(hash(x, y, variant) > 0.93 ? l : c1));
        }
      }
      break;
    }
    case 'grass':
    case 'moss': {
      for (let i = 0; i < 5; i++) {
        const [x, y] = spot();
        pc.set(x, y, col(hi));
        pc.set(x, y - 1, col(l));
        pc.set(x + 1, y, col(l));
      }
      if (variant === 2 || variant === 3) {
        const [x, y] = spot();
        const fc = ['#ffe066', '#ff9ad8', '#ffffff', '#8ff6ff'][variant];
        pc.set(x, y, col(fc));
      }
      break;
    }
    case 'rock':
    case 'ash':
      for (let i = 0; i < 3; i++) {
        const [x, y] = spot();
        pc.set(x, y, col(d));
        pc.set(x + 1, y, col(d));
        pc.set(x, y - 1, col(hi));
      }
      break;
    case 'sand':
      for (let i = 0; i < 4; i++) {
        const [x, y] = spot();
        pc.set(x, y, col(d));
        pc.set(x + 1, y, col(l));
      }
      break;
    case 'snow':
      for (let i = 0; i < 4; i++) {
        const [x, y] = spot();
        pc.set(x, y, col('#ffffff'));
      }
      break;
    case 'lava': {
      glow = new PixelCanvas(TW, TH);
      let [x, y] = spot();
      for (let i = 0; i < 14; i++) {
        const c = i % 3 === 0 ? '#ffe066' : '#ff7a2a';
        pc.set(x, y, col(c));
        glow.set(x, y, col(c, 200));
        x += rnd() < 0.5 ? 1 : -1;
        y += rnd() < 0.4 ? (rnd() < 0.5 ? 1 : -1) : 0;
        if (!inDiamond(x, y)) [x, y] = spot();
      }
      break;
    }
    case 'crystalGround': {
      glow = new PixelCanvas(TW, TH);
      for (let i = 0; i < 3; i++) {
        const [x, y] = spot();
        pc.set(x, y, col('#bff8ff'));
        pc.set(x, y - 1, col('#7ff0ff'));
        glow.set(x, y - 1, col('#7ff0ff', 160));
      }
      break;
    }
    case 'metal': {
      // 판 이음선
      const lc = col(d);
      for (let i = 0; i < 16; i++) {
        pc.set(8 + i, 4 + Math.floor(i / 2), lc);
        pc.set(24 - i, 4 + Math.floor(i / 2), lc);
      }
      glow = new PixelCanvas(TW, TH);
      if (variant % 2 === 0) {
        pc.set(16, 8, col('#57e88f'));
        glow.set(16, 8, col('#57e88f', 220));
      }
      break;
    }
  }
  return { pc, glow };
}

/** 길·광장 데칼 (스타일: 0 흙길, 1 돌길, 2 첨단 광장) */
export function drawPath(style: number, variant: number): { pc: PixelCanvas; glow: PixelCanvas | null } {
  const pc = new PixelCanvas(TW, TH);
  let glow: PixelCanvas | null = null;
  const palettes = [
    ['#c49a6c', '#a87e54', '#8c643e'],
    ['#a8a0a0', '#8c8488', '#6c6470'],
    ['#4e5a74', '#3e4860', '#2e364c'],
  ];
  const [l, b, d] = palettes[style];
  for (let y = 0; y < TH; y++) {
    for (let x = 0; x < TW; x++) {
      const cx = x + 0.5 - 16;
      const cy = y + 0.5 - 8;
      const e = Math.abs(cx) / 16 + Math.abs(cy) / 8;
      if (e > (style === 0 ? 0.86 : 0.94)) continue;
      const r = hash(x, y, variant * 13 + style);
      let c = b;
      if (style === 0) c = r < 0.2 ? l : r < 0.35 ? d : b;
      else if (style === 1) {
        // 자갈 패턴
        const gx = Math.floor((x + (y % 4 < 2 ? 0 : 2)) / 4);
        const gy = Math.floor(y / 2);
        c = (x + (y % 4 < 2 ? 0 : 2)) % 4 === 0 || y % 2 === 0 ? d : hash(gx, gy, 3) < 0.5 ? l : b;
      } else {
        c = r < 0.1 ? l : b;
      }
      pc.set(x, y, col(c));
    }
  }
  if (style === 2) {
    glow = new PixelCanvas(TW, TH);
    const gc = '#5ae0ff';
    for (let i = 4; i < 12; i++) {
      pc.set(4 + i, Math.floor(i / 2) + 2, col(gc));
      glow.set(4 + i, Math.floor(i / 2) + 2, col(gc, 200));
    }
    for (let i = 4; i < 12; i++) {
      pc.set(28 - i, Math.floor(i / 2) + 2, col(gc));
      glow.set(28 - i, Math.floor(i / 2) + 2, col(gc, 200));
    }
  }
  return { pc, glow };
}

/** 절벽 면 — 'R'은 오른쪽 아래, 'L'은 왼쪽 아래 면. 크기 16 × (8 + depth) */
export function drawCliff(biome: BiomeId, face: 'L' | 'R', depth: number, variant: number, topKind: TerrainKind): PixelCanvas {
  const pc = new PixelCanvas(16, 8 + depth + 2);
  const cliff = BIOMES[biome].cliff;
  const top = TERRAIN[topKind];
  const rnd = artRng(variant * 977 + depth * 13 + (face === 'L' ? 5 : 9) + biome.length);
  const yTop = (x: number) => (face === 'R' ? 8 - (x + 1) / 2 : x / 2);
  const dark = face === 'R' ? 0.18 : 0;
  // 열마다 아래쪽 들쭉날쭉
  const bottoms: number[] = [];
  let spike = 0;
  for (let x = 0; x < 16; x++) {
    if (rnd() < 0.18) spike = 3 + Math.floor(rnd() * 6);
    const taper = Math.sin((x / 15) * Math.PI) * 3;
    bottoms.push(depth - 4 + taper + spike - rnd() * 2);
    spike = Math.max(0, spike - 2);
  }
  for (let x = 0; x < 16; x++) {
    const yt = Math.ceil(yTop(x));
    const yb = yt + Math.max(4, Math.round(bottoms[x]));
    for (let y = yt; y < yb && y < pc.h; y++) {
      const dy = y - yt;
      let c: string;
      if (dy < 2) c = dy === 0 ? top[3] : top[2];
      else {
        const t = (dy - 2) / Math.max(1, yb - yt - 2);
        const band = Math.floor((dy + (face === 'R' ? x / 2 : -x / 2) * 0) / 5);
        c = t < 0.33 ? cliff[0] : t < 0.66 ? cliff[1] : cliff[2];
        if (band % 2 === 1) c = shade(c, -0.06);
        if (dither(x, y, t * 0.6) && t > 0.5) c = cliff[2];
        if (y === yb - 1) c = cliff[3];
      }
      c = shade(c, -dark);
      pc.set(x, y, col(c));
    }
  }
  // 균열과 광석 반짝임
  for (let i = 0; i < 4; i++) {
    const x = Math.floor(rnd() * 16);
    const y0 = Math.ceil(yTop(x)) + 4 + Math.floor(rnd() * (depth * 0.5));
    for (let k = 0; k < 3 + rnd() * 3; k++) if (pc.alpha(x, y0 + k)) pc.set(x, y0 + k, col(shade(cliff[3], 0.1)));
  }
  if (rnd() < 0.5) {
    const x = 3 + Math.floor(rnd() * 10);
    const y = Math.ceil(yTop(x)) + 6 + Math.floor(rnd() * 6);
    if (pc.alpha(x, y)) pc.set(x, y, col('#ffd27a'));
  }
  // 늘어진 뿌리
  if (biome === 'verdant' || biome === 'forest' || biome === 'ocean') {
    for (let i = 0; i < 2; i++) {
      const x = Math.floor(rnd() * 16);
      const yt = Math.ceil(yTop(x)) + 2;
      const len = 2 + Math.floor(rnd() * 5);
      for (let k = 0; k < len; k++) pc.set(x, yt + k, col(k % 2 ? '#3f7a3a' : '#5aa04a'));
    }
  }
  return pc;
}

// ───────── 장식물 ─────────

export const DECO_W = 24;
export const DECO_H = 32;
/** 기준점: 타일 중심 */
export const DECO_AX = 12;
export const DECO_AY = 28;

export function drawDeco(kind: DecoKind, variant: number): { pc: PixelCanvas; glow: PixelCanvas | null } {
  const pc = new PixelCanvas(DECO_W, DECO_H);
  let glow: PixelCanvas | null = null;
  const rnd = artRng(variant * 71 + kind.length * 13);
  const ax = DECO_AX;
  const ay = DECO_AY;
  const shadow = (rx: number) => pc.ellipse(ax, ay, rx, rx / 2, col('#000000', 60));
  const blob = (cx: number, cy: number, r: number, cols: [string, string, string]) => {
    pc.ellipse(cx, cy, r, r * 0.92, (x, y, nx, ny) => {
      const lum = -nx * 0.6 - ny * 0.8;
      const c = lum > 0.35 ? cols[0] : lum > -0.35 ? (dither(x, y, (lum + 0.35) / 0.7 - 0.3) ? cols[0] : cols[1]) : cols[2];
      return col(c);
    });
  };
  switch (kind) {
    case 'tree': {
      shadow(6);
      pc.rect(ax - 1, ay - 9, 2, 9, col('#6a4630'));
      pc.set(ax - 1, ay - 9, col('#8a5c3a'));
      const greens: [string, string, string] = variant % 2 ? ['#9ade6a', '#5cb04c', '#2f7a42'] : ['#b4e070', '#78c050', '#3f8a40'];
      blob(ax - 3, ay - 12, 4.5, greens);
      blob(ax + 3, ay - 12, 4.5, greens);
      blob(ax, ay - 16, 5.5, greens);
      if (variant === 3) for (let i = 0; i < 4; i++) pc.set(ax - 4 + Math.floor(rnd() * 9), ay - 18 + Math.floor(rnd() * 8), col('#ff8a9a'));
      break;
    }
    case 'pine': {
      shadow(5);
      pc.rect(ax - 1, ay - 5, 2, 5, col('#5a3c2a'));
      const tiers = 3;
      for (let t = 0; t < tiers; t++) {
        const w = 7 - t * 2;
        const yb = ay - 4 - t * 5;
        for (let y = 0; y < 7; y++) {
          const hw = Math.round((w * (7 - y)) / 7);
          for (let x = -hw; x <= hw; x++) pc.set(ax + x, yb - y, col(x < -hw / 3 ? '#6ab878' : x > hw / 3 ? '#2a6a4c' : '#46905e'));
        }
      }
      if (variant % 2) for (let x = -2; x <= 2; x++) pc.set(ax + x, ay - 17, col('#ffffff'));
      break;
    }
    case 'palm': {
      shadow(5);
      for (let i = 0; i < 14; i++) pc.set(ax + Math.round(Math.sin(i * 0.18) * 2), ay - i, col(i % 3 ? '#a87a4a' : '#7a5434'));
      const tx = ax + 2;
      const ty = ay - 14;
      for (const [dx, dy] of [[-1, 0], [1, 0], [-0.6, 0.5], [0.6, 0.5], [0, -0.6]]) {
        for (let k = 0; k < 7; k++) {
          const x = Math.round(tx + dx * k);
          const y = Math.round(ty + dy * k + (k * k) / 12);
          pc.set(x, y, col(k < 3 ? '#8ad070' : '#56a048'));
          pc.set(x, y + 1, col('#2f7040'));
        }
      }
      pc.set(tx - 1, ty + 1, col('#7a4a2a'));
      pc.set(tx + 1, ty + 1, col('#7a4a2a'));
      break;
    }
    case 'mushroom': {
      shadow(5);
      pc.rect(ax - 1, ay - 7, 3, 7, col('#efe2c8'));
      pc.set(ax + 1, ay - 7, col('#c8b89a'));
      const capC: [string, string, string] = variant % 2 ? ['#ff9ad8', '#d85ab0', '#8a2a7a'] : ['#7ff0ff', '#3fb8d0', '#1e6a8a'];
      pc.ellipse(ax, ay - 9, 6, 4, (_x, _y, nx, ny) => (ny > 0.35 ? null : col(-nx - ny > 0.5 ? capC[0] : nx > 0.4 ? capC[2] : capC[1])));
      pc.set(ax - 2, ay - 11, col('#ffffff'));
      pc.set(ax + 2, ay - 10, col('#ffffff'));
      glow = new PixelCanvas(DECO_W, DECO_H);
      glow.ellipse(ax, ay - 9, 6, 3, col(capC[1], 70));
      break;
    }
    case 'bush': {
      shadow(5);
      const g: [string, string, string] = ['#9ad870', '#5aa850', '#2f7040'];
      blob(ax - 2, ay - 3, 3.5, g);
      blob(ax + 2, ay - 3, 3.5, g);
      blob(ax, ay - 5, 3.8, g);
      if (variant % 2) {
        pc.set(ax - 2, ay - 6, col('#ff5a7a'));
        pc.set(ax + 2, ay - 4, col('#ff5a7a'));
      }
      break;
    }
    case 'rock':
    case 'deadTree': {
      if (kind === 'deadTree') {
        shadow(4);
        pc.rect(ax - 1, ay - 12, 2, 12, col('#5a4a44'));
        pc.line(ax, ay - 8, ax + 4, ay - 12, col('#5a4a44'));
        pc.line(ax - 1, ay - 10, ax - 5, ay - 13, col('#4a3a36'));
        break;
      }
      shadow(5);
      blob(ax - 1, ay - 3, 4.5, ['#b4b0b8', '#86828e', '#55525e']);
      if (variant % 2) blob(ax + 3, ay - 2, 2.6, ['#a8a4ac', '#78747e', '#4a4852']);
      break;
    }
    case 'crystalCluster':
    case 'iceSpike': {
      shadow(5);
      glow = new PixelCanvas(DECO_W, DECO_H);
      const cs = kind === 'iceSpike' ? ['#ffffff', '#c8ecff', '#7ab0e0'] : ['#e0d0ff', '#a88af0', '#6a4ac0'];
      const shards = [[-3, 9], [0, 13], [3, 8], [-1, 6]];
      for (const [ox, h] of shards) {
        for (let y = 0; y < h; y++) {
          const hw = Math.max(0, Math.round(1.6 * (1 - y / h) + 0.4));
          for (let x = -hw; x <= hw; x++) {
            const c = x < 0 ? cs[0] : x === 0 ? cs[1] : cs[2];
            pc.set(ax + ox + x, ay - 1 - y, col(c));
          }
        }
        glow.set(ax + ox, ay - h, col(cs[1], 200));
      }
      break;
    }
    case 'cactus': {
      shadow(4);
      const c = ['#7ac860', '#4f9a44', '#2f6a34'];
      pc.rect(ax - 1, ay - 11, 3, 11, col(c[1]));
      pc.rect(ax - 1, ay - 11, 1, 11, col(c[0]));
      pc.rect(ax + 1, ay - 11, 1, 11, col(c[2]));
      pc.rect(ax - 4, ay - 8, 2, 4, col(c[1]));
      pc.rect(ax - 4, ay - 5, 4, 2, col(c[1]));
      pc.rect(ax + 3, ay - 9, 2, 5, col(c[2]));
      pc.rect(ax + 1, ay - 5, 3, 2, col(c[2]));
      if (variant % 2) pc.set(ax, ay - 12, col('#ff7aa8'));
      break;
    }
    case 'pipe': {
      shadow(5);
      const iso = new Iso(pc, ax, ay - 4);
      iso.pipe(-3, 0, 4, 6, 'x', '#7a8898', 3);
      iso.pipe(0, -3, 7, 6, 'y', '#5e6a7a', 3);
      pc.rect(ax - 1, ay - 10, 3, 6, col('#9aa8b8'));
      pc.set(ax, ay - 11, col('#ff5a5a'));
      break;
    }
    case 'flowers': {
      const cs = ['#ff7aa8', '#ffd56a', '#ffffff', '#b896ff', '#ff9a5a', '#7ff0ff'];
      const spots = [[-5, -1], [-2, -3], [1, -1], [4, -2], [-3, 1], [2, 2], [5, 1], [-1, 0]];
      for (let i = 0; i < spots.length; i++) {
        const [ox, oy] = spots[i];
        const x = ax + ox;
        const y = ay + oy - 2;
        pc.set(x, y + 1, col('#3f8a40'));
        pc.set(x, y + 2, col('#2f7040'));
        const c = cs[(i + variant) % cs.length];
        pc.set(x, y, col(c));
        pc.set(x - 1, y, col(shade(c, -0.2)));
        pc.set(x + 1, y, col(shade(c, -0.2)));
        pc.set(x, y - 1, col(shade(c, 0.15)));
      }
      pc.outline(col('#1a1630', 120), false, false);
      return { pc, glow };
    }
    case 'coral': {
      shadow(4);
      const c = variant % 2 ? '#ff8aa8' : '#ffb070';
      for (const [ox, h] of [[-2, 7], [1, 9], [3, 5]]) {
        for (let y = 0; y < h; y++) pc.set(ax + ox + (y % 3 === 0 ? 1 : 0), ay - y, col(y > h - 2 ? shade(c, 0.3) : c));
      }
      break;
    }
  }
  pc.outline(col('#1a1630', 200), false, false);
  return { pc, glow };
}

/** 자원 광상 */
export function drawDeposit(kind: 'ore' | 'crystal' | 'vent', variant: number): { pc: PixelCanvas; glow: PixelCanvas } {
  const pc = new PixelCanvas(DECO_W, DECO_H);
  const glow = new PixelCanvas(DECO_W, DECO_H);
  const ax = DECO_AX;
  const ay = DECO_AY;
  const rnd = artRng(variant * 37 + kind.length);
  pc.ellipse(ax, ay, 7, 3.5, col('#000000', 60));
  if (kind === 'ore') {
    const rocks = [[-3, -3, 4.5], [3, -2, 3.8], [0, -6, 4]];
    for (const [ox, oy, r] of rocks) {
      pc.ellipse(ax + ox, ay + oy, r, r * 0.85, (_x, _y, nx, ny) => col(-nx * 0.6 - ny * 0.8 > 0.3 ? '#a08c84' : nx + ny > 0.6 ? '#4e4048' : '#766670'));
    }
    for (let i = 0; i < 7; i++) {
      const x = ax - 5 + Math.floor(rnd() * 10);
      const y = ay - 9 + Math.floor(rnd() * 8);
      if (pc.alpha(x, y)) {
        const c = i % 3 === 0 ? '#ffe28a' : '#e8964a';
        pc.set(x, y, col(c));
        if (i % 3 === 0) glow.set(x, y, col('#ffe28a', 180));
      }
    }
  } else if (kind === 'crystal') {
    const shards = [[-4, 7, -1], [-1, 12, 0], [2, 9, 1], [5, 6, 1], [0, 5, 0]];
    for (const [ox, h, lean] of shards) {
      for (let y = 0; y < h; y++) {
        const hw = Math.max(0, Math.round(2 * (1 - y / h) + 0.3));
        for (let x = -hw; x <= hw; x++) {
          const c = x < 0 ? '#d8fffb' : x === 0 ? '#7ae8e0' : '#3b9fb4';
          pc.set(ax + ox + x + Math.round((lean * y) / 4), ay - 1 - y, col(c));
        }
      }
      glow.set(ax + ox + Math.round((lean * h) / 4), ay - h, col('#7ff0ff', 255));
    }
    glow.ellipse(ax, ay - 5, 6, 5, col('#5ae0ff', 50));
  } else {
    pc.ellipse(ax, ay - 2, 7, 3.6, (_x, _y, nx, ny) => col(nx * nx + ny * ny > 0.6 ? (ny < 0 ? '#3a2a2a' : '#6a5050') : '#1a1010'));
    pc.ellipse(ax, ay - 2, 4, 2, col('#ff7a2a'));
    pc.ellipse(ax, ay - 2, 2, 1, col('#ffe066'));
    glow.ellipse(ax, ay - 2, 5, 2.5, col('#ff8a3a', 200));
    glow.ellipse(ax, ay - 4, 7, 5, col('#ff6a2a', 60));
  }
  pc.outline(col('#1a1630', 200));
  return { pc, glow };
}

export function waterEdge(): string {
  return mix('#2c7cb4', '#ffffff', 0.3);
}

/** 꾸미기 장식물 (24×32, 바닥 기준점은 장식물과 같음) */
export function drawOrnament(id: string): { pc: PixelCanvas; glow: PixelCanvas | null } {
  const pc = new PixelCanvas(DECO_W, DECO_H);
  let glow: PixelCanvas | null = null;
  const ax = DECO_AX;
  const ay = DECO_AY;
  const shadow = (rx: number) => pc.ellipse(ax, ay, rx, rx / 2, col('#000000', 60));
  const G = () => (glow ??= new PixelCanvas(DECO_W, DECO_H));
  const flowersAt = (cx: number, cy: number, n: number, rx: number, ry: number, seed: number) => {
    const rnd = artRng(seed);
    const cs = ['#ff7aa8', '#ffd56a', '#ffffff', '#b896ff', '#ff9a5a'];
    for (let i = 0; i < n; i++) {
      const x = Math.round(cx + (rnd() * 2 - 1) * rx);
      const y = Math.round(cy + (rnd() * 2 - 1) * ry);
      pc.set(x, y, col(cs[i % cs.length]));
    }
  };
  switch (id) {
    case 'flowerbed': {
      shadow(8);
      const iso = new Iso(pc, ax, ay - 1);
      iso.box(-5, -5, 0, 10, 10, 3, mat('#9a7a5a'));
      pc.ellipse(ax, ay - 4, 8, 3.6, (x, y) => col(dither(x, y, 0.5) ? '#5a3c2a' : '#6a4630'));
      pc.ellipse(ax, ay - 5, 7, 3, (x, y, _nx, ny) => (ny < 0.1 ? col(dither(x, y, 0.4) ? '#78c050' : '#5cb04c') : null));
      flowersAt(ax, ay - 6, 12, 6, 2.4, 11);
      break;
    }
    case 'bench': {
      shadow(7);
      const wood = '#b07a4a';
      const dark = '#7a4e30';
      // 다리
      pc.rect(ax - 6, ay - 5, 1, 4, col(dark));
      pc.rect(ax + 5, ay - 3, 1, 4, col(dark));
      pc.rect(ax - 3, ay - 3, 1, 3, col(dark));
      pc.rect(ax + 2, ay - 1, 1, 2, col(dark));
      // 앉는 판 (아이소 기울기)
      for (let i = 0; i < 13; i++) {
        const x = ax - 6 + i;
        const y = ay - 6 + Math.floor(i / 2);
        pc.set(x, y, col(shade(wood, 0.15)));
        pc.set(x, y + 1, col(wood));
        pc.set(x, y + 2, col(dark));
      }
      // 등받이
      for (let i = 0; i < 13; i++) {
        const x = ax - 6 + i;
        const y = ay - 11 + Math.floor(i / 2);
        pc.set(x, y, col(shade(wood, 0.1)));
        pc.set(x, y + 2, col(wood));
      }
      pc.rect(ax - 6, ay - 11, 1, 6, col(dark));
      pc.rect(ax + 6, ay - 6, 1, 3, col(dark));
      break;
    }
    case 'lamp': {
      shadow(4);
      pc.rect(ax - 2, ay - 2, 4, 2, col('#3a3a4a'));
      pc.rect(ax - 1, ay - 19, 2, 17, col('#4a4a5e'));
      pc.rect(ax - 1, ay - 19, 1, 17, col('#6a6a80'));
      pc.rect(ax - 3, ay - 23, 6, 4, col('#ffe9a0'));
      pc.rect(ax - 2, ay - 22, 4, 2, col('#fff8d8'));
      pc.rect(ax - 4, ay - 24, 8, 1, col('#3a3a4a'));
      pc.rect(ax - 3, ay - 19, 6, 1, col('#3a3a4a'));
      const g = G();
      g.ellipse(ax, ay - 21, 6, 5, col('#ffd56a', 120));
      g.rect(ax - 2, ay - 22, 4, 2, col('#ffffff', 220));
      break;
    }
    case 'hedge': {
      shadow(8);
      const g3: [string, string, string] = ['#8ad070', '#4f9a44', '#2a6a38'];
      pc.ellipse(ax, ay - 5, 8, 5, (x, y, nx, ny) => {
        const lum = -nx * 0.6 - ny * 0.8;
        return col(lum > 0.3 ? g3[0] : lum > -0.3 ? (dither(x, y, 0.5) ? g3[0] : g3[1]) : g3[2]);
      });
      pc.ellipse(ax, ay - 9, 6, 4, (x, y, nx, ny) => {
        const lum = -nx * 0.6 - ny * 0.8;
        return col(lum > 0.3 ? g3[0] : lum > -0.3 ? (dither(x, y, 0.5) ? g3[0] : g3[1]) : g3[2]);
      });
      pc.set(ax - 3, ay - 11, col('#ffffff'));
      pc.set(ax + 2, ay - 7, col('#ff9ad8'));
      break;
    }
    case 'arch': {
      shadow(8);
      const post = '#8a6a54';
      pc.rect(ax - 8, ay - 14, 2, 14, col(post));
      pc.rect(ax + 6, ay - 14, 2, 14, col(post));
      for (let a = 0; a <= 20; a++) {
        const t = Math.PI * (a / 20);
        const x = Math.round(ax - Math.cos(t) * 7);
        const y = Math.round(ay - 14 - Math.sin(t) * 7);
        pc.set(x, y, col('#4f9a44'));
        pc.set(x, y + 1, col('#2f7040'));
        if (a % 3 === 0) pc.set(x, y - 1, col(a % 2 ? '#ff7aa8' : '#ffd56a'));
      }
      for (let y = 0; y < 14; y += 3) {
        pc.set(ax - 9 + (y % 2), ay - 2 - y, col('#4f9a44'));
        pc.set(ax + 8 - (y % 2), ay - 3 - y, col('#4f9a44'));
        pc.set(ax - 8, ay - 4 - y, col('#ff7aa8'));
        pc.set(ax + 7, ay - 5 - y, col('#ffffff'));
      }
      break;
    }
    case 'fountain': {
      shadow(10);
      pc.ellipse(ax, ay - 3, 10, 5, col('#8a8696'));
      pc.ellipse(ax, ay - 4, 10, 5, col('#b4b0bc'));
      pc.ellipse(ax, ay - 4, 8, 3.6, (x, y) => col(dither(x, y, 0.5) ? '#3fa0d4' : '#2c7cb4'));
      pc.rect(ax - 1, ay - 12, 3, 8, col('#a8a4b0'));
      pc.rect(ax - 1, ay - 12, 1, 8, col('#ccc8d4'));
      pc.ellipse(ax, ay - 12, 4, 2, col('#b4b0bc'));
      pc.ellipse(ax, ay - 12, 3, 1.4, col('#3fa0d4'));
      for (let i = 0; i < 6; i++) pc.set(ax, ay - 14 - i, col(i % 2 ? '#94e0ff' : '#ffffff'));
      for (const dx of [-3, -2, 2, 3]) pc.set(ax + dx, ay - 15 + Math.abs(dx), col('#c8f0ff'));
      const g = G();
      g.ellipse(ax, ay - 4, 7, 3, col('#7ff0ff', 50));
      for (let i = 0; i < 6; i++) g.set(ax, ay - 14 - i, col('#ffffff', 140));
      break;
    }
    case 'statue': {
      shadow(8);
      const iso = new Iso(pc, ax, ay - 1);
      iso.box(-5, -5, 0, 10, 10, 6, mat('#9a96a6'));
      // 황금 슬라임
      pc.ellipse(ax, ay - 14, 6, 6, (_x, _y, nx, ny) => {
        if (ny > 0.7) return null;
        const lum = -nx * 0.6 - ny * 0.8;
        return col(lum > 0.4 ? '#fff0a0' : lum > -0.2 ? '#ffd56a' : '#c8902a');
      });
      pc.set(ax, ay - 21, col('#ffd56a'));
      pc.set(ax, ay - 22, col('#fff0a0'));
      pc.rect(ax - 3, ay - 15, 1, 2, col('#5a3a10'));
      pc.rect(ax + 2, ay - 15, 1, 2, col('#5a3a10'));
      pc.set(ax - 4, ay - 17, col('#ffffff'));
      const g = G();
      g.ellipse(ax, ay - 15, 7, 7, col('#ffd56a', 50));
      break;
    }
    case 'crystalTree': {
      shadow(7);
      pc.rect(ax - 1, ay - 10, 2, 10, col('#6a4ac0'));
      pc.rect(ax - 1, ay - 10, 1, 10, col('#a88af0'));
      const g = G();
      const shards: [number, number, number][] = [[-5, -12, 6], [0, -16, 8], [5, -12, 6], [-3, -18, 5], [3, -19, 5]];
      for (const [ox, oy, h] of shards) {
        for (let y = 0; y < h; y++) {
          const hw = Math.max(0, Math.round(1.8 * (1 - y / h) + 0.3));
          for (let x = -hw; x <= hw; x++) pc.set(ax + ox + x, ay + oy - y + 3, col(x < 0 ? '#e0d0ff' : x === 0 ? '#a88af0' : '#7ff0ff'));
        }
        g.set(ax + ox, ay + oy - h + 3, col('#ffffff', 220));
        g.set(ax + ox, ay + oy - h + 4, col('#b896ff', 160));
      }
      g.ellipse(ax, ay - 14, 8, 7, col('#b896ff', 40));
      break;
    }
    case 'holoTree': {
      shadow(8);
      pc.ellipse(ax, ay - 2, 8, 4, col('#465060'));
      pc.ellipse(ax, ay - 3, 7, 3, col('#7e8c9c'));
      pc.ellipse(ax, ay - 3, 5, 2, col('#7ff0ff'));
      const g = G();
      // 빛으로 그린 꽃 — 반투명
      for (let y = 0; y < 16; y++) {
        const w = Math.round(Math.sin((y / 16) * Math.PI) * 7);
        for (let x = -w; x <= w; x++) {
          if ((x + y) % 3 === 0) {
            pc.set(ax + x, ay - 5 - y, col(y > 9 ? '#ff9ad8' : '#7ff0ff', 150));
            g.set(ax + x, ay - 5 - y, col(y > 9 ? '#ff9ad8' : '#7ff0ff', 120));
          }
        }
      }
      for (let y = 0; y < 16; y++) pc.set(ax, ay - 4 - y, col('#c8f8ff', 200));
      break;
    }
  }
  pc.outline(col('#1a1630', 200), false, false);
  return { pc, glow };
}
