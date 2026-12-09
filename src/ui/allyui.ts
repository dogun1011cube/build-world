/**
 * 연맹 탭 — 연맹 만들기·찾기, 공동 보스, 주간 연맹전, 연맹원 친선전.
 * 네트워크는 OnlineHub(Social)를 통해서 하고, 게임 계산은 core.ally가 해요.
 */
import type { OnlineHub } from './online';
import { AllyManager, type AllyInfo, type AllyMember } from '../core/managers/ally';
import { cleanName } from '../core/managers/online';
import { ALLY, FLAG_COLORS, FLAG_ORDER, FLAG_PATTERNS, WAR_POINTS, WAR_TIERS, allyBoss, allyBossHp, validFlag, weekKey } from '../data/league';
import { BOSSES } from '../data/cosmos';
import { fmt, type ResMap } from '../data/resources';
import { bossURL, costHTML, esc, ic } from './util';
import { flagImg, flagURL } from './flag';

function gainText(m: ResMap | null): string {
  if (!m) return '';
  return Object.entries(m)
    .filter(([, v]) => (v as number) > 0)
    .map(([k, v]) => `${ic(k)} +${fmt(v as number)}`)
    .join(' ');
}

function rewardHTML(m: ResMap): string {
  return `<span class="costs">${Object.entries(m)
    .map(([k, v]) => `<span>${ic(k)} ${fmt(v as number)}</span>`)
    .join('')}</span>`;
}

export class AllyHub {
  info: AllyInfo | null = null;
  members: AllyMember[] = [];
  at = 0;
  list: AllyInfo[] | null = null;
  listAt = 0;
  /** 만들기 양식 — 깃발 */
  flag = 'stripe:4';
  private flushing = false;

  constructor(private hub: OnlineHub) {}

  get core() {
    return this.hub.core;
  }

  get ally() {
    return this.core.ally;
  }

  get ui() {
    return this.hub.ui;
  }

  get uid(): string {
    return this.hub.account?.user?.uid ?? '';
  }

  private me() {
    return { name: this.hub.st.name || '개척자', title: this.core.league.titleName() };
  }

  reset() {
    this.info = null;
    this.members = [];
    this.list = null;
    this.at = this.listAt = 0;
  }

  // ───────── 불러오기 ─────────

  /** 내 연맹을 새로 읽음 (쫓겨났거나 없어졌으면 나간 것으로) */
  async refresh(quiet = true) {
    const id = this.ally.st.id;
    if (!id) {
      await this.refreshList(quiet);
      return;
    }
    const r = await this.hub.run(() => this.hub.social.alliance(id), quiet);
    if (r === undefined) return;
    this.at = Date.now();
    if (!r || !r.members.some((m) => m.uid === this.uid)) {
      this.gone();
      return;
    }
    this.info = r.info;
    this.members = r.members;
    const st = this.ally.st;
    const leader = r.info.leader === this.uid;
    if (st.name !== r.info.name || st.tag !== r.info.tag || st.flag !== r.info.flag || st.leader !== leader) this.ally.setJoined(r.info, leader);
    await this.flush();
  }

  async refreshList(quiet = true) {
    const r = await this.hub.run(() => this.hub.social.alliances(30), quiet);
    if (r === undefined) return;
    this.list = r;
    this.listAt = Date.now();
  }

  private gone() {
    const name = this.ally.st.name;
    this.ally.setLeft();
    this.info = null;
    this.members = [];
    this.hub.dirtyProfile();
    this.core.toast({ text: `'${name}' 연맹에서 나오게 됐어요 (연맹장이 내보냈거나 연맹이 없어졌어요)`, kind: 'warn' });
    void this.refreshList();
  }

  /** 쌓인 연맹전 점수·보스 피해를 올림 (우편함을 확인할 때마다) */
  async flush() {
    const id = this.ally.st.id;
    if (!id || this.flushing) return;
    const f = this.ally.takeFlush();
    if (!f) return;
    this.flushing = true;
    try {
      const r = await this.hub.social.allianceFlush(id, this.me(), weekKey(), f);
      if (r === 'gone') {
        this.gone();
        return;
      }
      if (this.info) {
        this.info.score = r.score;
        this.info.wk = weekKey();
      }
      const i = this.members.findIndex((m) => m.uid === this.uid);
      if (i >= 0) this.members[i] = r.mine;
      else this.members.push(r.mine);
      this.core.markDirty();
    } catch (e) {
      this.ally.restore(f);
      console.warn('[ally] flush', e);
    } finally {
      this.flushing = false;
    }
  }

