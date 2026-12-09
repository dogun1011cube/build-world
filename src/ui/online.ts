import type { UI } from './ui';
import type { GameCore } from '../core/game';
import { Social, type BoardKey, type GiftDoc, type Profile, type TradeDoc } from '../cloud/social';
import { accountError } from '../cloud/account';
import { OnlineManager, GIFT_KINDS, NAME_MAX, cleanName, friendCode, normalizeCode, randomNick, type GiftKind, type SlimeGift } from '../core/managers/online';
import { SLIMES, type SlimeId } from '../data/slimes';
import { STAGES } from '../data/planets';
import { fmt } from '../data/resources';
import { esc, ic, slimeURL, resName } from './util';
import { BattleHub } from './pvpui';
import { AllyHub } from './allyui';
import { seasonKey, seasonRank } from '../data/league';
import { flagImg, leagueBadge, titleTag } from './flag';

export type OnTab = 'friends' | 'rank' | 'mail' | 'battle' | 'ally';

const PUBLISH_EVERY = 120_000;
const MAIL_EVERY = 60_000;
const BOARD_NAMES: Record<BoardKey, string> = { score: '종합 점수', seeds: '별의 씨앗', beauty: '아름다움', lp: '시즌 리그' };

function onlineError(e: unknown): string {
  const code = (e as { code?: string })?.code ?? '';
  if (code === 'permission-denied') return '권한이 없어요 — Firebase 콘솔에 새 보안 규칙(firestore.rules)을 게시해야 해요';
  if (code === 'failed-precondition') return '데이터베이스 색인이 필요해요';
  if (code === 'login') return '로그인이 필요해요';
  return accountError(e);
}

function ago(t: number): string {
  const s = Math.max(0, (Date.now() - t) / 1000);
  if (s < 60) return '방금';
  if (s < 3600) return `${Math.floor(s / 60)}분 전`;
  if (s < 86400) return `${Math.floor(s / 3600)}시간 전`;
  return `${Math.floor(s / 86400)}일 전`;
}

function slimeLine(g: SlimeGift | null): string {
  const v = OnlineManager.validGift(g);
  if (!v) return '알 수 없는 슬라임';
  return `<img class="sico" src="${slimeURL(v.species, v.evo, 2)}" alt="">${esc(SLIMES[v.species].name)} '${esc(v.name)}' Lv.${v.level}`;
}

/** 친구·순위·우편함과 행성 구경 */
export class OnlineHub {
  tab: OnTab = 'friends';
  boardKey: BoardKey = 'score';
  board: Profile[] | null = null;
  boardAt = 0;
  myRank = 0;
  gifts: GiftDoc[] = [];
  incoming: TradeDoc[] = [];
  outgoing: TradeDoc[] = [];
  mailAt = 0;
  friendInfo = new Map<string, Profile | null>();
  friendsAt = 0;
  myLikes = 0;
  err = '';
  busy = false;
  /** 슬라임 보내기 준비 */
  draft: { to: string; slime: number | null; want: SlimeId | '' } | null = null;
  private lastPublish = 0;
  private _social: Social | null = null;
  /** 함대전 탭 */
  readonly battle: BattleHub;
  /** 연맹 탭 */
  readonly ally: AllyHub;

  constructor(public ui: UI) {
    this.battle = new BattleHub(this);
    this.ally = new AllyHub(this);
  }

  get core(): GameCore {
    return this.ui.core;
  }

  get account() {
    return this.ui.app.cloud?.account;
  }

  get social(): Social {
    this._social ??= new Social(this.ui.app.cloud.account);
    return this._social;
  }

  get st() {
    return this.core.state.online;
  }

  get myCode(): string {
    const uid = this.account?.user?.uid;
    return uid ? friendCode(uid) : '';
  }

  status(): 'off' | 'checking' | 'login' | 'join' | 'ok' {
    const acc = this.account;
    if (!acc || !acc.configured) return 'off';
    if (!acc.ready) return 'checking';
    if (!acc.user) return 'login';
    return this.st.joined ? 'ok' : 'join';
  }

  unread(): number {
    return this.status() === 'ok' ? this.gifts.length + this.incoming.length + this.battle.fresh : 0;
  }

  /** 치장·연맹이 바뀌면 프로필을 곧 다시 올림 */
  dirtyProfile() {
    this.lastPublish = Math.min(this.lastPublish, Date.now() - PUBLISH_EVERY + 3000);
  }

  /** 5초마다 — 프로필 갱신과 우편함 확인 */
  tick() {
    if (this.status() !== 'ok' || (window as unknown as { __noSave?: boolean }).__noSave) return;
    const now = Date.now();
    if (now - this.lastPublish > PUBLISH_EVERY) void this.publish();
    if (now - this.mailAt > MAIL_EVERY) void this.refreshMail();
  }

