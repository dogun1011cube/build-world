import { PixelCanvas, col, shade, mix, dither, artRng } from './pixel';
import { PAL } from './palette';
import { BIOMES, type BiomeId, type NodeKind, type StationKind } from '../data/planets';
import type { ShipId } from '../data/buildings';
import type { MegaId } from '../data/research';

function hash(x: number, y: number, s: number) {
  let h = (x * 374761393 + y * 668265263 + s * 2246822519) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function noise(x: number, y: number, s: number) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi, s);
  const b = hash(xi + 1, yi, s);
  const c = hash(xi, yi + 1, s);
  const d = hash(xi + 1, yi + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/** 은하 지도 / 하늘용 행성 구체 — 빛은 왼쪽 위 */
export function drawSphere(biome: BiomeId, r: number, seed: number, opts: { ring?: boolean; atmo?: boolean } = {}): PixelCanvas {
  const [light, mid, dark, accent] = BIOMES[biome].sphere;
  const pad = opts.ring ? Math.ceil(r * 0.8) : 3;
  const S = Math.ceil(r * 2 + pad * 2);
  const pc = new PixelCanvas(S, S);
  const cx = S / 2;
  const cy = S / 2;
  const sc = 3 / Math.max(6, r);
  const ringBack = (front: boolean) => {
    if (!opts.ring) return;
    const rx = r * 1.65;
    const ry = r * 0.42;
    for (let a = 0; a < Math.PI * 2; a += 0.01) {
      const isFront = Math.sin(a) > 0;
      if (isFront !== front) continue;
      for (const k of [0, 1, 2]) {
        const x = Math.round(cx + Math.cos(a) * (rx - k));
        const y = Math.round(cy + Math.sin(a) * (ry - k * 0.3));
        pc.set(x, y, col(k === 1 ? mix(accent, '#ffffff', 0.3) : shade(accent, -0.25), 220));
      }
    }
  };
  ringBack(false);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const dx = (x + 0.5 - cx) / r;
      const dy = (y + 0.5 - cy) / r;
      const d2 = dx * dx + dy * dy;
      if (d2 > 1) continue;
      const dz = Math.sqrt(1 - d2);
      // 구면 좌표로 노이즈 — 대륙/무늬
      const u = Math.atan2(dx, dz) * 2.2 + seed * 0.37;
      const v = dy * 2.6;
      let n = noise(u * 2.2 / sc * 0.3 + 10, v * 2.2 / sc * 0.3, seed) * 0.65 + noise(u * 5, v * 5, seed + 3) * 0.35;
      if (biome === 'ocean') n -= 0.18;
      if (biome === 'volcanic') n = Math.abs(n - 0.5) < 0.05 ? 1.2 : n;
      const lum = -dx * 0.55 - dy * 0.55 + dz * 0.65;
      let base: string;
      if (n > 0.62) base = biome === 'volcanic' && n > 1 ? accent : light;
      else if (n > 0.42) base = mid;
      else base = biome === 'ocean' || biome === 'verdant' ? mix(mid, '#2a6ad0', biome === 'ocean' ? 0.6 : 0.45) : shade(mid, -0.12);
      if (biome === 'mechanical' && (Math.floor(u * 4) + Math.floor(v * 4)) % 5 === 0) base = shade(mid, -0.2);
      if (biome === 'ice' && Math.abs(dy) > 0.68) base = '#ffffff';
      if (biome === 'verdant' && Math.abs(dy) > 0.8) base = '#f4fbff';
      let c = base;
      if (lum < 0.1) c = dither(x, y, (lum + 0.2) / 0.3) ? shade(base, -0.3) : dark;
      else if (lum < 0.35) c = dither(x, y, (lum - 0.1) / 0.25) ? base : shade(base, -0.3);
      else if (lum > 0.95) c = shade(base, 0.25);
      // 가장자리 대기
      if (opts.atmo !== false && d2 > 0.82) c = mix(c, accent, 0.45);
      pc.set(x, y, col(c));
    }
  }
  // 도시 불빛 (어두운 면)
  if (biome === 'mechanical') {
    const rnd = artRng(seed);
    for (let i = 0; i < r * 2; i++) {
      const a = rnd() * Math.PI * 2;
      const rr = Math.sqrt(rnd()) * r * 0.85;
      const x = Math.round(cx + Math.cos(a) * rr);
      const y = Math.round(cy + Math.sin(a) * rr);
      if (x - cx + y - cy > r * 0.3) pc.set(x, y, col(accent));
    }
  }
  ringBack(true);
  pc.outline(col(PAL.outline, 200));
  return pc;
}

