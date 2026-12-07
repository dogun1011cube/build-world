import type { ResourceId } from '../data/resources';
import type { BuildingId, ShipId } from '../data/buildings';
import type { SlimeId } from '../data/slimes';
import type { BiomeId, NodeKind, SpecId, StationKind } from '../data/planets';
import type { MegaId } from '../data/research';

export const SAVE_VERSION = 1;

export interface BuildingInst {
  id: number;
  type: BuildingId;
  x: number;
  y: number;
  level: number;
  /** 건설 진행도 0~1 */
  progress: number;
  slimes: number[];
}

export interface PlanetState {
  id: string;
  nodeId: string;
  name: string;
  biome: BiomeId;
  seed: number;
  /** 현재 섬 반경 */
  radius: number;
  /** 최대 반경 (테라포밍 한계) */
  maxRadius: number;
  buildings: BuildingInst[];
  /** 장식물(나무 등)이 제거된 타일 인덱스 */
  cleared: number[];
  spec: SpecId | null;
  founded: number;
  /** 테라포밍 횟수 (식민지) */
  terraform: number;
}

export interface SlimeInst {
  id: number;
  species: SlimeId;
  name: string;
  level: number;
  xp: number;
  evo: 0 | 1 | 2;
  planet: string;
  building: number | null;
  born: number;
}

export interface GalaxyNode {
  id: string;
  name: string;
  x: number;
  y: number;
  kind: NodeKind;
  biome?: BiomeId;
  ring: number;
  explored: boolean;
  /** 행성 크기 1~3 */
  size: number;
  planetId?: string;
  station?: StationKind;
  surveys: number;
  natives: SlimeId[];
  /** 아직 남은 특별 보상 */
  treasure: 'artifact' | 'blueprint' | 'slime' | null;
}

export interface Ship {
  id: number;
  type: ShipId;
  /** 'idle' | 'expedition' | 'route' */
  status: 'idle' | 'expedition' | 'route';
}

export interface Expedition {
  id: number;
  ship: number;
  node: string;
  from: string;
  start: number;
  duration: number;
  kind: 'explore' | 'survey' | 'colonize';
  /** 개척선에 탑승한 슬라임 */
  slimes?: number[];
}

export interface Route {
  id: string;
  a: string;
  b: string;
  ship: number;
}

export interface MegaState {
  id: MegaId;
  progress: number;
  done: boolean;
}

export interface Settings {
  sfx: number;
  music: number;
  particles: 'high' | 'low';
  floaters: boolean;
  reduceMotion: boolean;
  autosave: boolean;
}

export interface WildSlime {
  species: SlimeId;
  x: number;
  y: number;
  expires: number;
  planet: string;
}

export interface GameState {
  version: number;
  seed: number;
  created: number;
  lastSaved: number;
  /** 누적 게임 시간 (초) */
  time: number;
  resources: Record<ResourceId, number>;
  stage: number;
  techs: string[];
  blueprints: BuildingId[];
  artifacts: string[];
  planets: PlanetState[];
  activePlanet: string;
  slimes: SlimeInst[];
  nextId: number;
  discovered: SlimeId[];
  nodes: GalaxyNode[];
  ships: Ship[];
  expeditions: Expedition[];
  routes: Route[];
  megas: MegaState[];
  achievements: string[];
  stats: Record<string, number>;
  wildNext: number;
  wild: WildSlime | null;
  settings: Settings;
  seenHints: string[];
  /** 지금까지 쌓은 문명 진화 기록 */
  history: { t: number; text: string }[];
}

export function defaultSettings(): Settings {
  return { sfx: 0.6, music: 0.35, particles: 'high', floaters: true, reduceMotion: false, autosave: true };
}

export function emptyResources(): Record<ResourceId, number> {
  return { minerals: 0, energy: 0, bio: 0, gel: 0, research: 0, alloy: 0, crystal: 0, circuits: 0, exotic: 0 };
}
