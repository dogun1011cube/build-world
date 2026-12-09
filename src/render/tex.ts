import Phaser from 'phaser';
import type { PixelCanvas } from '../art/pixel';
import { drawTile, drawCliff, drawDeco, drawDeposit, drawOrnament, DECO_AX, DECO_AY, DECO_W, DECO_H } from '../art/terrain';
import { drawBuilding, drawScaffold, drawBlades, drawRocket, type BuildingMeta } from '../art/buildings';
import { drawSlime, SLIME_AX, SLIME_AY, SLIME_W, SLIME_H } from '../art/slimes';
import { drawSphere, drawHalo, drawShip, drawStation, drawMega, drawDot, drawShadow, drawTwinkle, drawAsteroids, drawNebula, drawAnomaly, drawDerelict, drawUnknown, drawStar, drawAlienWorld, drawBoss, drawPirateShip, drawBlackHole, drawGasGiant, drawSupernova, drawGate, drawPirateBase, drawComet } from '../art/space';
import { iconCanvas } from '../art/icons';
import type { BiomeId, DecoKind, TerrainKind, StationKind } from '../data/planets';
import type { BuildingId, ShipId } from '../data/buildings';
import type { SlimeId } from '../data/slimes';
import type { MegaId } from '../data/research';

/** 절차 생성 텍스처를 필요할 때 만들어 Phaser 텍스처 매니저에 등록 */
let mgr: Phaser.Textures.TextureManager;

export function initTex(game: Phaser.Game) {
  mgr = game.textures;
}

function ensure(key: string, gen: () => PixelCanvas | HTMLCanvasElement | null): string | null {
  if (mgr.exists(key)) return key;
  const c = gen();
  if (!c) return null;
  const canvas = c instanceof HTMLCanvasElement ? c : c.toCanvas(1);
  mgr.addCanvas(key, canvas);
  return key;
}

function must(key: string, gen: () => PixelCanvas | HTMLCanvasElement): string {
  return ensure(key, gen)!;
}

export interface Sprite {
  key: string;
  glow: string | null;
  ox: number;
  oy: number;
}

export const WATER_FRAMES = 4;

export function texTile(kind: TerrainKind, variant: number, frame = 0): Sprite {
  const k = `tile:${kind}:${variant}:${frame}`;
  let glowKey: string | null = null;
  if (!mgr.exists(k)) {
    const r = drawTile(kind, variant, frame);
    mgr.addCanvas(k, r.pc.toCanvas(1));
    if (r.glow) {
      mgr.addCanvas(k + ':g', r.glow.toCanvas(1));
    }
  }
  if (mgr.exists(k + ':g')) glowKey = k + ':g';
  return { key: k, glow: glowKey, ox: 0, oy: 0 };
}

export function texCliff(biome: BiomeId, face: 'L' | 'R', depth: number, variant: number, top: TerrainKind): string {
  return must(`cliff:${biome}:${face}:${depth}:${variant}:${top}`, () => drawCliff(biome, face, depth, variant, top));
}

export function texDeco(kind: DecoKind, variant: number): Sprite {
  const k = `deco:${kind}:${variant}`;
  if (!mgr.exists(k)) {
    const r = drawDeco(kind, variant);
    mgr.addCanvas(k, r.pc.toCanvas(1));
    if (r.glow) mgr.addCanvas(k + ':g', r.glow.toCanvas(1));
  }
  return { key: k, glow: mgr.exists(k + ':g') ? k + ':g' : null, ox: DECO_AX / DECO_W, oy: DECO_AY / DECO_H };
}

export function texOrnament(id: string): Sprite {
  const k = `orn:${id}`;
  if (!mgr.exists(k)) {
    const r = drawOrnament(id);
    mgr.addCanvas(k, r.pc.toCanvas(1));
    if (r.glow) mgr.addCanvas(k + ':g', r.glow.toCanvas(1));
  }
  return { key: k, glow: mgr.exists(k + ':g') ? k + ':g' : null, ox: DECO_AX / DECO_W, oy: DECO_AY / DECO_H };
}

export function texDeposit(kind: 'ore' | 'crystal' | 'vent', variant: number): Sprite {
  const k = `dep:${kind}:${variant}`;
  if (!mgr.exists(k)) {
    const r = drawDeposit(kind, variant);
    mgr.addCanvas(k, r.pc.toCanvas(1));
    mgr.addCanvas(k + ':g', r.glow.toCanvas(1));
  }
  return { key: k, glow: k + ':g', ox: DECO_AX / DECO_W, oy: DECO_AY / DECO_H };
}

export interface BuildingSprite extends Sprite {
  meta: BuildingMeta;
  w: number;
  h: number;
  ax: number;
  ay: number;
}

const bMeta = new Map<string, BuildingSprite>();