  // ───────── 보스·연맹전 ─────────

  bossMax(): number {
    return allyBossHp(this.info?.count ?? 1);
  }

  bossLeft(): number {
    return AllyManager.bossLeft(this.bossMax(), this.members);
  }

  myDmg(): number {
    const wk = weekKey();
    const m = this.members.find((x) => x.uid === this.uid);
    return m && m.wk === wk ? m.dmg : 0;
  }

  weekScore(): number {
    return this.info && this.info.wk === weekKey() ? this.info.score : 0;
  }

  async hit() {
    const left = this.bossLeft();
    const err = this.ally.hitError(left);
    if (err) {
      this.core.toast({ text: err, kind: 'warn' });
      return;
    }
    const dmg = this.ally.hit(left);
    this.ui.app.sfx.play('launch');
    const boss = allyBoss(weekKey());
    // 바로 올리고 다시 읽음 — 다른 연맹원의 피해도 반영
    await this.flush();
    await this.refresh(true);
    const now = this.bossLeft();
    this.core.toast({ text: `${boss.name}에게 ${fmt(dmg)} 피해! ${now <= 0 ? '보스를 쓰러뜨렸어요!' : `남은 체력 ${fmt(now)}`}`, kind: now <= 0 ? 'epic' : 'good', icon: 'ship' });
    this.hub.changed();
  }

  claimBoss() {
    const got = this.ally.claimBoss(this.bossLeft() <= 0, this.myDmg());
    if (!got) return;
    this.core.toast({ text: `연맹 보스 보상: ${gainText(got)}`, kind: 'epic', icon: 'trophy' });
    this.ui.app.sfx.play('ready');
    this.hub.changed();
  }

  claimTiers() {
    const got = this.ally.claimTiers(this.weekScore());
    if (!got) return;
    this.core.toast({ text: `연맹전 보상: ${gainText(got)}`, kind: 'good', icon: 'trophy' });
    this.ui.app.sfx.play('coin');
    this.hub.changed();
  }

  // ───────── 만들기·들어가기·나가기 ─────────

  async create() {
    const name = cleanName((document.querySelector('#alName') as HTMLInputElement | null)?.value ?? '');
    const tag = AllyManager.cleanTag((document.querySelector('#alTag') as HTMLInputElement | null)?.value ?? '');
    const err = this.ally.nameError(name, tag) ?? this.ally.createError();
    if (err) {
      this.core.toast({ text: err, kind: 'warn' });
      return;
    }
    const taken = await this.hub.run(() => this.hub.social.allianceByTag(tag));
    if (taken === undefined) return;
    if (taken.length) {
      this.core.toast({ text: `[${tag}] 약칭은 이미 쓰이고 있어요`, kind: 'warn' });
      return;
    }
    if (!this.ally.payCreate()) return;
    const flag = validFlag(this.flag) ?? 'stripe:4';
    const id = await this.hub.run(() => this.hub.social.createAlliance({ name, tag, flag }, this.me(), weekKey()));
    if (!id) {
      this.ally.refundCreate();
      return;
    }
    this.ally.setJoined({ id, name, tag, flag }, true, true);
    this.hub.dirtyProfile();
    this.core.toast({ text: `[${tag}] ${name} 연맹을 만들었어요! 친구들을 초대해 보세요`, kind: 'epic', icon: 'trophy' });
    this.ui.app.sfx.play('ready');
    await this.refresh();
  }

  async join(id: string) {
    const info = this.list?.find((x) => x.id === id);
    if (!info) return;
    const err = this.ally.joinError(info);
    if (err) {
      this.core.toast({ text: err, kind: 'warn' });
      return;
    }
    const r = await this.hub.run(() => this.hub.social.joinAlliance(id, this.me(), weekKey()));
    if (r === undefined) return;
    if (r === 'full') {
      this.core.toast({ text: `연맹원이 가득 찼어요 (${ALLY.max}명)`, kind: 'warn' });
      return;
    }
    if (!r) {
      this.core.toast({ text: '그 연맹은 없어졌어요', kind: 'warn' });
      void this.refreshList();
      return;
    }
    this.ally.setJoined(r, false);
    this.hub.dirtyProfile();
    this.core.toast({ text: `[${r.tag}] ${r.name} 연맹에 들어갔어요!`, kind: 'good', icon: 'friends' });
    await this.refresh();
  }