  /** 로그아웃·다른 계정 — 남의 데이터가 보이지 않게 비움 */
  reset() {
    this.board = null;
    this.gifts = [];
    this.incoming = [];
    this.outgoing = [];
    this.friendInfo.clear();
    this.mailAt = this.boardAt = this.friendsAt = this.lastPublish = 0;
    this.err = '';
    this.draft = null;
    this.ally.reset();
  }

  changed() {
    this.ui.panels.dirty = true;
    this.ui.refresh();
  }

  async run<T>(f: () => Promise<T>, quiet = false): Promise<T | undefined> {
    this.busy = true;
    this.changed();
    try {
      const r = await f();
      this.err = '';
      return r;
    } catch (e) {
      this.err = onlineError(e);
      if (!quiet) this.core.toast({ text: this.err, kind: 'warn' });
      console.warn('[online]', e);
      return undefined;
    } finally {
      this.busy = false;
      this.changed();
    }
  }

  // ───────── 프로필 ─────────

  async publish(): Promise<boolean> {
    if (!this.account?.user || !this.st.joined) return false;
    this.lastPublish = Date.now();
    try {
      await this.social.publish(this.myCode, this.core.online.summary(), this.core.online.snapshot(), this.battle.publicInfo());
      this.err = '';
      return true;
    } catch (e) {
      this.err = onlineError(e);
      this.changed();
      return false;
    }
  }

  async join(name: string) {
    const n = cleanName(name) || randomNick();
    this.st.name = n;
    this.st.joined = true;
    const ok = await this.run(async () => {
      await this.social.publish(this.myCode, this.core.online.summary(), this.core.online.snapshot(), this.battle.publicInfo());
      return true;
    });
    if (!ok) {
      this.st.joined = false;
      return;
    }
    this.lastPublish = Date.now();
    this.core.markDirty();
    this.core.save();
    this.core.toast({ text: `${n}(으)로 온라인에 참여했어요! 친구 코드: ${this.myCode}`, kind: 'good' });
    void this.refreshMail();
  }

  async rename(name: string) {
    const n = cleanName(name);
    if (!n) {
      this.core.toast({ text: '이름을 입력하세요', kind: 'warn' });
      return;
    }
    this.st.name = n;
    this.core.markDirty();
    if (await this.publish()) this.core.toast({ text: `이름을 '${n}'(으)로 바꿨어요`, kind: 'good' });
    this.changed();
  }

  leave() {
    this.ui.confirm('온라인 프로필 숨기기', '순위표와 친구 찾기에서 내 프로필과 행성 모습이 사라져요.<br>친구 목록은 이 기기에 남아요. 언제든 다시 참여할 수 있어요.', '숨기기', () => {
      void this.run(async () => {
        await this.social.unpublish();
        this.st.joined = false;
        this.core.markDirty();
        this.reset();
        this.core.toast({ text: '온라인 프로필을 숨겼어요', kind: 'info' });
      });
    }, true);
  }

  // ───────── 불러오기 ─────────

  async refreshBoard() {
    await this.run(async () => {
      const key = this.boardKey;
      if (key === 'lp') {
        // 지난 시즌 점수는 빼고 (이번 시즌 사람이 30명보다 적을 때)
        const season = seasonKey();
        this.board = (await this.social.board(key, 30)).filter((p) => p.season === season);
        this.myRank = await this.social.rank(key, seasonRank(season, this.core.state.league.lp));
      } else {
        this.board = await this.social.board(key, 30);
        this.myRank = await this.social.rank(key, this.core.online.summary()[key]);
      }
      this.boardAt = Date.now();
    });
  }

  async refreshFriends() {
    const uid = this.account?.user?.uid;
    if (!uid) return;
    await this.run(async () => {
      const list = await Promise.all(this.st.friends.map((f) => this.social.profile(f.uid).catch(() => null)));
      this.st.friends.forEach((f, i) => {
        this.friendInfo.set(f.uid, list[i]);
        if (list[i]) this.core.online.updateFriend(f.uid, list[i]!.name);
      });
      this.myLikes = (await this.social.likes(uid)).n;
      this.friendsAt = Date.now();
    }, true);
  }

  async refreshMail() {
    if (!this.account?.user) return;
    this.mailAt = Date.now();
    try {
      const [gifts, tr] = await Promise.all([this.social.inbox(), this.social.trades()]);
      this.gifts = gifts;
      this.incoming = tr.incoming;
      this.outgoing = tr.outgoing;
      this.err = '';
      // 답이 온 교환은 바로 정리
      for (const t of tr.outgoing) if (t.status !== 'open') await this.settle(t.id, true);
    } catch (e) {
      this.err = onlineError(e);
    }
    // 받은 함대전 기록 (보안 규칙이 아직 없으면 조용히 넘어감)
    await this.battle.checkIncoming();
    // 연맹 — 쌓인 점수 올리기, 가끔 새로 읽기
    if (this.core.ally.joined) {
      if (Date.now() - this.ally.at > 5 * 60_000) await this.ally.refresh();
      else await this.ally.flush();
    }
    this.changed();
  }

