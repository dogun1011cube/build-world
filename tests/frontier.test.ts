import { describe, expect, it, beforeAll } from 'vitest';
import { GameCore } from '../src/core/game';
import { SaveManager } from '../src/core/save';
import { STAGES } from '../src/data/planets';
import { FRONTIER, THEMES, WARP } from '../src/data/frontier';
import type { GalaxyNode } from '../src/core/state';
import { counterMult } from '../src/core/managers/fleet';

beforeAll(() => {
  const store = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  };
});

/** 우주항과 연구를 갖춘 7단계 문명 */
function spaceCore(seed = 77, techs: string[] = []): GameCore {
  const st = GameCore.newState(seed);
  st.stage = 7;
  st.techs = ['rocketry', 'colonization', 'stationEngineering', 'planetaryDefense', 'warpTheory', 'stellarEngineering', 'fleetDoctrine', 'heavyHulls', 'warpGates', ...techs];
  const core = new GameCore(st);
  core.buildings.place('spaceport', 11, 13, { free: true, instant: true });
  for (const r of Object.keys(core.state.resources)) (core.state.resources as any)[r] = 1e6;
  core.recomputeModifiers();
  core.res.caps = () => new Proxy({}, { get: () => 1e9 }) as any;
  return core;
}

function openGalaxy(core: GameCore) {
  expect(core.warp.canStart()).toBeNull();
  expect(core.warp.start()).toBe(true);
  for (let i = 0; i < 2000 && core.state.warp.build; i++) core.step(1, true);
  expect(core.state.warp.galaxies.length).toBe(1);
}