  leave() {
    const id = this.ally.st.id;
    if (!id) return;
    const alone = (this.info?.count ?? 1) <= 1;
    const leader = this.ally.st.leader;
    this.ui.confirm(
      '연맹 나가기',
      `${esc(this.ally.st.name)} 연맹에서 나갈까요?${alone ? '<br>마지막 연맹원이라 연맹이 사라져요.' : leader ? '<br>연맹장은 가장 오래된 연맹원에게 넘어가요.' : ''}<br>이번 주 보스 공격 횟수는 그대로예요.`,
      '나가기',
      () => {
        void (async () => {
          await this.flush();
          const ok = await this.hub.run(async () => {
            await this.hub.social.leaveAlliance(id);
            return true;
          });
          if (!ok) return;
          this.ally.setLeft();
          this.info = null;
          this.members = [];
          this.hub.dirtyProfile();
          this.core.toast({ text: '연맹에서 나왔어요', kind: 'info' });
          await this.refreshList();
        })();
      },
      true,
    );
  }

  kick(uid: string) {
    const id = this.ally.st.id;
    const m = this.members.find((x) => x.uid === uid);
    if (!id || !m || !this.ally.st.leader || uid === this.uid) return;
    this.ui.confirm('연맹원 내보내기', `${esc(m.name)}님을 연맹에서 내보낼까요?`, '내보내기', () => {
      void (async () => {
        const ok = await this.hub.run(async () => {
          await this.hub.social.kickMember(id, uid);
          return true;
        });
        if (ok) await this.refresh();
      })();
    }, true);
  }

  // ───────── 동작 ─────────

  act(a: string, v: string): boolean {
    switch (a) {
      case 'alcreate':
        void this.create();
        return true;
      case 'alflag':
        this.flag = validFlag(`${v}:${this.flag.split(':')[1]}`) ?? this.flag;
        this.hub.changed();
        return true;
      case 'alcolor':
        this.flag = validFlag(`${this.flag.split(':')[0]}:${v}`) ?? this.flag;
        this.hub.changed();
        return true;
      case 'aljoin':
        void this.join(v);
        return true;
      case 'alleave':
        this.leave();
        return true;
      case 'alkick':
        this.kick(v);
        return true;
      case 'alhit':
        void this.hit();
        return true;
      case 'alboss':
        this.claimBoss();
        return true;
      case 'altiers':
        this.claimTiers();
        return true;
      case 'alfriendly':
        void this.hub.battle.attack(v, { friendly: true });
        return true;
      case 'alreload':
        void this.refresh(false);
        return true;
      case 'alsetflag':
        void this.setFlag();
        return true;
    }
    return false;
  }

  /** 연맹장이 연맹 깃발을 내 깃발로 바꿈 */
  private async setFlag() {
    const id = this.ally.st.id;
    if (!id || !this.ally.st.leader) return;
    const flag = this.core.state.style.flag;
    const ok = await this.hub.run(async () => {
      await this.hub.social.setAllianceFlag(id, flag);
      return true;
    });
    if (ok) {
      this.core.toast({ text: '연맹 깃발을 바꿨어요', kind: 'good' });
      await this.refresh();
    }
  }

  // ───────── 화면 ─────────

  render(): string {
    if (this.core.state.stage < ALLY.minStage)
      return `<div class="card"><div class="tt">${ic('friends')} 연맹</div><div class="ds">문명 ${ALLY.minStage}단계부터 연맹을 만들거나 들어갈 수 있어요.</div>
        <div class="ds">연맹원들과 함께 주간 연맹 보스를 쓰러뜨리고, 함대전·해적 기지 공략으로 연맹전 점수를 모아 보상을 받아요.</div></div>`;
    return this.ally.joined ? this.renderMine() : this.renderBrowse();
  }

