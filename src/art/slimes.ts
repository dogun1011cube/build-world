import { PixelCanvas, col, shade, dither, mix, artRng } from './pixel';
import { SLIMES, type SlimeId, type SlimeShape } from '../data/slimes';

export const SLIME_W = 34;
export const SLIME_H = 36;
/** 바닥 기준점 */
export const SLIME_AX = 17;
export const SLIME_AY = 33;

type Inside = (dx: number, dy: number) => boolean;

const FLOATERS: SlimeShape[] = ['gravity', 'cosmic', 'nebula', 'galaxy'];

/** 프레임: 0 기본, 1 눌림, 2 기본, 3 늘어남, 4 눈 깜빡임 */
export function drawSlime(species: SlimeId, evo: number, frame: number): PixelCanvas {
  const def = SLIMES[species];
  const pc = new PixelCanvas(SLIME_W, SLIME_H);
  const [cLight, cBase, cDark, cOut] = def.colors;
  const shape = def.shape;
  const float = FLOATERS.includes(shape);
  const size = [1, 1.2, 1.4][evo];
  const sq = [[1, 1], [1.13, 0.85], [1, 1], [0.92, 1.1], [1, 1]][frame];
  let W = 15 * size * sq[0];
  let H = 12.5 * size * sq[1];
  if (shape === 'rock' || shape === 'terra') W *= 1.08;
  if (shape === 'crystal' || shape === 'prism') H *= 1.15;
  if (shape === 'spark' || shape === 'aqua') H *= 1.12;
  const cx = SLIME_AX - 0.5;
  const bob = float ? [0, 1, 0, -1, 0][frame] : 0;
  const by = SLIME_AY - (float ? 3 : 0) + bob;
  const rx = W / 2;
  const ry = H / 2;
  const cy = by - ry;

  const inside: Inside = (() => {
    switch (shape) {
      case 'rock':
      case 'terra':
        return (dx, dy) => Math.abs(dx) <= rx && dy <= ry && dy >= -ry && Math.abs(dx) / rx + Math.abs(Math.min(dy, ry * 0.2)) / ry <= 1.42 && (dy < 0 ? Math.abs(dx) / rx + -dy / ry <= 1.3 : true);
      case 'spark':
      case 'aqua': {
        return (dx, dy) => {
          if (dy > ry) return false;
          if (dy >= 0) return Math.pow(Math.abs(dx / rx), 2.6) + Math.pow(dy / ry, 2.6) <= 1;
          const t = -dy / (ry * 1.25);
          if (t > 1) return false;
          return Math.abs(dx) <= rx * (1 - Math.pow(t, 1.7));
        };
      }
      case 'crystal':
      case 'prism':
        return (dx, dy) => {
          if (dy > ry) return false;
          const t = -dy / ry;
          if (t > 1) return false;
          const w = t > 0 ? Math.min(1, (1 - t) * 1.7) : Math.min(1, 1 - Math.max(0, dy / ry - 0.55) * 1.6);
          return Math.abs(dx) <= rx * w;
        };
      case 'gravity':
      case 'cosmic':
      case 'galaxy': {
        const r = Math.min(rx, ry * 1.1);
        return (dx, dy) => dx * dx + (dy + 0.5) * (dy + 0.5) <= r * r;
      }
      case 'nebula': {
        const circles = [[0, 0, 0.82], [-0.55, 0.15, 0.55], [0.55, 0.12, 0.58], [-0.2, -0.45, 0.55], [0.3, -0.38, 0.5]];
        return (dx, dy) => circles.some(([ox, oy, r]) => (dx - ox * rx) ** 2 + (dy - oy * ry) ** 2 <= (r * rx) ** 2);
      }
      default:
        return (dx, dy) => {
          if (dy > ry) return false;
          const p = dy > 0 ? 2.8 : 2;
          return Math.pow(Math.abs(dx / rx), p) + Math.pow(Math.abs(dy / ry), p) <= 1;
        };
    }
  })();

  // ── 몸체 (빛은 왼쪽 위)
  const x0 = Math.floor(cx - rx - 2);
  const x1 = Math.ceil(cx + rx + 2);
  const y0 = Math.floor(cy - ry * 1.4 - 2);
  const y1 = Math.ceil(by);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      if (!inside(dx, dy)) continue;
      const nx = dx / rx;
      const ny = dy / (ry * 1.1);
      const lum = -nx * 0.55 - ny * 0.75 + 0.15;
      let c: string;
      if (lum > 0.62) c = cLight;
      else if (lum > 0.38) c = dither(x, y, (lum - 0.38) / 0.24) ? cLight : cBase;
      else if (lum > -0.25) c = cBase;
      else if (lum > -0.5) c = dither(x, y, (lum + 0.5) / 0.25) ? cBase : cDark;
      else c = cDark;
      pc.set(x, y, col(c));
    }
  }
  // 바닥 그림자 띠 (지면 접촉)
  if (!float) {
    for (let x = x0; x <= x1; x++) {
      const yb = Math.floor(by - 0.5);
      if (pc.alpha(x, yb) > 0) pc.set(x, yb, col(shade(cDark, -0.15)));
    }
  }

  const P = (dx: number, dy: number) => [Math.round(cx + dx), Math.round(cy + dy)] as const;
  const dot = (dx: number, dy: number, c: string, a = 255) => {
    const [x, y] = P(dx, dy);
    pc.set(x, y, col(c, a));
  };
  const rnd = artRng(species.length * 131 + evo * 17 + 3);

  // ── 종별 무늬
  switch (shape) {
    case 'rock':
      for (let i = 0; i < 4 + evo * 2; i++) {
        const dx = (rnd() - 0.5) * rx * 1.4;
        const dy = (rnd() - 0.2) * ry * 1.1;
        if (!inside(dx, dy)) continue;
        dot(dx, dy, def.accent);
        dot(dx + 1, dy, shade(def.accent, -0.25));
        dot(dx, dy + 1, shade(def.accent, -0.35));
      }
      // 결정 면 선
      for (let i = -2; i <= 2; i++) dot(-rx * 0.35 + i, -ry * 0.55 + Math.abs(i) * 0.4, shade(cLight, 0.2));
      break;
    case 'magma':
      for (let i = 0; i < 3 + evo * 2; i++) {
        let dx = (rnd() - 0.5) * rx * 1.2;
        let dy = (rnd() - 0.1) * ry;
        for (let k = 0; k < 4; k++) {
          if (inside(dx, dy)) dot(dx, dy, k % 2 ? def.accent : '#ffb040');
          dx += rnd() < 0.5 ? 1 : -1;
          dy += rnd() < 0.6 ? 1 : 0;
        }
      }
      break;
    case 'crystal':
    case 'prism': {
      const lines = shape === 'prism' ? ['#ff9ad8', '#ffe066', '#7ff0ff', '#9aff9a'] : [shade(cLight, 0.3)];
      for (let i = 0; i < 3; i++) {
        const ox = (-0.4 + i * 0.4) * rx;
        for (let t = 0; t < ry * 1.3; t++) if (inside(ox + t * 0.25, -ry * 0.6 + t)) dot(ox + t * 0.25, -ry * 0.6 + t, lines[i % lines.length], 200);
      }
      dot(-rx * 0.3, -ry * 0.4, '#ffffff');
      break;
    }
    case 'cosmic':
    case 'galaxy':
    case 'nebula': {
      const n = 6 + evo * 4;
      for (let i = 0; i < n; i++) {
        let dx: number;
        let dy: number;
        if (shape === 'galaxy') {
          const a = i * 0.9 + frame * 0.2;
          const r = (i / n) * rx * 0.85;
          dx = Math.cos(a) * r;
          dy = Math.sin(a) * r * 0.7;
        } else {
          dx = (rnd() - 0.5) * rx * 1.6;
          dy = (rnd() - 0.5) * ry * 1.6;
        }
        if (inside(dx, dy)) dot(dx, dy, i % 3 === 0 ? def.accent : '#ffffff', i % 2 ? 255 : 180);
      }
      if (shape === 'nebula') for (let i = 0; i < 5; i++) dot((rnd() - 0.5) * rx, (rnd() - 0.5) * ry, '#ff9ad8', 120);
      break;
    }
    case 'mech': {
      // 바이저
      const vy = -ry * 0.1;
      for (let dx = -rx * 0.7; dx <= rx * 0.7; dx++) {
        if (inside(dx, vy)) dot(dx, vy, '#1a2230');
        if (inside(dx, vy + 1)) dot(dx, vy + 1, '#1a2230');
        if (inside(dx, vy + 2)) dot(dx, vy + 2, '#2a3444');
      }
      dot(-rx * 0.5, ry * 0.45, shade(cDark, -0.2));
      dot(rx * 0.5, ry * 0.45, shade(cDark, -0.2));
      for (let dx = -rx * 0.6; dx < rx * 0.6; dx += 2) dot(dx, -ry * 0.55, shade(cLight, 0.15));
      break;
    }
    case 'terra': {
      // 등의 풀밭
      for (let x = x0; x <= x1; x++) {
        for (let y = y0; y <= y1; y++) {
          if (pc.alpha(x, y) && !pc.alpha(x, y - 1)) {
            pc.set(x, y, col('#7ec850'));
            pc.set(x, y + 1, col('#5aa040'));
            if ((x + y) % 3 === 0) pc.set(x, y - 1, col('#9ee070'));
          }
        }
      }
      dot(-rx * 0.5, ry * 0.3, def.accent);
      dot(rx * 0.4, ry * 0.4, shade(def.accent, -0.2));
      break;
    }
    case 'dimension': {
      // 글리치 — 가로 줄을 밀어냄
      const shifts = [[-0.2, 2], [0.25, -2], [0.5, 1]];
      for (const [fy, sh] of shifts) {
        const yy = Math.round(cy + fy * ry + (frame % 2));
        const row: number[] = [];
        for (let x = 0; x < pc.w; x++) row.push(pc.get(x, yy));
        for (let x = 0; x < pc.w; x++) {
          const src = x - sh;
          pc.set(x, yy, src >= 0 && src < pc.w ? row[src] : 0);
        }
      }
      const snap = new Uint32Array(pc.data);
      const filled = (x: number, y: number) => x >= 0 && x < pc.w && y >= 0 && y < pc.h && snap[y * pc.w + x] >>> 24 > 0;
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          if (filled(x, y) && !filled(x - 1, y)) pc.set(x - 1, y, col('#5af0ff', 170));
          if (filled(x, y) && !filled(x + 1, y)) pc.set(x + 1, y, col('#ff4ad8', 170));
        }
      }
      break;
    }
    case 'golden':
      for (let i = 0; i < 4 + evo * 2; i++) dot((rnd() - 0.5) * rx * 1.4, (rnd() - 0.4) * ry, '#ffffff', 220);
      break;
    case 'frost':
      // 고드름
      for (let i = -2; i <= 2; i++) {
        const dx = i * rx * 0.35;
        dot(dx, ry - 1, '#ffffff');
      }
      break;
    case 'aqua':
      dot(rx * 0.3, ry * 0.1, '#ffffff', 200);
      dot(rx * 0.1, ry * 0.45, '#ffffff', 160);
      break;
    case 'leaf':
      for (let i = 0; i < 3 + evo; i++) dot((rnd() - 0.5) * rx * 1.2, (rnd() * 0.6) * ry, shade(cDark, -0.1));
      break;
  }

  // ── 반사광
  if (shape !== 'mech' && shape !== 'cosmic' && shape !== 'galaxy') {
    dot(-rx * 0.45, -ry * 0.5, '#ffffff', 235);
    dot(-rx * 0.45 + 1, -ry * 0.5, '#ffffff', 150);
    dot(-rx * 0.45, -ry * 0.5 + 1, '#ffffff', 120);
  }

  // ── 눈
  const eyeY = shape === 'crystal' || shape === 'prism' ? ry * 0.15 : shape === 'spark' || shape === 'aqua' ? ry * 0.12 : -ry * 0.02;
  const eyeDx = Math.max(2, rx * 0.36);
  const blink = frame === 4;
  const eyeC = shape === 'mech' ? '#57e88f' : shape === 'cosmic' || shape === 'galaxy' ? '#ffe9a8' : '#151024';
  for (const s of [-1, 1]) {
    const ex = s * eyeDx;
    if (blink) {
      dot(ex, eyeY + 1, eyeC);
      dot(ex + 1, eyeY + 1, eyeC);
    } else {
      dot(ex, eyeY, eyeC);
      dot(ex, eyeY + 1, eyeC);
      if (evo >= 1) {
        dot(ex + 1, eyeY, eyeC);
        dot(ex + 1, eyeY + 1, eyeC);
      }
      if (shape !== 'mech') dot(ex, eyeY, '#ffffff', 230);
    }
  }
  // 볼터치
  if (['blob', 'leaf', 'golden', 'aqua', 'terra'].includes(shape)) {
    dot(-eyeDx - 1.5, eyeY + 2.5, '#ff8aa8', 150);
    dot(eyeDx + 1.5, eyeY + 2.5, '#ff8aa8', 150);
  }

  // ── 외곽선
  pc.outline(col(cOut));

  // ── 머리 장식 (외곽선 이후 덧그림)
  const topY = (() => {
    for (let y = 0; y < pc.h; y++) if (pc.alpha(Math.round(cx), y) > 0) return y;
    return Math.round(cy - ry);
  })();
  const tx = Math.round(cx);
  const stalk = (len: number, c: string) => {
    for (let i = 1; i <= len; i++) pc.set(tx + (i > len / 2 ? 1 : 0), topY - i, col(c));
    return [tx + 1, topY - len] as const;
  };
  const crown = () => {
    const y = topY - 4;
    const g = '#ffd24a';
    for (let i = -3; i <= 3; i++) pc.set(tx + i, y + 3, col(g));
    for (const i of [-3, 0, 3]) {
      pc.set(tx + i, y + 2, col(g));
      pc.set(tx + i, y + 1, col(g));
    }
    pc.set(tx - 2, y + 2, col(g));
    pc.set(tx + 2, y + 2, col(g));
    pc.set(tx, y, col('#ff5a8a'));
    for (let i = -3; i <= 3; i++) pc.set(tx + i, y + 4, col('#a8661a'));
  };
  switch (shape) {
    case 'blob':
    case 'golden': {
      const [ax, ay] = stalk(3 + evo, cDark);
      const br = 1.7 + evo * 0.3;
      pc.circle(ax + 0.5, ay - 0.5, br + 1, col(cOut));
      pc.circle(ax + 0.5, ay - 0.5, br, col(def.accent));
      pc.set(ax, ay - 1, col('#ffffff'));
      break;
    }
    case 'leaf': {
      const [ax, ay] = stalk(3 + evo, '#2f6a2a');
      const petal = def.accent;
      for (const [ox, oy] of [[0, -2], [-2, 0], [2, 0], [0, 2], [-1, -1], [1, -1], [-1, 1], [1, 1]]) pc.set(ax + ox, ay + oy, col(petal));
      pc.set(ax, ay, col('#ffe066'));
      // 잎
      pc.set(tx - 2, topY, col('#7ee070'));
      pc.set(tx - 3, topY - 1, col('#7ee070'));
      if (evo >= 1) {
        pc.set(tx + 3, topY, col('#7ee070'));
        pc.set(tx + 4, topY - 1, col('#7ee070'));
      }
      break;
    }
    case 'spark': {
      const c = '#ffffff';
      const pts = [[0, 1], [1, 2], [0, 3], [1, 4], [2, 5], [1, 6]];
      for (const [ox, oy] of pts) pc.set(tx + ox, topY - oy, col(oy % 2 ? c : def.colors[1]));
      if (evo >= 1) for (const [ox, oy] of pts) pc.set(tx - 4 - ox, topY + 2 - oy, col(c));
      break;
    }
    case 'crystal':
    case 'prism': {
      for (let i = 1; i <= 3 + evo; i++) {
        pc.set(tx, topY - i, col(shade(def.accent, -0.1 + i * 0.05)));
        if (i < 3) pc.set(tx + 1, topY - i, col(shade(def.accent, -0.3)));
      }
      break;
    }
    case 'rock': {
      pc.set(tx, topY - 1, col(def.accent));
      pc.set(tx + 1, topY - 1, col(shade(def.accent, -0.3)));
      pc.set(tx, topY - 2, col(shade(def.accent, 0.3)));
      break;
    }
    case 'mech': {
      const [ax, ay] = stalk(3 + evo, '#5a6676');
      pc.set(ax, ay - 1, col('#57e88f'));
      break;
    }
    case 'frost': {
      const fy = topY - 3;
      for (let i = -2; i <= 2; i++) {
        pc.set(tx + i, fy, col(def.accent));
        pc.set(tx, fy + i, col(def.accent));
      }
      pc.set(tx - 1, fy - 1, col('#ffffff'));
      pc.set(tx + 1, fy + 1, col('#ffffff'));
      pc.set(tx + 1, fy - 1, col('#ffffff'));
      pc.set(tx - 1, fy + 1, col('#ffffff'));
      break;
    }
    case 'aqua': {
      for (let i = 0; i < 4 + evo; i++) pc.set(tx - 2 + i, topY + 1 + Math.floor(i / 2), col(def.accent, 220));
      break;
    }
    case 'magma': {
      pc.set(tx - 1, topY - 1, col('#ffef6a'));
      pc.set(tx + 1, topY - 2, col('#ff9a3a'));
      pc.set(tx, topY - 3, col('#ffef6a', 200));
      break;
    }
    case 'dimension': {
      pc.set(tx, topY - 2, col('#5af0ff'));
      pc.set(tx + 2, topY - 3, col('#ff4ad8'));
      pc.set(tx - 2, topY - 4, col('#ffffff'));
      break;
    }
  }
  // 궤도 고리
  if (shape === 'gravity' || shape === 'galaxy') {
    const ringC = col(def.accent);
    const rcy = cy + 1;
    for (let a = 0; a < Math.PI * 2; a += 0.04) {
      const x = cx + Math.cos(a + frame * 0.4) * (rx + 4);
      const y = rcy + Math.sin(a + frame * 0.4) * 2.2;
      const front = Math.sin(a + frame * 0.4) > 0;
      if (front || pc.alpha(Math.round(x), Math.round(y)) === 0) pc.set(Math.round(x), Math.round(y), ringC);
    }
  }
  if (evo === 2) {
    if (['blob', 'golden', 'leaf', 'rock', 'mech', 'terra', 'magma', 'frost', 'aqua', 'spark'].includes(shape)) crown();
    else {
      // 후광
      for (let a = 0; a < Math.PI * 2; a += 0.08) {
        const x = Math.round(cx + Math.cos(a) * 5);
        const y = Math.round(topY - 4 + Math.sin(a) * 1.5);
        if (!pc.alpha(x, y)) pc.set(x, y, col('#ffe9a8', 220));
      }
    }
  }
  if (evo >= 1) {
    // 반짝이
    const sp = mix(def.accent, '#ffffff', 0.5);
    const sx = Math.round(cx + rx + 2);
    const sy = Math.round(cy - ry * 0.6) + (frame % 2);
    pc.set(sx, sy, col(sp));
    pc.set(sx - 1, sy, col(sp, 120));
    pc.set(sx + 1, sy, col(sp, 120));
    pc.set(sx, sy - 1, col(sp, 120));
    pc.set(sx, sy + 1, col(sp, 120));
  }
  return pc;
}

/** UI용 초상화 (그림자 포함) */
export function drawSlimePortrait(species: SlimeId, evo: number): PixelCanvas {
  const pc = new PixelCanvas(SLIME_W, SLIME_H);
  pc.ellipse(SLIME_AX - 0.5, SLIME_AY, 8, 2, col('#000000', 70));
  pc.draw(drawSlime(species, evo, 0), 0, 0);
  return pc;
}
