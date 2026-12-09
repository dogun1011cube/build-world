/**
 * 함대전 탭 — 함대·방어 준비, 친구 공격, 전적과 다시보기·복수.
 * 네트워크는 OnlineHub(Social)를 통해서 하고, 게임 계산은 core.pvp가 해요.
 */
import type { OnlineHub } from './online';
import type { BattleRecord } from '../core/state';
import { noteText, type Foe, type PreparedBattle } from '../core/managers/pvp';
import { sidePower, weaponMix } from '../core/battle';
import { BATTLE, CAPTAIN, FORMATIONS, FORMATION_ORDER, PVP, type Formation } from '../data/battle';
import { GROUPS } from '../data/frontier';
import { SLIMES } from '../data/slimes';
import { TRAITS } from '../data/life';
import { STAGES } from '../data/planets';
import { fmt, type ResourceId } from '../data/resources';
import { playBattle, scoutHTML } from './battleanim';
import type { PvpPublic } from '../cloud/social';
import { FLAG_COLORS, FLAG_ORDER, FLAG_PATTERNS, LEAGUES, LP, PAINTS, PAINT_ORDER, TITLES, TITLE_ORDER, seasonKey, seasonName, seasonRank, type FlagPattern, type PaintId, type TitleId } from '../data/league';
import { flagImg, flagURL, leagueBadge, titleTag } from './flag';
import { costHTML, esc, ic, resName } from './util';

function ago(t: number): string {
  const s = Math.max(0, (Date.now() - t) / 1000);
  if (s < 60) return '방금';
  if (s < 3600) return `${Math.floor(s / 60)}분 전`;
  if (s < 86400) return `${Math.floor(s / 3600)}시간 전`;
  return `${Math.floor(s / 86400)}일 전`;
}

export class BattleHub {
  /** 공격에 쓸 편대 (0 = 모든 대기 전투함) */
  group = 0;
  /** 아직 확인하지 않은 받은 공격 */
  fresh = 0;

  constructor(private hub: OnlineHub) {}

  get core() {
    return this.hub.core;
  }

  get pvp() {
    return this.core.pvp;
  }

  get ui() {
    return this.hub.ui;
  }

  /** 프로필에 함께 올릴 방어 정보 */
  publicInfo(): PvpPublic {
    const side = this.pvp.defenseSide();
    this.core.league.roll();
    const st = this.core.state;
    return {
      def: JSON.stringify(side),
      dpow: sidePower(side),
      peace: this.pvp.st.peace,
      season: st.league.season,
      lp: st.league.lp,
      rlp: seasonRank(st.league.season, st.league.lp),
      title: st.style.title ?? '',
      flag: st.style.flag,
      paint: st.style.paint ?? '',
      ally: st.ally.id ?? '',
      allyTag: st.ally.id ? st.ally.tag : '',
    };
  }

  // ───────── 받은 공격 ─────────

  async checkIncoming(): Promise<void> {
    let list;
    try {
      list = await this.hub.social.battles();
    } catch (e) {
      console.warn('[pvp] battles', e);
      return;
    }
    let got = 0;
    for (const b of list) {
      let a: unknown = null;
      let d: unknown = null;
      try {
        a = JSON.parse(b.a);
        d = JSON.parse(b.d);
      } catch {
        /* 잘못된 기록은 버림 */
      }
      const rec = this.pvp.receive({ ...b, a, d });
      try {
        await this.hub.social.clearBattle(b.id);
      } catch (e) {
        console.warn('[pvp] clear', e);
      }
      if (!rec) continue;
      got++;
      this.fresh++;
      const kind = rec.friendly ? '친선전을 걸어왔어요' : rec.rev ? '복수하러 왔어요' : '함대를 보내 왔어요';
      const g = Object.entries(rec.gains)
        .filter(([, v]) => (v as number) > 0)
        .map(([k, v]) => `${resName(k as ResourceId)} +${fmt(v as number)}`)
        .join(', ');
      this.core.toast({
        text: `${rec.foeName}님이 ${kind} — ${rec.win ? '방어 성공!' : '방어 실패'}${g ? ` 보상: ${g}` : ''} (우편함에서 다시보기)`,
        kind: rec.win ? 'good' : 'warn',
        icon: 'ship',
      });
    }
    if (got) this.core.save();
  }

  // ───────── 공격 ─────────