  private renderBrowse(): string {
    const [fp, fc] = this.flag.split(':');
    const cErr = this.ally.createError();
    let h = `<div class="card"><div class="tt">${ic('friends')} 연맹 만들기</div>
      <div class="ds">연맹원 ${ALLY.max}명까지 · 함께 보스를 잡고 주간 연맹전 점수를 모아요</div>
      <div class="row" style="gap:6px;margin-top:6px"><input id="alName" type="text" maxlength="${ALLY.nameMax}" placeholder="연맹 이름 (${ALLY.nameMax}자까지)" style="flex:2"><input id="alTag" type="text" maxlength="${ALLY.tagMax}" placeholder="약칭 ${ALLY.tagMin}~${ALLY.tagMax}자" style="flex:1;text-transform:uppercase"></div>
      <div class="meta" style="margin-top:6px">연맹 깃발 ${flagImg(this.flag, 2)}</div>
      <div class="chips">${FLAG_ORDER.filter((f) => FLAG_PATTERNS[f].league == null || this.core.league.owns(`flag:${f}`))
        .map((f) => `<button class="chip ${fp === f ? 'on' : ''}" data-a="alflag" data-v="${f}"><img class="flag" src="${flagURL(`${f}:${fc}`, 1)}" alt=""></button>`)
        .join('')}</div>
      <div class="chips">${FLAG_COLORS.map((c, i) => `<button class="chip swatch ${String(i) === fc ? 'on' : ''}" data-a="alcolor" data-v="${i}"><i style="background:${c}"></i></button>`).join('')}</div>
      ${costHTML(this.core, ALLY.createCost)}
      <div class="btnrow"><button class="btn small gold" data-a="alcreate" ${cErr || this.hub.busy ? 'disabled' : ''} ${cErr ? `title="${esc(cErr)}"` : ''}>만들기</button></div></div>`;
    h += `<div class="row" style="justify-content:space-between"><div class="sect" style="flex:1">연맹 찾기 <span class="meta">· 이번 주 점수 순</span></div><button class="btn tiny ghost" data-a="alreload" ${this.hub.busy ? 'disabled' : ''}>새로고침</button></div>`;
    if (!this.list) return h + `<div class="card"><div class="ds">불러오는 중…</div></div>`;
    if (!this.list.length) return h + `<div class="card"><div class="ds">아직 연맹이 없어요. 첫 연맹을 만들어 보세요!</div></div>`;
    const wk = weekKey();
    for (const a of this.list) {
      const full = a.count >= ALLY.max;
      h += `<div class="card ally"><div class="row" style="justify-content:space-between;align-items:center"><span class="tt">${flagImg(a.flag, 2)} <span class="atag">[${esc(a.tag)}]</span> ${esc(a.name)}</span>
        <button class="btn small primary" data-a="aljoin" data-v="${esc(a.id)}" ${full || this.hub.busy ? 'disabled' : ''}>${full ? '가득 참' : '들어가기'}</button></div>
        <div class="meta">연맹원 ${a.count}/${ALLY.max} · 이번 주 연맹전 ${fmt(a.wk === wk ? a.score : 0)}점</div></div>`;
    }
    return h;
  }

