import { describe, expect, it, beforeAll } from 'vitest';
import { GameCore } from '../src/core/game';
import { SaveManager } from '../src/core/save';
import { fight, sidePower, validSide, type BSide, type BUnit } from '../src/core/battle';
import { PVP, BATTLE } from '../src/data/battle';
import type { Ship } from '../src/core/state';

beforeAll(() => {
  const store = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  };
});

const ship = (w: BUnit['w'], atk = 50, hp = 200): BUnit => ({ k: 'ship', t: 'warship', atk, hp, sh: 0, w, lv: 1 });
const side = (units: BUnit[], form: BSide['form'] = 'charge', name = 'x'): BSide => ({ name, form, cap: null, units });

/** n번 싸워서 공격 측이 이긴 횟수 */
function wins(a: BSide, d: BSide, n = 200): number {
  let w = 0;
  for (let s = 1; s <= n; s++) if (fight(a, d, s).win) w++;
  return w;
}

/** 우주항·포탑·전투함을 갖춘 6단계 문명 */
function pvpCore(seed = 5): GameCore {
  const st = GameCore.newState(seed);
  st.stage = 6;
  st.techs = ['rocketry', 'colonization', 'stationEngineering', 'planetaryDefense', 'fleetDoctrine'];
  const core = new GameCore(st);
  core.buildings.place('spaceport', 11, 13, { free: true, instant: true });
  core.buildings.place('defenseTower', 14, 10, { free: true, instant: true });
  for (const r of Object.keys(core.state.resources)) (core.state.resources as any)[r] = 1e6;
  core.recomputeModifiers();
  core.res.caps = () => new Proxy({}, { get: () => 1e9 }) as any;
  const add = (type: Ship['type'], group = 0) => {
    const s: Ship = { id: core.state.nextId++, type, status: 'idle' };
    if (group) s.group = group;
    core.state.ships.push(s);
    return s;
  };
  add('warship', 1);
  add('warship', 1);
  add('destroyer', 2);
  add('freighter');
  core.state.online.name = '테스터';
  return core;
}

