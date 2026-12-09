import { describe, expect, it, beforeAll } from 'vitest';
import { GameCore } from '../src/core/game';
import { SaveManager } from '../src/core/save';
import { validSide } from '../src/core/battle';
import { AllyManager, type AllyMember } from '../src/core/managers/ally';
import { ALLY, LEAGUES, LP, WAR_POINTS, WAR_TIERS, allyBoss, allyBossHp, leagueOf, seasonKey, seasonRank, validFlag, weekKey } from '../src/data/league';
import type { Ship } from '../src/core/state';

beforeAll(() => {
  const store = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  };
});

/** 전투함을 갖춘 6단계 문명 */
function core6(seed = 5): GameCore {
  const st = GameCore.newState(seed);
  st.stage = 6;
  st.techs = ['rocketry', 'colonization', 'stationEngineering', 'planetaryDefense', 'fleetDoctrine'];
  const core = new GameCore(st);
  core.buildings.place('spaceport', 11, 13, { free: true, instant: true });
  core.buildings.place('defenseTower', 14, 10, { free: true, instant: true });
  for (const r of Object.keys(core.state.resources)) (core.state.resources as any)[r] = 1e6;
  core.recomputeModifiers();
  core.res.caps = () => new Proxy({}, { get: () => 1e9 }) as any;
  const add = (type: Ship['type']) => core.state.ships.push({ id: core.state.nextId++, type, status: 'idle' });
  add('warship');
  add('warship');
  add('destroyer');
  core.state.online.name = '테스터';
  return core;
}