/** 대기 광채 (ADD 블렌드용) */
export function drawHalo(r: number, color: string, strength = 1): PixelCanvas {
  const S = Math.ceil(r * 2 + 2);
  const pc = new PixelCanvas(S, S);
  const c = S / 2;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const d = Math.hypot(x + 0.5 - c, y + 0.5 - c) / r;
      if (d > 1) continue;
      const a = Math.pow(1 - d, 1.8) * 200 * strength;
      if (a < 6) continue;
      pc.set(x, y, col(color, Math.min(255, Math.round(a))));
    }
  }
  return pc;
}

/** 은하 노드용 소행성대 */
export function drawAsteroids(seed: number): PixelCanvas {
  const pc = new PixelCanvas(40, 30);
  const rnd = artRng(seed);
  for (let i = 0; i < 9; i++) {
    const x = 6 + rnd() * 28;
    const y = 6 + rnd() * 18;
    const r = 1.5 + rnd() * 3.5;
    pc.ellipse(x, y, r, r * 0.85, (_x, _y, nx, ny) => {
      const l = -nx * 0.6 - ny * 0.6;
      return col(l > 0.3 ? '#c8b4a0' : l > -0.3 ? '#8a7868' : '#4e4250');
    });
  }
  pc.outline(col(PAL.outline, 200));
  return pc;
}

export function drawNebula(seed: number, hue: string, size = 56): PixelCanvas {
  const pc = new PixelCanvas(size, size);
  const c = size / 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x - c, y - c) / c;
      const n = noise(x * 0.12, y * 0.12, seed) * 0.7 + noise(x * 0.3, y * 0.3, seed + 5) * 0.3;
      const v = n * (1 - d * d) * 1.6;
      if (v < 0.35) continue;
      const a = Math.min(220, (v - 0.35) * 420);
      const cc = v > 0.85 ? mix(hue, '#ffffff', 0.55) : v > 0.6 ? hue : shade(hue, -0.25);
      if (v < 0.45 && !dither(x, y, (v - 0.35) / 0.1)) continue;
      pc.set(x, y, col(cc, Math.round(a)));
    }
  }
  return pc;
}

export function drawAnomaly(frame: number): PixelCanvas {
  const pc = new PixelCanvas(36, 36);
  const c = 18;
  for (let i = 0; i < 260; i++) {
    const t = i / 260;
    const a = t * Math.PI * 5 + frame * 0.6;
    const r = 2 + t * 14;
    const x = Math.round(c + Math.cos(a) * r);
    const y = Math.round(c + Math.sin(a) * r * 0.8);
    pc.set(x, y, col(t < 0.3 ? '#ffffff' : t < 0.6 ? '#ff7af0' : '#8a5aff', Math.round(255 * (1 - t * 0.6))));
  }
  pc.circle(c, c, 2.5, col('#0d0b1c'));
  pc.set(c, c - 3, col('#ffffff'));
  return pc;
}

export function drawDerelict(): PixelCanvas {
  const pc = new PixelCanvas(36, 28);
  // 부서진 고리 구조물
  for (let a = 0.3; a < Math.PI * 1.6; a += 0.02) {
    for (let k = 0; k < 3; k++) {
      const x = Math.round(18 + Math.cos(a) * (12 - k));
      const y = Math.round(14 + Math.sin(a) * (8 - k * 0.6));
      pc.set(x, y, col(k === 0 ? '#9aa8b8' : k === 1 ? '#6a7888' : '#3e4858'));
    }
  }
  pc.rect(14, 10, 8, 7, col('#5a6676'));
  pc.rect(14, 10, 8, 2, col('#8a98a8'));
  pc.set(16, 13, col('#57e88f'));
  pc.set(19, 14, col('#57e88f'));
  for (let i = 0; i < 6; i++) pc.set(4 + i * 5, 24 - (i % 2) * 3, col('#6a7888'));
  pc.outline(col(PAL.outline, 220));
  return pc;
}

/** 미탐사 노드 — 신비로운 물음표 성운 */
export function drawUnknown(): PixelCanvas {
  const pc = new PixelCanvas(24, 24);
  const glyph = ['.###.', '#...#', '....#', '..##.', '..#..', '.....', '..#..'];
  for (let y = 0; y < glyph.length; y++)
    for (let x = 0; x < 5; x++) if (glyph[y][x] === '#') pc.rect(7 + x * 2, 5 + y * 2, 2, 2, col('#c8d8ff', 230));
  pc.outline(col('#3a2f6a', 220));
  return pc;
}

export function drawStar(r: number, color: string): PixelCanvas {
  const S = Math.ceil(r * 2 + 6);
  const pc = new PixelCanvas(S, S);
  const c = S / 2;
  pc.circle(c, c, r, col(mix(color, '#ffffff', 0.4)));
  pc.circle(c, c, r * 0.65, col('#ffffff'));
  for (let i = 1; i < 3 + r; i++) {
    const a = Math.round(255 * (1 - i / (3 + r)));
    pc.blend(Math.round(c + r + i - 1), Math.floor(c), color, a / 255);
    pc.blend(Math.round(c - r - i), Math.floor(c), color, a / 255);
    pc.blend(Math.floor(c), Math.round(c + r + i - 1), color, a / 255);
    pc.blend(Math.floor(c), Math.round(c - r - i), color, a / 255);
  }
  return pc;
}