  // ───────── 친구 ─────────

  async addFriend(raw: string) {
    const code = normalizeCode(raw);
    if (code.length !== 8) {
      this.core.toast({ text: '친구 코드는 8자리예요', kind: 'warn' });
      return;
    }
    if (code === this.myCode) {
      this.core.toast({ text: '내 친구 코드예요', kind: 'info' });
      return;
    }
    const p = await this.run(() => this.social.byCode(code));
    if (p === undefined) return;
    if (!p) {
      this.core.toast({ text: '그 코드의 개척자를 찾을 수 없어요', kind: 'warn' });
      return;
    }
    this.befriend(p);
  }

  befriend(p: Profile) {
    const err = this.core.online.addFriend(p.uid, p.name, p.code);
    if (err) {
      this.core.toast({ text: err, kind: 'info' });
      return;
    }
    this.friendInfo.set(p.uid, p);
    this.core.toast({ text: `${p.name}님과 친구가 되었어요!`, kind: 'good', icon: 'heart' });
    this.changed();
  }

  removeFriend(uid: string) {
    const f = this.st.friends.find((x) => x.uid === uid);
    if (!f) return;
    this.ui.confirm('친구 삭제', `${esc(f.name)}님을 친구 목록에서 지울까요?`, '삭제', () => {
      this.core.online.removeFriend(uid);
      this.friendInfo.delete(uid);
      if (this.draft?.to === uid) this.draft = null;
      this.changed();
    }, true);
  }

  async gift(uid: string, kind: GiftKind) {
    if (!this.core.online.isFriend(uid) || !this.core.online.canGift(uid)) return;
    const ok = await this.run(async () => {
      await this.social.sendGift(uid, this.st.name, kind);
      return true;
    });
    if (!ok) return;
    this.core.online.markGift(uid);
    const f = this.st.friends.find((x) => x.uid === uid);
    this.core.toast({ text: `${f?.name ?? '친구'}님에게 ${resName(kind)} 선물을 보냈어요`, kind: 'good', icon: 'gift' });
    this.ui.app.sfx.play('coin');
  }

  // ───────── 우편함 ─────────

  async claim(id: string, quiet = false) {
    const kind = await this.run(() => this.social.claimGift(id), quiet);
    this.gifts = this.gifts.filter((g) => g.id !== id);
    if (!kind || !GIFT_KINDS.includes(kind)) return;
    const got = this.core.online.receiveGift(kind);
    if (!quiet) this.core.toast({ text: `선물을 열었어요: ${resName(kind)} +${fmt(got[kind] ?? 0)}`, kind: 'good', icon: kind });
    this.ui.app.sfx.play('coin');
  }

  async claimAll() {
    const list = [...this.gifts];
    const sum: Partial<Record<GiftKind, number>> = {};
    for (const g of list) {
      const kind = await this.run(() => this.social.claimGift(g.id), true);
      this.gifts = this.gifts.filter((x) => x.id !== g.id);
      if (!kind || !GIFT_KINDS.includes(kind)) continue;
      const got = this.core.online.receiveGift(kind);
      sum[kind] = (sum[kind] ?? 0) + (got[kind] ?? 0);
    }
    const txt = Object.entries(sum).map(([k, n]) => `${resName(k as GiftKind)} +${fmt(n ?? 0)}`).join(', ');
    if (txt) this.core.toast({ text: `선물 ${list.length}개를 열었어요: ${txt}`, kind: 'good', icon: 'gift' });
    this.changed();
  }

  /** 받은 교환 제안의 답례로 보낼 내 슬라임 (같은 종 중 가장 낮은 레벨, 쉬는 슬라임 먼저) */
  backFor(want: SlimeId | null) {
    if (!want) return null;
    const list = this.core.state.slimes.filter((s) => s.species === want).sort((a, b) => (a.building == null ? 0 : 1) - (b.building == null ? 0 : 1) || a.level - b.level);
    return list[0] ?? null;
  }

  async answer(id: string, accept: boolean) {
    const t = this.incoming.find((x) => x.id === id);
    if (!t) return;
    let back: SlimeGift | null = null;
    if (accept) {
      const room = this.core.online.roomError();
      if (room && !t.want) {
        this.core.toast({ text: room, kind: 'warn' });
        return;
      }
      if (t.want) {
        const mine = this.backFor(t.want);
        const err = mine ? this.core.online.slimeError(mine.id) : `답례로 보낼 ${SLIMES[t.want].name}이(가) 없어요`;
        if (err || !mine) {
          this.core.toast({ text: err ?? '보낼 슬라임이 없어요', kind: 'warn' });
          return;
        }
        back = this.core.online.packSlime(mine.id);
      }
    }
    const res = await this.run(() => this.social.answerTrade(id, accept, back));
    this.incoming = this.incoming.filter((x) => x.id !== id);
    if (!res) {
      // 실패했거나 이미 취소된 제안 — 답례 슬라임을 돌려놓음
      if (back) this.core.online.unpackSlime(back, '', true);
      if (res === false) this.core.toast({ text: '이미 취소된 제안이에요', kind: 'info' });
      this.changed();
      return;
    }
    if (accept) this.core.online.unpackSlime(res, t.fromName);
    else this.core.toast({ text: `${t.fromName}님의 제안을 거절했어요`, kind: 'info' });
    this.core.save();
    this.changed();
  }

