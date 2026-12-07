import { PixelCanvas, col, shade, dither, mix } from './pixel';
import type { Mat } from './palette';

export interface Box {
  x: number;
  y: number;
  z: number;
  w: number;
  d: number;
  h: number;
}

const L = (() => {
  const v = [-0.55, -0.62, 0.56];
  const n = Math.hypot(v[0], v[1], v[2]);
  return v.map((x) => x / n);
})();

/**
 * 아이소메트릭 페인터. 좌표 단위 = 타일의 1/16.
 * P(x,y,z) → 화면 (ox + 2(x−y), oy + (x+y) − z)
 */
export class Iso {
  constructor(public pc: PixelCanvas, public ox: number, public oy: number, public glow?: PixelCanvas) {}

  P(x: number, y: number, z: number): [number, number] {
    return [this.ox + 2 * (x - y), this.oy + (x + y) - z];
  }

  box(x: number, y: number, z: number, w: number, d: number, h: number, m: Mat, o: { noTop?: boolean; edges?: boolean } = {}): Box {
    const P = this.P.bind(this);
    if (h > 0) {
      this.pc.poly([P(x + w, y, z + h), P(x + w, y + d, z + h), P(x + w, y + d, z), P(x + w, y, z)], col(m.right));
      this.pc.poly([P(x, y + d, z + h), P(x + w, y + d, z + h), P(x + w, y + d, z), P(x, y + d, z)], col(m.left));
    }
    if (!o.noTop) this.pc.poly([P(x, y, z + h), P(x + w, y, z + h), P(x + w, y + d, z + h), P(x, y + d, z + h)], col(m.top));
    if (o.edges !== false && h > 0) {
      // 앞쪽 모서리 하이라이트
      const [ex, ey] = P(x + w, y + d, z + h);
      for (let i = 0; i < h; i++) this.pc.set(ex - 1, ey + i, col(shade(m.left, 0.12)));
      const hi = col(m.hi);
      const [ax, ay] = P(x, y + d, z + h);
      this.pc.isoLine(ax, ay, w, 1, hi);
      const [bx, by] = P(x + w, y, z + h);
      this.pc.isoLine(bx - 1, by, d, -1, col(shade(m.top, 0.1)));
    }
    return { x, y, z, w, d, h };
  }

  /** 박스 면 위의 사각형 (창문, 패널). face R = x+w 면, L = y+d 면 */
  faceRect(face: 'L' | 'R', b: Box, u: number, v: number, uw: number, vh: number, c: string, glowAlpha = 0) {
    const P = this.P.bind(this);
    let pts: [number, number][];
    if (face === 'R') {
      const X = b.x + b.w;
      pts = [P(X, b.y + u, b.z + v + vh), P(X, b.y + u + uw, b.z + v + vh), P(X, b.y + u + uw, b.z + v), P(X, b.y + u, b.z + v)];
    } else {
      const Y = b.y + b.d;
      pts = [P(b.x + u, Y, b.z + v + vh), P(b.x + u + uw, Y, b.z + v + vh), P(b.x + u + uw, Y, b.z + v), P(b.x + u, Y, b.z + v)];
    }
    this.pc.poly(pts, col(c));
    if (glowAlpha > 0 && this.glow) this.glow.poly(pts, col(c, Math.round(glowAlpha * 255)));
  }

  /** 면을 가로지르는 띠 */
  faceBand(face: 'L' | 'R', b: Box, v: number, vh: number, c: string) {
    this.faceRect(face, b, 0, v, face === 'R' ? b.d : b.w, vh, c);
  }

  /** 창문 격자 */
  windows(face: 'L' | 'R', b: Box, o: { u0?: number; v0: number; ww?: number; wh?: number; du?: number; dv?: number; rows: number; cols?: number; lit?: number; litC?: string; offC?: string; seed?: number; glow?: number }) {
    const len = face === 'R' ? b.d : b.w;
    const ww = o.ww ?? 2;
    const wh = o.wh ?? 3;
    const du = o.du ?? 4;
    const dv = o.dv ?? 6;
    const cols = o.cols ?? Math.floor((len - (o.u0 ?? 2)) / du);
    let s = (o.seed ?? 7) * 9301 + 49297;
    const rnd = () => {
      s = (s * 9301 + 49297) % 233280;
      return s / 233280;
    };
    for (let r = 0; r < o.rows; r++) {
      for (let c = 0; c < cols; c++) {
        const u = (o.u0 ?? 2) + c * du;
        if (u + ww > len) continue;
        const lit = rnd() < (o.lit ?? 0.7);
        const color = lit ? o.litC ?? '#ffd27a' : o.offC ?? '#283246';
        this.faceRect(face, b, u, o.v0 + r * dv, ww, wh, color, lit ? o.glow ?? 0.9 : 0);
      }
    }
  }