// ───────── 우주선 (오른쪽을 향함) ─────────

export function drawShip(type: ShipId): PixelCanvas {
  const pc = new PixelCanvas(22, 14);
  const hull = (x: number, y: number, w: number, h: number, c: string) => pc.rect(x, y, w, h, col(c));
  switch (type) {
    case 'scout':
      for (let x = 0; x < 12; x++) {
        const hh = Math.max(1, Math.round(3 - Math.abs(x - 7) * 0.4));
        for (let y = -hh; y <= hh; y++) pc.set(5 + x, 7 + y, col(y < 0 ? '#eef4fa' : y === 0 ? '#c9d5e2' : '#8b9bb0'));
      }
      pc.set(14, 6, col('#7ff0ff'));
      pc.set(13, 6, col('#7ff0ff'));
      hull(6, 3, 3, 2, '#ff8a7a');
      hull(6, 10, 3, 2, '#ff8a7a');
      break;
    case 'freighter':
      hull(4, 4, 13, 7, '#8b9bb0');
      hull(4, 4, 13, 2, '#c9d5e2');
      hull(6, 6, 3, 3, '#ffb347');
      hull(10, 6, 3, 3, '#5fbf5a');
      hull(17, 5, 3, 5, '#c9d5e2');
      pc.set(19, 6, col('#7ff0ff'));
      hull(2, 5, 2, 5, '#4c586c');
      break;
    case 'colony':
      pc.ellipse(11, 7, 7, 5, (_x, _y, nx, ny) => col(-nx - ny > 0.4 ? '#eef4fa' : -nx - ny > -0.6 ? '#c9d5e2' : '#8b9bb0'));
      pc.ellipse(11, 6, 4, 2.5, col('#7bdc6a'));
      pc.ellipse(10, 5, 2, 1, col('#c8f8a0'));
      hull(2, 6, 3, 3, '#4c586c');
      hull(18, 6, 2, 2, '#ffd56a');
      break;
    case 'explorer':
      for (let x = 0; x < 16; x++) {
        const hh = Math.max(1, Math.round(2.5 - Math.abs(x - 9) * 0.25));
        for (let y = -hh; y <= hh; y++) pc.set(3 + x, 7 + y, col(y < 0 ? '#e2d8ff' : y === 0 ? '#a890e0' : '#6a58a8'));
      }
      hull(7, 2, 5, 2, '#ffd56a');
      hull(7, 11, 5, 2, '#ffd56a');
      pc.set(16, 6, col('#ffffff'));
      pc.set(17, 7, col('#7ff0ff'));
      break;
    case 'warship':
      for (let x = 0; x < 15; x++) {
        const hh = Math.max(1, Math.round(3.5 - Math.abs(x - 8) * 0.35));
        for (let y = -hh; y <= hh; y++) pc.set(4 + x, 7 + y, col(y < 0 ? '#d8dee8' : y === 0 ? '#9aa6b8' : '#5e6a80'));
      }
      hull(8, 2, 6, 2, '#ff5a6a');
      hull(8, 10, 6, 2, '#ff5a6a');
      hull(14, 6, 6, 1, '#eef4fa');
      pc.set(20, 6, col('#ff9a7a'));
      pc.set(12, 6, col('#7ff0ff'));
      break;
    case 'destroyer':
      for (let x = 0; x < 16; x++) {
        const hh = Math.max(1, Math.round(2.5 - Math.abs(x - 10) * 0.25));
        for (let y = -hh; y <= hh; y++) pc.set(3 + x, 7 + y, col(y < 0 ? '#e8e0c8' : y === 0 ? '#b8a878' : '#786848'));
      }
      // 미사일 포드
      hull(6, 2, 7, 2, '#c9d5e2');
      hull(6, 10, 7, 2, '#c9d5e2');
      for (let i = 0; i < 3; i++) {
        pc.set(7 + i * 2, 2, col('#ff8a3a'));
        pc.set(7 + i * 2, 11, col('#ff8a3a'));
      }
      pc.set(17, 6, col('#ffd56a'));
      break;
    case 'cruiser':
      pc.poly([[2, 4], [16, 3], [21, 7], [16, 11], [2, 10]], (_x, y) => col(y < 6 ? '#e2e8f2' : y < 8 ? '#a8b4c8' : '#64708a'));
      hull(5, 1, 8, 2, '#7ff0ff');
      hull(5, 11, 8, 2, '#7ff0ff');
      hull(9, 5, 4, 4, '#4c586c');
      pc.set(10, 6, col('#7ff0ff'));
      pc.set(18, 7, col('#ffffff'));
      break;
    case 'carrier':
      hull(2, 3, 18, 8, '#8b9bb0');
      hull(2, 3, 18, 2, '#c9d5e2');
      hull(3, 6, 15, 2, '#2e3444');
      for (let i = 0; i < 4; i++) pc.set(5 + i * 4, 7, col('#ffd56a'));
      hull(14, 1, 4, 2, '#7bdc6a');
      pc.set(20, 7, col('#7ff0ff'));
      break;
  }
  pc.outline(col(PAL.outline, 230));
  // 엔진 불꽃
  pc.set(1, 7, col('#ffd56a'));
  pc.set(0, 7, col('#ff8a3a', 180));
  return pc;
}