describe('update 10: ranked seasons', () => {
  it('keys, leagues and season ranking values', () => {
    expect(seasonKey(new Date(2026, 11, 9))).toBe('2026-12');
    expect(weekKey(new Date(2026, 11, 9))).toBe('2026-W50');
    expect(weekKey(new Date(2027, 0, 1))).toBe('2026-W53');
    expect(leagueOf(0)).toBe(0);
    expect(leagueOf(LP.start)).toBe(0);
    expect(leagueOf(1100)).toBe(1);
    expect(leagueOf(1700)).toBe(LEAGUES.length - 1);
    // 이번 시즌 점수는 언제나 지난 시즌보다 위
    expect(seasonRank('2026-12', 0)).toBeGreaterThan(seasonRank('2026-11', 99999));
    expect(seasonRank('2026-12', 1200)).toBeGreaterThan(seasonRank('2026-12', 1100));
    expect(seasonRank('bad', 100)).toBe(0);
  });

  it('LP moves with wins and losses, stronger foes give more, and leagues unlock cosmetics', () => {
    const c = core6();
    c.league.roll('2026-12');
    expect(c.state.league.lp).toBe(LP.start);
    const even = c.league.onBattle('atk', true, LP.start);
    expect(even).toBe(LP.win);
    const strong = c.league.onBattle('atk', true, c.state.league.lp + 1000);
    expect(strong).toBe(LP.win + LP.diffMax);
    const weak = c.league.onBattle('atk', true, 0);
    expect(weak).toBe(LP.win + LP.diffMin);
    expect(c.league.onBattle('atk', false)).toBe(-LP.loss);
    expect(c.league.onBattle('def', true)).toBe(LP.defWin);
    expect(c.league.onBattle('def', false)).toBe(-LP.defLoss);
    expect(c.state.league.wins).toBe(4);
    expect(c.state.league.losses).toBe(2);
    expect(c.league.owns('title:bronze')).toBe(true);
    expect(c.league.owns('paint:silver')).toBe(false);
    // 골드까지 올리기
    while (c.league.league() < 2) c.league.onBattle('atk', true, c.state.league.lp + 1000);
    expect(c.league.owns('paint:silver')).toBe(true);
    expect(c.league.owns('paint:gold')).toBe(true);
    expect(c.league.owns('flag:star')).toBe(true);
    expect(c.league.owns('title:gold')).toBe(true);
    expect(c.league.owns('paint:prism')).toBe(false);
    expect(c.state.stats.bestLeague).toBe(2);
    expect(c.state.achievements).toContain('goldLeague');
    // 치장은 가진 것만
    expect(c.league.setPaint('gold')).toBe(true);
    expect(c.league.setPaint('prism')).toBe(false);
    expect(c.league.setFlag('star:2')).toBe(true);
    expect(c.league.setFlag('crown:2')).toBe(false);
    expect(c.league.setFlag('star:99')).toBe(false);
    expect(c.league.setTitle('gold')).toBe(true);
    expect(c.league.setTitle('diamond')).toBe(false);
    expect(c.state.style).toMatchObject({ paint: 'gold', flag: 'star:2', title: 'gold' });
    // 치장은 함대전 정보에 실리고, 위조된 값은 걸러짐
    const side = c.pvp.defenseSide();
    expect(side).toMatchObject({ paint: 'gold', flag: 'star:2', title: 'gold' });
    expect(validSide({ ...side, paint: 'neon', flag: 'x:1', title: 'emperor' })).not.toHaveProperty('paint');
    // 시즌이 바뀌면 점수는 처음으로, 치장은 남음
    const best = c.state.league.best;
    c.league.roll('2027-01');
    expect(c.state.league.lp).toBe(LP.start);
    expect(c.state.league.past[0]).toMatchObject({ s: '2026-12', lp: best, lv: leagueOf(best) });
    expect(c.league.owns('paint:gold')).toBe(true);
    expect(c.state.style.paint).toBe('gold');
  });

  it('friendly matches leave LP alone, ranked ones change it', () => {
    const atk = core6(31);
    const dfn = core6(32);
    dfn.state.ships = [];
    atk.league.roll();
    const p = atk.pvp.prepare({ uid: 'D', name: 'd', stage: 6, peace: false, lp: LP.start }, dfn.pvp.defenseSide(), { friendly: true, seed: 1 });
    if (typeof p === 'string') throw new Error(p);
    const r = atk.pvp.commit(p, 'f1');
    expect(r.lp).toBeUndefined();
    expect(atk.state.league.lp).toBe(LP.start);
    const q = atk.pvp.prepare({ uid: 'D', name: 'd', stage: 6, peace: false, lp: LP.start }, dfn.pvp.defenseSide(), { seed: 2 });
    if (typeof q === 'string') throw new Error(q);
    const r2 = atk.pvp.commit(q, 'r1');
    expect(r2.win).toBe(true);
    expect(r2.lp).toBe(LP.win);
    expect(atk.state.league.lp).toBe(LP.start + LP.win);
    // 방어 측도 받은 기록으로 점수가 바뀜
    dfn.league.roll();
    const got = dfn.pvp.receive({ id: 'r1', from: 'A', fromName: 'a', t: 1, seed: q.seed, a: q.a, d: q.d, win: true, rev: false })!;
    expect(got.lp).toBe(-LP.defLoss);
    expect(dfn.state.league.lp).toBe(LP.start - LP.defLoss);
  });
});

