import type { GameCore } from '../core/game';
import { CHALLENGES, CHALLENGE_ORDER, PERKS, PERK_ORDER, PRESTIGE_STAGE, type ChallengeId } from '../data/prestige';
import { STAGES } from '../data/planets';
import { STORIES } from '../data/story';
import { fmtTime } from '../data/resources';
import { esc, ic } from './util';

/** 별의 씨앗 탭을 보여 줄지 */
export function seedsTabVisible(core: GameCore): boolean {
  const m = core.state.meta;
  return core.state.stage >= 5 || m.runs > 0 || m.seeds > 0 || m.bestStage >= 5;
}

function challengeCard(core: GameCore): string {
  const c = core.state.challenge;
  if (!c) return '';
  const def = CHALLENGES[c.id];
  const left = core.prestige.timeLeft();
  const status = c.done ? '<span class="tag g">성공</span>' : c.failed ? '<span class="tag r">실패</span>' : '<span class="tag y">도전 중</span>';
  const prog = Math.min(1, core.state.stage / def.goal);
  return `<div class="card chal"><div class="row" style="justify-content:space-between"><span class="tt">${ic(def.icon)} 도전: ${esc(def.name)}</span>${status}</div>
    <div class="ds">${esc(def.desc)}</div><div class="meta">규칙: ${esc(def.rule)}</div>
    <div class="kv"><span>목표</span><span>${def.goal}단계 · ${esc(STAGES[def.goal - 1].name)} (지금 ${core.state.stage}단계)</span></div>
    <div class="pbar gold"><i style="width:${(prog * 100).toFixed(0)}%"></i></div>
    ${left !== null && !c.done && !c.failed ? `<div class="kv"><span>남은 시간</span><span style="color:${left < 300 ? 'var(--red)' : 'var(--gold)'}">${fmtTime(left)}</span></div>` : ''}
    <div class="meta">보상: 별의 씨앗 ${core.state.meta.challenges.includes(c.id) && !c.done ? Math.ceil(def.reward / 3) + ' (이미 해낸 도전)' : def.reward}</div></div>`;
}

/** 화면 왼쪽 도전 표시 — 진행 중일 때만 */
export function challengeChip(core: GameCore): string {
  const c = core.state.challenge;
  if (!c || c.done) return '';
  const def = CHALLENGES[c.id];
  if (c.failed) return `${ic(def.icon)}<div><b>도전 실패</b> · ${esc(def.name)}<div class="meta">규칙은 그대로예요 — 다음에 다시 도전해요</div></div>`;
  const left = core.prestige.timeLeft();
  return `${ic(def.icon)}<div><b>도전: ${esc(def.name)}</b><div class="meta">목표 ${def.goal}단계 (지금 ${core.state.stage})${left !== null ? ` · <span style="color:${left < 300 ? 'var(--red)' : 'var(--gold)'}">${fmtTime(left)}</span>` : ''}</div></div>`;
}

/** 문명 패널 — 별의 씨앗 탭 */
export function renderSeeds(core: GameCore, sel: ChallengeId | null): string {
  const st = core.state;
  const m = st.meta;
  const pm = core.prestige;
  const gain = pm.seeds();
  const can = pm.canPrestige();
  let h = `<div class="card seeds"><div class="row" style="justify-content:space-between"><span class="tt">${ic('star')} 별의 씨앗</span><span class="seedn">${m.seeds}</span></div>
    <div class="meta">지금까지 ${m.earned}개 · 새로운 시작 ${m.runs}번 · 최고 ${m.bestStage}단계</div>
    <div class="ds">문명을 별빛으로 돌려보내면 별의 씨앗을 얻어요. 씨앗으로 산 영구 보너스는 다시 시작해도 사라지지 않아요.</div></div>`;
  h += challengeCard(core);
  // 환생
  h += `<div class="sect">새로운 시작</div><div class="card"><div class="kv"><span>지금 시작하면 받는 씨앗</span><span style="color:var(--gold)">+${gain.total}</span></div>
    ${gain.parts.map((p) => `<div class="kv meta"><span>${esc(p.label)}</span><span>+${p.n}</span></div>`).join('')}
    ${can ? '' : `<div class="ds" style="color:var(--amber)">${ic('lock')} ${PRESTIGE_STAGE}단계(${esc(STAGES[PRESTIGE_STAGE - 1].name)})에 도달하면 새로 시작할 수 있어요.</div>`}
    <div class="ds">남는 것: 별의 씨앗·영구 보너스, 슬라임 도감, 업적, 본 이야기, 설정<br>사라지는 것: 행성·건물·자원·슬라임·연구·은하 (새 은하에서 처음부터)</div>
    <div class="sect">도전 모드 <span class="meta">· 고르면 특별한 규칙으로 시작해요</span></div>
    <div class="chips"><button class="chip ${!sel ? 'on' : ''}" data-a="pchal" data-v="">일반</button>${CHALLENGE_ORDER.map((id) => {
      const d = CHALLENGES[id];
      const done = m.challenges.includes(id);
      return `<button class="chip ${sel === id ? 'on' : ''}" data-a="pchal" data-v="${id}">${ic(d.icon)} ${esc(d.name)}${done ? ' ✓' : ''}</button>`;
    }).join('')}</div>
    ${sel ? `<div class="ds" style="margin-top:6px"><b>${esc(CHALLENGES[sel].name)}</b> — ${esc(CHALLENGES[sel].desc)}<br><span class="meta">목표 ${CHALLENGES[sel].goal}단계 · 보상 별의 씨앗 ${m.challenges.includes(sel) ? Math.ceil(CHALLENGES[sel].reward / 3) + ' (다시 하기)' : CHALLENGES[sel].reward}</span></div>` : ''}
    <div class="btnrow"><button class="btn small ${can ? 'gold' : ''}" data-a="prestige" ${can ? '' : 'disabled'}>${ic('star')} 별빛으로 돌아가기 · 새로운 시작</button></div></div>`;
  // 영구 보너스
  h += `<div class="sect">영구 보너스</div>`;
  for (const id of PERK_ORDER) {
    const d = PERKS[id];
    const lv = pm.perk(id);
    const cost = pm.perkCost(id);
    const pips = Array.from({ length: d.max }, (_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('');
    h += `<div class="card perk"><div class="row" style="justify-content:space-between"><span class="tt">${ic(d.icon)} ${esc(d.name)}</span><span class="pips">${pips}</span></div>
      <div class="ds">${esc(d.desc)}</div><div class="meta">지금: ${esc(d.effect(lv))}${cost != null ? ` → 다음: ${esc(d.effect(lv + 1))}` : ''}</div>
      <div class="btnrow" style="justify-content:flex-end">${cost != null ? `<button class="btn small ${m.seeds >= cost ? 'primary' : ''}" data-a="perk" data-v="${id}" ${m.seeds >= cost ? '' : 'disabled'}>${ic('star')} ${cost}</button>` : '<span class="tag g">최대</span>'}</div></div>`;
  }
  // 이야기 다시 보기
  const seen = m.stories.filter((s) => STORIES[s]);
  if (seen.length) {
    h += `<div class="sect">이야기 다시 보기</div><div class="chips">${seen.map((s) => `<button class="chip" data-a="story" data-v="${s}">${esc(STORIES[s].title)}</button>`).join('')}</div>`;
  }
  return h;
}