/** 외계 문명 행성 — 고리와 도시 불빛 */
export function drawAlienWorld(biome: BiomeId, color: string, seed: number): PixelCanvas {
  const r = 13;
  const sp = drawSphere(biome, r, seed, { ring: true });
  const pc = new PixelCanvas(sp.w, sp.h + 4);
  pc.draw(sp, 0, 2);
  const cx = sp.w / 2;
  const cy = sp.h / 2 + 2;
  const rng = artRng(seed * 31 + 7);
  // 밤쪽(오른쪽 아래) 도시 불빛
  for (let i = 0; i < 26; i++) {
    const a = rng() * Math.PI * 2;
    const d = Math.sqrt(rng()) * (r - 2);
    const x = Math.round(cx + Math.cos(a) * d);
    const y = Math.round(cy + Math.sin(a) * d);
    if (x - cx + (y - cy) < 2) continue;
    pc.set(x, y, col(i % 3 ? color : '#ffffff'));
  }
  // 궤도 위성 고리 점
  for (let i = 0; i < 3; i++) {
    const a = 0.6 + i * 2.1;
    pc.rect(Math.round(cx + Math.cos(a) * (r + 5)), Math.round(cy + Math.sin(a) * (r + 5) * 0.45), 2, 2, col(color));
  }
  return pc;
}

/** 거대 천체 — 쓰러지면 잿빛 */
export function drawBoss(id: string, dead: boolean, frame = 0): PixelCanvas {
  const pc = new PixelCanvas(56, 50);
  const g = (c: string) => (dead ? mix(c, '#6a6a78', 0.75) : c);
  const cx = 28;
  const cy = 26;
  if (id === 'frostKing') {
    // 혜성 꼬리
    for (let i = 0; i < 26; i++) {
      const a = 255 - i * 9;
      pc.rect(cx - 10 - i, cy - 8 + Math.round(i * 0.3), 2, 5 - Math.floor(i / 8), col(g('#bfe8ff'), Math.max(30, a)));
    }
    pc.ellipse(cx + 2, cy, 15, 13, (_x, _y, nx, ny) => col(g(-nx - ny > 0.6 ? '#ffffff' : -nx - ny > -0.2 ? '#bfe8ff' : nx + ny > 0.8 ? '#5a8ac8' : '#8ac0ec')));
    // 왕관
    for (let i = 0; i < 4; i++) pc.rect(cx - 5 + i * 4, cy - 17 + (i % 2) * 2, 2, 5 - (i % 2) * 2, col(g('#ffd56a')));
    pc.rect(cx - 6, cy - 13, 16, 2, col(g('#e0a040')));
    if (!dead) {
      // 잠든 눈 / 깨어난 눈
      const open = frame % 2 === 1;
      pc.rect(cx - 5, cy - 1, 4, open ? 3 : 1, col('#1a2a4a'));
      pc.rect(cx + 5, cy - 1, 4, open ? 3 : 1, col('#1a2a4a'));
      pc.rect(cx, cy + 5, 4, 1, col('#1a2a4a'));
    } else {
      pc.rect(cx - 5, cy, 4, 1, col('#3a3a48'));
      pc.rect(cx + 5, cy, 4, 1, col('#3a3a48'));
    }
  } else if (id === 'citadel') {
    pc.ellipse(cx, cy + 2, 20, 15, (_x, _y, nx, ny) => col(g(-nx - ny > 0.5 ? '#8a7a80' : nx + ny > 0.7 ? '#3a3038' : '#5e5258')));
    // 깎아 만든 탑
    pc.rect(cx - 9, cy - 16, 6, 16, col(g('#4a4050')));
    pc.rect(cx + 2, cy - 21, 7, 21, col(g('#5a4e60')));
    pc.rect(cx - 9, cy - 16, 6, 2, col(g('#7a6a80')));
    pc.rect(cx + 2, cy - 21, 7, 2, col(g('#7a6a80')));
    // 해적 깃발
    pc.line(cx + 5, cy - 21, cx + 5, cy - 30, col(g('#c8c0d0')));
    pc.rect(cx + 6, cy - 30, 8, 5, col(g('#1a1424')));
    pc.rect(cx + 9, cy - 29, 2, 2, col(g('#eef0f4')));
    if (!dead) for (const [x, y] of [[cx - 7, cy - 10], [cx + 4, cy - 15], [cx + 6, cy - 8], [cx - 12, cy + 4], [cx + 12, cy + 2]]) pc.set(x, y, col(frame % 2 ? '#ff5a5a' : '#ffb347'));
  } else {
    // 공허의 아귀 — 이빨 달린 블랙홀
    for (let i = 0; i < 360; i += 2) {
      const a = (i * Math.PI) / 180 + frame * 0.35;
      for (let k = 0; k < 3; k++) {
        const rr = 18 + k * 2 + Math.sin(a * 3) * 1.5;
        pc.set(Math.round(cx + Math.cos(a) * rr), Math.round(cy + Math.sin(a) * rr * 0.55), col(g(k === 0 ? '#ffffff' : k === 1 ? '#b47aff' : '#5a3aa8'), 220 - k * 60));
      }
    }
    pc.circle(cx, cy, 11, col('#05040c'));
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const x = Math.round(cx + Math.cos(a) * 10);
      const y = Math.round(cy + Math.sin(a) * 10);
      const ix = Math.round(cx + Math.cos(a) * 7);
      const iy = Math.round(cy + Math.sin(a) * 7);
      pc.line(x, y, ix, iy, col(g('#e8e0ff')));
    }
    if (!dead) {
      pc.set(cx - 3, cy - 2, col('#ff7af0'));
      pc.set(cx + 3, cy - 2, col('#ff7af0'));
    }
  }
  pc.outline(col(PAL.outline, 220));
  return pc;
}