  /** 박공 지붕 (용마루가 x축 방향) */
  roofGable(x: number, y: number, z: number, w: number, d: number, h: number, m: Mat, overhang = 1) {
    const P = this.P.bind(this);
    const x0 = x - overhang;
    const x1 = x + w + overhang;
    const y0 = y - overhang;
    const y1 = y + d + overhang;
    const ym = (y0 + y1) / 2;
    // 뒤쪽 경사
    this.pc.poly([P(x0, y0, z), P(x1, y0, z), P(x1, ym, z + h), P(x0, ym, z + h)], col(shade(m.top, -0.08)));
    // 앞쪽 경사
    this.pc.poly([P(x0, ym, z + h), P(x1, ym, z + h), P(x1, y1, z), P(x0, y1, z)], col(m.left));
    // 박공 벽
    this.pc.poly([P(x + w, y, z), P(x + w, y + d, z), P(x + w, ym, z + h - overhang * 0.5)], col(m.right));
    // 처마선 & 용마루
    const [ax, ay] = P(x0, y1, z);
    this.pc.isoLine(ax, ay, Math.round(x1 - x0), 1, col(m.line));
    const [rx, ry] = P(x0, ym, z + h);
    this.pc.isoLine(rx, ry, Math.round(x1 - x0), 1, col(m.hi));
  }

  /** 피라미드형 지붕 */
  roofPyramid(x: number, y: number, z: number, w: number, d: number, h: number, m: Mat) {
    const P = this.P.bind(this);
    const apex = P(x + w / 2, y + d / 2, z + h);
    this.pc.poly([P(x, y, z), P(x + w, y, z), apex], col(shade(m.top, -0.05)));
    this.pc.poly([P(x, y, z), P(x, y + d, z), apex], col(shade(m.top, 0.05)));
    this.pc.poly([P(x, y + d, z), P(x + w, y + d, z), apex], col(m.left));
    this.pc.poly([P(x + w, y, z), P(x + w, y + d, z), apex], col(m.right));
  }

  /** 원기둥 */
  cyl(cx: number, cy: number, z: number, r: number, h: number, m: Mat, o: { bands?: { v: number; c: string }[]; capColor?: string; noCap?: boolean } = {}) {
    const [Cx, Cy] = this.P(cx, cy, z);
    const rx = r * 2.83;
    const ry = r * 1.41;
    const x0 = Math.floor(Cx - rx);
    const x1 = Math.ceil(Cx + rx);
    for (let x = x0; x <= x1; x++) {
      const t = (x + 0.5 - Cx) / rx;
      if (Math.abs(t) > 1) continue;
      const s = Math.sqrt(1 - t * t);
      const yb = Cy + ry * s;
      const yt = Cy - h + ry * s;
      let c = t < -0.55 ? m.hi : t < -0.1 ? m.left : t < 0.45 ? mix(m.left, m.right, 0.5) : m.right;
      if (t > 0.8) c = shade(m.right, -0.15);
      for (let y = Math.floor(yt); y < Math.floor(yb); y++) {
        let cc = c;
        if (o.bands) for (const b of o.bands) if (Math.floor(Cy - b.v + ry * s) === y) cc = b.c;
        this.pc.set(x, y, col(cc));
      }
    }
    if (!o.noCap) this.pc.ellipse(Cx, Cy - h, rx, ry, (_x, _y, nx, ny) => col(nx * nx + ny * ny > 0.72 && ny > 0 ? m.hi : o.capColor ?? m.top));
    return { Cx, Cy, rx, ry };
  }