describe('update 10: alliances', () => {
  it('validates names, tags, costs and joining', () => {
    const c = core6(41);
    expect(AllyManager.cleanTag('ab-c!d')).toBe('ABCD');
    expect(AllyManager.cleanTag('별빛연합회')).toBe('별빛연합');
    expect(c.ally.nameError('', 'AB')).toBeTruthy();
    expect(c.ally.nameError('슬라임단', 'A')).toBeTruthy();
    expect(c.ally.nameError('슬라임단', 'SLM')).toBeNull();
    const before = c.state.resources.alloy;
    expect(c.ally.payCreate()).toBe(true);
    expect(c.state.resources.alloy).toBe(before - (ALLY.createCost.alloy ?? 0));
    c.ally.refundCreate();
    expect(c.state.resources.alloy).toBe(before);
    c.ally.setJoined({ id: 'A1', name: '슬라임단', tag: 'slm', flag: 'nope' }, true, true);
    expect(c.state.ally).toMatchObject({ id: 'A1', tag: 'SLM', flag: 'stripe:4', leader: true });
    expect(c.league.owns('title:founder')).toBe(true);
    expect(c.state.achievements).toContain('allyJoin');
    expect(c.ally.createError()).toBeTruthy();
    expect(c.ally.joinError({ count: 3 })).toBeTruthy();
    const low = core6(42);
    low.state.stage = 4;
    expect(low.ally.joinError({ count: 1 })).toBeTruthy();
    expect(core6(43).ally.joinError({ count: ALLY.max })).toBeTruthy();
    // 나가면 이번 주 공격 횟수는 남음
    c.ally.rollDay();
    c.state.ally.hits = 2;
    c.ally.setLeft();
    expect(c.state.ally.id).toBeNull();
    expect(c.state.ally.hits).toBe(2);
  });

  it('war points pile up only in an alliance and flush in bounded chunks', () => {
    const c = core6(51);
    c.ally.addWar(WAR_POINTS.pvpWin);
    expect(c.state.ally.pending).toBe(0);
    c.ally.setJoined({ id: 'A', name: 'x단', tag: 'XX', flag: 'cross:1' }, false);
    c.ally.addWar(250);
    c.ally.addWar(200);
    const f = c.ally.takeFlush()!;
    expect(f.war).toBe(ALLY.warMax);
    expect(c.state.ally.pending).toBe(450 - ALLY.warMax);
    c.ally.restore(f);
    expect(c.state.ally.pending).toBe(450);
    // 함대전 승리·해적 기지도 점수
    const dfn = core6(52);
    dfn.state.ships = [];
    const p = c.pvp.prepare({ uid: 'D', name: 'd', stage: 6, peace: false }, dfn.pvp.defenseSide(), { seed: 4 });
    if (typeof p === 'string') throw new Error(p);
    c.pvp.commit(p, 'w1');
    expect(c.state.ally.pending).toBe(450 + WAR_POINTS.pvpWin);
  });

  it('boss: shared HP, daily hits, rewards for those who fought', () => {
    const c = core6(61);
    const wk = weekKey();
    expect(allyBossHp(1)).toBe(ALLY.bossBase);
    expect(allyBossHp(6)).toBeGreaterThan(allyBossHp(2));
    expect(allyBoss('2026-W01').id).not.toBe(allyBoss('2026-W02').id);
    expect(c.ally.hitError(1000)).toBeTruthy();
    c.ally.setJoined({ id: 'A', name: '보스단', tag: 'BS', flag: 'plain:0' }, true);
    const power = c.ally.hitPower();
    expect(power).toBeGreaterThan(0);
    const max = power * 2 + 10;
    const members: AllyMember[] = [{ uid: 'me', name: 'me', title: '', wk, dmg: 0, war: 0, t: 0 }];
    let left = AllyManager.bossLeft(max, members);
    const d1 = c.ally.hit(left);
    expect(d1).toBe(power);
    members[0].dmg += d1;
    left = AllyManager.bossLeft(max, members);
    expect(left).toBe(max - power);
    c.ally.hit(left);
    members[0].dmg += power;
    left = AllyManager.bossLeft(max, members);
    expect(left).toBe(10);
    // 마지막 일격은 남은 체력만큼
    const d3 = c.ally.hit(left);
    expect(d3).toBe(10);
    members[0].dmg += d3;
    expect(AllyManager.bossLeft(max, members)).toBe(0);
    expect(c.ally.hitsLeft()).toBe(0);
    expect(c.ally.hitError(5)).toBeTruthy();
    // 지난주 피해는 세지 않음
    expect(AllyManager.bossLeft(max, [{ ...members[0], wk: '2000-W01' }])).toBe(max);
    // 피해 기록과 연맹전 점수가 쌓임
    const f = c.ally.takeFlush()!;
    expect(f.dmg).toBe(power * 2 + 10);
    expect(f.war).toBeGreaterThan(0);
    // 보상은 처치 후, 피해를 준 사람만, 주마다 한 번
    expect(c.ally.claimBoss(false, 100)).toBeNull();
    expect(c.ally.claimBoss(true, 0)).toBeNull();
    const before = c.state.resources.alloy;
    const got = c.ally.claimBoss(true, 100)!;
    expect(got.alloy).toBeGreaterThan(0);
    expect(c.state.resources.alloy).toBeGreaterThan(before);
    expect(c.ally.claimBoss(true, 100)).toBeNull();
    expect(c.league.owns('title:bossSlayer')).toBe(true);
    expect(c.state.achievements).toContain('allyBoss');
    // 다음 날 다시 공격 가능
    c.ally.rollDay('2099-01-01');
    expect(c.ally.hitsLeft()).toBe(ALLY.hitsPerDay);
  });

  it('weekly war tiers pay once each, the last one grants a title', () => {
    const c = core6(71);
    c.ally.setJoined({ id: 'A', name: '전쟁단', tag: 'WAR', flag: 'plain:0' }, false);
    expect(c.ally.tiersReached(0)).toBe(0);
    expect(c.ally.tiersReached(WAR_TIERS[1].score)).toBe(2);
    expect(c.ally.claimTiers(WAR_TIERS[0].score - 1, '2026-W50')).toBeNull();
    const g1 = c.ally.claimTiers(WAR_TIERS[0].score, '2026-W50')!;
    expect(g1.alloy).toBeGreaterThan(0);
    expect(c.ally.claimTiers(WAR_TIERS[0].score, '2026-W50')).toBeNull();
    const g2 = c.ally.claimTiers(WAR_TIERS[2].score, '2026-W50')!;
    expect(g2.alloy).toBeGreaterThan(g1.alloy!);
    expect(c.ally.tiersClaimed('2026-W50')).toBe(3);
    expect(c.league.owns('title:warHero')).toBe(true);
    // 새 주에는 처음부터
    expect(c.ally.tiersClaimed('2026-W51')).toBe(0);
    expect(c.ally.claimTiers(WAR_TIERS[0].score, '2026-W51')).not.toBeNull();
  });

  it('league, style and alliance survive save/load, prestige, and forged saves are cleaned', () => {
    const c = core6(81);
    c.league.roll('2026-12');
    while (c.league.league() < 1) c.league.onBattle('atk', true, 5000);
    c.league.setPaint('silver');
    c.league.setFlag('chevron:3');
    c.league.setTitle('silver');
    c.ally.setJoined({ id: 'ALLY1', name: '저장단', tag: 'SV', flag: 'cross:2' }, true, true);
    c.ally.addWar(40);
    const loaded = SaveManager.parse(SaveManager.serialize(c.state))!;
    expect(loaded.league.lp).toBe(c.state.league.lp);
    expect(loaded.style).toMatchObject({ paint: 'silver', flag: 'chevron:3', title: 'silver' });
    expect(loaded.ally).toMatchObject({ id: 'ALLY1', tag: 'SV', leader: true, pending: 40 });
    // 새로운 시작에도 그대로
    const next = c.prestige.makeNextState(null, 9);
    expect(next.league.lp).toBe(c.state.league.lp);
    expect(next.style.paint).toBe('silver');
    expect(next.ally.id).toBe('ALLY1');
    // 옛 저장과 위조된 저장
    const old = JSON.parse(SaveManager.serialize(c.state));
    delete old.state.league;
    delete old.state.style;
    delete old.state.ally;
    const o = SaveManager.parse(JSON.stringify(old))!;
    expect(o.league.lp).toBe(LP.start);
    expect(o.style.paint).toBeNull();
    expect(o.ally.id).toBeNull();
    old.state.style = { paint: 'prism', flag: 'crown:1', title: 'diamond', owned: ['title:nope', 'paint:gold', 'paint:gold'] };
    old.state.league = { season: 'x', lp: -50, best: 1e9, wins: 'a', past: [{ s: 1 }] };
    old.state.ally = { id: 7, leader: true, pending: 1e9, hits: -3 };
    const bad = SaveManager.parse(JSON.stringify(old))!;
    expect(bad.style.paint).toBeNull();
    expect(bad.style.flag).toBe('stripe:4');
    expect(bad.style.title).toBeNull();
    expect(bad.style.owned).toEqual(['paint:gold']);
    expect(bad.league.season).toBe('');
    expect(bad.league.lp).toBe(0);
    expect(bad.league.past).toEqual([]);
    expect(bad.ally.id).toBeNull();
    expect(bad.ally.leader).toBe(false);
    expect(bad.ally.pending).toBe(5000);
    expect(bad.ally.hits).toBe(0);
    expect(validFlag('star:3')).toBe('star:3');
    expect(validFlag('star:-1')).toBeNull();
  });
});
