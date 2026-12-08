import type { SlimeId } from './slimes';
import type { BuildingId } from './buildings';
import type { BiomeId } from './planets';

// ───────── 스토리 컷신 — 문명 단계마다 짧은 그림 이야기 ─────────

export type StoryLayer =
  | { t: 'planet'; biome: BiomeId; x: number; y: number; r: number; spin?: boolean }
  | { t: 'slime'; id: SlimeId; evo?: number; x: number; y: number; s: number; bob?: boolean; flip?: boolean }
  | { t: 'building'; id: BuildingId; tier?: number; x: number; y: number; s: number }
  | { t: 'ship'; id: string; x: number; y: number; s: number; fly?: 'right' | 'left' | 'up' }
  | { t: 'glow'; color: string; x: number; y: number; r: number };

export interface StoryPanel {
  /** 배경 — 우주 / 하늘 / 해질녘 / 밤 */
  bg: 'space' | 'sky' | 'dusk' | 'night' | 'dawn';
  layers: StoryLayer[];
  lines: string[];
}

export interface StoryDef {
  id: string;
  title: string;
  panels: StoryPanel[];
}

export const STORIES: Record<string, StoryDef> = {
  s1: {
    id: 's1',
    title: '프롤로그 — 작은 섬',
    panels: [
      {
        bg: 'space',
        layers: [{ t: 'glow', color: '#7ff0ff', x: 50, y: 48, r: 26 }, { t: 'planet', biome: 'verdant', x: 50, y: 48, r: 11, spin: true }],
        lines: ['아주 먼 옛날, 별과 별 사이에 작은 섬 하나가 떠 있었어요.', '섬에는 풀과 나무, 그리고 아무도 없었죠.'],
      },
      {
        bg: 'dawn',
        layers: [{ t: 'glow', color: '#ffd56a', x: 50, y: 62, r: 18 }, { t: 'slime', id: 'jelly', x: 50, y: 64, s: 5, bob: true }],
        lines: ['어느 날 아침, 이슬 한 방울이 반짝이더니—', '작은 젤리 슬라임이 눈을 떴어요. "…뽀잉?"'],
      },
      {
        bg: 'sky',
        layers: [{ t: 'slime', id: 'jelly', x: 38, y: 66, s: 4, bob: true }, { t: 'building', id: 'forager', x: 64, y: 70, s: 3 }],
        lines: ['슬라임은 나뭇가지를 모아 첫 오두막을 지었어요.', '이것이 은하를 잇게 될 문명의 첫걸음이었답니다.'],
      },
    ],
  },
  s2: {
    id: 's2',
    title: '제2장 — 정착지',
    panels: [
      {
        bg: 'sky',
        layers: [{ t: 'building', id: 'nest', x: 30, y: 70, s: 3 }, { t: 'building', id: 'researchHut', x: 66, y: 70, s: 3 }, { t: 'slime', id: 'jelly', x: 48, y: 74, s: 3, bob: true }, { t: 'slime', id: 'botanical', x: 56, y: 76, s: 3, bob: true, flip: true }],
        lines: ['친구들이 하나둘 모여들었어요.', '슬라임들은 둥지를 짓고, 별을 올려다보며 궁금해하기 시작했죠.'],
      },
      {
        bg: 'night',
        layers: [{ t: 'slime', id: 'mineral', x: 44, y: 70, s: 4, bob: true }, { t: 'glow', color: '#ffd56a', x: 60, y: 30, r: 8 }],
        lines: ['"저 반짝이는 건 뭘까?"', '궁금증은 연구가 되었고, 작은 마을은 정착지가 되었어요.'],
      },
    ],
  },
  s3: {
    id: 's3',
    title: '제3장 — 톱니바퀴의 시대',
    panels: [
      {
        bg: 'dusk',
        layers: [{ t: 'building', id: 'factory', x: 34, y: 68, s: 3 }, { t: 'building', id: 'miningPit', x: 68, y: 70, s: 3 }, { t: 'slime', id: 'mech', x: 52, y: 76, s: 3, bob: true }],
        lines: ['증기가 피어오르고 톱니바퀴가 돌기 시작했어요.', '광산과 공장이 쉬지 않고 움직였죠.'],
      },
      {
        bg: 'sky',
        layers: [{ t: 'slime', id: 'energy', x: 40, y: 70, s: 4, bob: true }, { t: 'building', id: 'windTurbine', x: 64, y: 66, s: 3 }],
        lines: ['"더 크게, 더 멀리!"', '섬은 넓어졌고, 슬라임들의 꿈도 함께 커졌어요.'],
      },
    ],
  },
  s4: {
    id: 's4',
    title: '제4장 — 빛나는 도시',
    panels: [
      {
        bg: 'night',
        layers: [{ t: 'building', id: 'arcology', x: 50, y: 70, s: 2 }, { t: 'building', id: 'researchComplex', x: 22, y: 74, s: 2.4 }, { t: 'building', id: 'condo', x: 78, y: 74, s: 2.4 }],
        lines: ['밤이 되어도 섬은 어둡지 않았어요.', '수천 개의 창문이 별빛처럼 반짝였거든요.'],
      },
      {
        bg: 'night',
        layers: [{ t: 'slime', id: 'crystal', x: 44, y: 72, s: 4, bob: true }, { t: 'glow', color: '#b896ff', x: 60, y: 26, r: 12 }],
        lines: ['그리고 누군가 말했어요.', '"하늘 너머에도 친구가 있지 않을까?"'],
      },
    ],
  },
  s5: {
    id: 's5',
    title: '제5장 — 별을 향해',
    panels: [
      {
        bg: 'dawn',
        layers: [{ t: 'building', id: 'spaceport', x: 50, y: 72, s: 2.2 }, { t: 'ship', id: 'scout', x: 50, y: 40, s: 4, fly: 'up' }],
        lines: ['굉음과 함께 첫 로켓이 하늘을 갈랐어요.', '구름을 뚫고, 대기를 지나—'],
      },
      {
        bg: 'space',
        layers: [{ t: 'planet', biome: 'verdant', x: 26, y: 70, r: 14 }, { t: 'planet', biome: 'ocean', x: 76, y: 30, r: 6, spin: true }, { t: 'ship', id: 'scout', x: 40, y: 50, s: 3, fly: 'right' }],
        lines: ['슬라임들은 처음으로 자기 섬을 바깥에서 보았어요.', '그리고 그 너머로, 수많은 미지의 신호가 깜빡이고 있었죠.'],
      },
    ],
  },
  s6: {
    id: 's6',
    title: '제6장 — 이어진 세계',
    panels: [
      {
        bg: 'space',
        layers: [{ t: 'planet', biome: 'verdant', x: 20, y: 56, r: 10 }, { t: 'planet', biome: 'desert', x: 50, y: 34, r: 8 }, { t: 'planet', biome: 'ice', x: 80, y: 60, r: 9 }, { t: 'ship', id: 'freighter', x: 35, y: 46, s: 3, fly: 'right' }, { t: 'ship', id: 'freighter', x: 66, y: 48, s: 3, fly: 'left' }],
        lines: ['여러 행성이 항로로 이어졌어요.', '수송선이 오가며 이 세계의 광물과 저 세계의 열매를 나눴죠.'],
      },
      {
        bg: 'space',
        layers: [{ t: 'slime', id: 'cosmic', x: 40, y: 60, s: 4, bob: true }, { t: 'slime', id: 'aqua', x: 60, y: 62, s: 4, bob: true, flip: true }],
        lines: ['서로 다른 행성에서 자란 슬라임들이 만났어요.', '"반가워!" 문명은 이제 하나의 행성이 아니었어요.'],
      },
    ],
  },
  s7: {
    id: 's7',
    title: '제7장 — 별의 힘',
    panels: [
      {
        bg: 'space',
        layers: [{ t: 'glow', color: '#ffd56a', x: 50, y: 50, r: 30 }, { t: 'planet', biome: 'volcanic', x: 50, y: 50, r: 9 }],
        lines: ['슬라임들은 마침내 별의 힘을 다루게 되었어요.', '이제 남은 건— 은하 전체를 하나로 잇는 일.'],
      },
      {
        bg: 'space',
        layers: [{ t: 'slime', id: 'galaxy', x: 50, y: 60, s: 5, bob: true }],
        lines: ['한 방울의 이슬에서 시작된 이야기는', '어느새 은하의 전설이 되어 가고 있었어요.'],
      },
    ],
  },
  prestige: {
    id: 'prestige',
    title: '새로운 시작 — 별의 씨앗',
    panels: [
      {
        bg: 'space',
        layers: [{ t: 'glow', color: '#ffd56a', x: 50, y: 50, r: 22 }, { t: 'slime', id: 'golden', x: 50, y: 52, s: 4, bob: true }],
        lines: ['문명은 별빛이 되어 은하에 흩어졌어요.', '그 빛은 작은 씨앗이 되어, 새로운 섬으로 떨어졌죠.'],
      },
      {
        bg: 'dawn',
        layers: [{ t: 'slime', id: 'jelly', x: 50, y: 66, s: 5, bob: true }, { t: 'glow', color: '#ffd56a', x: 50, y: 40, r: 8 }],
        lines: ['젤리 슬라임이 다시 눈을 떴어요.', '어쩐지— 이 섬이 처음이 아닌 것 같은 기분이 들었답니다.'],
      },
    ],
  },
};

/** 문명 단계 → 컷신 */
export function stageStory(stage: number): string | null {
  const id = `s${stage}`;
  return STORIES[id] ? id : null;
}