  /** 내가 보낸 제안 정리 (취소·돌려받기·답례 받기) */
  async settle(id: string, quiet = false) {
    const t = this.outgoing.find((x) => x.id === id);
    const r = await this.run(() => this.social.settleTrade(id), quiet);
    this.outgoing = this.outgoing.filter((x) => x.id !== id);
    if (!r) return;
    const to = t?.toName ?? '친구';
    if (r.status === 'accepted') {
      this.core.state.stats.slimeTrades = (this.core.state.stats.slimeTrades ?? 0) + (r.back ? 0 : 1);
      if (r.back) this.core.online.unpackSlime(r.back, to);
      else this.core.toast({ text: `${to}님이 슬라임을 받았어요`, kind: 'good', icon: 'heart' });
      this.core.achievements.check();
    } else {
      this.core.online.unpackSlime(r.slime, '', true);
      if (r.status === 'declined') this.core.toast({ text: `${to}님이 교환을 거절해서 슬라임이 돌아왔어요`, kind: 'info' });
    }
    this.core.save();
    this.changed();
  }

  async sendTrade() {
    const d = this.draft;
    if (!d || d.slime == null) return;
    const f = this.st.friends.find((x) => x.uid === d.to);
    if (!f) return;
    const err = this.core.online.slimeError(d.slime);
    if (err) {
      this.core.toast({ text: err, kind: 'warn' });
      return;
    }
    const g = this.core.online.packSlime(d.slime)!;
    const id = await this.run(() => this.social.offerTrade(f.uid, f.name, this.st.name, g, d.want || null));
    if (!id) {
      this.core.online.unpackSlime(g, '', true);
      return;
    }
    this.draft = null;
    this.core.save();
    this.core.toast({ text: `${f.name}님에게 ${g.name}을(를) 보냈어요 — 답을 기다려요`, kind: 'good', icon: 'slime:' + g.species });
    void this.refreshMail();
  }

  // ───────── 구경 ─────────

  async visit(uid: string) {
    const me = this.account?.user?.uid;
    const res = await this.run(async () => {
      const [p, lk] = await Promise.all([this.social.profile(uid, true), this.social.likes(uid)]);
      return { p, lk };
    });
    if (!res) return;
    const { p, lk } = res;
    let snap = null;
    try {
      snap = p?.snap ? OnlineManager.validSnap(JSON.parse(p.snap)) : null;
    } catch {
      snap = null;
    }
    if (!p || !snap) {
      this.core.toast({ text: '이 행성의 모습을 불러올 수 없어요', kind: 'warn' });
      return;
    }
    const Core = this.core.constructor as new (s: ReturnType<typeof OnlineManager.visitState>) => GameCore;
    const vc = new Core(OnlineManager.visitState(snap, this.core.state));
    if (uid !== me) {
      this.core.state.stats.visits = (this.core.state.stats.visits ?? 0) + 1;
      this.core.achievements.check();
    }
    this.ui.panels.close();
    this.ui.app.startVisit({ core: vc, uid, name: p.name, code: p.code, stage: p.stage, score: p.score, likes: lk.n, liked: lk.mine });
    this.ui.app.sfx.play('open');
  }

  async like() {
    const v = this.ui.app.visit;
    if (!v || v.liked || v.uid === this.account?.user?.uid) return;
    const ok = await this.run(async () => {
      await this.social.like(v.uid, this.st.name || '개척자');
      return true;
    });
    if (!ok || this.ui.app.visit !== v) return;
    v.liked = true;
    v.likes++;
    this.core.toast({ text: `${v.name}님의 행성에 좋아요를 눌렀어요`, kind: 'good', icon: 'heart' });
    this.ui.app.sfx.play('wild');
    this.ui.refresh();
  }

  // ───────── 화면 ─────────