/** 해적선 (오른쪽을 향함) */
export function drawPirateShip(): PixelCanvas {
  const pc = new PixelCanvas(24, 16);
  for (let x = 0; x < 15; x++) {
    const hh = Math.max(1, Math.round(4 - Math.abs(x - 9) * 0.45));
    for (let y = -hh; y <= hh; y++) pc.set(4 + x, 8 + y, col(y < 0 ? '#6a5a70' : y === 0 ? '#4a3e52' : '#2e2634'));
  }
  // 뾰족한 날개
  pc.line(7, 4, 12, 7, col('#8a2a3a'));
  pc.line(7, 12, 12, 9, col('#8a2a3a'));
  pc.rect(6, 3, 3, 2, col('#c03a4a'));
  pc.rect(6, 11, 3, 2, col('#c03a4a'));
  // 해골 표식
  pc.rect(10, 7, 3, 2, col('#eef0f4'));
  pc.set(10, 7, col('#1a1424'));
  pc.set(12, 7, col('#1a1424'));
  // 조종석
  pc.set(16, 7, col('#ff5a5a'));
  pc.set(17, 7, col('#ff9a7a'));
  pc.outline(col(PAL.outline, 230));
  pc.set(1, 8, col('#ff5a5a'));
  pc.set(0, 8, col('#ff3a3a', 160));
  return pc;
}

// ───────── 은하 확장 천체 ─────────

/** 블랙홀 — 강착원반이 도는 검은 구멍 */
export function drawBlackHole(frame: number): PixelCanvas {
  const pc = new PixelCanvas(48, 40);
  const cx = 24;
  const cy = 20;
  for (let i = 0; i < 520; i++) {
    const t = i / 520;
    const a = t * Math.PI * 6 + frame * 0.5;
    const r = 8 + t * 14;
    const x = Math.round(cx + Math.cos(a) * r);
    const y = Math.round(cy + Math.sin(a) * r * 0.35);
    const c = t < 0.25 ? '#ffffff' : t < 0.5 ? '#ffd56a' : t < 0.75 ? '#ff8a3a' : '#8a3a6a';
    pc.set(x, y, col(c, Math.round(255 * (1 - t * 0.55))));
  }
  pc.circle(cx, cy, 7, col('#05030a'));
  for (let a = 0; a < Math.PI * 2; a += 0.05) pc.set(Math.round(cx + Math.cos(a) * 7.5), Math.round(cy + Math.sin(a) * 7.5), col('#ffb347', 200));
  return pc;
}

/** 가스 거인 — 줄무늬 큰 행성과 고리 */
export function drawGasGiant(seed: number, hue: string): PixelCanvas {
  const r = 15;
  const S = 50;
  const pc = new PixelCanvas(S, S);
  const c = S / 2;
  const ring = (front: boolean) => {
    for (let a = 0; a < Math.PI * 2; a += 0.008) {
      const sy = Math.sin(a);
      if (front ? sy < 0 : sy >= 0) continue;
      for (let k = 0; k < 3; k++) {
        const x = Math.round(c + Math.cos(a) * (22 - k));
        const y = Math.round(c + sy * (5.5 - k * 0.3));
        if (!front && Math.hypot(x - c, y - c) < r) continue;
        pc.set(x, y, col(k === 1 ? mix(hue, '#ffffff', 0.5) : shade(hue, -0.1), 210));
      }
    }
  };
  ring(false);
  pc.ellipse(c, c, r, r, (x, y, nx, ny) => {
    const band = Math.sin((y + noise(x * 0.2, y * 0.2, seed) * 4) * 0.7);
    const l = -nx * 0.55 - ny * 0.55;
    let cc = band > 0.3 ? mix(hue, '#ffffff', 0.35) : band > -0.3 ? hue : shade(hue, -0.25);
    if (l < -0.35) cc = shade(cc, -0.35);
    else if (l > 0.45) cc = mix(cc, '#ffffff', 0.25);
    return col(cc);
  });
  ring(true);
  return pc;
}

