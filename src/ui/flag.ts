/**
 * 깃발·리그 배지 — 작은 픽셀 그림을 데이터 URL로 만들어 둬요.
 */
import { FLAG_COLORS, LEAGUES, TITLES, validFlag, type FlagPattern, type TitleId } from '../data/league';
import { esc } from './util';

/** 10×7 무늬 ('#' = 무늬 색, '+' = 밝은 색) */
const PATTERN: Record<FlagPattern, string[]> = {
  plain: ['..........', '..........', '..........', '..........', '..........', '..........', '..........'],
  stripe: ['..........', '..........', '##########', '++++++++++', '##########', '..........', '..........'],
  cross: ['...##.....', '...##.....', '##########', '##########', '...##.....', '...##.....', '...##.....'],
  chevron: ['#.........', '##........', '.##.......', '..##......', '.##.......', '##........', '#.........'],
  star: ['....+.....', '....+.....', '.+++++++..', '..+++++...', '..++.++...', '.++...++..', '..........'],
  wing: ['..........', '+#........', '++##......', '.+++###...', '..++++###.', '....+++...', '..........'],
  crown: ['..........', '.+..+..+..', '.++.++.++.', '.++++++++.', '.+#+#+#++.', '.++++++++.', '..........'],
};

function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k)));
  const r = f((n >> 16) & 255);
  const g = f((n >> 8) & 255);
  const b = f(n & 255);
  return `rgb(${r},${g},${b})`;
}

const cache = new Map<string, string>();

/** 깃발 그림 (깃대 포함 12×9 픽셀 × scale) */
export function flagURL(flag: string, scale = 2): string {
  const v = validFlag(flag) ?? 'stripe:4';
  const key = `${v}@${scale}`;
  const hit = cache.get(key);
  if (hit) return hit;
  if (typeof document === 'undefined') return '';
  const [p, ci] = v.split(':');
  const base = FLAG_COLORS[Number(ci)];
  const c = document.createElement('canvas');
  c.width = 12 * scale;
  c.height = 9 * scale;
  const g = c.getContext('2d')!;
  const px = (x: number, y: number, col: string) => {
    g.fillStyle = col;
    g.fillRect(x * scale, y * scale, scale, scale);
  };
  // 깃대
  for (let y = 0; y < 9; y++) px(0, y, y === 0 ? '#ffe9a0' : '#8a7a6a');
  const rows = PATTERN[p as FlagPattern];
  for (let y = 0; y < 7; y++)
    for (let x = 0; x < 10; x++) {
      const ch = rows[y][x];
      let col = ch === '#' ? shade(base, -0.45) : ch === '+' ? shade(base, 0.7) : base;
      if (y === 6 && ch === '.') col = shade(base, -0.2);
      px(x + 1, y + 1, col);
    }
  const url = c.toDataURL();
  cache.set(key, url);
  return url;
}

export function flagImg(flag: string, scale = 2, cls = 'flag'): string {
  const u = flagURL(flag, scale);
  return u ? `<img class="${cls}" src="${u}" alt="">` : '';
}

/** 리그 배지 */
export function leagueBadge(lv: number, lp?: number): string {
  const L = LEAGUES[Math.max(0, Math.min(LEAGUES.length - 1, lv))];
  return `<span class="lbadge" style="--lc:${L.color}">${esc(L.name)}${lp != null ? ` ${lp}` : ''}</span>`;
}

/** 칭호 표시 (모르는 값은 비움) */
export function titleTag(t: string | null | undefined): string {
  if (!t || !TITLES[t as TitleId]) return '';
  return `<span class="ttag">${esc(TITLES[t as TitleId].name)}</span>`;
}
