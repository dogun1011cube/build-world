/** 픽셀 단위 드로잉 — 모든 아트는 이 캔버스 위에 코드로 그립니다. */

const colorCache = new Map<string, number>();

/** '#rrggbb' → ABGR packed (리틀엔디언 ImageData용) */
export function col(hex: string, alpha = 255): number {
  const key = hex + alpha;
  let c = colorCache.get(key);
  if (c === undefined) {
    const h = hex.replace('#', '');
    const r = parseInt(h.slice(0, 2), 16);
    const g = parseInt(h.slice(2, 4), 16);
    const b = parseInt(h.slice(4, 6), 16);
    c = ((alpha & 255) << 24) | (b << 16) | (g << 8) | r;
    c = c >>> 0;
    colorCache.set(key, c);
  }
  return c;
}

export function rgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

export function toHex(r: number, g: number, b: number): string {
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return '#' + c(r) + c(g) + c(b);
}

export function mix(a: string, b: string, t: number): string {
  const [r1, g1, b1] = rgb(a);
  const [r2, g2, b2] = rgb(b);
  return toHex(r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t);
}

/** 밝게(+) / 어둡게(-). 어둡게 할 때 살짝 푸른 그림자로 이동해 색이 탁해지지 않게 함 */
export function shade(hex: string, amt: number): string {
  if (amt >= 0) return mix(hex, '#fff6e0', amt);
  return mix(hex, '#141030', -amt);
}

export const BAYER4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

export function dither(x: number, y: number, t: number): boolean {
  return t * 16 > BAYER4[y & 3][x & 3] + 0.5;
}

export class PixelCanvas {
  readonly w: number;
  readonly h: number;
  readonly data: Uint32Array;
  private img: ImageData;

  constructor(w: number, h: number) {
    this.w = w;
    this.h = h;
    this.img = new ImageData(w, h);
    this.data = new Uint32Array(this.img.data.buffer);
  }

  set(x: number, y: number, c: number) {
    x |= 0;
    y |= 0;
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    this.data[y * this.w + x] = c;
  }

  get(x: number, y: number): number {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return 0;
    return this.data[(y | 0) * this.w + (x | 0)];
  }

  alpha(x: number, y: number): number {
    return this.get(x, y) >>> 24;
  }

  /** 알파 블렌딩으로 찍기 */
  blend(x: number, y: number, hex: string, a: number) {
    x |= 0;
    y |= 0;
    if (x < 0 || y < 0 || x >= this.w || y >= this.h || a <= 0) return;
    const i = y * this.w + x;
    const dst = this.data[i];
    const da = (dst >>> 24) / 255;
    const [r, g, b] = rgb(hex);
    if (da === 0) {
      this.data[i] = ((Math.round(a * 255) << 24) | (b << 16) | (g << 8) | r) >>> 0;
      return;
    }
    const dr = dst & 255;
    const dg = (dst >>> 8) & 255;
    const db = (dst >>> 16) & 255;
    const oa = a + da * (1 - a);
    const nr = (r * a + dr * da * (1 - a)) / oa;
    const ng = (g * a + dg * da * (1 - a)) / oa;
    const nb = (b * a + db * da * (1 - a)) / oa;
    this.data[i] = ((Math.round(oa * 255) << 24) | (Math.round(nb) << 16) | (Math.round(ng) << 8) | Math.round(nr)) >>> 0;
  }

  /** 기존 픽셀이 있을 때만 색을 덮어씀 (마스크 칠하기) */
  setIfFilled(x: number, y: number, c: number) {
    if (this.alpha(x, y) > 0) this.set(x, y, c);
  }