/** 초신성 잔해 — 퍼져 나가는 빛의 껍질 */
export function drawSupernova(seed: number): PixelCanvas {
  const S = 52;
  const pc = new PixelCanvas(S, S);
  const c = S / 2;
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const d = Math.hypot(x - c, y - c) / c;
      const n = noise(x * 0.18, y * 0.18, seed);
      const shell = 1 - Math.abs(d - 0.7 - (n - 0.5) * 0.25) * 6;
      if (shell > 0) {
        if (shell < 0.4 && !dither(x, y, shell / 0.4)) continue;
        pc.set(x, y, col(shell > 0.7 ? '#ffe8a0' : n > 0.5 ? '#ff7a5a' : '#7ff0ff', Math.round(Math.min(230, shell * 300))));
      }
    }
  pc.circle(c, c, 2.5, col('#ffffff'));
  pc.set(c, c - 4, col('#ffffff', 180));
  pc.set(c, c + 3, col('#ffffff', 180));
  pc.set(c - 4, c, col('#ffffff', 180));
  pc.set(c + 3, c, col('#ffffff', 180));
  return pc;
}

/** 워프 게이트 — 빛나는 고리 */
export function drawGate(color: string): PixelCanvas {
  const pc = new PixelCanvas(44, 44);
  const c = 22;
  for (let a = 0; a < Math.PI * 2; a += 0.01) {
    for (let k = 0; k < 4; k++) {
      const r = 17 - k;
      const cc = k === 0 ? '#5e6a80' : k === 1 ? '#c9d5e2' : k === 2 ? '#8b9bb0' : '#4c586c';
      pc.set(Math.round(c + Math.cos(a) * r), Math.round(c + Math.sin(a) * r), col(cc));
    }
  }
  pc.ellipse(c, c, 12.5, 12.5, (_x, _y, nx, ny) => {
    const d = Math.hypot(nx, ny);
    return col(d < 0.35 ? '#ffffff' : d < 0.7 ? mix(color, '#ffffff', 0.4) : color, Math.round(200 - d * 80));
  });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    pc.rect(Math.round(c + Math.cos(a) * 17) - 1, Math.round(c + Math.sin(a) * 17) - 1, 3, 3, col(color));
  }
  return pc;
}

/** 해적 기지 — 소행성에 박힌 요새 */
export function drawPirateBase(lv: number): PixelCanvas {
  const pc = new PixelCanvas(40, 36);
  pc.ellipse(20, 22, 15, 10, (_x, _y, nx, ny) => {
    const l = -nx * 0.6 - ny * 0.6;
    return col(l > 0.3 ? '#8a7868' : l > -0.3 ? '#5e4e48' : '#3a2e34');
  });
  const towers = Math.min(5, 1 + lv);
  for (let i = 0; i < towers; i++) {
    const x = 9 + i * Math.floor(22 / Math.max(1, towers - 1 || 1));
    const h = 5 + ((i * 7) % 4);
    pc.rect(x, 16 - h, 4, h + 2, col('#4a3e52'));
    pc.rect(x, 16 - h, 4, 1, col('#6a5a70'));
    pc.set(x + 1, 17 - h + 1, col('#ff5a5a'));
  }
  // 깃발
  pc.line(20, 3, 20, 12, col('#c9d5e2'));
  pc.rect(21, 3, 6, 4, col('#1a1424'));
  pc.rect(22, 4, 2, 2, col('#eef0f4'));
  pc.outline(col(PAL.outline, 230));
  return pc;
}

/** 혜성 — 왼쪽 위로 꼬리가 흐름 */
export function drawComet(): PixelCanvas {
  const pc = new PixelCanvas(48, 30);
  for (let i = 0; i < 34; i++) {
    const t = i / 34;
    const x = 38 - i;
    const w = 1 + t * 5;
    for (let k = -w; k <= w; k++) {
      const y = Math.round(22 - i * 0.5 + k);
      const a = Math.round(220 * (1 - t) * (1 - Math.abs(k) / (w + 1)));
      if (a < 30) continue;
      if (a < 90 && !dither(x, y, a / 90)) continue;
      pc.set(x, y, col(Math.abs(k) < w * 0.35 ? '#ffffff' : '#9fe8ff', a));
    }
  }
  pc.ellipse(40, 23, 3.5, 3.5, (_x, _y, nx, ny) => col(-nx - ny > 0.3 ? '#ffffff' : '#bfe8ff'));
  return pc;
}