  private foeOf(uid: string): Foe | null {
    const p = this.hub.friendInfo.get(uid);
    const f = this.hub.st.friends.find((x) => x.uid === uid);
    if (!p) return null;
    return { uid, name: p.name || f?.name || '?', stage: p.stage, peace: p.peace };
  }

  /** 버튼 옆에 보여 줄, 지금 공격할 수 없는 이유 */
  quickError(uid: string, friendly = false): string | null {
    const foe = this.foeOf(uid);
    if (!foe) return '프로필을 불러오는 중이에요';
    return this.pvp.attackError(foe, { group: this.group, friendly });
  }

  async attack(uid: string, opts: { rev?: boolean; friendly?: boolean; name?: string } = {}) {
    const p = await this.hub.run(() => this.hub.social.profile(uid, false, true));
    if (p === undefined) return;
    if (!p) {
      this.core.toast({ text: '상대가 프로필을 숨겼어요', kind: 'warn' });
      return;
    }
    let def: unknown = null;
    try {
      def = p.def ? JSON.parse(p.def) : null;
    } catch {
      def = null;
    }
    if (!def) {
      this.core.toast({ text: '상대가 아직 방어 정보를 올리지 않았어요 (새 버전에서 접속해야 해요)', kind: 'warn' });
      return;
    }
    const foe: Foe = { uid, name: p.name, stage: p.stage, peace: p.peace, lp: p.season === seasonKey() ? p.lp : LP.start };
    const prep = this.pvp.prepare(foe, def, { group: this.group, rev: opts.rev, friendly: opts.friendly });
    if (typeof prep === 'string') {
      this.core.toast({ text: prep, kind: 'warn' });
      return;
    }
    const left = this.pvp.attacksLeft(uid);
    const title = opts.friendly ? '친선전' : opts.rev ? '복수전' : '함대 출격';
    this.ui.modal({
      key: 'pvpgo',
      html: `<h3>${opts.friendly ? 'FRIENDLY MATCH' : 'FLEET BATTLE'}</h3><h1>${esc(p.name)}님에게 ${title}</h1>${scoutHTML(prep.a, prep.d)}
        <p class="meta">${opts.friendly ? '친선전은 보상도, 하루 횟수도 없어요.' : `${opts.rev ? '복수전 — 보상 ×1.3, 하루 횟수를 쓰지 않아요.' : `오늘 이 상대에게 남은 공격 ${left}/${PVP.perTarget}번.`} 이겨도 상대의 자원은 줄지 않고, 보상은 게임이 줘요.`}</p>
        <div class="btnrow"><button class="btn" data-a="mclose">취소</button><button class="btn gold" data-a="pvpgo">${ic('ship')} 출격!</button></div>`,
      onAction: (a) => {
        if (a === 'pvpgo') void this.launch(prep);
        return true;
      },
    });
  }

  private async launch(prep: PreparedBattle) {
    const id = await this.hub.run(() =>
      this.hub.social.sendBattle({
        to: prep.foe.uid,
        fromName: this.hub.st.name || '개척자',
        seed: prep.seed,
        a: JSON.stringify(prep.a),
        d: JSON.stringify(prep.d),
        win: prep.result.win,
        rev: prep.rev,
        friendly: prep.friendly,
      }),
    );
    if (!id) return;
    const rec = this.pvp.commit(prep, id);
    this.core.save();
    this.ui.app.sfx.play('launch');
    playBattle(this.ui, rec, { result: prep.result, role: 'atk' });
    this.hub.changed();
  }

  replay(id: string) {
    const rec = this.pvp.st.log.find((r) => r.id === id);
    if (!rec) return;
    const rev = this.pvp.canRevenge(rec) && this.hub.status() === 'ok';
    playBattle(this.ui, rec, {
      role: rec.role,
      title: 'REPLAY',
      extra: rev ? `<button class="btn small danger" data-a="pvprev" data-v="${esc(rec.id)}">복수하기</button>` : '',
      onAction: (a, v) => {
        if (a === 'pvprev') this.revenge(v);
        return true;
      },
    });
  }

  revenge(id: string) {
    const rec = this.pvp.st.log.find((r) => r.id === id);
    if (!rec || !this.pvp.canRevenge(rec)) return;
    void this.attack(rec.foe, { rev: true, name: rec.foeName });
  }

  // ───────── 동작 ─────────