export function texBuilding(type: BuildingId, tier: number): BuildingSprite {
  const k = `b:${type}:${tier}`;
  let s = bMeta.get(k);
  if (s) return s;
  const art = drawBuilding(type, tier);
  if (!mgr.exists(k)) mgr.addCanvas(k, art.pc.toCanvas(1));
  if (!mgr.exists(k + ':g')) mgr.addCanvas(k + ':g', art.glow.toCanvas(1));
  s = { key: k, glow: k + ':g', ox: art.ax / art.pc.w, oy: art.ay / art.pc.h, meta: art.meta, w: art.pc.w, h: art.pc.h, ax: art.ax, ay: art.ay };
  bMeta.set(k, s);
  return s;
}

export function texScaffold(size: number): Sprite {
  const k = `scaffold:${size}`;
  const art = drawScaffold(size);
  if (!mgr.exists(k)) mgr.addCanvas(k, art.pc.toCanvas(1));
  return { key: k, glow: null, ox: art.ax / art.pc.w, oy: art.ay / art.pc.h };
}

export function texBlades(frame: number): string {
  return must(`blades:${frame}`, () => drawBlades(frame));
}

export function texRocket(): string {
  return must('rocket', () => drawRocket());
}

export function texSlime(species: SlimeId, evo: number, frame: number): Sprite {
  const k = must(`slime:${species}:${evo}:${frame}`, () => drawSlime(species, evo, frame));
  return { key: k, glow: null, ox: SLIME_AX / SLIME_W, oy: SLIME_AY / SLIME_H };
}

export function texSphere(biome: BiomeId, r: number, seed: number, ring = false): string {
  return must(`sphere:${biome}:${r}:${seed}:${ring ? 1 : 0}`, () => drawSphere(biome, r, seed, { ring }));
}

export function texHalo(r: number, color: string, strength = 1): string {
  return must(`halo:${r}:${color}:${strength}`, () => drawHalo(r, color, strength));
}

export function texShip(type: ShipId): string {
  return must(`ship:${type}`, () => drawShip(type));
}

export function texStation(kind: StationKind): string {
  return must(`station:${kind}`, () => drawStation(kind));
}

export function texMega(id: MegaId, progress: number): string {
  const q = progress >= 1 ? 1 : Math.max(0.1, Math.floor(progress * 10) / 10);
  return must(`mega:${id}:${q}`, () => drawMega(id, q));
}

export function texDot(color: string, size: number, soft = false): string {
  return must(`dot:${color}:${size}:${soft ? 1 : 0}`, () => drawDot(color, size, soft));
}

export function texShadow(rx: number, ry: number): string {
  return must(`shadow:${rx}:${ry}`, () => drawShadow(rx, ry));
}

export function texTwinkle(color: string, big: boolean): string {
  return must(`twinkle:${color}:${big ? 1 : 0}`, () => drawTwinkle(color, big));
}

export function texAsteroids(seed: number): string {
  return must(`asteroids:${seed % 4}`, () => drawAsteroids(seed % 4));
}

export function texNebula(seed: number, hue: string, size = 56): string {
  return must(`nebula:${seed % 5}:${hue}:${size}`, () => drawNebula(seed % 5, hue, size));
}

export function texAnomaly(frame: number): string {
  return must(`anomaly:${frame}`, () => drawAnomaly(frame));
}

export function texAlien(biome: BiomeId, color: string, seed: number): string {
  return must(`alien:${biome}:${seed}`, () => drawAlienWorld(biome, color, seed));
}

export function texBoss(id: string, dead: boolean, frame = 0): string {
  return must(`boss:${id}:${dead ? 1 : 0}:${frame}`, () => drawBoss(id, dead, frame));
}

export function texPirate(): string {
  return must('pirate', () => drawPirateShip());
}

export function texBlackHole(frame: number): string {
  return must(`blackhole:${frame}`, () => drawBlackHole(frame));
}

export function texGasGiant(seed: number, hue: string): string {
  return must(`gasgiant:${seed % 3}:${hue}`, () => drawGasGiant(seed % 3, hue));
}

export function texSupernova(seed: number): string {
  return must(`supernova:${seed % 3}`, () => drawSupernova(seed % 3));
}

export function texGate(color: string): string {
  return must(`gate:${color}`, () => drawGate(color));
}

export function texPirateBase(lv: number): string {
  return must(`pbase:${lv}`, () => drawPirateBase(lv));
}

export function texComet(): string {
  return must('comet', () => drawComet());
}

export function texDerelict(): string {
  return must('derelict', () => drawDerelict());
}

export function texUnknown(): string {
  return must('unknown', () => drawUnknown());
}

export function texStar(r: number, color: string): string {
  return must(`star:${r}:${color}`, () => drawStar(r, color));
}

export function texIcon(name: string): string {
  return must(`icon:${name}`, () => iconCanvas(name));
}

export function texCanvas(key: string, gen: () => HTMLCanvasElement): string {
  return must(key, gen);
}

export function removeTex(key: string) {
  if (mgr.exists(key)) mgr.remove(key);
}