export function drawStation(kind: StationKind): PixelCanvas {
  const pc = new PixelCanvas(26, 26);
  const c = 13;
  const color = kind === 'mining' ? '#ffb347' : kind === 'relay' ? '#7ff0ff' : kind === 'orbital' ? '#7bdc6a' : '#b896ff';
  // 고리
  for (let a = 0; a < Math.PI * 2; a += 0.03) {
    pc.set(Math.round(c + Math.cos(a) * 10), Math.round(c + Math.sin(a) * 4), col('#8b9bb0'));
    pc.set(Math.round(c + Math.cos(a) * 9), Math.round(c + Math.sin(a) * 3.4), col('#c9d5e2'));
  }
  pc.rect(c - 3, c - 7, 6, 12, col('#c9d5e2'));
  pc.rect(c - 3, c - 7, 2, 12, col('#eef4fa'));
  pc.rect(c + 1, c - 7, 2, 12, col('#8b9bb0'));
  pc.rect(c - 2, c - 9, 4, 2, col(color));
  pc.set(c, c - 11, col(color));
  pc.set(c, c - 10, col('#c9d5e2'));
  pc.rect(c - 1, c - 2, 2, 2, col(color));
  pc.outline(col(PAL.outline, 220));
  return pc;
}

// ───────── 거대 구조물 ─────────

export function drawMega(id: MegaId, progress: number): PixelCanvas {
  const p = Math.max(0.05, Math.min(1, progress));
  switch (id) {
    case 'dysonRing': {
      const pc = new PixelCanvas(90, 50);
      const segs = 36;
      for (let i = 0; i < segs; i++) {
        if (i / segs > p) continue;
        const a0 = (i / segs) * Math.PI * 2;
        for (let a = a0; a < a0 + (Math.PI * 2) / segs - 0.02; a += 0.012) {
          for (let k = 0; k < 3; k++) {
            const x = Math.round(45 + Math.cos(a) * (40 - k));
            const y = Math.round(25 + Math.sin(a) * (14 - k * 0.4));
            pc.set(x, y, col(k === 1 ? '#ffd56a' : k === 0 ? '#c8861a' : '#8a5a1a'));
          }
        }
      }
      return pc;
    }
    case 'orbitalMegacity': {
      const pc = new PixelCanvas(80, 44);
      pc.ellipse(40, 30, 36 * Math.sqrt(p), 9 * Math.sqrt(p), (_x, _y, nx, ny) => col(ny < -0.3 ? '#c9d5e2' : nx > 0.5 ? '#6a7888' : '#8b9bb0'));
      pc.ellipse(40, 28, 30 * Math.sqrt(p), 6 * Math.sqrt(p), col('#d8e2ec'));
      const rnd = artRng(5);
      const towers = Math.round(14 * p);
      for (let i = 0; i < towers; i++) {
        const x = Math.round(16 + rnd() * 48);
        const h = 4 + Math.round(rnd() * 14);
        const y = 28 - Math.round(Math.abs(x - 40) * 0.05);
        pc.rect(x, y - h, 3, h, col(i % 3 ? '#a8b8c8' : '#eef4fa'));
        for (let k = 2; k < h; k += 3) pc.set(x + 1, y - k, col(i % 2 ? '#ffd27a' : '#8ff6ff'));
      }
      for (let x = 10; x < 70; x += 4) pc.set(x, 34, col('#7ff0ff'));
      pc.outline(col(PAL.outline, 200));
      return pc;
    }
    case 'stellarGate': {
      const pc = new PixelCanvas(52, 52);
      for (let a = 0; a < Math.PI * 2 * p; a += 0.015) {
        for (let k = 0; k < 4; k++) {
          const x = Math.round(26 + Math.cos(a - Math.PI / 2) * (22 - k));
          const y = Math.round(26 + Math.sin(a - Math.PI / 2) * (22 - k));
          pc.set(x, y, col(k === 0 ? '#4c586c' : k === 3 ? '#2a8fb8' : '#8b9bb0'));
        }
      }
      for (let i = 0; i < 8; i++) {
        if (i / 8 > p) continue;
        const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
        pc.rect(Math.round(26 + Math.cos(a) * 21) - 1, Math.round(26 + Math.sin(a) * 21) - 1, 3, 3, col('#7ff0ff'));
      }
      pc.outline(col(PAL.outline, 200));
      return pc;
    }
    case 'nexusCore': {
      const pc = new PixelCanvas(48, 64);
      const h = Math.round(56 * p);
      for (let y = 0; y < h; y++) {
        const t = y / 56;
        const w = Math.round(12 * Math.sin(t * Math.PI) + 2);
        for (let x = -w; x <= w; x++) pc.set(24 + x, 60 - y, col(x < -w / 3 ? '#ffffff' : x < w / 3 ? '#c8f8ff' : '#7fc8ff'));
      }
      if (p >= 1) pc.circle(24, 32, 5, col('#ffffff'));
      pc.outline(col('#2a3a8a', 220));
      return pc;
    }
  }
}