  act(a: string, v: string): boolean {
    switch (a) {
      case 'pvpgroup':
        this.group = Math.max(0, Math.min(GROUPS, +v | 0));
        this.hub.changed();
        return true;
      case 'pvpform':
        this.pvp.setForm(v as Formation);
        this.hub.changed();
        return true;
      case 'pvpdform':
        this.pvp.setForm(v as Formation, true);
        this.hub.changed();
        return true;
      case 'pvpdgroup':
        this.pvp.setDefGroup(+v | 0);
        this.hub.changed();
        return true;
      case 'pvpdecoy':
        this.pvp.buildDecoy();
        this.hub.changed();
        return true;
      case 'pvppeace': {
        const on = !this.pvp.st.peace;
        const err = this.pvp.setPeace(on);
        if (err) this.core.toast({ text: err, kind: 'warn' });
        else {
          this.core.toast({ text: on ? '평화 모드를 켰어요 — 공격하지도 받지도 않아요' : '평화 모드를 껐어요', kind: 'info' });
          void this.hub.publish();
        }
        this.hub.changed();
        return true;
      }
      case 'pvpatk':
        void this.attack(v);
        return true;
      case 'pvpfriendly':
        void this.attack(v, { friendly: true });
        return true;
      case 'pvpreplay':
        this.replay(v);
        return true;
      case 'pvprev':
        this.revenge(v);
        return true;
      case 'pvpstyle':
        this.styleModal();
        return true;
    }
    return false;
  }

  // ───────── 치장 ─────────

  /** 함선 색·깃발·칭호 고르기 */
  styleModal() {
    const lg = this.core.league;
    const sty = this.core.state.style;
    const [fp, fc] = sty.flag.split(':');
    const lock = (league?: number) => (league != null ? `${LEAGUES[league].name} 리그 도달` : '');
    const paints = [`<button class="chip ${!sty.paint ? 'on' : ''}" data-a="stpaint" data-v="">기본</button>`]
      .concat(
        PAINT_ORDER.map((p) => {
          const own = lg.owns(`paint:${p}`);
          return `<button class="chip swatch ${sty.paint === p ? 'on' : ''}" data-a="stpaint" data-v="${p}" ${own ? '' : `disabled title="${esc(lock(PAINTS[p].league))}"`}><i style="background:${PAINTS[p].color}"></i>${esc(PAINTS[p].name)}${own ? '' : ' 🔒'}</button>`;
        }),
      )
      .join('');
    const patterns = FLAG_ORDER.map((f) => {
      const own = lg.owns(`flag:${f}`);
      return `<button class="chip ${fp === f ? 'on' : ''}" data-a="stflag" data-v="${f}" ${own ? '' : `disabled title="${esc(lock(FLAG_PATTERNS[f].league))}"`}><img class="flag" src="${flagURL(`${f}:${fc}`, 1)}" alt=""> ${esc(FLAG_PATTERNS[f].name)}${own ? '' : ' 🔒'}</button>`;
    }).join('');
    const colors = FLAG_COLORS.map((c, i) => `<button class="chip swatch ${String(i) === fc ? 'on' : ''}" data-a="stcolor" data-v="${i}" title="색 ${i + 1}"><i style="background:${c}"></i></button>`).join('');
    const titles = [`<button class="chip ${!sty.title ? 'on' : ''}" data-a="sttitle" data-v="">칭호 없음</button>`]
      .concat(
        TITLE_ORDER.map((t) => {
          const own = lg.owns(`title:${t}`);
          return `<button class="chip ${sty.title === t ? 'on' : ''}" data-a="sttitle" data-v="${t}" ${own ? '' : 'disabled'} title="${esc(TITLES[t].how)}">${esc(TITLES[t].name)}${own ? '' : ' 🔒'}</button>`;
        }),
      )
      .join('');
    this.ui.modal({
      key: 'pvpstyle',
      cls: 'stylebox',
      html: `<h3>COSMETICS</h3><h1>치장</h1>
        <div class="stylepre">${flagImg(sty.flag, 4)}<div><b>${esc(this.hub.st.name || '개척자')}</b>${titleTag(sty.title)}<div class="meta">함대전·순위표·연맹에서 보여요. 능력치는 바뀌지 않아요.</div></div></div>
        <div class="sect">함선 색</div><div class="chips">${paints}</div>
        <div class="sect">깃발 무늬</div><div class="chips">${patterns}</div>
        <div class="sect">깃발 색</div><div class="chips">${colors}</div>
        <div class="sect">칭호</div><div class="chips">${titles}</div>
        <p class="meta">🔒 치장은 시즌 리그에 오르거나 연맹 활동으로 얻어요. 한 번 얻으면 시즌이 바뀌어도 남아요.</p>
        <div class="btnrow"><button class="btn primary" data-a="mclose">닫기</button></div>`,
      onAction: (a, v) => {
        let ok = false;
        if (a === 'stpaint') ok = lg.setPaint((v as PaintId) || null);
        else if (a === 'stflag') ok = lg.setFlag(`${v as FlagPattern}:${fc}`);
        else if (a === 'stcolor') ok = lg.setFlag(`${fp}:${v}`);
        else if (a === 'sttitle') ok = lg.setTitle((v as TitleId) || null);
        else return true;
        if (ok) {
          this.hub.dirtyProfile();
          this.styleModal();
          this.hub.changed();
        }
        return false;
      },
    });
  }