  /** 반구 돔 (유리 돔 옵션) */
  dome(cx: number, cy: number, z: number, r: number, m: Mat, o: { height?: number; glass?: boolean; tint?: string; ribs?: number; inside?: (pc: PixelCanvas, Cx: number, Cy: number, rx: number, H: number) => void; glowRim?: string } = {}) {
    const [Cx, Cy] = this.P(cx, cy, z);
    const rx = r * 2.83;
    const ry = r * 1.41;
    const H = o.height ?? r * 2.2;
    const tones = [m.hi, shade(m.top, 0.05), m.left, mix(m.left, m.right, 0.6), m.right, shade(m.right, -0.2)];
    const shadeAt = (x: number, y: number) => {
      const dx = (x + 0.5 - Cx) / rx;
      const dy = y + 0.5 < Cy ? (y + 0.5 - Cy) / H : (y + 0.5 - Cy) / ry;
      const d2 = dx * dx + dy * dy;
      if (d2 > 1) return null;
      const nz = Math.sqrt(1 - d2);
      const lum = dx * L[0] + dy * L[1] + nz * L[2];
      return { lum, dx, dy, d2 };
    };
    if (o.inside) o.inside(this.pc, Cx, Cy, rx, H);
    for (let y = Math.floor(Cy - H); y <= Math.ceil(Cy + ry); y++) {
      for (let x = Math.floor(Cx - rx); x <= Math.ceil(Cx + rx); x++) {
        const s = shadeAt(x, y);
        if (!s) continue;
        let t = 1 - (s.lum + 0.35) / 1.25;
        t = Math.max(0, Math.min(0.999, t)) * tones.length;
        let idx = Math.floor(t);
        if (dither(x, y, t - idx) && idx < tones.length - 1) idx++;
        if (o.glass) {
          const tint = o.tint ?? '#7fe8ff';
          const a = 0.28 + (1 - s.lum) * 0.22 + (s.d2 > 0.8 ? 0.25 : 0);
          this.pc.blend(x, y, idx <= 1 ? '#e8ffff' : tint, Math.min(0.85, idx <= 0 ? 0.75 : a));
        } else this.pc.set(x, y, col(tones[idx]));
      }
    }
    // 리브(골조)
    const ribs = o.ribs ?? (o.glass ? 3 : 0);
    const ribC = col(o.glass ? shade(m.left, 0.1) : m.line);
    for (let k = 1; k <= ribs; k++) {
      const f = (k / (ribs + 1)) * 2 - 1;
      for (let y = Math.floor(Cy - H); y <= Cy; y++) {
        const dy = (y + 0.5 - Cy) / H;
        const w = Math.sqrt(Math.max(0, 1 - dy * dy));
        const x = Math.round(Cx + f * rx * w);
        if (shadeAt(x, y)) this.pc.set(x, y, ribC);
      }
    }
    if (o.glass) {
      for (const level of [0.45, 0.8]) {
        const yy = Math.round(Cy - H * level);
        const w = Math.sqrt(1 - level * level) * rx;
        for (let x = Math.round(Cx - w); x <= Math.round(Cx + w); x++) this.pc.set(x, yy, ribC);
      }
      // 반사광
      this.pc.ellipse(Cx - rx * 0.42, Cy - H * 0.55, Math.max(1, rx * 0.12), Math.max(1, H * 0.16), col('#ffffff', 200));
    }
    // 테두리 링
    const ringC = col(o.glowRim ?? m.line);
    for (let x = Math.round(Cx - rx); x <= Math.round(Cx + rx); x++) {
      const t = (x + 0.5 - Cx) / rx;
      if (Math.abs(t) > 1) continue;
      this.pc.set(x, Math.round(Cy + ry * Math.sqrt(1 - t * t)) - 1, ringC);
    }
    if (o.glowRim && this.glow) {
      for (let x = Math.round(Cx - rx); x <= Math.round(Cx + rx); x++) {
        const t = (x + 0.5 - Cx) / rx;
        if (Math.abs(t) > 1) continue;
        this.glow.set(x, Math.round(Cy + ry * Math.sqrt(1 - t * t)) - 1, col(o.glowRim, 230));
      }
    }
    return { Cx, Cy, rx, ry, H };
  }

  /** 안테나 + 점멸등 */
  antenna(x: number, y: number, z: number, h: number, c: string, light = '#ff5a5a') {
    const [sx, sy] = this.P(x, y, z);
    for (let i = 0; i < h; i++) this.pc.set(sx, sy - i, col(c));
    this.pc.set(sx, sy - h, col(light));
    if (this.glow) {
      this.glow.set(sx, sy - h, col(light));
      this.glow.set(sx - 1, sy - h, col(light, 120));
      this.glow.set(sx + 1, sy - h, col(light, 120));
      this.glow.set(sx, sy - h - 1, col(light, 120));
    }
  }