/** 배경 별밭 — 크게 한 장 */
export function drawStarfield(w: number, h: number, seed: number): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const g = cv.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, w * 0.3, h);
  grad.addColorStop(0, '#070c1c');
  grad.addColorStop(0.55, '#0b1428');
  grad.addColorStop(1, '#16123a');
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);
  // 은하수 띠
  const img = g.getImageData(0, 0, w, h);
  const d = img.data;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const band = Math.abs((y - h * 0.62) - (x - w * 0.5) * -0.35) / (h * 0.32);
      const n = noise(x * 0.012, y * 0.012, seed) * 0.6 + noise(x * 0.04, y * 0.04, seed + 9) * 0.4;
      const v = Math.max(0, (1 - band) * n * 1.25 - 0.35);
      if (v <= 0) continue;
      const i = (y * w + x) * 4;
      const purple = noise(x * 0.008, y * 0.008, seed + 21);
      const tr = purple > 0.5 ? 90 : 40;
      const tg = purple > 0.5 ? 60 : 110;
      const tb = purple > 0.5 ? 160 : 150;
      const k = Math.min(1, v * 0.55);
      // 4x4 디더로 픽셀 질감
      if (BAYER(x, y) > v * 2.2) continue;
      d[i] = d[i] + (tr - d[i]) * k;
      d[i + 1] = d[i + 1] + (tg - d[i + 1]) * k;
      d[i + 2] = d[i + 2] + (tb - d[i + 2]) * k;
    }
  }
  g.putImageData(img, 0, 0);
  const rnd = artRng(seed);
  const n = Math.round((w * h) / 900);
  for (let i = 0; i < n; i++) {
    const x = Math.floor(rnd() * w);
    const y = Math.floor(rnd() * h);
    const b = rnd();
    g.fillStyle = b > 0.97 ? '#ffe8b0' : b > 0.9 ? '#bfe8ff' : b > 0.6 ? '#8a9ac8' : '#4a5480';
    g.fillRect(x, y, 1, 1);
    if (b > 0.985) {
      g.globalAlpha = 0.35;
      g.fillRect(x - 1, y, 3, 1);
      g.fillRect(x, y - 1, 1, 3);
      g.globalAlpha = 1;
    }
  }
  return cv;
}

const B4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
function BAYER(x: number, y: number) {
  return (B4[(y & 3) * 4 + (x & 3)] + 0.5) / 16;
}

/** 작은 반짝이 별 (ADD) */
export function drawTwinkle(color: string, big: boolean): PixelCanvas {
  const pc = new PixelCanvas(big ? 7 : 3, big ? 7 : 3);
  const c = big ? 3 : 1;
  pc.set(c, c, col('#ffffff'));
  pc.set(c - 1, c, col(color, 200));
  pc.set(c + 1, c, col(color, 200));
  pc.set(c, c - 1, col(color, 200));
  pc.set(c, c + 1, col(color, 200));
  if (big) {
    for (const k of [2, 3]) {
      const a = k === 2 ? 120 : 50;
      pc.set(c - k, c, col(color, a));
      pc.set(c + k, c, col(color, a));
      pc.set(c, c - k, col(color, a));
      pc.set(c, c + k, col(color, a));
    }
  }
  return pc;
}

/** 파티클용 픽셀 점 */
export function drawDot(color: string, size: number, soft = false): PixelCanvas {
  const pc = new PixelCanvas(size, size);
  const c = size / 2;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x + 0.5 - c, y + 0.5 - c) / c;
      if (d > 1) continue;
      pc.set(x, y, col(color, soft ? Math.round(255 * (1 - d)) : 255));
    }
  return pc;
}

export function drawShadow(rx: number, ry: number): PixelCanvas {
  const pc = new PixelCanvas(rx * 2 + 2, ry * 2 + 2);
  pc.ellipse(rx + 1, ry + 1, rx, ry, col('#0d0b1c', 80));
  return pc;
}

/** 노드 종류별 썸네일 키 */
export const NODE_HUES: Record<NodeKind, string> = {
  home: '#7ff0ff',
  planet: '#7bdc6a',
  asteroid: '#e0975f',
  nebula: '#b896ff',
  anomaly: '#ff7af0',
  derelict: '#57e88f',
  alien: '#ffd56a',
  boss: '#ff5a6a',
  blackhole: '#ffb347',
  gasgiant: '#e8b878',
  supernova: '#ffe8a0',
  gate: '#7ff0ff',
  pirate: '#ff5a5a',
  comet: '#bfe8ff',
};
