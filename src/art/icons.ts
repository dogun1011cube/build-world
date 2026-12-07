import { PixelCanvas, col } from './pixel';
import type { ResourceId } from '../data/resources';

/**
 * 픽셀 아이콘 — 문자열 격자로 정의.
 * 범례: . 투명, o 외곽선, 그 밖의 글자는 아이콘별 팔레트
 */
type IconDef = { rows: string[]; pal: Record<string, string> };

const O = '#0d0b1c';

const ICONS: Record<string, IconDef> = {
  minerals: {
    rows: [
      '............',
      '....oooo....',
      '...oaabbo...',
      '..oaaabbbo..',
      '.oaaaabbbco.',
      '.oaaabbbbco.',
      '.obbbbbbcco.',
      '.obbbbbccco.',
      '..obbccccо..',
      '...occcco...',
      '....oooo....',
      '............',
    ],
    pal: { a: '#ffd0a0', b: '#e0975f', c: '#a05a34' },
  },
  energy: {
    rows: [
      '......oooo..',
      '.....oaaao..',
      '....oaaao...',
      '...oaaao....',
      '..oaaaaoooo.',
      '..oaaaaaaao.',
      '..oooobbbo..',
      '.....obbo...',
      '....obbo....',
      '...obbo.....',
      '...ooo......',
      '............',
    ],
    pal: { a: '#fff2a0', b: '#ffc400' },
  },
  bio: {
    rows: [
      '.......oooo.',
      '.....ooaaao.',
      '....oaaaaao.',
      '...oaaabbbo.',
      '..oaaabbbbo.',
      '..oaabbbbo..',
      '..oabbbcco..',
      '..oabbcco...',
      '..obccoo....',
      '.ocooo......',
      'oco.........',
      'oo..........',
    ],
    pal: { a: '#c8f8a0', b: '#7bdc6a', c: '#3a8a3a' },
  },
  gel: {
    rows: [
      '.....oo.....',
      '.....oo.....',
      '....oaao....',
      '...oaaabo...',
      '..oaabbbbo..',
      '..oabbbbbo..',
      '.oawbbbbbbo.',
      '.oawbbbbbco.',
      '.oabbbbbcco.',
      '..obbbccco..',
      '...oooooo...',
      '............',
    ],
    pal: { a: '#c8fbff', b: '#6fe6ff', c: '#2a9ac8', w: '#ffffff' },
  },
  research: {
    rows: [
      '....oooo....',
      '....oaao....',
      '....oaao....',
      '....oaao....',
      '...oaaaao...',
      '..oaabbaao..',
      '..obbbbbbo..',
      '.obbwbbbbbo.',
      '.obwbbbbcbo.',
      '.obbbbbcccо.',
      '..oooooooo..',
      '............',
    ],
    pal: { a: '#e8f0ff', b: '#b896ff', c: '#7a5ad0', w: '#ffffff' },
  },
  alloy: {
    rows: [
      '............',
      '............',
      '....oooooo..',
      '...oaaaaabo.',
      '..oaaaaabbo.',
      '.oooooooobo.',
      '.obbbbbbobo.',
      '.obwbbbbobo.',
      '.obbbbbbco..',
      '.occccccco..',
      '.oooooooo...',
      '............',
    ],
    pal: { a: '#eef4fa', b: '#a9c1d6', c: '#5a6a7e', w: '#ffffff' },
  },
  crystal: {
    rows: [
      '.....oo.....',
      '....oaao....',
      '...oaabbo...',
      '...oabbbo...',
      '..oaabbbco..',
      '..oabbbbco..',
      '..oabbbbco..',
      '..oabbbcco..',
      '...obbbco...',
      '...obbcco...',
      '....occo....',
      '.....oo.....',
    ],
    pal: { a: '#d8fff8', b: '#5ef2e0', c: '#1a9a90' },
  },
  circuits: {
    rows: [
      '..o..o..o...',
      '.oooooooooo.',
      'ooaaaaaaaaoo',
      '.oabbbbbbao.',
      'ooabwwwwbaoo',
      '.oabwccwbao.',
      'ooabwccwbaoo',
      '.oabwwwwbao.',
      'ooabbbbbbaoo',
      '.oaaaaaaaao.',
      '.oooooooooo.',
      '..o..o..o...',
    ],
    pal: { a: '#3a8a5a', b: '#57e88f', c: '#ffd56a', w: '#1e4a34' },
  },
  exotic: {
    rows: [
      '.....oo.....',
      '....oaao....',
      '....oabo....',
      '.oooobbbooo.',
      'oaabbbcbbbbo',
      '.oobbcwcbbo.',
      '...obbcbbo..',
      '..obboobbo..',
      '..obo..obo..',
      '.obo....obo.',
      '.oo......oo.',
      '............',
    ],
    pal: { a: '#ffd8ff', b: '#ff7af0', c: '#b83ac8', w: '#ffffff' },
  },
  build: {
    rows: [
      '...oooooo...',
      '..oaaaaabo..',
      '.oaaaaaabbo.',
      '.oooooobbbo.',
      '.....ocbbo..',
      '.....occo...',
      '....occo....',
      '...occo.....',
      '..occo......',
      '.occo.......',
      '.ooo........',
      '............',
    ],
    pal: { a: '#eef4fa', b: '#8b9bb0', c: '#c8864a' },
  },
  slime: {
    rows: [
      '............',
      '....oooo....',
      '...oaaabo...',
      '..oawaabbo..',
      '.oaaaaabbbo.',
      '.oaooabobbo.',
      '.oaooabobbo.',
      '.oaaaabbbbo.',
      '.obbbbbbbco.',
      '..occcccco..',
      '...oooooo...',
      '............',
    ],
    pal: { a: '#c8fbff', b: '#6fe6ff', c: '#2a9ac8', w: '#ffffff' },
  },
  civ: {
    rows: [
      '.....oo.....',
      '....oaao....',
      '....oaao....',
      '...oaabbo...',
      '...oawbbo...',
      '..oaaabbbo..',
      '..oawabwbo..',
      '.oaaaabbbbo.',
      '.oawaabbwbo.',
      '.oaaaabbbbo.',
      'oooooooooooo',
      '............',
    ],
    pal: { a: '#ffe8b0', b: '#ffb347', w: '#7ff0ff' },
  },
  explore: {
    rows: [
      '.........oo.',
      '.......ooaao',
      '......oaaabo',
      '.....oawabo.',
      '..oooaaabo..',
      '.obbaaabo...',
      '..obaaao....',
      '..oaaao.....',
      '.ocoaobo....',
      'occoobbo....',
      'odco.oo.....',
      'oo..........',
    ],
    pal: { a: '#eef4fa', b: '#ff8a7a', c: '#ffd56a', d: '#ff8a3a', w: '#7ff0ff' },
  },
  galaxy: {
    rows: [
      '....oooo....',
      '..ooaaaaoo..',
      '.oabbbbbbao.',
      '.oboooobbbo.',
      'oabobbbobbao',
      'oabobwbobbao',
      'oabbobbobbao',
      'oabbbooobbao',
      '.obbbbbbbbo.',
      '.oabbbbbbao.',
      '..ooaaaaoo..',
      '....oooo....',
    ],
    pal: { a: '#3a2f6a', b: '#8a6ae0', w: '#ffffff' },
  },
  trophy: {
    rows: [
      '.oooooooooo.',
      'ooaaaaaaaboo',
      'oaoaaaaaboao',
      'oaoaaaaaboao',
      '.ooaaaaabo..',
      '...oaaabo...',
      '....obbo....',
      '....obbo....',
      '...oaabbo...',
      '..oaaaabbo..',
      '..oooooooo..',
      '............',
    ],
    pal: { a: '#ffe48a', b: '#c8861a' },
  },
  gear: {
    rows: [
      '.....oo.....',
      '..oo.oao.oo.',
      '..oaoaaaoao.',
      '...oaaaaao..',
      '.ooaaoooaaoo',
      'oaaaao..oaao',
      'oaaaao..obbo',
      '.ooaaoooboo.',
      '...oabbbbo..',
      '..oaobbbobo.',
      '..oo.obo.oo.',
      '.....oo.....',
    ],
    pal: { a: '#c9d5e2', b: '#7a8a9e' },
  },
  planet: {
    rows: [
      '....oooo....',
      '..ooaabboo..',
      '.oaaabbbbbo.',
      '.oabbbccbbo.',
      'oabbbcccbbbo',
      'oabbbbccbbco',
      'obbccbbbbbco',
      'obcccbbbbcco',
      '.obccbbbccо.',
      '.obbbbbccco.',
      '..ooccccoo..',
      '....oooo....',
    ],
    pal: { a: '#c8fbff', b: '#5cc8f0', c: '#4fae6a' },
  },
  lock: {
    rows: [
      '....oooo....',
      '...oaaaao...',
      '..oao..oao..',
      '..oao..oao..',
      '.oooooooooo.',
      '.obbbbbbbbo.',
      '.obbbccbbbo.',
      '.obbbccbbbo.',
      '.obbbbbbbbo.',
      '.oooooooooo.',
      '............',
      '............',
    ],
    pal: { a: '#c9d5e2', b: '#ffb347', c: '#5a3a1a' },
  },
  star: {
    rows: [
      '.....oo.....',
      '....oaao....',
      '....oaao....',
      'oooooaaooooo',
      'oaaaaaabbbbo',
      '.oaaaaabbbo.',
      '..oaaabbbo..',
      '..oaabbbbo..',
      '.oaabooabbo.',
      '.oaoo..oobo.',
      '.oo......oo.',
      '............',
    ],
    pal: { a: '#fff2a0', b: '#ffc400' },
  },
  heart: {
    rows: [
      '............',
      '.ooo...ooo..',
      'oawao.oaaao.',
      'oaaaaoaaaabo',
      'oaaaaaaaaabo',
      'oaaaaaaaabbo',
      '.oaaaaaabbo.',
      '..oaaaabbo..',
      '...oaabbo...',
      '....oabo....',
      '.....oo.....',
      '............',
    ],
    pal: { a: '#ff8a9a', b: '#d84a6a', w: '#ffffff' },
  },
  up: {
    rows: [
      '.....oo.....',
      '....oaao....',
      '...oaaaao...',
      '..oaaaaaao..',
      '.oaaaaaaaao.',
      '.oooaaaaooo.',
      '...oaaaao...',
      '...oaaaao...',
      '...oabbao...',
      '...obbbbo...',
      '...oooooo...',
      '............',
    ],
    pal: { a: '#9cff8a', b: '#3aa84a' },
  },
  egg: {
    rows: [
      '....oooo....',
      '...oaaabo...',
      '..oawaabbo..',
      '..oaaacabo..',
      '.oaacaaabbo.',
      '.oaaaaacabo.',
      '.oaaaaaabbo.',
      '.oacaaabbbo.',
      '.oaaaabbbbo.',
      '..obbbbbbo..',
      '...oooooo...',
      '............',
    ],
    pal: { a: '#fff4e0', b: '#e8c8a0', c: '#7bdc6a', w: '#ffffff' },
  },
  book: {
    rows: [
      '............',
      '.oooo..oooo.',
      'oaaaao.obbbo',
      'oaccaoobbbbo',
      'oaaaaoobccbo',
      'oaccaoobbbbo',
      'oaaaaoobccbo',
      'oaaaaoobbbbo',
      'oooooooooooo',
      '.....oo.....',
      '............',
      '............',
    ],
    pal: { a: '#ffe8c0', b: '#ffd8a0', c: '#a07a5a' },
  },
  ship: {
    rows: [
      '............',
      '....oooo....',
      '...oaaaaoo..',
      'oooaawwaaao.',
      'obbaaaaaaaao',
      'occaaaaaaaao',
      'obbbbbbbbbbo',
      'oooobbbbbbo.',
      '...oooooooo.',
      '............',
      '............',
      '............',
    ],
    pal: { a: '#eef4fa', b: '#8b9bb0', c: '#ffd56a', w: '#7ff0ff' },
  },
  route: {
    rows: [
      'ooo.........',
      'oao.........',
      'ooo.o.......',
      '.....o......',
      '......o.o...',
      '.......o....',
      '.........o..',
      '..........o.',
      '.........ooo',
      '.........obo',
      '.........ooo',
      '............',
    ],
    pal: { a: '#7ff0ff', b: '#ffd56a' },
  },
  factory: {
    rows: [
      '........cc..',
      '.......c..c.',
      '........cc..',
      '........ooo.',
      '.o...o..obo.',
      'oao.oao.obo.',
      'oaaoaaaoabbo',
      'oaaaaaaaabbo',
      'owwaowwaabbo',
      'owwaowwaabbo',
      'oaaaaaaaabbo',
      'oooooooooooo',
    ],
    pal: { a: '#e0975f', b: '#a8603a', w: '#ffd56a', c: '#c9d5e2' },
  },
  bolt: {
    rows: ['....oo', '...oao', '..oao.', '.oaaoo', 'oooaao', '..oao.', '.oao..', '.oo...'],
    pal: { a: '#ffd56a' },
  },
};

const cache = new Map<string, string>();
const canvasCache = new Map<string, PixelCanvas>();

export function iconCanvas(name: string): PixelCanvas {
  let pc = canvasCache.get(name);
  if (pc) return pc;
  const def = ICONS[name] ?? ICONS.star;
  const h = def.rows.length;
  const w = Math.max(...def.rows.map((r) => r.length));
  pc = new PixelCanvas(w, h);
  for (let y = 0; y < h; y++) {
    const row = def.rows[y];
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      if (ch === '.') continue;
      // 키릴 'о' 오타 방지: o와 같은 외곽선으로 취급
      if (ch === 'o' || ch === 'о') pc.set(x, y, col(O));
      else if (def.pal[ch]) pc.set(x, y, col(def.pal[ch]));
    }
  }
  canvasCache.set(name, pc);
  return pc;
}

/** DOM용 data URL */
export function iconURL(name: string, scale = 1): string {
  const key = `${name}@${scale}`;
  let u = cache.get(key);
  if (!u) {
    u = iconCanvas(name).toDataURL(scale);
    cache.set(key, u);
  }
  return u;
}

export function resIcon(r: ResourceId): string {
  return iconURL(r);
}

export const ICON_NAMES = Object.keys(ICONS);