  /** 발광 점 */
  light(x: number, y: number, z: number, c: string, size = 1) {
    const [sx, sy] = this.P(x, y, z);
    this.pc.rect(sx, sy, size, size, col(c));
    if (this.glow) {
      this.glow.rect(sx, sy, size, size, col(c));
      this.glow.rect(sx - 1, sy, size + 2, size, col(c, 110));
      this.glow.rect(sx, sy - 1, size, size + 2, col(c, 110));
    }
  }

  /** 파이프 (x 또는 y 방향) */
  pipe(x: number, y: number, z: number, len: number, axis: 'x' | 'y', c: string, thick = 2) {
    for (let i = 0; i <= len; i++) {
      const [sx, sy] = axis === 'x' ? this.P(x + i, y, z) : this.P(x, y + i, z);
      for (let t = 0; t < thick; t++) {
        this.pc.set(sx, sy - t, col(t === thick - 1 ? shade(c, 0.25) : c));
        this.pc.set(sx + (axis === 'x' ? 1 : -1), sy - t, col(t === thick - 1 ? shade(c, 0.25) : c));
      }
    }
  }

  /** 바닥 판 (발판) */
  slab(x: number, y: number, w: number, d: number, h: number, m: Mat) {
    return this.box(x, y, 0, w, d, h, m);
  }
}

/** 유리 박스 (내부가 비침) */
export function glassBox(iso: Iso, x: number, y: number, z: number, w: number, d: number, h: number, tint: string, frame: string) {
  const P = iso.P.bind(iso);
  const faces: [[number, number][], number][] = [
    [[P(x + w, y, z + h), P(x + w, y + d, z + h), P(x + w, y + d, z), P(x + w, y, z)], 0.5],
    [[P(x, y + d, z + h), P(x + w, y + d, z + h), P(x + w, y + d, z), P(x, y + d, z)], 0.38],
    [[P(x, y, z + h), P(x + w, y, z + h), P(x + w, y + d, z + h), P(x, y + d, z + h)], 0.3],
  ];
  for (const [pts, a] of faces) iso.pc.poly(pts, (px, py) => {
    iso.pc.blend(px, py, tint, a);
    return null;
  });
  const fc = col(frame);
  // 골조
  const [ax, ay] = P(x, y + d, z + h);
  iso.pc.isoLine(ax, ay, w, 1, fc);
  const [bx, by] = P(x + w, y, z + h);
  iso.pc.isoLine(bx - 1, by, d, -1, fc);
  const [cx, cy] = P(x + w, y + d, z + h);
  for (let i = 0; i <= h; i++) iso.pc.set(cx - 1, cy + i, fc);
  const [lx, ly] = P(x, y + d, z + h);
  for (let i = 0; i <= h; i++) iso.pc.set(lx, ly + i, fc);
  const [rx, ry] = P(x + w, y, z + h);
  for (let i = 0; i <= h; i++) iso.pc.set(rx - 1, ry + i, fc);
  for (let u = 2; u < w; u += 3) {
    const [px, py] = P(x + u, y + d, z + h);
    for (let i = 0; i <= h; i++) iso.pc.set(px, py + i, fc);
  }
  for (let u = 2; u < d; u += 3) {
    const [px, py] = P(x + w, y + u, z + h);
    for (let i = 0; i <= h; i++) iso.pc.set(px, py + i, fc);
  }
  // 반사
  const [hx, hy] = P(x + 1, y + d, z + h - 1);
  iso.pc.set(hx + 1, hy + 1, col('#ffffff', 200));
  iso.pc.set(hx + 2, hy + 2, col('#ffffff', 140));
}

/** 트러스 탑 */
export function lattice(iso: Iso, x: number, y: number, z: number, w: number, d: number, h: number, c: string) {
  const P = iso.P.bind(iso);
  const cc = col(c);
  const corners: [number, number][] = [[x, y + d], [x + w, y + d], [x + w, y]];
  for (const [cx, cy] of corners) {
    const [sx, sy] = P(cx, cy, z);
    for (let i = 0; i <= h; i++) iso.pc.set(sx, sy - i, cc);
  }
  const step = 5;
  for (let k = 0; k < h; k += step) {
    const a = P(x, y + d, z + k);
    const b = P(x + w, y + d, z + k + step);
    iso.pc.line(a[0], a[1], b[0], b[1], cc);
    const c2 = P(x + w, y + d, z + k);
    const d2 = P(x + w, y, z + k + step);
    iso.pc.line(c2[0], c2[1], d2[0], d2[1], cc);
  }
}