describe('update 9: fleet battle simulation', () => {
  it('is deterministic for the same inputs and seed', () => {
    const a = side([ship('laser'), ship('missile'), ship('fighter')]);
    const d = side([ship('laser'), ship('laser'), { k: 'decoy', t: 'decoy', atk: 0, hp: 300, sh: 0, w: null, lv: 1 }], 'defend');
    const r1 = fight(a, d, 1234);
    const r2 = fight(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(d)), 1234);
    expect(r2).toEqual(r1);
    expect(r1.rounds.length).toBeGreaterThan(0);
    expect(r1.rounds.length).toBeLessThanOrEqual(BATTLE.rounds);
    // 다른 시드면 대체로 다른 전개
    expect(JSON.stringify(fight(a, d, 99).rounds)).not.toBe(JSON.stringify(r1.rounds));
  });

  it('stronger fleets win, weapon counters and formations matter', () => {
    // 두 배 강한 함대는 거의 항상 이김
    expect(wins(side([ship('laser', 100, 400)]), side([ship('laser', 50, 200)]))).toBeGreaterThan(190);
    // 미사일은 레이저에 강함 — 같은 수치면 미사일 쪽이 크게 앞섬
    const mis = side([ship('missile'), ship('missile'), ship('missile')]);
    const las = side([ship('laser'), ship('laser'), ship('laser')]);
    expect(wins(mis, las)).toBeGreaterThan(150);
    expect(wins(las, mis)).toBeLessThan(50);
    // 진형 상성: 돌격 > 포위 (같은 함대)
    const fleet = [ship('laser'), ship('laser'), ship('laser'), ship('laser')];
    expect(wins(side(fleet, 'charge'), side(fleet, 'encircle'))).toBeGreaterThan(120);
    expect(wins(side(fleet, 'encircle'), side(fleet, 'charge'))).toBeLessThan(80);
    // 방어 > 돌격
    expect(wins(side(fleet, 'charge'), side(fleet, 'defend'))).toBeLessThan(80);
  });

  it('decoys soak fire, captains help, and an empty defense loses at once', () => {
    const a = side([ship('laser', 60, 200), ship('laser', 60, 200)]);
    const d = side([ship('laser', 60, 200), ship('laser', 60, 200)], 'charge');
    const decoys = Array.from({ length: 4 }, (): BUnit => ({ k: 'decoy', t: 'decoy', atk: 0, hp: 400, sh: 0, w: null, lv: 1 }));
    const withDecoys = side([...d.units, ...decoys], 'charge');
    expect(wins(a, withDecoys)).toBeLessThan(wins(a, d) - 30);
    // 미끼만 있는 방어는 싸울 병력이 없어 바로 짐
    const r = fight(a, side(decoys), 3);
    expect(r.win).toBe(true);
    expect(r.end).toBe('empty');
    // 용감한 고레벨 함장
    const capA: BSide = { ...a, cap: { sp: 'jelly', evo: 2, name: '대장', trait: 'brave', lv: 40 } };
    expect(wins(capA, d)).toBeGreaterThan(wins(a, d) + 30);
  });

  it('validSide clamps forged inputs', () => {
    const forged = { name: 'x'.repeat(100), form: 'laser', cap: { sp: 'nope', trait: 'brave' }, units: [{ k: 'ship', t: 'warship', atk: 1e12, hp: -5, sh: 9, w: 'bomb', lv: 50 }, { k: 'ship', t: 'freighter', atk: 10, hp: 10 }, ...Array.from({ length: 9 }, () => ({ k: 'decoy', hp: 100 }))] };
    const v = validSide(forged)!;
    expect(v.name.length).toBeLessThanOrEqual(24);
    expect(v.form).toBe('charge');
    expect(v.cap).toBeNull();
    expect(v.units.filter((u) => u.k === 'ship').length).toBe(1);
    expect(v.units[0].atk).toBe(5000);
    expect(v.units[0].hp).toBe(1);
    expect(v.units[0].sh).toBe(0.6);
    expect(v.units[0].w).toBeNull();
    expect(v.units.filter((u) => u.k === 'decoy').length).toBe(BATTLE.maxDecoys);
    expect(validSide(null)).toBeNull();
  });
});