  private renderMine(): string {
    const st = this.ally.st;
    const info = this.info;
    const wk = weekKey();
    const score = this.weekScore();
    let h = `<div class="card ally me"><div class="row" style="justify-content:space-between;align-items:center"><span class="tt">${flagImg(st.flag, 3)} <span class="atag">[${esc(st.tag)}]</span> ${esc(st.name)}</span><button class="btn tiny ghost" data-a="alreload" ${this.hub.busy ? 'disabled' : ''}>새로고침</button></div>
      <div class="meta">${info ? `연맹원 ${info.count}/${ALLY.max}` : '불러오는 중…'}${st.leader ? ' · <span class="tag y">연맹장</span>' : ''}${st.pending > 0 ? ` · 올릴 점수 ${st.pending}` : ''}</div></div>`;

    // 연맹 보스
    const boss = allyBoss(wk);
    const max = this.bossMax();
    const left = this.bossLeft();
    const hits = this.ally.hitsLeft();
    const hitErr = this.ally.hitError(left);
    const art = BOSSES[boss.art];
    const canClaim = this.ally.canClaimBoss(left <= 0, this.myDmg());
    const claimed = st.bossWk === wk;
    h += `<div class="sect">이번 주 연맹 보스</div><div class="card allyboss"><div class="row" style="gap:10px;align-items:center">${art ? `<img class="bossimg" src="${bossURL(boss.art, 2)}" alt="">` : ''}<div style="flex:1"><b>${esc(boss.name)}</b><div class="meta">${esc(boss.desc)}</div></div></div>
      <div class="pbar boss"><i style="width:${max ? Math.round((left / max) * 100) : 0}%"></i></div>
      <div class="kv"><span>남은 체력</span><span>${fmt(left)} / ${fmt(max)}</span></div>
      <div class="kv"><span>내 피해 (이번 주)</span><span>${fmt(this.myDmg())}</span></div>
      <div class="meta">대기 중인 전투함 전체로 공격해요 · 한 번에 ${fmt(this.ally.hitPower())} 피해 · 오늘 남은 공격 ${hits}/${ALLY.hitsPerDay} · 체력은 연맹원 수에 따라 늘어요</div>
      <div class="meta">처치 보상 (피해를 준 연맹원 모두): ${rewardHTML(this.ally.bossReward())}</div>
      <div class="btnrow">${left > 0 ? `<button class="btn small gold" data-a="alhit" ${hitErr || this.hub.busy ? 'disabled' : ''} ${hitErr ? `title="${esc(hitErr)}"` : ''}>${ic('ship')} 공격</button>` : ''}${left <= 0 ? `<button class="btn small gold" data-a="alboss" ${canClaim ? '' : 'disabled'}>${claimed ? '보상 받음' : this.myDmg() > 0 ? '처치 보상 받기' : '피해를 줘야 받아요'}</button>` : ''}</div></div>`;

    // 주간 연맹전
    const reached = this.ally.tiersReached(score);
    const got = this.ally.tiersClaimed(wk);
    h += `<div class="sect">주간 연맹전 <span class="meta">· 월요일마다 새로 시작</span></div><div class="card"><div class="kv"><span>연맹 점수</span><span style="color:var(--gold)">${fmt(score)}점</span></div>
      <div class="meta">함대전 승리 +${WAR_POINTS.pvpWin} · 복수 승리 +${WAR_POINTS.revenge} · 방어 성공 +${WAR_POINTS.defWin} · 해적 기지 +${WAR_POINTS.pirate} · 보스 피해 ${WAR_POINTS.bossPer}마다 +1</div>
      ${WAR_TIERS.map((t, i) => `<div class="kv ${score >= t.score ? 'done' : ''}"><span>${i + 1}단계 · ${fmt(t.score)}점</span><span>${i < got ? '받음 ✓' : rewardHTML(this.ally.tierReward(i))}</span></div>`).join('')}
      <div class="btnrow"><button class="btn small gold" data-a="altiers" ${reached > got ? '' : 'disabled'}>단계 보상 받기${reached > got ? ` (${reached - got})` : ''}</button></div></div>`;

    // 연맹원
    const sorted = [...this.members].sort((p, q) => (q.wk === wk ? q.war : 0) - (p.wk === wk ? p.war : 0) || p.t - q.t);
    h += `<div class="sect">연맹원 ${this.members.length}명 <span class="meta">· 이번 주 기여 순</span></div>`;
    for (const m of sorted) {
      const me = m.uid === this.uid;
      const lead = info?.leader === m.uid;
      h += `<div class="card friend"><div class="row" style="justify-content:space-between;align-items:center"><span class="tt">${esc(m.name)}${me ? ' <span class="tag g">나</span>' : ''}${lead ? ' <span class="tag y">연맹장</span>' : ''}${m.title ? `<span class="ttag">${esc(m.title)}</span>` : ''}</span>
        <span class="btnrow" style="margin:0">${!me ? `<button class="btn tiny" data-a="alfriendly" data-v="${esc(m.uid)}" title="보상 없는 연습 경기" ${this.hub.busy ? 'disabled' : ''}>친선전</button>` : ''}${st.leader && !me ? `<button class="btn tiny ghost" data-a="alkick" data-v="${esc(m.uid)}" title="내보내기">✕</button>` : ''}</span></div>
        <div class="meta">이번 주 연맹전 ${fmt(m.wk === wk ? m.war : 0)}점 · 보스 피해 ${fmt(m.wk === wk ? m.dmg : 0)}</div></div>`;
    }
    h += `<div class="btnrow">${st.leader ? `<button class="btn small" data-a="alsetflag" title="치장에서 고른 깃발로">${flagImg(this.core.state.style.flag, 1)} 연맹 깃발을 내 깃발로</button>` : ''}<button class="btn small danger" data-a="alleave" ${this.hub.busy ? 'disabled' : ''}>연맹 나가기</button></div>`;
    return h;
  }
}
