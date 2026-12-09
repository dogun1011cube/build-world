import { describe, expect, it, beforeAll } from 'vitest';
import { GameCore } from '../src/core/game';
import { SaveManager } from '../src/core/save';
import { BUILDINGS, type BuildingId } from '../src/data/buildings';
import { TECHS } from '../src/data/research';
import { GRID } from '../src/core/managers/planet';
import { STAGES } from '../src/data/planets';
import { maxAssignment } from '../src/core/assign';
import { facilityRows } from '../src/ui/facilities';
import { DAY_LEN, NIGHT_START, MASTERY } from '../src/data/life';
import { dayKey, weekKey } from '../src/core/managers/missions';
import { MARKET_FEE } from '../src/core/managers/market';
import { OnlineManager, friendCode, normalizeCode, cleanName, todayKey } from '../src/core/managers/online';

beforeAll(() => {
  const store = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  };
  (globalThis as any).performance ??= { now: () => Date.now() };
});

/** 진화 요건을 강제로 채움 (테스트용) */
function vi_force(core: GameCore) {
  core.stageRequirements = () => [];
}

function findSpot(core: GameCore, type: BuildingId): { x: number; y: number } | null {
  const p = core.planets.active;
  const def = BUILDINGS[type];
  let best: { x: number; y: number; v: number } | null = null;
  for (let y = 0; y < GRID; y++) {
    for (let x = 0; x < GRID; x++) {
      if (core.buildings.canPlace(def, p, x, y)) continue;
      const v = core.buildings.adjacency(p, def, x, y).total - Math.hypot(x - 11, y - 11) * 0.01;
      if (!best || v > best.v) best = { x, y, v };
    }
  }
  return best;
}

/** 단순한 탐욕 봇 — 핵심 루프가 끝까지 진행 가능한지 검증 */
function botTick(core: GameCore) {
  const st = core.state;
  const p = core.planets.active;
  // 진화
  if (core.canAdvance()) core.advanceStage();
  // 연구
  for (const t of TECHS) if (core.research.status(t) === 'available' && core.res.canAfford(t.cost)) core.research.research(t.id);
  // 야생 슬라임
  if (st.wild) core.slimes.befriendWild();
  // 부화
  if (core.buildings.hasFeature('nursery', p) && core.slimes.hasRoom(p) && core.res.canAfford(core.slimes.hatchCost(p))) core.slimes.hatch(p);
  // 배치
  core.slimes.autoAssign(p);
  for (const s of core.slimes.on(p)) if (s.building == null) {
    const b = p.buildings.find((b) => b.progress >= 1 && b.slimes.length < core.buildings.slots(b));
    if (b) core.slimes.assign(s.id, b.id);
  }
  // 건설 우선순위
  const wants: BuildingId[] = [];
  const cnt = (id: BuildingId) => p.buildings.filter((b) => b.type === id).length;
  if (!core.slimes.hasRoom(p)) wants.push(st.stage >= 4 && core.mods.buildings.has('biodome') ? 'biodome' : st.stage >= 3 ? 'condo' : 'nest');
  const { prod, cons } = core.res.theoreticalRates();
  const energyShort = core.res.satisfaction.energy < 1 || prod.energy < cons.energy * 1.2 + 0.3;
  if (energyShort) {
    const opts: BuildingId[] = ['fusionReactor', 'geothermal', 'windTurbine'];
    const pick = opts.find((o) => !core.buildings.lockReason(BUILDINGS[o], p));
    if (pick) wants.push(pick);
  }
  const caps: Partial<Record<BuildingId, number>> = { forager: 4, miningPit: 6, researchHut: 6, greenhouse: 4, storehouse: 4, warehouse: 6, factory: 6, miningFacility: 4, researchComplex: 6, circuitFab: 5, refinery: 4, transitHub: 3, quantumLab: 6, exoticCollector: 4, nest: 4, condo: 6 };
  const order: BuildingId[] = ['nursery', 'spaceport', 'tradeTerminal', 'arcology', 'observatory', 'commsArray', 'orbitalElevator', 'researchHut', 'researchComplex', 'quantumLab', 'factory', 'circuitFab', 'refinery', 'miningFacility', 'miningPit', 'greenhouse', 'forager', 'storehouse', 'warehouse', 'transitHub', 'exoticCollector'];
  wants.push(...order.filter((o) => cnt(o) < (caps[o] ?? 99)));
  for (const w of wants) {
    const def = BUILDINGS[w];
    if (core.buildings.lockReason(def, p)) continue;
    const cost = core.buildings.cost(def, p);
    if (core.res.exceedsCap(cost)) {
      const store = st.stage >= 3 ? 'warehouse' : 'storehouse';
      const sc = core.buildings.cost(BUILDINGS[store], p);
      if (!core.buildings.lockReason(BUILDINGS[store], p) && core.res.canAfford(sc)) {
        const spot = findSpot(core, store);
        if (spot) core.buildings.place(store, spot.x, spot.y);
      }
      continue;
    }
    if (!core.res.canAfford(cost)) {
      if (w === wants[0] && (energyShort || w === 'spaceport' || w === 'nursery')) break; // 우선순위 건물을 위해 저축
      continue;
    }
    const spot = findSpot(core, w);
    if (spot) core.buildings.place(w, spot.x, spot.y);
    break;
  }
  // 식민지에도 기본 건설
  for (const cp of st.planets.slice(1)) {
    const needs: BuildingId[] = ['tradeTerminal', 'windTurbine', 'miningPit', 'researchHut', 'nest', 'greenhouse', 'factory'];
    for (const w of needs) {
      const def = BUILDINGS[w];
      if (core.buildings.lockReason(def, cp)) continue;
      if (cp.buildings.filter((b) => b.type === w).length >= (w === 'tradeTerminal' ? 1 : 3)) continue;
      const cost = core.buildings.cost(def, cp);
      if (!core.res.canAfford(cost)) continue;
      const prev = st.activePlanet;
      st.activePlanet = cp.id;
      const spot = findSpot(core, w);
      if (spot) core.buildings.place(w, spot.x, spot.y);
      st.activePlanet = prev;
      break;
    }
  }
  // 항로·정거장·특화·거대구조물
  if (core.mods.features.has('routes')) {
    const owned = st.nodes.filter((n) => n.planetId || n.station);
    for (const a of owned) for (const b of owned) if (a.id < b.id && !core.galaxy.canRoute(a.id, b.id)) core.galaxy.addRoute(a.id, b.id);
  }
  if (core.mods.features.has('stations') && core.galaxy.stationCount() < 3) {
    for (const n of st.nodes) {
      for (const k of ['mining', 'research', 'relay'] as const) if (!core.galaxy.canBuildStation(n, k) && core.res.canAfford({ alloy: 2000, circuits: 300, crystal: 150 })) core.galaxy.buildStation(n.id, k);
    }
  }
  if (core.mods.features.has('megastructures')) for (const m of ['dysonRing', 'orbitalMegacity', 'stellarGate', 'nexusCore'] as const) if (!core.galaxy.canStartMega(m)) core.galaxy.startMega(m);
  // 워프 게이트 — 새 은하
  if (st.warp.galaxies.length < 2 && !core.warp.canStart() && core.res.canAfford(core.warp.nextCost())) core.warp.start();
  // 업그레이드 (여유 있을 때)
  for (const b of p.buildings) {
    const def = BUILDINGS[b.type];
    if (b.level < def.maxLevel && def.produces && core.res.canAfford(core.buildings.upgradeCost(b))) {
      const c = core.buildings.upgradeCost(b);
      if (Object.entries(c).every(([k, v]) => core.res.get(k as any) > (v as number) * 2)) core.buildings.upgrade(b.id);
    }
  }
  // 우주
  if (core.buildings.hasFeature('spaceport')) {
    const spb = core.buildings.hasFeature('spaceport')!;
    if (st.ships.length >= core.exploration.hangarCap() - 1 && core.res.canAfford(core.buildings.upgradeCost(spb))) core.buildings.upgrade(spb.id);
    if (st.ships.filter((s) => s.type === 'scout').length < 2) core.exploration.buildShip('scout');
    if (core.mods.ships.has('colony') && !st.ships.some((s) => s.type === 'colony') && st.planets.length < (st.stage >= 7 ? 7 : 5)) core.exploration.buildShip('colony');
    // 개척선 자리는 남겨 둠
    if (core.mods.ships.has('freighter') && core.exploration.idleShips('freighter').length < 1 && st.ships.length < core.exploration.hangarCap() - 1) core.exploration.buildShip('freighter');
    for (const n of st.nodes) {
      if (n.kind === 'home') continue;
      if (!n.explored && !core.exploration.canLaunch(n, 'explore')) core.exploration.launch(n.id, 'explore');
      if (n.explored && n.kind === 'planet' && !n.planetId && !core.exploration.canLaunch(n, 'colonize')) core.exploration.launch(n.id, 'colonize');
    }
  }
}