describe('update 9: fleet battle rules', () => {
  it('builds attack and defense sides from towers, groups and decoys', () => {
    const core = pvpCore();
    const def = core.pvp.defenseSide();
    expect(def.units.filter((u) => u.k === 'tower').length).toBe(1);
    expect(def.units.filter((u) => u.k === 'ship').length).toBe(3);
    expect(def.units.some((u) => u.t === 'freighter')).toBe(false);
    core.pvp.setDefGroup(2);
    expect(core.pvp.defenseSide().units.filter((u) => u.k === 'ship').map((u) => u.t)).toEqual(['destroyer']);
    expect(core.pvp.buildDecoy()).toBe(true);
    expect(core.pvp.buildDecoy()).toBe(true);
    expect(core.pvp.defenseSide().units.filter((u) => u.k === 'decoy').length).toBe(2);
    expect(core.pvp.attackSide(1).units.length).toBe(2);
    expect(core.pvp.attackSide(0).units.length).toBe(3);
    // 원정 중인 배는 공격에 못 나가지만 방어 스냅샷에는 남음
    core.state.ships[0].status = 'expedition';
    expect(core.pvp.attackSide(1).units.length).toBe(1);
    core.pvp.setDefGroup(0);
    expect(core.pvp.defenseSide().units.filter((u) => u.k === 'ship').length).toBe(3);
    // 함장
    const sl = core.state.slimes[0];
    core.pvp.setCaptain(sl.id);
    expect(core.pvp.attackSide().cap?.trait).toBe(sl.trait);
    expect(JSON.parse(core.pvp.publicDefense()).units.length).toBe(def.units.length + 2);
  });

  it('enforces early protection, peace mode, daily limits and the peace lock', () => {
    const core = pvpCore();
    const foe = { uid: 'f1', name: '친구', stage: 6, peace: false };
    expect(core.pvp.attackError(foe)).toBeNull();
    expect(core.pvp.attackError({ ...foe, stage: 4 })).toContain('초반 보호');
    expect(core.pvp.attackError({ ...foe, peace: true })).toContain('평화 모드');
    // 친선전은 보호·평화와 무관
    expect(core.pvp.attackError({ ...foe, stage: 4, peace: true }, { friendly: true })).toBeNull();
    const weak = pvpCore(9);
    weak.state.stage = 4;
    expect(weak.pvp.attackError(foe)).toContain('5단계');
    const def = pvpCore(11).pvp.defenseSide();
    const t0 = 1_700_000_000_000;
    for (let i = 0; i < PVP.perTarget; i++) {
      const p = core.pvp.prepare(foe, def, { seed: i + 1 });
      expect(typeof p).not.toBe('string');
      core.pvp.commit(p as any, 'b' + i, t0);
    }
    expect(core.pvp.attacksLeft('f1')).toBe(0);
    expect(core.pvp.attackError(foe)).toContain('하루');
    // 복수전은 하루 횟수를 쓰지 않음
    expect(core.pvp.attackError(foe, { rev: true })).toBeNull();
    // 공격 직후에는 평화 모드를 못 켬
    expect(core.pvp.setPeace(true, t0 + 3600_000)).toContain('시간');
    expect(core.pvp.setPeace(true, t0 + PVP.peaceLock + 1)).toBeNull();
    expect(core.pvp.attackError({ ...foe, uid: 'f2' })).toContain('평화 모드에서는');
    // 날이 바뀌면 횟수 초기화
    core.pvp.rollDay('2099-01-01');
    expect(core.pvp.attacksLeft('f1')).toBe(PVP.perTarget);
  });

  it('rewards come from the game, defenders verify results, revenge and replay work', () => {
    const atk = pvpCore(21);
    const dfn = pvpCore(22);
    dfn.state.online.name = '방어자';
    // 방어 측을 약하게 — 공격이 이기도록
    dfn.state.ships = [];
    const defSide = dfn.pvp.defenseSide();
    const before = { ...atk.state.resources };
    const p = atk.pvp.prepare({ uid: 'D', name: '방어자', stage: 6, peace: false }, defSide, { seed: 42 });
    if (typeof p === 'string') throw new Error(p);
    expect(p.result.win).toBe(true);
    const rec = atk.pvp.commit(p, 'doc1');
    expect(rec.win).toBe(true);
    expect(atk.state.resources.alloy).toBeGreaterThan(before.alloy);
    expect(atk.state.stats.pvpWins).toBe(1);
    expect(atk.state.achievements).toContain('pvpFirst');
    // 방어 측 자원은 그대로 — 받은 기록으로 같은 결과를 확인
    const dBefore = { ...dfn.state.resources };
    const incoming = { id: 'doc1', from: 'A', fromName: '공격자', t: Date.now(), seed: p.seed, a: JSON.parse(JSON.stringify(p.a)), d: JSON.parse(JSON.stringify(p.d)), win: true, rev: false };
    // 결과를 조작한 기록은 무시
    expect(dfn.pvp.receive({ ...incoming, id: 'forged', win: false })).toBeNull();
    const got = dfn.pvp.receive(incoming)!;
    expect(got.role).toBe('def');
    expect(got.win).toBe(false);
    for (const [k, v] of Object.entries(dBefore)) expect((dfn.state.resources as any)[k]).toBeGreaterThanOrEqual(v);
    expect(dfn.state.stats.pvpDefLosses).toBe(1);
    // 같은 기록을 두 번 처리하지 않음
    expect(dfn.pvp.receive(incoming)).toBeNull();
    // 다시보기는 같은 결과
    expect(dfn.pvp.replay(got).win).toBe(p.result.win);
    expect(dfn.pvp.replay(got)).toEqual(p.result);
    // 복수 — 받은 공격 표시가 지워지고 보상 배수
    expect(dfn.pvp.canRevenge(got)).toBe(true);
    dfn.state.ships = pvpCore(23).state.ships;
    const rp = dfn.pvp.prepare({ uid: 'A', name: '공격자', stage: 6, peace: false }, atk.pvp.defenseSide(), { rev: true, seed: 7 });
    if (typeof rp === 'string') throw new Error(rp);
    dfn.pvp.commit(rp, 'doc2');
    expect(dfn.pvp.canRevenge(dfn.state.pvp.log.find((r) => r.id === 'doc1')!)).toBe(false);
    expect(dfn.state.stats.pvpRevenge).toBe(1);
    // 방어 성공 보상 (게임이 줌)
    const strong = pvpCore(24);
    const sBefore = strong.state.resources.alloy;
    const weakA = pvpCore(25);
    weakA.state.ships = [{ id: 999, type: 'scout', status: 'idle' }];
    const wp = weakA.pvp.prepare({ uid: 'S', name: '강자', stage: 6, peace: false }, strong.pvp.defenseSide(), { seed: 3 });
    if (typeof wp === 'string') throw new Error(wp);
    expect(wp.result.win).toBe(false);
    const dr = strong.pvp.receive({ id: 'doc3', from: 'W', fromName: '약자', t: 1, seed: wp.seed, a: wp.a, d: wp.d, win: false, rev: false })!;
    expect(dr.win).toBe(true);
    expect(strong.state.resources.alloy).toBeGreaterThan(sBefore);
    // 친선전은 보상 없음
    const fBefore = { ...atk.state.resources };
    const fp = atk.pvp.prepare({ uid: 'D', name: '방어자', stage: 3, peace: true }, defSide, { friendly: true, seed: 5 });
    if (typeof fp === 'string') throw new Error(fp);
    const fr = atk.pvp.commit(fp, 'doc4');
    expect(fr.friendly).toBe(true);
    expect(fr.gains).toEqual({});
    // 오늘 보상 횟수를 다 쓰면 보상 없이 '횟수 끝' 표시
    atk.pvp.rollDay();
    atk.state.pvp.rewarded = PVP.rewardedAttacks;
    const lp = atk.pvp.prepare({ uid: 'E', name: '또다른', stage: 6, peace: false }, defSide, { seed: 6 });
    if (typeof lp === 'string') throw new Error(lp);
    const lr = atk.pvp.commit(lp, 'doc5');
    expect(lr.gains).toEqual({});
    expect(lr.note).toBe('limit');
    expect(atk.state.resources.alloy).toBe(fBefore.alloy);
  });

  it('pvp state survives save/load and bad saves are cleaned', () => {
    const core = pvpCore();
    core.pvp.setForm('encircle');
    core.pvp.setForm('charge', true);
    core.pvp.buildDecoy();
    core.pvp.setCaptain(core.state.slimes[0].id);
    const foe = { uid: 'f1', name: '친구', stage: 6, peace: false };
    const p = core.pvp.prepare(foe, pvpCore(3).pvp.defenseSide(), { seed: 8 });
    if (typeof p === 'string') throw new Error(p);
    core.pvp.commit(p, 'x1');
    const loaded = SaveManager.parse(SaveManager.serialize(core.state))!;
    expect(loaded.pvp.form).toBe('encircle');
    expect(loaded.pvp.defForm).toBe('charge');
    expect(loaded.pvp.decoys).toBe(1);
    expect(loaded.pvp.captain).toBe(core.state.slimes[0].id);
    expect(loaded.pvp.log.length).toBe(1);
    expect(fight(loaded.pvp.log[0].a, loaded.pvp.log[0].d, loaded.pvp.log[0].seed)).toEqual(p.result);
    // 옛 저장(함대전 없음)과 망가진 값
    const old = JSON.parse(SaveManager.serialize(core.state));
    delete old.state.pvp;
    expect(SaveManager.parse(JSON.stringify(old))!.pvp.decoys).toBe(0);
    old.state.pvp = { form: 'x', decoys: 99, captain: 123456, log: [{ id: 'z', a: null }], attacks: { a: 'b' } };
    const bad = SaveManager.parse(JSON.stringify(old))!;
    expect(bad.pvp.form).toBe('charge');
    expect(bad.pvp.decoys).toBe(BATTLE.maxDecoys);
    expect(bad.pvp.captain).toBeNull();
    expect(bad.pvp.log).toEqual([]);
    expect(bad.pvp.attacks).toEqual({});
    expect(sidePower(core.pvp.defenseSide())).toBeGreaterThan(0);
  });
});