  visitBar(): string {
    const v = this.ui.app.visit;
    if (!v) return '';
    const me = this.account?.user?.uid === v.uid;
    const friend = this.core.online.isFriend(v.uid);
    const p = v.core.planets.home();
    const canGift = friend && this.core.online.canGift(v.uid);
    return `<div class="vb-main">${ic('planet')}<div><b>${esc(v.name)}</b>님의 행성 <span class="meta">· ${esc(p.name)} · ${v.stage}단계 ${esc(STAGES[v.stage - 1].name)} · 점수 ${fmt(v.score)}</span><div class="meta">슬라임을 눌러 쓰다듬고, 건물을 눌러 이름을 볼 수 있어요</div></div></div>
      <div class="vb-btns">
        <button class="btn small ${v.liked ? '' : 'gold'}" data-a="vlike" ${v.liked || me || this.busy ? 'disabled' : ''}>${ic('heart')} ${v.liked ? '좋아요 누름' : '좋아요'} ${v.likes}</button>
        ${!me && !friend ? `<button class="btn small" data-a="vfriend" ${this.busy ? 'disabled' : ''}>${ic('friends')} 친구 추가</button>` : ''}
        ${friend ? `<button class="btn small" data-a="vgift" ${canGift && !this.busy ? '' : 'disabled'}>${ic('gift')} ${canGift ? '선물' : '오늘 선물함'}</button>` : ''}
        <button class="btn small" data-a="vphoto" title="사진 모드 (P)">${ic('star')} 사진</button>
        <button class="btn small primary" data-a="vback">돌아가기</button>
      </div>`;
  }

  /** 구경 막대·우편함 버튼 동작. 처리했으면 true */
  act(a: string, v: string): boolean {
    switch (a) {
      case 'vphoto':
        this.ui.photo.enter();
        return true;
      case 'vback':
        this.ui.app.endVisit();
        this.ui.app.sfx.play('close');
        return true;
      case 'vlike':
        void this.like();
        return true;
      case 'vfriend': {
        const vis = this.ui.app.visit;
        if (vis) this.befriend({ uid: vis.uid, name: vis.name, code: vis.code } as Profile);
        this.ui.refresh();
        return true;
      }
      case 'vgift': {
        const vis = this.ui.app.visit;
        if (vis) void this.gift(vis.uid, GIFT_KINDS[Math.floor(Math.random() * GIFT_KINDS.length)]).then(() => this.ui.refresh());
        return true;
      }
      case 'onjoin':
        void this.join(($input('#onName')?.value ?? '').trim());
        return true;
      case 'onrename':
        void this.rename(($input('#onName')?.value ?? '').trim());
        return true;
      case 'onleave':
        this.leave();
        return true;
      case 'oncopy':
        void navigator.clipboard?.writeText(this.myCode).then(
          () => this.core.toast({ text: `친구 코드 ${this.myCode}를 복사했어요`, kind: 'good' }),
          () => this.core.toast({ text: `친구 코드: ${this.myCode}`, kind: 'info' }),
        );
        return true;
      case 'onadd':
        void this.addFriend($input('#onCode')?.value ?? '');
        return true;
      case 'onaddp': {
        const p = this.board?.find((x) => x.uid === v);
        if (p) this.befriend(p);
        return true;
      }
      case 'ondel':
        this.removeFriend(v);
        return true;
      case 'onvisit':
        void this.visit(v);
        return true;
      case 'ongift': {
        const [uid, kind] = v.split('|');
        void this.gift(uid, kind as GiftKind);
        return true;
      }
      case 'ontrade':
        this.draft = this.draft?.to === v ? null : { to: v, slime: null, want: '' };
        this.changed();
        return true;
      case 'onsend':
        void this.sendTrade();
        return true;
      case 'onboard':
        this.boardKey = v as BoardKey;
        this.board = null;
        void this.refreshBoard();
        return true;
      case 'onreload':
        if (this.tab === 'ally') void this.ally.refresh(false);
        else if (this.tab === 'rank') void this.refreshBoard();
        else if (this.tab === 'mail') void this.refreshMail();
        else void this.refreshFriends();
        return true;
      case 'onclaim':
        void this.claim(v);
        return true;
      case 'onbattle':
        this.ui.panels.act('tab', 'online:battle', document.body);
        return true;
      case 'onclaimall':
        void this.claimAll();
        return true;
      case 'onyes':
        void this.answer(v, true);
        return true;
      case 'onno':
        void this.answer(v, false);
        return true;
      case 'oncancel':
        void this.settle(v);
        return true;
    }
    return this.battle.act(a, v) || this.ally.act(a, v);
  }

  onInput(a: string, t: HTMLInputElement | HTMLSelectElement) {
    if (this.battle.onInput(a, t)) return;
    if (!this.draft) return;
    if (a === 'onslime') this.draft.slime = t.value ? Number(t.value) : null;
    else if (a === 'onwant') this.draft.want = (t.value as SlimeId) || '';
    this.changed();
  }

  /** 탭을 열 때 오래된 정보면 새로 불러옴 */
  onShow(tab: OnTab) {
    this.tab = tab;
    if (this.status() !== 'ok') return;
    const now = Date.now();
    if (tab === 'rank' && (!this.board || now - this.boardAt > 60_000)) void this.refreshBoard();
    if (tab === 'friends' && now - this.friendsAt > 60_000) void this.refreshFriends();
    if (tab === 'mail' && now - this.mailAt > 15_000) void this.refreshMail();
    if (tab === 'battle' && now - this.friendsAt > 60_000) void this.refreshFriends();
    if (tab === 'ally' && now - Math.max(this.ally.at, this.ally.listAt) > 30_000) void this.ally.refresh();
    if (tab === 'mail' || tab === 'battle') this.battle.fresh = 0;
  }