describe('core', () => {
  it('starts with one jelly slime and a home planet', () => {
    const core = new GameCore(GameCore.newState(42));
    expect(core.state.slimes.length).toBe(1);
    expect(core.state.planets[0].biome).toBe('verdant');
    expect(core.state.nodes.length).toBeGreaterThan(30);
    expect(core.planets.landCount(core.planets.home())).toBeGreaterThan(40);
  });

  it('builds, produces, and saves/loads', () => {
    const core = new GameCore(GameCore.newState(7));
    const spot = findSpot(core, 'forager')!;
    const b = core.buildings.place('forager', spot.x, spot.y);
    expect(b).not.toBeNull();
    for (let i = 0; i < 50; i++) core.step(0.2);
    expect(b!.progress).toBe(1);
    const bio0 = core.res.get('bio');
    for (let i = 0; i < 100; i++) core.step(0.2);
    expect(core.res.get('bio')).toBeGreaterThan(bio0);
    core.save();
    const loaded = SaveManager.load()!;
    expect(loaded).not.toBeNull();
    expect(loaded.planets[0].buildings.length).toBe(1);
    const core2 = new GameCore(loaded);
    expect(core2.state.slimes.length).toBe(1);
  });

  it('hungarian assignment finds the best total', () => {
    // 탐욕(0→열0)이면 3+1=4, 최적은 2+4=6
    expect(maxAssignment([[3, 2], [4, 1]]).join()).toBe('1,0');
    // 무작위 행렬을 완전 탐색과 비교
    for (let t = 0; t < 30; t++) {
      const n = 1 + (t % 4), m = n + (t % 3);
      const v = Array.from({ length: n }, () => Array.from({ length: m }, () => Math.round(Math.random() * 20 - 5)));
      const pick = maxAssignment(v);
      expect(new Set(pick).size).toBe(n);
      const got = pick.reduce((a, j, i) => a + v[i][j], 0);
      let best = -Infinity;
      const rec = (i: number, used: Set<number>, sum: number) => {
        if (i === n) return void (best = Math.max(best, sum));
        for (let j = 0; j < m; j++) if (!used.has(j)) { used.add(j); rec(i + 1, used, sum + v[i][j]); used.delete(j); }
      };
      rec(0, new Set(), 0);
      expect(got).toBe(best);
    }
  });

  it('optimal slime placement puts slimes where they help most', () => {
    const core = new GameCore(GameCore.newState(11));
    const p = core.planets.active;
    for (const type of ['forager', 'miningPit', 'miningPit'] as BuildingId[]) {
      const spot = findSpot(core, type)!;
      core.buildings.place(type, spot.x, spot.y, { free: true, instant: true });
    }
    core.slimes.create('mineral', p, { level: 3 });
    core.slimes.create('botanical', p, { level: 3 });
    for (let i = 0; i < 5; i++) core.step(0.2);
    const r = core.slimes.optimize(p);
    expect(r.after).toBeGreaterThan(r.before);
    const typeOf = (sp: string) => { const s = core.state.slimes.find((x) => x.species === sp)!; return p.buildings.find((b) => b.id === s.building)?.type; };
    // 1순위: 빈자리를 모두 채움 — 슬라임 3마리, 자리 3개(+본부 등)면 전원 근무
    const free = () => p.buildings.filter((b) => b.progress >= 1).reduce((a, b) => a + core.buildings.slots(b) - b.slimes.length, 0);
    expect(core.state.slimes.every((s) => s.building != null)).toBe(true);
    // 2순위: 성향이 맞는 곳으로 — 광물 슬라임은 채굴장
    expect(typeOf('mineral')).toBe('miningPit');
    // 다시 돌리면 더 바꿀 것이 없음
    expect(core.slimes.optimize(p).changed).toBe(0);
    for (const b of p.buildings) expect(b.slimes.length).toBeLessThanOrEqual(core.buildings.slots(b));
    // 슬라임이 자리보다 많으면 자리를 모두 채우고, 남는 건 쉬게 둠
    for (let i = 0; i < 6; i++) core.slimes.create('jelly', p, { level: 1 });
    core.slimes.optimize(p);
    expect(free()).toBe(0);
    expect(typeOf('mineral')).toBe('miningPit');
  });

  it('optimal placement fills slots even when no trait matches', () => {
    const core = new GameCore(GameCore.newState(12));
    const p = core.planets.active;
    for (const type of ['miningPit', 'miningPit'] as BuildingId[]) {
      const spot = findSpot(core, type)!;
      core.buildings.place(type, spot.x, spot.y, { free: true, instant: true });
    }
    core.slimes.create('botanical', p, { level: 2 });
    for (let i = 0; i < 5; i++) core.step(0.2);
    core.slimes.optimize(p);
    // 성향이 맞지 않아도 빼지 않고 배치
    expect(core.state.slimes.every((s) => s.building != null)).toBe(true);
  });

  it('facility overview reports what each building is doing', () => {
    const core = new GameCore(GameCore.newState(5));
    const p = core.planets.active;
    core.state.stage = 3;
    const ids: Record<string, number> = {};
    for (const type of ['miningPit', 'factory', 'storehouse'] as BuildingId[]) {
      const spot = findSpot(core, type)!;
      ids[type] = core.buildings.place(type, spot.x, spot.y, { free: true, instant: true })!.id;
    }
    const spot = findSpot(core, 'forager')!;
    const building = core.buildings.place('forager', spot.x, spot.y, { free: true })!;
    core.state.resources.energy = 0; // 에너지 생산이 없으니 공장은 재료 부족
    core.step(0.2);
    const rows = facilityRows(core, [p]);
    const st = (id: number) => rows.find((r) => r.b.id === id)!;
    expect(st(ids.miningPit).status).toBe('run');
    expect(st(ids.miningPit).out.minerals).toBeGreaterThan(0);
    expect(st(ids.factory).status).toBe('short');
    expect(st(ids.factory).short).toContain('energy');
    expect(st(ids.storehouse).status).toBe('func');
    expect(st(building.id).status).toBe('build');
    // 광물이 가득 차면 채굴장은 '저장 가득'
    core.state.resources.minerals = core.res.cap('minerals');
    expect(facilityRows(core, [p]).find((r) => r.b.id === ids.miningPit)!.status).toBe('full');
  });

  it('day and night cycle changes production', () => {
    const core = new GameCore(GameCore.newState(11));
    const p = core.planets.active;
    core.life.setWeather(p, 'clear', 9999);
    core.state.time = DAY_LEN * 0.3;
    expect(core.life.isNight()).toBe(false);
    const dayBio = core.res.localMult(p, 'bio');
    const dayRes = core.res.localMult(p, 'research');
    core.state.time = DAY_LEN * (NIGHT_START + 0.1);
    expect(core.life.isNight()).toBe(true);
    expect(core.life.darkness()).toBe(1);
    expect(core.res.localMult(p, 'research')).toBeGreaterThan(dayRes);
    expect(core.res.localMult(p, 'bio')).toBeLessThan(dayBio);
  });

  it('weather affects resources and changes over time', () => {
    const core = new GameCore(GameCore.newState(12));
    const p = core.planets.active;
    core.state.time = DAY_LEN * 0.3;
    core.life.setWeather(p, 'clear', 5);
    const bio = core.res.localMult(p, 'bio');
    core.life.setWeather(p, 'rain', 5);
    expect(core.res.localMult(p, 'bio')).toBeCloseTo(bio * 1.25 / 1, 1);
    // 시간이 지나면 다른 날씨로 바뀜 (밤 전용 날씨는 낮에 오지 않음)
    const seen = new Set<string>();
    for (let i = 0; i < 3000; i++) {
      core.step(1, true);
      seen.add(core.life.weather(p).id);
      if (!core.life.isNight()) expect(['aurora', 'meteor']).not.toContain(core.life.weather(p).id);
    }
    expect(seen.size).toBeGreaterThan(2);
  });

  it('slimes get traits, mood and mastery that affect work', () => {
    const core = new GameCore(GameCore.newState(13));
    const s = core.state.slimes[0];
    expect(s.trait).toBeTruthy();
    expect(s.mood).toBeGreaterThan(0);
    const p = core.planets.active;
    s.trait = 'diligent';
    s.mood = 90;
    const happy = core.life.workMult(s, 'mining', p);
    s.mood = 10;
    const tired = core.life.workMult(s, 'mining', p);
    expect(happy).toBeGreaterThan(tired);
    s.mood = 60;
    const base = core.life.workMult(s, 'mining', p);
    s.jobs.mining = MASTERY[3].secs + 1;
    expect(core.life.mastery(s, 'mining')).toBe(3);
    expect(core.life.workMult(s, 'mining', p)).toBeCloseTo(base * (1 + MASTERY[3].bonus), 5);
    // 일하면 지치지만 바닥(40) 아래로는 떨어지지 않음, 쉬면 회복
    const spot = findSpot(core, 'forager')!;
    const b = core.buildings.place('forager', spot.x, spot.y)!;
    b.progress = 1;
    core.life.setWeather(p, 'clear', 99999);
    core.slimes.assign(s.id, b.id);
    s.mood = 70;
    for (let i = 0; i < 6000; i++) core.step(1, true);
    expect(s.mood).toBeGreaterThanOrEqual(40);
    expect(s.mood).toBeLessThan(70);
    expect(s.jobs.gather ?? 0).toBeGreaterThan(5000);
    core.slimes.assign(s.id, null);
    for (let i = 0; i < 1000; i++) core.step(1, true);
    expect(s.mood).toBeGreaterThan(80);
    // 간식
    s.mood = 30;
    core.state.resources.bio = 100;
    expect(core.life.snack(s.id)).toBe(true);
    expect(s.mood).toBeGreaterThanOrEqual(55);
    expect(core.state.stats.snacks).toBe(1);
  });

  it('old saves without the new fields still load', () => {
    const core = new GameCore(GameCore.newState(14));
    const raw = JSON.parse(SaveManager.serialize(core.state));
    raw.v = 1;
    delete raw.state.weather;
    delete raw.state.missions;
    delete raw.state.pendingEvents;
    for (const s of raw.state.slimes) {
      delete s.trait;
      delete s.mood;
      delete s.jobs;
    }
    const st = SaveManager.parse(JSON.stringify(raw))!;
    expect(st).not.toBeNull();
    expect(st.slimes[0].trait).toBeTruthy();
    expect(st.slimes[0].mood).toBe(70);
    expect(st.slimes[0].jobs).toEqual({});
    expect(st.pendingEvents).toEqual([]);
    expect(st.missions.daily).toEqual([]);
    const c2 = new GameCore(st);
    c2.step(1);
    expect(c2.state.missions.daily.length).toBe(3);
  });

  it('daily and weekly missions track progress and pay out', () => {
    const core = new GameCore(GameCore.newState(15));
    const d = new Date(2026, 11, 8, 10);
    core.missions.refresh(d);
    expect(core.state.missions.day).toBe(dayKey(d));
    expect(core.state.missions.week).toBe(weekKey(d));
    expect(weekKey(new Date(2026, 11, 13))).toBe(weekKey(d));
    expect(weekKey(new Date(2026, 11, 14))).not.toBe(weekKey(d));
    const m = core.state.missions.daily[0];
    const def = core.missions.def(m)!;
    expect(core.missions.done(m)).toBe(false);
    core.state.stats[def.stat] = (core.state.stats[def.stat] ?? 0) + m.need;
    expect(core.missions.done(m)).toBe(true);
    expect(core.missions.claimable()).toBeGreaterThanOrEqual(1);
    const gel = core.res.get('gel');
    expect(core.missions.claim(false, 0)).not.toBeNull();
    expect(core.res.get('gel')).toBeGreaterThan(gel);
    expect(core.missions.claim(false, 0)).toBeNull();
    // 같은 날 다시 refresh해도 미션은 그대로
    expect(core.missions.refresh(new Date(2026, 11, 8, 23))).toBe(false);
    expect(core.missions.refresh(new Date(2026, 11, 9, 1))).toBe(true);
  });

  it('expedition events offer choices with outcomes', () => {
    const core = new GameCore(GameCore.newState(16));
    core.state.pendingEvents.push({ id: core.nextId(), event: 'signal', node: core.state.nodes[1].id, ring: 1 });
    const pe = core.state.pendingEvents[0];
    const r = core.life.resolveEvent(pe.id, 1)!;
    expect(r).not.toBeNull();
    expect(r.gains.research).toBe(120);
    expect(core.state.pendingEvents.length).toBe(0);
    // 비용이 모자라면 사건이 그대로 남음
    core.state.pendingEvents.push({ id: core.nextId(), event: 'merchant', node: core.state.nodes[1].id, ring: 2 });
    core.state.resources.minerals = 0;
    expect(core.life.resolveEvent(core.state.pendingEvents[0].id, 0)).toBeNull();
    expect(core.state.pendingEvents.length).toBe(1);
    core.state.resources.minerals = 1000;
    const r2 = core.life.resolveEvent(core.state.pendingEvents[0].id, 0)!;
    expect(r2.gains.crystal).toBe(60);
    expect(core.res.get('minerals')).toBe(400);
  });

  it('meteor fragments can be collected', () => {
    const core = new GameCore(GameCore.newState(17));
    const p = core.planets.active;
    core.state.time = DAY_LEN * (NIGHT_START + 0.05);
    core.life.setWeather(p, 'meteor', 200);
    for (let i = 0; i < 300 && !core.life.fragments.length; i++) core.step(0.2);
    expect(core.life.fragments.length).toBeGreaterThan(0);
    const f = core.life.fragments[0];
    const got = core.life.collect(f.id);
    expect(got).not.toBeNull();
    expect(core.state.stats.fragments).toBe(1);
  });

  it('market trades with fees, storage caps and price impact', () => {
    const core = new GameCore(GameCore.newState(21));
    const st = core.state;
    st.resources.minerals = 500;
    // 1단계에서는 닫혀 있음
    expect(core.market.trade('minerals', 'bio', 100)).toBeNull();
    st.stage = 2;
    st.resources.bio = 0;
    const q = core.market.quote('minerals', 'bio', 100);
    expect(q.amount).toBe(100);
    expect(q.got).toBe(Math.floor(100 * (1 - MARKET_FEE)));
    const r = core.market.trade('minerals', 'bio', 100)!;
    expect(r).not.toBeNull();
    expect(st.resources.minerals).toBe(400);
    expect(st.resources.bio).toBe(r.got);
    expect(st.stats.trades).toBe(1);
    // 판 자원은 값이 떨어지고 산 자원은 오름
    expect(st.market.mult.minerals).toBeLessThan(1);
    expect(st.market.mult.bio).toBeGreaterThan(1);
    // 받을 곳이 가득 차면 그만큼만 교환
    st.resources.bio = core.res.cap('bio') - 5;
    const capped = core.market.quote('minerals', 'bio', 400);
    expect(capped.capped).toBe(true);
    expect(capped.got).toBeLessThanOrEqual(5);
    // 시세는 시간이 지나며 움직이되 범위를 벗어나지 않음
    for (let i = 0; i < 40; i++) {
      st.time = st.market.next;
      core.market.step(true);
    }
    expect(st.market.hist.minerals.length).toBeGreaterThan(10);
    for (const v of Object.values(st.market.mult)) {
      expect(v).toBeGreaterThanOrEqual(0.5);
      expect(v).toBeLessThanOrEqual(2);
    }
  });

  it('automation rules and manual pause stop buildings', () => {
    const core = new GameCore(GameCore.newState(22));
    const st = core.state;
    const p = core.planets.active;
    st.stage = 3;
    const spot = findSpot(core, 'factory')!;
    const f = core.buildings.place('factory', spot.x, spot.y, { free: true, instant: true })!;
    core.step(0.2);
    expect(core.res.entryFor(f.id)).toBeTruthy();
    // 직접 멈춤 → 생산 계획에서 빠지고, 최적 배치 대상에서도 빠짐
    core.slimes.create('mineral', p, { level: 2 });
    expect(core.automation.togglePause(f.id)).toBe(true);
    expect(core.res.entryFor(f.id)).toBeUndefined();
    core.slimes.optimize(p);
    expect(f.slimes.length).toBe(0);
    expect(core.automation.togglePause(f.id)).toBe(false);
    expect(core.res.entryFor(f.id)).toBeTruthy();
    // 규칙: 광물이 적으면 멈추고 많으면 다시 가동
    expect(core.automation.addGuard('factory', 'minerals', 20, 60)).toBe(true);
    expect(st.rules.length).toBe(2);
    st.resources.minerals = 0;
    core.automation.evaluate();
    expect(f.held).toBe(true);
    expect(core.res.entryFor(f.id)).toBeUndefined();
    // 사이 구간에서는 상태 유지 (깜빡임 없음)
    st.resources.minerals = core.res.cap('minerals') * 0.4;
    core.automation.evaluate();
    expect(f.held).toBe(true);
    st.resources.minerals = core.res.cap('minerals');
    core.automation.evaluate();
    expect(f.held).toBe(false);
    // 규칙을 지우면 멈춤이 풀림
    st.resources.minerals = 0;
    core.automation.evaluate();
    expect(f.held).toBe(true);
    for (const r of [...st.rules]) core.automation.removeRule(r.id);
    expect(f.held).toBe(false);
    // 규칙 개수 제한
    for (let i = 0; i < 20; i++) core.automation.addRule({ res: 'energy', op: 'below', pct: 10, action: 'pause', target: 'factory' });
    expect(st.rules.length).toBe(core.automation.maxRules());
  });

  it('saves from before the economy update still load', () => {
    const core = new GameCore(GameCore.newState(23));
    const raw = JSON.parse(SaveManager.serialize(core.state));
    raw.v = 2;
    delete raw.state.rules;
    delete raw.state.market;
    const st = SaveManager.parse(JSON.stringify(raw))!;
    expect(st).not.toBeNull();
    expect(st.rules).toEqual([]);
    expect(st.market.mult.minerals).toBe(1);
    expect(st.market.boom).toBeNull();
    // 저장 → 불러오기 후에도 멈춤과 규칙이 유지됨
    const c2 = new GameCore(st);
    c2.state.stage = 3;
    const spot = findSpot(c2, 'factory')!;
    const f = c2.buildings.place('factory', spot.x, spot.y, { free: true, instant: true })!;
    c2.automation.togglePause(f.id);
    c2.automation.addRule({ res: 'energy', op: 'below', pct: 10, action: 'pause', target: 'factory' });
    c2.state.market.mult.alloy = 1.7;
    const st2 = SaveManager.parse(SaveManager.serialize(c2.state))!;
    expect(st2.planets[0].buildings.find((b) => b.id === f.id)!.paused).toBe(true);
    expect(st2.rules.length).toBe(1);
    expect(st2.market.mult.alloy).toBeCloseTo(1.7);
  });

  it('terraforming, roads and ornaments change the planet', () => {
    const core = new GameCore(GameCore.newState(31));
    const st = core.state;
    const p = core.planets.active;
    st.stage = 4;
    for (const r of Object.keys(st.resources) as (keyof typeof st.resources)[]) st.resources[r] = 5000;
    const pm = core.planets;
    const free = () => pm.tiles(p).filter((t) => t.d <= p.radius && t.d > 1.5 && !t.water && !t.dep && !pm.hasDeco(p, t) && !t.orn && t.terrain !== 'road' && !pm.buildingAt(p, t.x, t.y));
    // 나무 심기
    const t1 = free()[0];
    expect(core.terra.apply('tree', p, t1.x, t1.y)).toBe(true);
    expect(pm.tile(p, t1.x, t1.y)!.deco).toBeTruthy();
    expect(pm.isNature(p, pm.tile(p, t1.x, t1.y)!)).toBe(true);
    expect(st.stats.planted).toBe(1);
    expect(core.terra.apply('tree', p, t1.x, t1.y, true)).toBe(false);
    // 연못 파기 → 건물 불가 → 메우기
    const t2 = free()[0];
    expect(core.terra.apply('pond', p, t2.x, t2.y)).toBe(true);
    expect(pm.tile(p, t2.x, t2.y)!.water).toBe(true);
    expect(pm.canPlaceAt(p, t2.x, t2.y, 1)).toBeTruthy();
    expect(core.terra.apply('fill', p, t2.x, t2.y)).toBe(true);
    expect(pm.tile(p, t2.x, t2.y)!.water).toBe(false);
    expect(p.edits[t2.idx]).toBeUndefined();
    // 길: 건물 두 채를 길로 이으면 생산 보너스
    const a = findSpot(core, 'miningPit')!;
    const ba = core.buildings.place('miningPit', a.x, a.y, { free: true, instant: true })!;
    core.step(0.2);
    const before = core.res.buildingRates(p, ba).out.minerals!;
    let laid = 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (core.terra.apply('road', p, a.x + dx, a.y + dy, true)) { laid++; break; }
    }
    expect(laid).toBe(1);
    const rb = core.terra.roadBonus(p, ba)!;
    expect(rb.bonus).toBeCloseTo(0.05);
    const after = core.res.buildingRates(p, ba).out.minerals!;
    expect(after).toBeGreaterThan(before);
    // 길 위에 건물을 지으면 길이 치워짐
    const roadIdx = Number(Object.keys(p.edits).find((k) => p.edits[k] === 'r'));
    const rt = pm.tiles(p)[roadIdx];
    core.buildings.place('forager', rt.x, rt.y, { free: true, instant: true });
    expect(p.edits[roadIdx]).toBeUndefined();
    // 장식물: 아름다움이 오르고 기분 최저선이 올라감
    const b0 = core.terra.beauty(p).score;
    for (let i = 0; i < 6; i++) {
      const t = free()[0];
      expect(core.terra.placeOrnament('statue', p, t.x, t.y)).toBe(true);
    }
    const info = core.terra.beauty(p);
    expect(info.score).toBeGreaterThanOrEqual(b0 + 60);
    expect(info.tier).toBeGreaterThanOrEqual(3);
    // 같은 장식은 점점 비싸짐
    expect(core.terra.ornCost('statue', p).minerals!).toBeGreaterThan(300);
    // 치우면 절반 환불
    const ot = pm.tiles(p).find((t) => t.orn === 'statue')!;
    st.resources.alloy = 0;
    expect(core.terra.apply('clear', p, ot.x, ot.y)).toBe(true);
    expect(st.resources.alloy).toBe(15);
    // 아름다운 행성의 일하는 슬라임은 덜 지침
    const s = core.slimes.create('mineral', p, { level: 1 })!;
    const fb = core.buildings.place('miningPit', ...Object.values(findSpot(core, 'miningPit')!) as [number, number], { free: true, instant: true })!;
    core.slimes.assign(s.id, fb.id);
    s.mood = 45;
    // 궂은 날씨는 최저선을 낮추므로(정상 동작) 날씨 영향을 받지 않는 용감한 슬라임으로 확인
    s.trait = 'brave';
    for (let i = 0; i < 2000; i++) core.step(0.5, true);
    expect(s.mood).toBeGreaterThanOrEqual(40 + core.terra.tierOf(p).floor - 0.01);
    expect(core.terra.tierOf(p).floor).toBeGreaterThan(0);
    // 저장 → 불러오기 후에도 유지
    const st2 = SaveManager.parse(SaveManager.serialize(st))!;
    expect(st2.planets[0].edits).toEqual(p.edits);
    const c2 = new GameCore(st2);
    expect(c2.terra.beauty(c2.planets.active).score).toBe(core.terra.beauty(p).score);
    // 잘못된 편집 코드는 버림
    const raw = JSON.parse(SaveManager.serialize(st));
    raw.state.planets[0].edits = { '5': 'o:nuke', '6': 'zz', '7': 'r', '9999': 'w' };
    expect(SaveManager.parse(JSON.stringify(raw))!.planets[0].edits).toEqual({ '7': 'r' });
  });

  it('galaxy adventure: alien civs, pirates and boss bodies', () => {
    const core = new GameCore(GameCore.newState(41));
    const st = core.state;
    const cm = core.cosmos;
    st.stage = 5;
    for (const r of Object.keys(st.resources) as (keyof typeof st.resources)[]) st.resources[r] = 20000;
    // 좌표 배치 — 결정적이고 중복 없음
    const aliens = st.nodes.filter((n) => n.kind === 'alien');
    const bosses = st.nodes.filter((n) => n.kind === 'boss');
    expect(aliens.length).toBe(3);
    expect(bosses.length).toBe(3);
    expect(st.cosmos.civs.length).toBe(3);
    expect(st.cosmos.bosses.length).toBe(3);
    cm.ensure();
    expect(st.nodes.filter((n) => n.kind === 'alien').length).toBe(3);
    const twin = new GameCore(GameCore.newState(41));
    expect(twin.state.nodes.find((n) => n.id === 'c_glim')!.x).toBe(st.nodes.find((n) => n.id === 'c_glim')!.x);
    for (const n of [...aliens, ...bosses]) {
      const near = Math.min(...st.nodes.filter((o) => o !== n).map((o) => Math.hypot(o.x - n.x, o.y - n.y)));
      expect(near).toBeGreaterThan(60);
    }
    // 첫 만남
    const mossaNode = st.nodes.find((n) => n.civ === 'mossa')!;
    const c = cm.civ('mossa');
    expect(c.met).toBe(false);
    expect(cm.gift('mossa')).toBe(false);
    const hello = cm.meet(mossaNode);
    expect(hello.length).toBe(2);
    expect(c.met).toBe(true);
    expect(c.deals.length).toBe(3);
    expect(st.stats.contacts).toBe(1);
    // 선물 → 관계 상승, 쿨다운
    const rel0 = c.rel;
    const min0 = st.resources.minerals;
    expect(cm.gift('mossa')).toBe(true);
    expect(c.rel).toBeGreaterThan(rel0);
    expect(st.resources.minerals).toBeLessThan(min0);
    expect(cm.gift('mossa')).toBe(false);
    // 교역
    const d = c.deals[0];
    const giveBefore = st.resources[d.give];
    st.resources[d.get] = 0;
    const expectGet = cm.dealGet(c, d);
    expect(cm.trade('mossa', 0)).toBe(true);
    expect(st.resources[d.give]).toBe(giveBefore - d.giveAmt);
    expect(st.resources[d.get]).toBe(expectGet);
    expect(d.left).toBe(1);
    // 관계가 좋을수록 많이 받음
    const lo = { ...c, rel: -20 };
    const hi = { ...c, rel: 80 };
    expect(cm.dealGet(hi, d)).toBeGreaterThan(cm.dealGet(lo, d));
    // 조약 — 관계 부족 → 체결 → 보너스 → 관계 악화로 파기
    c.rel = 20;
    expect(cm.treatyError(c)).toContain('관계');
    c.rel = 35;
    const bio0 = core.mods.res.bio;
    expect(cm.sign('mossa')).toBe(true);
    expect(c.treaty).toBe(1);
    expect(core.mods.res.bio).toBeCloseTo(bio0 + 0.08);
    cm.addRel(c, -40);
    expect(c.treaty).toBe(0);
    expect(core.mods.res.bio).toBeCloseTo(bio0);
    // 부탁 — 생기고, 들어주면 관계 +10, 놓치면 -6
    c.rel = 10;
    c.reqAt = 0;
    cm.step(0.2, false);
    expect(c.request).not.toBeNull();
    const r1 = c.rel;
    expect(cm.fulfill('mossa')).toBe(true);
    expect(c.rel).toBeCloseTo(r1 + 10, 0);
    c.reqAt = 0;
    cm.step(0.2, false);
    c.request!.until = st.time - 1;
    const r2 = c.rel;
    cm.step(0.2, false);
    expect(c.request).toBeNull();
    expect(c.rel).toBeLessThan(r2 - 5);

    // ── 우주 해적
    const sp = findSpot(core, 'spaceport')!;
    core.buildings.place('spaceport', sp.x, sp.y, { free: true, instant: true });
    expect(cm.piratesActive).toBe(true);
    st.cosmos.raidIn = -1;
    cm.step(0.2, false);
    expect(st.cosmos.raidIn).toBe(600 - 60);
    st.cosmos.raidIn = 0.1;
    cm.step(0.2, false);
    const raid = st.cosmos.raid!;
    expect(raid).toBeTruthy();
    // 오프라인 동안에는 도착이 미뤄짐
    const leftBefore = raid.arrive - st.time;
    core.step(5, true);
    expect(st.cosmos.raid!.arrive - st.time).toBeCloseTo(leftBefore, 3);
    // 방어 없이 → 약탈 (최대 12%)
    const home = core.planets.home();
    expect(cm.defense(home).total).toBe(0);
    raid.planet = home.id;
    const before = { ...st.resources };
    const lost = cm.resolveRaid(true)!;
    expect(lost.won).toBe(false);
    expect(st.stats.raidsLost).toBe(1);
    for (const k of ['minerals', 'energy', 'alloy'] as const) {
      expect(st.resources[k]).toBeLessThanOrEqual(before[k]);
      expect(st.resources[k]).toBeGreaterThanOrEqual(before[k] * 0.88 - 1);
    }
    expect(st.cosmos.raid).toBeNull();
    expect(st.cosmos.raidIn).toBeGreaterThan(0);
    // 포탑을 짓고 → 막아냄
    st.techs.push('rocketry', 'planetaryDefense');
    core.recomputeModifiers();
    for (let i = 0; i < 2; i++) {
      const tp = findSpot(core, 'defenseTower')!;
      core.buildings.place('defenseTower', tp.x, tp.y, { free: true, instant: true });
    }
    core.step(0.2);
    expect(cm.towerPower(home)).toBeGreaterThan(40);
    st.cosmos.raidIn = 0.1;
    cm.step(0.2, false);
    st.cosmos.raid!.planet = home.id;
    st.cosmos.raid!.power = 20;
    st.resources.alloy = 0;
    const won = cm.resolveRaid(true)!;
    expect(won.won).toBe(true);
    expect(st.resources.alloy).toBeGreaterThan(0);
    expect(st.stats.raidsWon).toBe(1);
    // 공물
    st.cosmos.raidIn = 0.1;
    cm.step(0.2, false);
    st.resources.alloy = 20000;
    st.resources.energy = 20000;
    expect(cm.payTribute()).toBe(true);
    expect(st.cosmos.raid).toBeNull();
    expect(st.stats.tributes).toBe(1);

    // ── 거대 천체 공략
    const bnode = st.nodes.find((n) => n.boss === 'frostKing')!;
    bnode.x = 120;
    bnode.y = 40;
    const boss = cm.boss('frostKing');
    expect(core.exploration.canLaunch(bnode, 'assault')).toContain('탐사');
    bnode.explored = true;
    expect(core.exploration.canLaunch(bnode, 'assault')).toContain('전투함');
    st.ships.push({ id: core.nextId(), type: 'warship', status: 'idle' }, { id: core.nextId(), type: 'scout', status: 'idle' });
    const exp = core.exploration.launch(bnode.id, 'assault')!;
    expect(exp).toBeTruthy();
    expect(exp.fleet!.length).toBe(1);
    expect(st.ships.every((s) => s.status === 'expedition')).toBe(true);
    // 진행 중 저장 → 불러오면 함대 상태 유지
    const mid = SaveManager.parse(SaveManager.serialize(st))!;
    expect(mid.ships.every((s) => s.status === 'expedition')).toBe(true);
    for (let i = 0; i < 200 && st.expeditions.length; i++) core.step(1, true);
    expect(st.expeditions.length).toBe(0);
    expect(boss.hits).toBe(1);
    expect(boss.hp).toBeLessThan(boss.max);
    expect(st.ships.every((s) => s.status === 'idle')).toBe(true);
    // 회복
    boss.hp = boss.max / 2;
    cm.step(60, true);
    expect(boss.hp).toBeCloseTo(boss.max / 2 + boss.max * 0.03, 0);
    // 마무리 → 격파 보상과 전리품
    boss.hp = 1;
    const gel0 = core.mods.res.gel;
    core.exploration.launch(bnode.id, 'assault');
    for (let i = 0; i < 200 && st.expeditions.length; i++) core.step(1, true);
    expect(boss.defeated).toBe(true);
    expect(st.stats.bossKills).toBe(1);
    expect(core.mods.res.gel).toBeCloseTo(gel0 + 0.15);
    expect(core.exploration.canLaunch(bnode, 'assault')).toContain('쓰러뜨렸');

    // ── 저장/불러오기
    const c2 = new GameCore(SaveManager.parse(SaveManager.serialize(st))!);
    expect(c2.cosmos.civ('mossa').met).toBe(true);
    expect(c2.cosmos.boss('frostKing').defeated).toBe(true);
    expect(c2.mods.res.gel).toBeCloseTo(core.mods.res.gel);
    expect(c2.state.nodes.filter((n) => n.kind === 'boss').length).toBe(3);
    // 은하 모험 이전 세이브
    const raw = JSON.parse(SaveManager.serialize(GameCore.newState(43)));
    raw.v = 4;
    delete raw.state.cosmos;
    const old = SaveManager.parse(JSON.stringify(raw))!;
    expect(old.cosmos.civs).toEqual([]);
    const c3 = new GameCore(old);
    expect(c3.state.cosmos.civs.length).toBe(3);
    expect(c3.state.nodes.filter((n) => n.kind === 'alien').length).toBe(3);
  });

  it('prestige: star seeds, permanent perks, challenges and stories', () => {
    const core = new GameCore(GameCore.newState(51));
    const st = core.state;
    expect(st.story).toBe('s1');
    expect(core.prestige.canPrestige()).toBe(false);
    expect(core.prestige.seeds().total).toBe(0);
    st.stage = 6;
    st.megas.push({ id: 'dysonRing', progress: 1, done: true });
    st.cosmos.bosses[0].defeated = true;
    const gain = core.prestige.seeds();
    expect(core.prestige.canPrestige()).toBe(true);
    expect(gain.total).toBe(5 + 4 + 3 + Math.floor(st.techs.length / 8));
    // 씨앗으로 영구 보너스 구매
    st.meta.seeds = 30;
    core.recomputeModifiers();
    const all0 = core.mods.all;
    expect(core.prestige.buyPerk('prod')).toBe(true);
    expect(st.meta.seeds).toBe(27);
    expect(core.mods.all).toBeCloseTo(all0 + 0.1);
    expect(core.prestige.buyPerk('build')).toBe(true);
    expect(core.prestige.buildMult()).toBeCloseTo(0.85);
    expect(core.prestige.buyPerk('start')).toBe(true);
    expect(core.prestige.buyPerk('slime')).toBe(true);
    expect(core.prestige.buyPerk('research')).toBe(true);
    const tech = TECHS.find((t) => t.stage === 2)!;
    expect(core.research.cost(tech).research).toBe(Math.ceil(tech.cost.research! * 0.92));
    st.meta.seeds = 0;
    expect(core.prestige.buyPerk('prod')).toBe(false);
    st.achievements.push('gatherer');
    st.discovered.push('crystal');
    st.meta.stories.push('s1', 's2');
    // 새로운 시작 — 도전 '작은 섬'
    const next = core.prestige.makeNextState('tiny', 777);
    expect(next.meta.seeds).toBe(gain.total);
    expect(next.meta.runs).toBe(1);
    expect(next.stats.tutorialOff).toBe(1);
    expect(next.meta.perks.prod).toBe(1);
    expect(next.meta.bestStage).toBe(6);
    expect(next.stage).toBe(1);
    expect(next.planets.length).toBe(1);
    expect(next.planets[0].buildings.length).toBe(0);
    expect(next.achievements).toContain('gatherer');
    expect(next.discovered).toContain('crystal');
    expect(next.story).toBe('prestige');
    expect(next.challenge!.id).toBe('tiny');
    expect(next.resources.minerals).toBe(25 + 60);
    // 지금 상태는 그대로
    expect(st.stage).toBe(6);
    const c2 = new GameCore(SaveManager.parse(SaveManager.serialize(next))!);
    expect(c2.state.meta.perks.prod).toBe(1);
    expect(c2.mods.all).toBeCloseTo(0.1);
    expect(c2.state.slimes.length).toBe(2); // 오랜 친구들 1레벨
    expect(c2.prestige.buildMult()).toBeCloseTo(0.85);
    // 작은 섬 — 섬이 정착지 크기 이상으로 넓어지지 않음, 목표 단계에서 성공
    c2.state.stage = 4;
    for (const r of Object.keys(c2.state.resources) as (keyof typeof c2.state.resources)[]) c2.state.resources[r] = 1e9;
    const home = c2.planets.home();
    expect(c2.prestige.radiusCap(8)).toBeCloseTo(5.3);
    vi_force(c2);
    expect(c2.advanceStage()).toBe(true);
    expect(home.radius).toBeLessThanOrEqual(5.3 + 1e-6);
    expect(c2.state.challenge!.done).toBe(true);
    expect(c2.state.meta.seeds).toBe(gain.total + 12);
    expect(c2.state.meta.challenges).toContain('tiny');
    expect(c2.state.stats.challengesDone).toBe(1);
    // 다른 도전 규칙
    const n2 = new GameCore(GameCore.newState(52));
    n2.state.challenge = { id: 'night', start: 0, done: false, failed: false };
    expect(n2.life.isNight(0)).toBe(true);
    n2.state.challenge = { id: 'lonely', start: 0, done: false, failed: false };
    expect(n2.slimes.capacity(n2.planets.home())).toBe(1);
    n2.state.challenge = { id: 'poor', start: 0, done: false, failed: false };
    n2.recomputeModifiers();
    expect(n2.mods.all).toBeCloseTo(-0.3);
    n2.state.challenge = { id: 'rush', start: 0, done: false, failed: false };
    n2.state.time = 45 * 60 + 1;
    n2.prestige.step();
    expect(n2.state.challenge.failed).toBe(true);
    // 예전 세이브 — 메타 없음
    const raw = JSON.parse(SaveManager.serialize(GameCore.newState(53)));
    raw.v = 5;
    delete raw.state.meta;
    delete raw.state.challenge;
    delete raw.state.story;
    const old = SaveManager.parse(JSON.stringify(raw))!;
    expect(old.meta.seeds).toBe(0);
    expect(old.challenge).toBeNull();
    expect(old.story).toBeNull();
  });

  it('online: score, planet snapshot, visit state, gifts and slime trades', () => {
    const core = new GameCore(GameCore.newState(61));
    const st = core.state;
    const on = core.online;
    // 친구 코드는 uid로 정해지고 헷갈리는 글자가 없음
    const code = friendCode('abcDEF123');
    expect(code).toHaveLength(8);
    expect(friendCode('abcDEF123')).toBe(code);
    expect(friendCode('abcDEF124')).not.toBe(code);
    expect(code).not.toMatch(/[01OIL]/);
    expect(normalizeCode(' ab-cd ef gh ')).toBe('ABCDEFGH');
    expect(cleanName('  <b>슬라임왕국의 위대한 왕</b>  ')).toBe('b슬라임왕국의 위대한 ');
    // 점수
    const s0 = on.score();
    expect(s0).toBeGreaterThanOrEqual(1000);
    st.stage = 3;
    st.techs.push('slimeology');
    expect(on.score()).toBe(s0 + 2000 + 25);
    // 행성 모습
    const home = core.planets.home();
    for (const r of Object.keys(st.resources) as (keyof typeof st.resources)[]) st.resources[r] = 1e6;
    const spot = findSpot(core, 'forager')!;
    const b = core.buildings.place('forager', spot.x, spot.y, { free: true, instant: true })!;
    core.slimes.create('mineral', home, { announce: false });
    const s1 = core.slimes.create('botanical', home, { announce: false });
    s1.evo = 1;
    home.edits['5'] = 'r';
    const snap = on.snapshot();
    expect(snap.b.some((x) => x[0] === 'forager' && x[1] === b.x && x[2] === b.y)).toBe(true);
    expect(snap.s).toHaveLength(st.slimes.length);
    expect(snap.edits['5']).toBe('r');
    // 네트워크를 거친 것처럼 문자열로 → 검증 → 구경용 상태
    const back = OnlineManager.validSnap(JSON.parse(JSON.stringify(snap)))!;
    expect(back).not.toBeNull();
    expect(OnlineManager.validSnap({ v: 2 })).toBeNull();
    expect(OnlineManager.validSnap({ ...snap, b: [['nope', 1, 1, 1, 1], ...snap.b] })!.b).toHaveLength(snap.b.length);
    const vs = OnlineManager.visitState(back, st);
    const vc = new GameCore(vs);
    expect(vc.planets.home().buildings.length).toBe(home.buildings.length);
    expect(vc.state.slimes.map((x) => x.species).sort()).toEqual(st.slimes.map((x) => x.species).sort());
    expect(vc.state.slimes.find((x) => x.species === 'botanical')!.evo).toBe(1);
    expect(vc.state.online.friends).toHaveLength(0);
    expect(vc.state.settings.autosave).toBe(false);
    // 원래 상태는 그대로
    expect(st.planets[0]).toBe(home);
    // 친구와 선물
    expect(on.addFriend('u2', '친구둘', 'ABCDEFGH')).toBeNull();
    expect(on.addFriend('u2', '친구둘', 'ABCDEFGH')).toBe('이미 친구예요');
    expect(st.achievements).toContain('friendly');
    expect(on.canGift('u2', '2026-01-01')).toBe(true);
    on.markGift('u2', '2026-01-01');
    expect(on.canGift('u2', '2026-01-01')).toBe(false);
    expect(on.canGift('u2', '2026-01-02')).toBe(true);
    expect(todayKey(new Date(2026, 0, 5))).toBe('2026-01-05');
    st.resources.gel = 0;
    const got = on.receiveGift('gel');
    expect(got.gel).toBe(40 * 8);
    expect(st.resources.gel).toBe(320);
    // 슬라임 교환 — 보내면 사라지고, 돌아오면 다시 생김
    const n0 = st.slimes.length;
    const g = on.packSlime(s1.id)!;
    expect(g.species).toBe('botanical');
    expect(st.slimes.length).toBe(n0 - 1);
    const r = on.unpackSlime(g, '친구둘')!;
    expect(r.species).toBe('botanical');
    expect(r.evo).toBe(1);
    expect(st.slimes.length).toBe(n0);
    expect(st.stats.slimeTrades).toBe(1);
    expect(on.unpackSlime({ species: 'dragon??' }, 'x')).toBeNull();
    expect(OnlineManager.validGift({ species: 'mineral', level: 999, evo: 9, trait: 'nope' })).toEqual({ species: 'mineral', name: '광물 슬라임', level: 60, evo: 2, trait: 'curious' });
    // 마지막 슬라임은 못 보냄
    while (st.slimes.length > 1) core.slimes.remove(st.slimes[0].id, true);
    expect(on.slimeError(st.slimes[0].id)).toBe('마지막 슬라임은 보낼 수 없어요');
    expect(on.packSlime(st.slimes[0].id)).toBeNull();
    // 세이브에 친구 목록이 남고, 예전 세이브는 빈 온라인 상태
    st.online.joined = true;
    st.online.name = '테스터';
    const loaded = SaveManager.parse(SaveManager.serialize(st))!;
    expect(loaded.online.friends[0].uid).toBe('u2');
    expect(loaded.online.gifted.u2).toBe('2026-01-01');
    expect(loaded.online.name).toBe('테스터');
    const raw = JSON.parse(SaveManager.serialize(GameCore.newState(62)));
    delete raw.state.online;
    expect(SaveManager.parse(JSON.stringify(raw))!.online).toEqual({ joined: false, name: '', friends: [], gifted: {} });
    // 새로운 시작에도 친구는 남음
    st.stage = 6;
    const next = core.prestige.makeNextState(null, 5);
    expect(next.online.friends).toHaveLength(1);
  });

  it('rejects corrupted saves gracefully', () => {
    expect(SaveManager.parse('{"format":"buildworld","v":1,"state":{"planets":[]}}')).toBeNull();
    const st = SaveManager.validate({ planets: [{ id: 'home', biome: 'verdant', buildings: [{ id: 1, type: 'nope' }] }], resources: { minerals: 'x', bio: -5 } })!;
    expect(st.resources.minerals).toBe(0);
    expect(st.resources.bio).toBe(0);
    expect(st.planets[0].buildings.length).toBe(0);
  });

  it('a greedy bot can progress through civilization stages', () => {
    const core = new GameCore(GameCore.newState(1234));
    const stageTimes: Record<number, number> = {};
    let t = 0;
    const tTick = 2;
    const limit = 10 * 3600;
    while (t < limit && !(core.galaxy.megaDone('nexusCore') && core.state.stage >= STAGES.length)) {
      // 사람 플레이어처럼 초반엔 직접 채집
      if (core.state.stage <= 2) {
        const p = core.planets.active;
        const tiles = core.planets.tiles(p).filter((x) => x.d <= p.radius && core.gatherYield(x, p));
        for (let i = 0; i < 3 && tiles.length; i++) {
          const tt = tiles[i % tiles.length];
          (core as any).gatherCooldown.clear();
          core.gather(tt.x, tt.y);
        }
      }
      botTick(core);
      for (let i = 0; i < tTick / 0.2; i++) core.step(0.2, true);
      core.slimes.stepWild(0);
      t += tTick;
      if (!stageTimes[core.state.stage]) stageTimes[core.state.stage] = t;
      for (const m of core.state.megas) if (m.done && !stageTimes[m.id as any]) (stageTimes as any)[m.id] = t;
    }
    const mins = Object.fromEntries(Object.entries(stageTimes).map(([k, v]) => [k, Math.round(v / 60)]));
    console.log('stage reached at (min):', mins, 'megas', JSON.stringify(core.state.megas), 'routes', core.state.routes.length, 'stations', core.galaxy.stationCount(), 'final stage', core.state.stage, 'galaxies', core.warp.count(), 'buildings', core.buildings.totalCount(), 'slimes', core.state.slimes.length, 'planets', core.state.planets.length);
    const counts: Record<string, number> = {}; for (const pl of core.state.planets) for (const b of pl.buildings) counts[b.type] = (counts[b.type] ?? 0) + 1; console.log('counts', JSON.stringify(counts), 'techs', core.state.techs.join(','), 'species', core.state.discovered.join(','), 'rates', JSON.stringify(core.res.rates), 'caps', JSON.stringify(core.res.caps()));
    console.log('resources', Object.fromEntries(Object.entries(core.state.resources).map(([k, v]) => [k, Math.round(v)])));
    if (core.state.stage < STAGES.length) console.log('STUCK', JSON.stringify(core.stageRequirements().map((r) => [r.text, r.cur, r.need])), 'cost', JSON.stringify(core.nextStage()?.cost), 'caps', JSON.stringify(core.res.caps()), 'warp', JSON.stringify(core.state.warp), 'ships', JSON.stringify(core.state.ships.map((x) => x.type + ':' + x.status)), 'hangar', core.exploration.hangarCap(), 'techs?', core.research.has('galacticUnion'), core.research.has('warpGates'));
    expect(core.state.stage).toBe(STAGES.length);
    expect(core.galaxy.megaDone('nexusCore')).toBe(true);
  }, 120000);
});