  /** 시즌 카드 */
  private seasonCard(): string {
    const lg = this.core.league;
    lg.roll();
    const st = this.core.state.league;
    const lv = lg.league();
    const pr = lg.progress();
    const past = st.past[0];
    return `<div class="card pvpcard season"><div class="row" style="justify-content:space-between;align-items:center"><span class="tt">${ic('trophy')} ${esc(seasonName(st.season))}</span>${leagueBadge(lv, st.lp)}</div>
      <div class="pbar"><i style="width:${Math.round(pr.frac * 100)}%;background:${LEAGUES[lv].color}"></i></div>
      <div class="meta">${pr.next != null ? `${LEAGUES[lv + 1].name}까지 ${pr.next - st.lp}점` : '최고 리그예요!'} · 이번 시즌 ${st.wins}승 ${st.losses}패 · 최고 ${st.best}점${past ? ` · 지난 시즌 ${LEAGUES[past.lv].name}` : ''}</div>
      <div class="meta">이기면 점수가 오르고(강한 상대일수록 더), 지면 내려가요. 친선전은 그대로예요. 달이 바뀌면 새 시즌이 시작돼요.</div>
      <div class="btnrow"><button class="btn small" data-a="pvpstyle">${flagImg(this.core.state.style.flag, 1)} 치장 (색·깃발·칭호)</button></div></div>`;
  }

  onInput(a: string, t: HTMLInputElement | HTMLSelectElement): boolean {
    if (a !== 'pvpcap') return false;
    this.pvp.setCaptain(t.value ? Number(t.value) : null);
    this.hub.changed();
    return true;
  }

  // ───────── 화면 ─────────