  render(tabBtn: (panel: string, id: string, label: string, n?: number | string) => string): [string, string] {
    const s = this.status();
    if (s === 'off') return ['', `<div class="card"><div class="ds">온라인 기능은 Firebase 설정이 있어야 쓸 수 있어요.</div></div>`];
    if (s === 'checking') return ['', `<div class="card"><div class="ds">로그인 상태를 확인하는 중…</div></div>`];
    if (s === 'login')
      return [
        '',
        `<div class="card"><div class="tt">${ic('friends')} 친구와 함께</div><div class="ds">로그인하면 친구 코드로 친구를 사귀고, 서로의 행성을 구경하고, 선물과 슬라임을 주고받고, 순위표에 오를 수 있어요.</div>
        <div class="btnrow"><button class="btn small gold" data-a="tab" data-v="settings:main">설정에서 로그인하기</button></div></div>`,
      ];
    if (s === 'join') {
      const nick = this.st.name || randomNick();
      return [
        '',
        `<div class="card"><div class="tt">${ic('friends')} 온라인 참여하기</div>
        <div class="ds">참여하면 다른 개척자들이 볼 수 있는 <b>공개 프로필</b>이 만들어져요.</div>
        <div class="ds">공개되는 것: 아래 이름, 문명 단계·점수·슬라임 수 같은 기록, 고향 섬의 모습(건물·꾸미기·슬라임)<br>공개되지 않는 것: 이메일, 계정 이름, 저장 데이터</div>
        <div class="row" style="gap:6px;margin-top:8px"><input id="onName" type="text" maxlength="${NAME_MAX}" value="${esc(nick)}" placeholder="이름 (${NAME_MAX}자까지)" style="flex:1"></div>
        <div class="btnrow"><button class="btn small gold" data-a="onjoin" ${this.busy ? 'disabled' : ''}>참여하기</button></div>
        ${this.err ? `<div class="ds" style="color:var(--red)">${esc(this.err)}</div>` : ''}</div>`,
      ];
    }
    const n = this.unread();
    const tabs = tabBtn('online', 'friends', '친구', this.st.friends.length || undefined) + tabBtn('online', 'battle', '함대전') + tabBtn('online', 'ally', '연맹') + tabBtn('online', 'rank', '순위') + tabBtn('online', 'mail', '우편함', n || undefined);
    let c = this.err ? `<div class="card warnbox"><div class="ds" style="color:var(--red)">${ic('warn')} ${esc(this.err)}</div></div>` : '';
    if (this.tab === 'rank') c += this.renderRank();
    else if (this.tab === 'mail') c += this.renderMail();
    else if (this.tab === 'battle') c += this.battle.render();
    else if (this.tab === 'ally') c += this.ally.render();
    else c += this.renderFriends();
    return [tabs, c];
  }