describe('update 8: galaxy expansion', () => {
  it('warp gate opens a themed galaxy with its own gate, range and relic', () => {
    const core = spaceCore();
    expect(core.warp.count()).toBe(1);
    // 고향 은하에도 블랙홀·가스 거인이 생김
    expect(core.state.nodes.filter((n) => n.kind === 'gasgiant').length).toBe(2);
    expect(core.state.nodes.some((n) => n.kind === 'blackhole')).toBe(true);
    openGalaxy(core);
    const w = core.state.warp.galaxies[0];
    expect(w.theme).toBe('nebula');
    const nodes = core.galaxy.galaxyNodes(1);
    expect(nodes.length).toBeGreaterThan(20);
    const gate = nodes.find((n) => n.kind === 'gate')!;
    expect(gate.explored).toBe(true);
    expect(core.galaxy.ownedNodes(1)).toContain(gate);
    expect(nodes.filter((n) => n.treasure === 'relic').length).toBe(1);
    expect(core.warp.count()).toBe(2);
    // 범위는 은하마다 따로 — 게이트 범위(85%)와 고향 범위 사이에 있는 천체는 범위 밖
    const base = core.galaxy.baseRange();
    const mid: GalaxyNode = { ...nodes[1], id: 'test', x: Math.round(base * 0.93), y: 0, g: 1 };
    expect(core.galaxy.inRange(mid)).toBe(false);
    const near: GalaxyNode = { ...mid, x: Math.round(base * 0.5) };
    expect(core.galaxy.inRange(near)).toBe(true);
    // 다른 은하로 가는 원정은 게이트를 지나는 시간이 더해짐
    const homeTwin: GalaxyNode = { ...near, g: undefined };
    expect(core.exploration.duration(near, 'scout', 'explore') - core.exploration.duration(homeTwin, 'scout', 'explore')).toBeGreaterThan(WARP.hop * 0.5);
    // 테마 자원 보너스
    expect(core.warp.themeBonus(nodes[1].id, 'research')).toBe(0.5);
    expect(core.warp.themeBonus(nodes[1].id, 'alloy')).toBe(0);
    // 저장 후 불러와도 그대로
    const loaded = SaveManager.parse(SaveManager.serialize(core.state))!;
    expect(loaded.warp.galaxies.length).toBe(1);
    expect(loaded.nodes.filter((n) => n.g === 1).length).toBe(nodes.length);
  });

  it('stage 8 needs two galaxies and grants +20% to everything', () => {
    const core = spaceCore();
    const req = STAGES[7].requirements.find((r) => r.type === 'galaxies')!;
    expect(core.requirementStatus(req).done).toBe(false);
    openGalaxy(core);
    expect(core.requirementStatus(req).done).toBe(true);
    const before = core.mods.all;
    core.state.stage = 8;
    core.recomputeModifiers();
    expect(core.mods.all).toBeCloseTo(before + 0.2);
  });

  it('ship levels, modules, weapons and groups change fleet power', () => {
    const core = spaceCore();
    core.state.ships.push({ id: 900, type: 'warship', status: 'idle' }, { id: 901, type: 'destroyer', status: 'idle' }, { id: 902, type: 'freighter', status: 'idle' });
    const [ws, ds, fr] = core.state.ships.slice(-3);
    expect(core.fleet.power(ws)).toBeCloseTo(45); // 예전 공략력과 같음
    expect(core.fleet.power(fr)).toBe(0);
    expect(core.fleet.upgrade(ws.id)).toBe(true);
    expect(ws.lv).toBe(2);
    expect(core.fleet.power(ws)).toBeGreaterThan(45 * 1.2);
    expect(core.fleet.equip(ws.id, 'missile')).toBe(true);
    expect(core.fleet.stats(ws).weapon).toBe('missile');
    expect(core.fleet.equip(fr.id, 'laser')).toBe(false); // 수송선에는 무기 못 닮
    expect(core.fleet.equip(fr.id, 'engine')).toBe(true);
    // 상성
    expect(counterMult('missile', 'laser')).toBeGreaterThan(1);
    expect(counterMult('laser', 'missile')).toBeLessThan(1);
    expect(core.fleet.power(ws, 'laser')).toBeGreaterThan(core.fleet.power(ws, 'fighter'));
    // 떼면 재료 절반 돌려받음
    const alloy = core.res.get('alloy');
    expect(core.fleet.unequip(ws.id, 0)).toBe(true);
    expect(core.res.get('alloy')).toBeGreaterThan(alloy);
    // 편대
    core.fleet.setGroup(ds.id, 2);
    expect(core.cosmos.assaultFleet(2).map((s) => s.id)).toEqual([ds.id]);
    expect(core.cosmos.assaultFleet(0).length).toBeGreaterThanOrEqual(2);
    // 모듈 칸은 8단계에서 +1
    const slots = core.fleet.slots(ds);
    core.state.stage = 8;
    expect(core.fleet.slots(ds)).toBe(slots + 1);
  });

  it('pirate bases grow, strengthen raids and can be destroyed for loot', () => {
    const core = spaceCore();
    core.state.stage = 6;
    const base = core.frontier.spawnPirate(0)!;
    expect(base.kind).toBe('pirate');
    expect(core.galaxy.inRange(base) || core.galaxy.visible(base)).toBe(true);
    expect(core.frontier.raidMult()).toBeCloseTo(1 + FRONTIER.pirateRaid);
    const max1 = base.pirate!.max;
    base.pirate!.grow = 0.5;
    core.frontier.step(1, false);
    expect(base.pirate!.lv).toBe(2);
    expect(base.pirate!.max).toBeGreaterThan(max1);
    // 약한 함대로는 못 부숨
    core.state.ships.push({ id: 950, type: 'scout', status: 'idle' });
    const weak = core.frontier.resolvePirateAssault(base, [core.state.ships.at(-1)!])!;
    expect(weak.killed).toBe(false);
    // 강한 함대로 격파
    const fleet = Array.from({ length: 12 }, (_, i) => ({ id: 960 + i, type: 'cruiser' as const, status: 'idle' as const }));
    const alloy = core.res.get('alloy');
    const r = core.frontier.resolvePirateAssault(base, fleet)!;
    expect(r.killed).toBe(true);
    expect(base.kind).toBe('derelict');
    expect(base.pirate).toBeUndefined();
    expect(core.res.get('alloy')).toBeGreaterThan(alloy);
    expect(core.state.stats.pirateBases).toBe(1);
    expect(core.frontier.raidMult()).toBe(1);
  });

  it('alien civs claim territory, and settling there angers them', () => {
    const core = spaceCore();
    core.state.stage = 5;
    const civ = core.state.cosmos.civs[0];
    civ.met = true;
    core.frontier.claimStep();
    const claimed = core.frontier.claims(civ.id);
    expect(claimed.length).toBe(1);
    const rel = civ.rel;
    core.frontier.trespass(claimed[0], FRONTIER.claimPenalty);
    expect(civ.rel).toBe(rel + FRONTIER.claimPenalty);
    expect(claimed[0].claim).toBeUndefined();
    // 동맹은 영역을 풀어 줌
    core.frontier.claimStep();
    expect(core.frontier.claims(civ.id).length).toBe(1);
    civ.treaty = 2;
    core.frontier.claimStep();
    expect(core.frontier.claims(civ.id).length).toBe(0);
  });

  it('comets pass by and supernovas reshape the map', () => {
    const core = spaceCore();
    const comet = core.frontier.spawnComet()!;
    expect(comet.kind).toBe('comet');
    expect(core.galaxy.visible(comet)).toBe(true);
    core.state.time = comet.expires! + 1;
    core.frontier.step(0.2, true);
    expect(core.state.nodes.includes(comet)).toBe(false);
    const nova = core.frontier.nova()!;
    expect(nova.kind).toBe('supernova');
    expect(nova.treasure).not.toBeNull();
  });

  it('old saves migrate: bigger home, unknown ships and stray galaxies dropped', () => {
    const core = spaceCore();
    const raw = JSON.parse(SaveManager.serialize(core.state));
    const s = raw.state;
    s.planets[0].maxRadius = 9.2;
    delete s.warp;
    delete s.frontier;
    s.ships = [{ id: 1, type: 'scout', status: 'idle', lv: 99, mods: ['laser', 'nope'] }, { id: 2, type: 'ufo', status: 'idle' }];
    s.nodes.push({ id: 'stray', name: 'x', x: 10, y: 10, kind: 'planet', ring: 3, explored: false, size: 1, surveys: 0, natives: [], treasure: null, g: 3 });
    s.nodes.push({ id: 'pb1', name: 'y', x: 50, y: 50, kind: 'pirate', ring: 2, explored: true, size: 1, surveys: 0, natives: [], treasure: null });
    const st = SaveManager.validate(SaveManager.migrate(s, 7))!;
    expect(st.planets[0].maxRadius).toBe(STAGES[STAGES.length - 1].radius);
    expect(st.ships.map((x) => x.id)).toEqual([1]);
    expect(st.ships[0].lv).toBe(5);
    expect(st.ships[0].mods).toEqual(['laser']);
    expect(st.nodes.some((n) => n.id === 'stray')).toBe(false);
    expect(st.nodes.find((n) => n.id === 'pb1')!.kind).toBe('derelict');
    expect(st.warp.galaxies).toEqual([]);
    expect(st.frontier.pirateIn).toBe(-1);
    expect(Object.keys(THEMES).length).toBe(6);
  });
});