  render(): string {
    const st = this.pvp.st;
    if (!this.pvp.unlocked)
      return `<div class="card"><div class="tt">${ic('ship')} 함대전</div><div class="ds">${esc(this.pvp.lockText())}.</div>
        <div class="ds">친구의 행성 방어(포탑·방어 함대·미끼 위성)를 상대로 함대를 보내 겨뤄요. 진형과 무기 상성, 슬라임 함장이 승부를 가르고, 이기면 게임이 보상을 줘요 — 상대의 자원은 줄지 않아요.</div></div>`;
    this.pvp.rollDay();
    const atk = this.pvp.attackSide(this.group);
    const def = this.pvp.defenseSide();
    const chip = (act: string, v: string | number, label: string, on: boolean, title = '') => `<button class="chip ${on ? 'on' : ''}" data-a="${act}" data-v="${v}" ${title ? `title="${esc(title)}"` : ''}>${label}</button>`;
    const forms = (act: string, cur: Formation) => `<div class="chips">${FORMATION_ORDER.map((f) => chip(act, f, FORMATIONS[f].name, f === cur, FORMATIONS[f].desc)).join('')}</div><div class="meta">${esc(FORMATIONS[cur].desc)}</div>`;
    const groupN = (g: number) => this.core.fleet.groupShips(g).length;
    const cap = this.pvp.captain();
    const slimes = [...this.core.state.slimes].sort((p, q) => q.level - p.level || q.evo - p.evo).slice(0, 60);

    let h = this.seasonCard();
    h += `<div class="card pvpcard"><div class="tt">${ic('ship')} 공격 함대 <span class="meta" style="float:right">전력 ${fmt(sidePower(atk))}</span></div>
      <div class="meta">출격 편대</div><div class="chips">${chip('pvpgroup', 0, `전체 ${groupN(0)}`, this.group === 0)}${Array.from({ length: GROUPS }, (_, i) => chip('pvpgroup', i + 1, `${i + 1}편대 ${groupN(i + 1)}`, this.group === i + 1)).join('')}</div>
      <div class="meta">${atk.units.length ? `${atk.units.length}척 · ${esc(weaponMix(atk))}` : '대기 중인 전투함이 없어요 — 함대 탭에서 편대를 정하거나 전투함을 만드세요'}</div>
      <div class="meta" style="margin-top:6px">공격 진형</div>${forms('pvpform', st.form)}
      <div class="meta" style="margin-top:6px">함장 슬라임 (공격·방어 모두)</div>
      <select data-a="pvpcap"><option value="">함장 없음</option>${slimes.map((s) => `<option value="${s.id}" ${st.captain === s.id ? 'selected' : ''}>${esc(SLIMES[s.species].name)} '${esc(s.name)}' Lv.${s.level} · ${esc(TRAITS[s.trait].name)}</option>`).join('')}</select>
      <div class="meta">${cap ? `${esc(TRAITS[cap.trait].name)}: ${esc(CAPTAIN[cap.trait].text)} · 레벨·진화 보너스 +${Math.round((Math.min(0.25, cap.lv * 0.005) + cap.evo * 0.04) * 100)}%` : '성격마다 다른 전투 보너스를 줘요'}</div>
      <div class="meta">무기 상성: 레이저 → 전투기 → 미사일 → 레이저 (강한 쪽 피해 ×1.35)</div></div>`;

    const towers = def.units.filter((u) => u.k === 'tower').length;
    const dships = def.units.filter((u) => u.k === 'ship').length;
    const decoyErr = this.pvp.decoyError();
    const wait = this.pvp.peaceWait();
    h += `<div class="card pvpcard"><div class="tt">${ic('shield')} 방어 준비 <span class="meta" style="float:right">전력 ${fmt(sidePower(def))}</span></div>
      <div class="meta">포탑 ${towers} · 방어 함선 ${dships} · 미끼 위성 ${st.decoys}/${BATTLE.maxDecoys} — 2분마다 프로필에 올라가요</div>
      <div class="meta" style="margin-top:6px">방어 함대</div><div class="chips">${chip('pvpdgroup', 0, '모든 전투함', st.defGroup === 0)}${Array.from({ length: GROUPS }, (_, i) => chip('pvpdgroup', i + 1, `${i + 1}편대`, st.defGroup === i + 1)).join('')}</div>
      <div class="meta" style="margin-top:6px">방어 진형</div>${forms('pvpdform', st.defForm)}
      <div class="row" style="justify-content:space-between;align-items:center;margin-top:6px"><div><b>미끼 위성</b><div class="meta">적의 포화를 끌어당겨요 (내구 ${fmt(this.pvp.decoyHp())})</div></div>
        <button class="btn small" data-a="pvpdecoy" ${st.decoys >= BATTLE.maxDecoys ? 'disabled' : ''} ${decoyErr ? `title="${esc(decoyErr)}"` : ''}>띄우기</button></div>
      ${st.decoys < BATTLE.maxDecoys ? costHTML(this.core, this.pvp.decoyCost()) : ''}
      <div class="row" style="justify-content:space-between;align-items:center;margin-top:8px"><div><b>평화 모드 ${st.peace ? '<span class="tag peace">켜짐</span>' : ''}</b><div class="meta">켜면 공격하지도 공격받지도 않아요${!st.peace && wait > 0 ? ` · ${Math.ceil(wait / 3600_000)}시간 뒤에 켤 수 있어요` : ''}</div></div>
        <button class="btn small ${st.peace ? 'gold' : ''}" data-a="pvppeace" ${!st.peace && wait > 0 ? 'disabled' : ''}>${st.peace ? '끄기' : '켜기'}</button></div></div>`;

    h += `<div class="sect">공격할 친구 <span class="meta">· 오늘 보상 ${Math.min(st.rewarded, PVP.rewardedAttacks)}/${PVP.rewardedAttacks}</span></div>`;
    if (!this.hub.st.friends.length) h += `<div class="card"><div class="ds">친구 탭에서 친구를 먼저 추가하세요.</div></div>`;
    for (const f of this.hub.st.friends) {
      const p = this.hub.friendInfo.get(f.uid);
      const err = this.quickError(f.uid);
      const left = this.pvp.attacksLeft(f.uid);
      const fErr = p ? this.pvp.attackError({ uid: f.uid, name: p.name, stage: p.stage, peace: p.peace }, { group: this.group, friendly: true }) : '불러오는 중';
      const plv = p && p.season === seasonKey() ? this.core.league.league(p.lp) : 0;
      h += `<div class="card friend"><div class="row" style="justify-content:space-between"><span class="tt">${p?.flag ? flagImg(p.flag, 1) + ' ' : ''}${p?.allyTag ? `<span class="atag">[${esc(p.allyTag)}]</span>` : ''}${esc(f.name)} ${p ? leagueBadge(plv) : ''} ${p?.peace ? '<span class="tag peace">평화</span>' : ''}</span><span class="meta">방어 전력 ${p?.dpow ? fmt(p.dpow) : '?'}</span></div>
        <div class="meta">${p ? `${p.stage}단계 ${esc(STAGES[p.stage - 1].name)}${p.stage < PVP.minStage ? ' · 초반 보호 중' : ''} · 오늘 남은 공격 ${left}/${PVP.perTarget}` : p === null ? '프로필을 숨겼어요' : '불러오는 중…'}</div>
        ${err ? `<div class="meta" style="color:var(--orange,#ffb347)">${esc(err)}</div>` : ''}
        <div class="btnrow"><button class="btn small gold" data-a="pvpatk" data-v="${f.uid}" ${err || !p || this.hub.busy ? 'disabled' : ''}>${ic('ship')} 공격</button><button class="btn small" data-a="pvpfriendly" data-v="${f.uid}" ${fErr || this.hub.busy ? 'disabled' : ''} title="보상 없는 연습 경기">친선전</button></div></div>`;
    }

    const s = this.core.state.stats;
    h += `<div class="sect">전적</div><div class="card"><div class="kv"><span>공격</span><span>${s.pvpWins ?? 0}승 ${s.pvpLosses ?? 0}패</span></div><div class="kv"><span>방어</span><span>${s.pvpDefWins ?? 0}승 ${s.pvpDefLosses ?? 0}패</span></div><div class="kv"><span>복수</span><span>${s.pvpRevenge ?? 0}번</span></div></div>`;
    h += this.renderLog(st.log);
    return h;
  }