  private renderFriends(): string {
    const sum = this.core.online.summary();
    let h = `<div class="card me"><div class="row" style="justify-content:space-between"><span class="tt">${ic('heart')} ${esc(this.st.name)}</span><span class="meta">${ic('heart')} 좋아요 ${this.myLikes}</span></div>
      <div class="kv"><span>친구 코드</span><span class="fcode">${this.myCode}</span></div>
      <div class="kv"><span>점수</span><span>${fmt(sum.score)}</span></div>
      <div class="btnrow"><button class="btn small primary" data-a="oncopy">코드 복사</button><button class="btn small" data-a="onvisit" data-v="${this.account?.user?.uid ?? ''}">내 행성 보기</button><button class="btn small ghost" data-a="onreload" ${this.busy ? 'disabled' : ''}>새로고침</button></div>
      <div class="row" style="gap:6px;margin-top:6px"><input id="onName" type="text" maxlength="${NAME_MAX}" value="${esc(this.st.name)}" style="flex:1"><button class="btn small" data-a="onrename">이름 바꾸기</button></div></div>
      <div class="sect">친구 추가</div>
      <div class="card"><div class="row" style="gap:6px"><input id="onCode" type="text" maxlength="9" placeholder="친구 코드 8자리" style="flex:1;text-transform:uppercase"><button class="btn small gold" data-a="onadd" ${this.busy ? 'disabled' : ''}>추가</button></div>
      <div class="meta" style="margin-top:4px">순위표에서 바로 친구로 추가할 수도 있어요</div></div>
      <div class="sect">친구 ${this.st.friends.length}명</div>`;
    if (!this.st.friends.length) h += `<div class="card"><div class="ds">아직 친구가 없어요. 내 친구 코드를 알려 주거나 친구의 코드를 입력해 보세요.</div></div>`;
    for (const f of this.st.friends) {
      const p = this.friendInfo.get(f.uid);
      const canGift = this.core.online.canGift(f.uid);
      h += `<div class="card friend"><div class="row" style="justify-content:space-between"><span class="tt">${p?.flag ? flagImg(p.flag, 1) + ' ' : ''}${p?.allyTag ? `<span class="atag">[${esc(p.allyTag)}]</span>` : ''}${esc(f.name)}${titleTag(p?.title)}</span><button class="btn tiny ghost" data-a="ondel" data-v="${f.uid}" title="삭제">✕</button></div>
        <div class="meta">${p ? `${p.stage}단계 ${esc(STAGES[p.stage - 1].name)} · 점수 ${fmt(p.score)} · 슬라임 ${p.slimes} · ${ago(p.t)} 접속` : p === null ? '프로필을 숨겼어요' : '불러오는 중…'}</div>
        <div class="btnrow"><button class="btn small primary" data-a="onvisit" data-v="${f.uid}" ${p === null || this.busy ? 'disabled' : ''}>${ic('planet')} 구경</button><button class="btn small" data-a="ontrade" data-v="${f.uid}">${ic('slime')} 슬라임 보내기</button></div>
        <div class="gifts"><span class="meta">${canGift ? '오늘의 선물:' : '오늘 선물을 보냈어요'}</span>${GIFT_KINDS.map((k) => `<button class="btn tiny" data-a="ongift" data-v="${f.uid}|${k}" title="${resName(k)}" ${canGift && !this.busy ? '' : 'disabled'}>${ic(k)}</button>`).join('')}</div>
        ${this.draft?.to === f.uid ? this.renderDraft() : ''}</div>`;
    }
    return h;
  }

  private renderDraft(): string {
    const d = this.draft!;
    const mine = [...this.core.state.slimes].sort((a, b) => SLIMES[b.species].rarity - SLIMES[a.species].rarity || b.level - a.level);
    const species = [...new Set(this.core.state.discovered)];
    return `<div class="draft"><div class="meta">보낼 슬라임 — 보내면 친구가 답할 때까지 내 섬에서 떠나 있어요</div>
      <select data-a="onslime"><option value="">고르세요</option>${mine.map((s) => `<option value="${s.id}" ${d.slime === s.id ? 'selected' : ''}>${esc(SLIMES[s.species].name)} '${esc(s.name)}' Lv.${s.level}${s.building != null ? ' (일하는 중)' : ''}</option>`).join('')}</select>
      <div class="meta">답례로 받고 싶은 종 (없으면 그냥 선물)</div>
      <select data-a="onwant"><option value="">답례 없이 선물</option>${species.map((id) => `<option value="${id}" ${d.want === id ? 'selected' : ''}>${esc(SLIMES[id].name)}</option>`).join('')}</select>
      <div class="btnrow"><button class="btn small gold" data-a="onsend" ${d.slime == null || this.busy ? 'disabled' : ''}>보내기</button><button class="btn small ghost" data-a="ontrade" data-v="${d.to}">취소</button></div></div>`;
  }

  private renderRank(): string {
    const me = this.account?.user?.uid;
    const key = this.boardKey;
    let h = `<div class="chips">${(Object.keys(BOARD_NAMES) as BoardKey[]).map((k) => `<button class="chip ${k === key ? 'on' : ''}" data-a="onboard" data-v="${k}">${BOARD_NAMES[k]}</button>`).join('')}<button class="chip" data-a="onreload" ${this.busy ? 'disabled' : ''}>새로고침</button></div>`;
    const lpBoard = key === 'lp';
    const mine = lpBoard ? this.core.state.league.lp : this.core.online.summary()[key];
    h += `<div class="card me"><div class="kv"><span>내 순위</span><span style="color:var(--gold)">${this.myRank ? `${this.myRank}위` : '—'} · ${lpBoard ? leagueBadge(this.core.league.league(), mine) : `${BOARD_NAMES[key]} ${fmt(mine)}`}</span></div><div class="meta">순위는 2분마다 올라가는 프로필 기준이에요${lpBoard ? ' · 이번 달 시즌만 세요' : ''}</div></div>`;
    if (!this.board) return h + `<div class="card"><div class="ds">불러오는 중…</div></div>`;
    if (!this.board.length) return h + `<div class="card"><div class="ds">아직 아무도 없어요</div></div>`;
    h += `<div class="board">`;
    this.board.forEach((p, i) => {
      const isMe = p.uid === me;
      const friend = this.core.online.isFriend(p.uid);
      h += `<div class="brow ${isMe ? 'me' : ''} ${i < 3 ? 'top' + (i + 1) : ''}"><span class="rk">${i + 1}</span><div class="bn"><b>${p.flag ? flagImg(p.flag, 1) + ' ' : ''}${p.allyTag ? `<span class="atag">[${esc(p.allyTag)}]</span>` : ''}${esc(p.name)}</b>${titleTag(p.title)}${isMe ? ' <span class="tag g">나</span>' : friend ? ' <span class="tag y">친구</span>' : ''}<div class="meta">${p.stage}단계 · 슬라임 ${p.slimes} · 도감 ${p.species}종${p.runs ? ` · 새로운 시작 ${p.runs}번` : ''}</div></div>
        <span class="bv">${lpBoard ? leagueBadge(this.core.league.league(p.lp), p.lp) : fmt(p[key as Exclude<BoardKey, 'lp'>])}</span><span class="bb"><button class="btn tiny" data-a="onvisit" data-v="${p.uid}" title="구경">${ic('planet')}</button>${!isMe && !friend ? `<button class="btn tiny" data-a="onaddp" data-v="${p.uid}" title="친구 추가">${ic('friends')}</button>` : ''}</span></div>`;
    });
    return h + `</div>`;
  }