  rect(x: number, y: number, w: number, h: number, c: number) {
    for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) this.set(xx, yy, c);
  }

  line(x0: number, y0: number, x1: number, y1: number, c: number) {
    x0 = Math.round(x0);
    y0 = Math.round(y0);
    x1 = Math.round(x1);
    y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0);
    const dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      this.set(x0, y0, c);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        x0 += sx;
      }
      if (e2 <= dx) {
        err += dx;
        y0 += sy;
      }
    }
  }

  /** 2:1 아이소 직선 (깔끔한 2픽셀 계단) */
  isoLine(x0: number, y0: number, steps: number, dir: 1 | -1, c: number) {
    for (let i = 0; i < steps; i++) {
      this.set(x0 + dir * i * 2, y0 + i, c);
      this.set(x0 + dir * (i * 2 + 1), y0 + i, c);
    }
  }

  /** 다각형 채우기 — 픽셀 중심 샘플링 */
  poly(pts: [number, number][], c: number | ((x: number, y: number) => number | null)) {
    let minY = Infinity;
    let maxY = -Infinity;
    for (const [, y] of pts) {
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
    const y0 = Math.max(0, Math.floor(minY));
    const y1 = Math.min(this.h - 1, Math.ceil(maxY));
    const xs: number[] = [];
    for (let py = y0; py <= y1; py++) {
      const sy = py + 0.5;
      xs.length = 0;
      for (let i = 0; i < pts.length; i++) {
        const [ax, ay] = pts[i];
        const [bx, by] = pts[(i + 1) % pts.length];
        if ((ay <= sy && by > sy) || (by <= sy && ay > sy)) {
          xs.push(ax + ((sy - ay) / (by - ay)) * (bx - ax));
        }
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const xa = Math.ceil(xs[k] - 0.5);
        const xb = Math.ceil(xs[k + 1] - 0.5);
        for (let px = xa; px < xb; px++) {
          if (typeof c === 'number') this.set(px, py, c);
          else {
            const v = c(px, py);
            if (v !== null) this.set(px, py, v);
          }
        }
      }
    }
  }

  ellipse(cx: number, cy: number, rx: number, ry: number, c: number | ((x: number, y: number, nx: number, ny: number) => number | null)) {
    const x0 = Math.floor(cx - rx);
    const x1 = Math.ceil(cx + rx);
    const y0 = Math.floor(cy - ry);
    const y1 = Math.ceil(cy + ry);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const nx = (x + 0.5 - cx) / rx;
        const ny = (y + 0.5 - cy) / ry;
        if (nx * nx + ny * ny <= 1) {
          if (typeof c === 'number') this.set(x, y, c);
          else {
            const v = c(x, y, nx, ny);
            if (v !== null) this.set(x, y, v);
          }
        }
      }
    }
  }

  circle(cx: number, cy: number, r: number, c: number) {
    this.ellipse(cx, cy, r, r, c);
  }

  /** 투명 픽셀 중 채워진 픽셀과 맞닿은 곳에 외곽선 */
  outline(c: number, diagonal = false, onlyBelow = false) {
    const src = new Uint32Array(this.data);
    const w = this.w;
    const h = this.h;
    const filled = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && src[y * w + x] >>> 24 > 40;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (filled(x, y)) continue;
        let n = filled(x - 1, y) || filled(x + 1, y) || filled(x, y - 1) || filled(x, y + 1);
        if (!n && diagonal) n = filled(x - 1, y - 1) || filled(x + 1, y - 1) || filled(x - 1, y + 1) || filled(x + 1, y + 1);
        if (onlyBelow) n = filled(x, y - 1);
        if (n) this.data[y * w + x] = c;
      }
    }
  }

  /** 다른 캔버스를 합성 */
  draw(src: PixelCanvas, ox: number, oy: number) {
    for (let y = 0; y < src.h; y++) {
      for (let x = 0; x < src.w; x++) {
        const v = src.data[y * src.w + x];
        const a = v >>> 24;
        if (a === 0) continue;
        if (a === 255) this.set(ox + x, oy + y, v);
        else {
          const r = v & 255;
          const g = (v >>> 8) & 255;
          const b = (v >>> 16) & 255;
          this.blend(ox + x, oy + y, toHex(r, g, b), a / 255);
        }
      }
    }
  }

  /** 불투명 픽셀이 차지하는 영역 */
  bounds(): { x: number; y: number; w: number; h: number } | null {
    let minX = this.w;
    let minY = this.h;
    let maxX = -1;
    let maxY = -1;
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        if (this.data[y * this.w + x] >>> 24) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX < 0) return null;
    return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
  }

  toCanvas(scale = 1): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = this.w * scale;
    c.height = this.h * scale;
    const ctx = c.getContext('2d')!;
    if (scale === 1) ctx.putImageData(this.img, 0, 0);
    else {
      const tmp = document.createElement('canvas');
      tmp.width = this.w;
      tmp.height = this.h;
      tmp.getContext('2d')!.putImageData(this.img, 0, 0);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(tmp, 0, 0, c.width, c.height);
    }
    return c;
  }

  toDataURL(scale = 1): string {
    return this.toCanvas(scale).toDataURL();
  }
}

/** 시드 고정 난수 (아트 변형용) */
export function artRng(seed: number): () => number {
  let a = seed >>> 0 || 1;
  return () => {
    a ^= a << 13;
    a >>>= 0;
    a ^= a >>> 17;
    a ^= a << 5;
    a >>>= 0;
    return a / 4294967296;
  };
}