  renderLog(log: BattleRecord[], onlyDef = false): string {
    const list = onlyDef ? log.filter((r) => r.role === 'def') : log;
    if (!list.length) return `<div class="card"><div class="ds">${onlyDef ? '받은 공격이 없어요' : '아직 전투 기록이 없어요'}</div></div>`;
    return list
      .map((r) => {
        const what = r.friendly ? '친선전' : r.role === 'atk' ? (r.rev ? '복수전' : '공격') : r.rev ? '복수당함' : '받은 공격';
        const res = r.role === 'atk' ? (r.win ? '승리' : '패배') : r.win ? '방어 성공' : '방어 실패';
        const gains = Object.entries(r.gains)
          .filter(([, v]) => (v as number) > 0)
          .map(([k, v]) => `${ic(k)}+${fmt(v as number)}`)
          .join(' ');
        const rev = this.pvp.canRevenge(r) && this.hub.status() === 'ok';
        return `<div class="card brec ${r.win ? 'win' : 'lose'}"><span class="bi">${r.role === 'atk' ? '⚔' : '🛡'}</span><div class="bt"><b>${esc(r.foeName)}</b> · ${what} <b style="color:${r.win ? 'var(--gold)' : 'var(--red)'}">${res}</b><div class="meta">${ago(r.t)}${r.lp ? ` · <span style="color:${r.lp > 0 ? 'var(--green,#7ee08a)' : 'var(--red)'}">시즌 ${r.lp > 0 ? '+' : ''}${r.lp}점</span>` : ''}${gains ? ` · ${gains}` : r.note ? ` · ${esc(noteText(r.note))}` : ''}</div></div>
          <div class="btnrow" style="margin:0"><button class="btn tiny" data-a="pvpreplay" data-v="${esc(r.id)}">다시보기</button>${rev ? `<button class="btn tiny danger" data-a="pvprev" data-v="${esc(r.id)}" ${this.hub.busy ? 'disabled' : ''}>복수</button>` : ''}</div></div>`;
      })
      .join('');
  }
}
