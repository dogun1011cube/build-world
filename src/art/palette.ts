import { shade } from './pixel';

/** 참조 이미지에서 추출해 다듬은 공통 팔레트 */
export const PAL = {
  outline: '#0d0b1c',
  outline2: '#1a1630',
  navy: '#0b1428',
  midnight: '#141d3a',
  deep: '#1d2c40',
  teal: '#2d596a',
  tealLight: '#4f9aa0',
  turq: '#3fc4b8',
  cyan: '#7ff0ff',
  cyanDeep: '#2a8fb8',
  purple: '#6a58a8',
  purpleDeep: '#3a2f5a',
  amber: '#ffb347',
  gold: '#ffd56a',
  goldDeep: '#c8861a',
  green: '#5fbf5a',
  greenDeep: '#2f7d4a',
  greenLight: '#a8e070',
  coral: '#ff8a7a',
  coralDeep: '#c25a5a',
  terracotta: '#b06a4c',
  terracottaDeep: '#7a4234',
  sand: '#e2c08f',
  steel: '#8b9bb0',
  steelDark: '#4c586c',
  steelLight: '#c9d5e2',
  white: '#e8eef4',
  cream: '#efe2c8',
  wood: '#9a6a44',
  woodDark: '#5e3c2a',
  thatch: '#d8b060',
  winWarm: '#ffd27a',
  winCool: '#8ff6ff',
  winPink: '#ff9ad8',
  winOff: '#283246',
  red: '#ff5a5a',
} as const;

export interface Mat {
  top: string;
  left: string;
  right: string;
  line: string;
  hi: string;
}

/** 기본색 하나로 면별 음영 재질 생성 (빛은 왼쪽 위에서) */
export function mat(base: string, topLift = 0.2, rightDrop = 0.3): Mat {
  return {
    top: shade(base, topLift),
    left: base,
    right: shade(base, -rightDrop),
    line: shade(base, -0.5),
    hi: shade(base, topLift + 0.22),
  };
}

export const MATS = {
  stone: mat('#8a7a72'),
  stoneDark: mat('#5a4e52'),
  wood: mat(PAL.wood),
  thatch: mat(PAL.thatch, 0.18, 0.32),
  terracotta: mat(PAL.terracotta),
  steel: mat(PAL.steel),
  steelDark: mat(PAL.steelDark),
  white: mat('#d8e2ec', 0.12, 0.26),
  cream: mat(PAL.cream, 0.1, 0.28),
  teal: mat('#3f8a94'),
  navy: mat('#2a3a5a'),
  purple: mat('#6a58a8'),
  gold: mat('#d8a040'),
  green: mat('#4f9a50'),
  coral: mat('#d87a6a'),
  concrete: mat('#9aa0a8'),
  glass: mat('#5ab8d0', 0.25, 0.3),
  dark: mat('#262c3c', 0.15, 0.3),
};