  private renderMail(): string {
    let h = `<div class="row" style="justify-content:space-between"><div class="sect" style="flex:1">선물 ${this.gifts.length}개</div><button class="btn tiny ghost" data-a="onreload" ${this.busy ? 'disabled' : ''}>새로고침</button></div>`;
    const defs = this.core.state.pvp.log.filter((r) => r.role === 'def').slice(0, 5);
    if (defs.length) h += `<div class="sect">받은 공격</div>${this.battle.renderLog(defs, true)}<div class="btnrow"><button class="btn tiny ghost" data-a="onbattle">함대전 탭으로</button></div>`;
    if (!this.gifts.length) h += `<div class="card"><div class="ds">받은 선물이 없어요. 친구들은 하루에 한 번씩 선물을 보낼 수 있어요.</div></div>`;
    else {
      h += `<div class="btnrow"><button class="btn small gold" data-a="onclaimall" ${this.busy ? 'disabled' : ''}>${ic('gift')} 모두 받기</button></div>`;
      for (const g of this.gifts) {
        const kind = GIFT_KINDS.includes(g.kind) ? g.kind : null;
        h += `<div class="card mail"><div class="row" style="justify-content:space-between;align-items:center"><div>${ic('gift')} <b>${esc(g.fromName)}</b>님의 선물<div class="meta">${kind ? `${resName(kind)} +${fmt(this.core.online.giftAmount(kind))}` : '?'} · ${ago(g.t)}</div></div><button class="btn small primary" data-a="onclaim" data-v="${g.id}" ${this.busy ? 'disabled' : ''}>받기</button></div></div>`;
      }
    }
    h += `<div class="sect">받은 슬라임 교환 ${this.incoming.length}개</div>`;
    if (!this.incoming.length) h += `<div class="card"><div class="ds">받은 제안이 없어요</div></div>`;
    for (const t of this.incoming) {
      const back = this.backFor(t.want);
      h += `<div class="card mail"><div><b>${esc(t.fromName)}</b>님이 슬라임을 보냈어요 <span class="meta">· ${ago(t.t)}</span></div><div class="ds">${slimeLine(t.slime)}</div>
        <div class="meta">${t.want ? `답례로 원하는 종: ${esc(SLIMES[t.want]?.name ?? '?')} — ${back ? `내 '${esc(back.name)}' Lv.${back.level}이(가) 가요` : '나에게 이 종이 없어요'}` : '답례 없이 주는 선물이에요'}</div>
        <div class="btnrow"><button class="btn small gold" data-a="onyes" data-v="${t.id}" ${(t.want && !back) || this.busy ? 'disabled' : ''}>받기</button><button class="btn small ghost" data-a="onno" data-v="${t.id}" ${this.busy ? 'disabled' : ''}>거절</button></div></div>`;
    }
    const open = this.outgoing.filter((t) => t.status === 'open');
    h += `<div class="sect">보낸 슬라임 ${open.length}개</div>`;
    if (!open.length) h += `<div class="card"><div class="ds">답을 기다리는 슬라임이 없어요. 친구 탭에서 슬라임을 보낼 수 있어요.</div></div>`;
    for (const t of open) {
      h += `<div class="card mail"><div><b>${esc(t.toName)}</b>님에게 <span class="meta">· ${ago(t.t)}</span></div><div class="ds">${slimeLine(t.slime)}</div><div class="meta">${t.want ? `답례 요청: ${esc(SLIMES[t.want]?.name ?? '?')}` : '선물'} · 답을 기다리는 중</div>
        <div class="btnrow"><button class="btn small ghost" data-a="oncancel" data-v="${t.id}" ${this.busy ? 'disabled' : ''}>취소하고 돌려받기</button></div></div>`;
    }
    return h;
  }
}

function $input(sel: string): HTMLInputElement | null {
  return document.querySelector(sel) as HTMLInputElement | null;
}
