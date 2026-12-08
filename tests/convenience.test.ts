import { describe, expect, it, beforeAll, afterAll } from 'vitest';
import { GameCore } from '../src/core/game';
import { SaveManager } from '../src/core/save';
import { BUILDINGS } from '../src/data/buildings';
import { GRID } from '../src/core/managers/planet';
import { setLang, t, trText, trHTML, getLang, josa } from '../src/ui/i18n';
import { Notifier } from '../src/ui/notify';
import type { UI } from '../src/ui/ui';

beforeAll(() => {
  const store = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  };
});

describe('convenience: language, notifications, settings', () => {
  afterAll(() => setLang('ko'));

  it('translates UI strings and patterns only in English mode', () => {
    setLang('ko');
    expect(t('건설 메뉴를 열어요')).toBe('건설 메뉴를 열어요');
    expect(trText('+1.5K/초')).toBe('+1.5K/초');
    expect(t('{name}을(를) 골라요', { name: '채집 오두막' })).toBe('채집 오두막을 골라요');
    expect(t('{name}을(를) 골라요', { name: '슬라임 둥지' })).toBe('슬라임 둥지를 골라요');
    expect(josa('정착지(으)로 · 마을(으)로 · 도시(으)로 · 별이(가)')).toBe('정착지로 · 마을로 · 도시로 · 별이');
    setLang('en');
    expect(getLang()).toBe('en');
    expect(t('건설 메뉴를 열어요')).toBe('Open the Build menu');
    expect(t('{name}을(를) 지으면 슬라임을 더 맞이할 수 있어요', { name: 'Slime Nest' })).toBe('Build a Slime Nest to welcome more slimes');
    expect(trText('  +1.5K/초 ')).toBe('  +1.5K/s ');
    expect(trText('3단계')).toBe('Stage 3');
    expect(trHTML('<div class="x" title="3단계"><b>3단계</b> abc</div>')).toBe('<div class="x" title="Stage 3"><b>Stage 3</b> abc</div>');
    // 사전에 없는 문장은 그대로
    expect(trText('사전에 없는 아주 특별한 문장')).toBe('사전에 없는 아주 특별한 문장');
    setLang('ko');
  });

  it('settings survive validation and reject unknown values', () => {
    const core = new GameCore();
    const s = JSON.parse(JSON.stringify(core.state));
    s.settings = { ...s.settings, lang: 'en', notify: true, sfx: 9, particles: 'ultra' };
    const v = SaveManager.validate(s)!;
    expect(v.settings.lang).toBe('en');
    expect(v.settings.notify).toBe(true);
    expect(v.settings.sfx).toBe(1);
    expect(v.settings.particles).toBe('high');
    s.settings = { lang: 'jp' };
    const w = SaveManager.validate(s)!;
    expect(w.settings.lang).toBe('ko');
    expect(w.settings.notify).toBe(false);
    expect(w.settings.story).toBe(true);
  });

  it('plans notifications for buildings under construction', () => {
    const core = new GameCore();
    const p = core.planets.active;
    for (const r of Object.keys(core.state.resources)) (core.state.resources as Record<string, number>)[r] = core.res.cap(r as never);
    let placed = null;
    for (let y = 0; y < GRID && !placed; y++) for (let x = 0; x < GRID && !placed; x++) if (!core.buildings.canPlace(BUILDINGS.forager, p, x, y)) placed = core.buildings.place('forager', x, y);
    expect(placed).toBeTruthy();
    expect(placed!.progress).toBeLessThan(1);
    // 시작 단계 건물은 몇 초면 지어져 알림 대상(5초 초과)이 아님 — 긴 건물처럼 바꿔서 확인
    const oldBt = BUILDINGS.forager.buildTime;
    expect(new Notifier({ core } as unknown as UI).plan().find((x) => x.body.includes(BUILDINGS.forager.name))).toBeUndefined();
    BUILDINGS.forager.buildTime = 120;
    const n = new Notifier({ core } as unknown as UI);
    const plan = n.plan();
    const bt = BUILDINGS.forager.buildTime * core.prestige.buildMult();
    const hit = plan.find((x) => x.body.includes(BUILDINGS.forager.name));
    expect(hit).toBeTruthy();
    expect(Math.abs(hit!.at - bt)).toBeLessThan(1);
    // 반쯤 지었으면 남은 시간도 반
    placed!.progress = 0.5;
    const hit2 = n.plan().find((x) => x.body.includes(BUILDINGS.forager.name));
    expect(Math.abs(hit2!.at - bt / 2)).toBeLessThan(1);
    // 끝난 건물은 알림 없음
    placed!.progress = 1;
    expect(n.plan().find((x) => x.body.includes(BUILDINGS.forager.name))).toBeUndefined();
    BUILDINGS.forager.buildTime = oldBt;
  });
});
