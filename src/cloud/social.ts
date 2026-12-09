/**
 * 온라인 기능 — Firestore에 공개 프로필·선물·슬라임 교환을 저장합니다.
 *
 *  profiles/{uid}            공개 프로필 + 행성 모습(snap, 문자열)
 *  profiles/{uid}/likes/{me} 좋아요 (한 사람당 하나)
 *  gifts/{id}                친구에게 보낸 선물 (받는 사람이 열면 삭제)
 *  trades/{id}               슬라임 교환 제안
 *  battles/{id}              함대전 기록 (방어한 사람이 확인하면 삭제)
 *  alliances/{id}            연맹 (이름·약칭·깃발·연맹장·인원·주간 점수)
 *  alliances/{id}/members/{uid}  연맹원 (이번 주 보스 피해·연맹전 점수)
 *
 * 접근 권한은 저장소의 firestore.rules가 지킵니다.
 */
import type { Account, FB } from './account';
import type { GiftKind, PlanetSnap, ProfileSummary, SlimeGift } from '../core/managers/online';
import type { SlimeId } from '../data/slimes';
import type { AllyInfo, AllyMember } from '../core/managers/ally';

export interface Profile extends ProfileSummary {
  uid: string;
  code: string;
  t: number;
  snap?: string;
  /** 평화 모드 */
  peace: boolean;
  /** 방어 전력 (한눈에 보기) */
  dpow: number;
  /** 방어 스냅샷 (JSON) */
  def?: string;
  /** 랭크 시즌과 점수 */
  season: string;
  lp: number;
  title: string;
  flag: string;
  allyTag: string;
}

/** 프로필과 함께 올리는 함대전 정보 */
export interface PvpPublic {
  def: string;
  dpow: number;
  peace: boolean;
  season: string;
  lp: number;
  /** 시즌 순위표 값 (seasonRank) */
  rlp: number;
  title: string;
  flag: string;
  paint: string;
  ally: string;
  allyTag: string;
}

export interface BattleDoc {
  id: string;
  from: string;
  fromName: string;
  to: string;
  t: number;
  seed: number;
  a: string;
  d: string;
  win: boolean;
  rev: boolean;
  friendly: boolean;
}

export interface GiftDoc {
  id: string;
  from: string;
  fromName: string;
  kind: GiftKind;
  t: number;
}

export type TradeStatus = 'open' | 'accepted' | 'declined';

export interface TradeDoc {
  id: string;
  from: string;
  fromName: string;
  to: string;
  toName: string;
  slime: SlimeGift;
  want: SlimeId | null;
  status: TradeStatus;
  back: SlimeGift | null;
  t: number;
}

export type BoardKey = 'score' | 'seeds' | 'beauty' | 'lp';

const num = (x: unknown) => (typeof x === 'number' && isFinite(x) ? x : 0);
const str = (x: unknown) => (typeof x === 'string' ? x : '');

function toProfile(uid: string, d: Record<string, unknown>, withSnap = false, withDef = false): Profile {
  return {
    uid,
    code: str(d.code),
    name: str(d.name) || '?',
    stage: num(d.stage) || 1,
    score: num(d.score),
    seeds: num(d.seeds),
    runs: num(d.runs),
    slimes: num(d.slimes),
    species: num(d.species),
    planets: num(d.planets) || 1,
    beauty: num(d.beauty),
    t: num(d.t),
    snap: withSnap && typeof d.snap === 'string' ? d.snap : undefined,
    peace: !!d.peace,
    dpow: num(d.dpow),
    def: withDef && typeof d.def === 'string' ? d.def : undefined,
    season: str(d.season),
    lp: num(d.lp),
    title: str(d.title).slice(0, 24),
    flag: str(d.flag).slice(0, 16),
    allyTag: str(d.allyTag).slice(0, 4),
  };
}

export class Social {
  constructor(private account: Account) {}

  get uid(): string | null {
    return this.account.user?.uid ?? null;
  }

  private async db<T>(f: (fb: FB, uid: string) => Promise<T>): Promise<T> {
    const uid = this.uid;
    if (!uid) throw Object.assign(new Error('로그인이 필요해요'), { code: 'login' });
    return f(await this.account.fb(), uid);
  }

  // ───────── 프로필 ─────────

  publish(code: string, sum: ProfileSummary, snap: PlanetSnap, pvp: PvpPublic) {
    return this.db(async ({ db, fsMod }, uid) => {
      await fsMod.setDoc(fsMod.doc(db, 'profiles', uid), { ...sum, code, t: Date.now(), snap: JSON.stringify(snap), ...pvp, v: 1 });
    });
  }

  unpublish() {
    return this.db(async ({ db, fsMod }, uid) => {
      await fsMod.deleteDoc(fsMod.doc(db, 'profiles', uid));
    });
  }

  profile(uid: string, withSnap = false, withDef = false): Promise<Profile | null> {
    return this.db(async ({ db, fsMod }) => {
      const snap = await fsMod.getDoc(fsMod.doc(db, 'profiles', uid));
      return snap.exists() ? toProfile(uid, snap.data(), withSnap, withDef) : null;
    });
  }

  byCode(code: string): Promise<Profile | null> {
    return this.db(async ({ db, fsMod }) => {
      const q = fsMod.query(fsMod.collection(db, 'profiles'), fsMod.where('code', '==', code), fsMod.limit(1));
      const r = await fsMod.getDocs(q);
      const d = r.docs[0];
      return d ? toProfile(d.id, d.data()) : null;
    });
  }

  board(key: BoardKey, n = 30): Promise<Profile[]> {
    return this.db(async ({ db, fsMod }) => {
      const q = fsMod.query(fsMod.collection(db, 'profiles'), fsMod.orderBy(boardField(key), 'desc'), fsMod.limit(n));
      const r = await fsMod.getDocs(q);
      return r.docs.map((d) => toProfile(d.id, d.data()));
    });
  }

  /** 내 순위 (나보다 높은 사람 수 + 1) */
  rank(key: BoardKey, value: number): Promise<number> {
    return this.db(async ({ db, fsMod }) => {
      const q = fsMod.query(fsMod.collection(db, 'profiles'), fsMod.where(boardField(key), '>', value));
      const r = await fsMod.getCountFromServer(q);
      return r.data().count + 1;
    });
  }

  // ───────── 좋아요 ─────────

  likes(uid: string): Promise<{ n: number; mine: boolean }> {
    return this.db(async ({ db, fsMod }, me) => {
      const [c, m] = await Promise.all([fsMod.getCountFromServer(fsMod.collection(db, 'profiles', uid, 'likes')), uid === me ? Promise.resolve(null) : fsMod.getDoc(fsMod.doc(db, 'profiles', uid, 'likes', me))]);
      return { n: c.data().count, mine: !!m?.exists() };
    });
  }

  like(uid: string, name: string) {
    return this.db(async ({ db, fsMod }, me) => {
      await fsMod.setDoc(fsMod.doc(db, 'profiles', uid, 'likes', me), { t: Date.now(), name });
    });
  }

  // ───────── 선물 ─────────

  sendGift(to: string, fromName: string, kind: GiftKind) {
    return this.db(async ({ db, fsMod }, uid) => {
      await fsMod.addDoc(fsMod.collection(db, 'gifts'), { from: uid, fromName, to, kind, t: Date.now() });
    });
  }

  inbox(): Promise<GiftDoc[]> {
    return this.db(async ({ db, fsMod }, uid) => {
      const r = await fsMod.getDocs(fsMod.query(fsMod.collection(db, 'gifts'), fsMod.where('to', '==', uid), fsMod.limit(50)));
      return r.docs
        .map((d) => ({ id: d.id, from: str(d.data().from), fromName: str(d.data().fromName) || '?', kind: d.data().kind as GiftKind, t: num(d.data().t) }))
        .sort((a, b) => b.t - a.t);
    });
  }

  /** 선물 열기 — 문서를 지우는 데 성공했을 때만 true (두 번 받기 방지) */
  claimGift(id: string): Promise<GiftKind | null> {
    return this.db(({ db, fsMod }) =>
      fsMod.runTransaction(db, async (tx) => {
        const ref = fsMod.doc(db, 'gifts', id);
        const s = await tx.get(ref);
        if (!s.exists()) return null;
        tx.delete(ref);
        return s.data().kind as GiftKind;
      }),
    );
  }

  // ───────── 슬라임 교환 ─────────

  offerTrade(to: string, toName: string, fromName: string, slime: SlimeGift, want: SlimeId | null) {
    return this.db(async ({ db, fsMod }, uid) => {
      const ref = await fsMod.addDoc(fsMod.collection(db, 'trades'), { from: uid, fromName, to, toName, slime, want, status: 'open', back: null, t: Date.now() });
      return ref.id;
    });
  }

  trades(): Promise<{ incoming: TradeDoc[]; outgoing: TradeDoc[] }> {
    return this.db(async ({ db, fsMod }, uid) => {
      const col = fsMod.collection(db, 'trades');
      const [a, b] = await Promise.all([fsMod.getDocs(fsMod.query(col, fsMod.where('to', '==', uid), fsMod.limit(50))), fsMod.getDocs(fsMod.query(col, fsMod.where('from', '==', uid), fsMod.limit(50)))]);
      const map = (d: { id: string; data(): Record<string, unknown> }): TradeDoc => {
        const x = d.data();
        return {
          id: d.id,
          from: str(x.from),
          fromName: str(x.fromName) || '?',
          to: str(x.to),
          toName: str(x.toName) || '?',
          slime: x.slime as SlimeGift,
          want: (x.want as SlimeId) || null,
          status: (x.status as TradeStatus) || 'open',
          back: (x.back as SlimeGift) || null,
          t: num(x.t),
        };
      };
      return { incoming: a.docs.map(map).filter((t) => t.status === 'open').sort((p, q) => q.t - p.t), outgoing: b.docs.map(map).sort((p, q) => q.t - p.t) };
    });
  }

  /** 받은 제안에 답하기 — 아직 열려 있을 때만 (보낸 사람이 취소했으면 false) */
  answerTrade(id: string, accept: boolean, back: SlimeGift | null): Promise<TradeDoc['slime'] | false> {
    return this.db(({ db, fsMod }) =>
      fsMod.runTransaction(db, async (tx) => {
        const ref = fsMod.doc(db, 'trades', id);
        const s = await tx.get(ref);
        if (!s.exists() || s.data().status !== 'open') return false;
        tx.update(ref, { status: accept ? 'accepted' : 'declined', back: accept ? back : null });
        return s.data().slime as SlimeGift;
      }),
    );
  }

  /**
   * 내가 보낸 제안을 정리 — 아직 열려 있으면 취소(내 슬라임을 돌려받음),
   * 거절됐으면 돌려받음, 받아들여졌으면 상대 슬라임(있다면)을 받음. 문서는 지움.
   */
  settleTrade(id: string): Promise<{ status: TradeStatus; slime: SlimeGift; back: SlimeGift | null } | null> {
    return this.db(({ db, fsMod }) =>
      fsMod.runTransaction(db, async (tx) => {
        const ref = fsMod.doc(db, 'trades', id);
        const s = await tx.get(ref);
        if (!s.exists()) return null;
        const d = s.data();
        tx.delete(ref);
        return { status: d.status as TradeStatus, slime: d.slime as SlimeGift, back: (d.back as SlimeGift) || null };
      }),
    );
  }

  // ───────── 함대전 ─────────

  /** 전투 기록을 상대에게 보냄 — 문서 id를 돌려줌 */
  sendBattle(b: Omit<BattleDoc, 'id' | 'from' | 't'>): Promise<string> {
    return this.db(async ({ db, fsMod }, uid) => {
      const ref = await fsMod.addDoc(fsMod.collection(db, 'battles'), { ...b, from: uid, t: Date.now(), v: 1 });
      return ref.id;
    });
  }

  /** 나에게 온 전투 기록 */
  battles(): Promise<BattleDoc[]> {
    return this.db(async ({ db, fsMod }, uid) => {
      const r = await fsMod.getDocs(fsMod.query(fsMod.collection(db, 'battles'), fsMod.where('to', '==', uid), fsMod.limit(30)));
      return r.docs
        .map((d) => {
          const x = d.data();
          return { id: d.id, from: str(x.from), fromName: str(x.fromName) || '?', to: str(x.to), t: num(x.t), seed: num(x.seed), a: str(x.a), d: str(x.d), win: !!x.win, rev: !!x.rev, friendly: !!x.friendly };
        })
        .sort((p, q) => p.t - q.t);
    });
  }

  /** 확인한 전투 기록 지우기 */
  clearBattle(id: string) {
    return this.db(async ({ db, fsMod }) => {
      await fsMod.deleteDoc(fsMod.doc(db, 'battles', id));
    });
  }

  // ───────── 연맹 ─────────

  /** 연맹 만들기 — 연맹 문서와 내 연맹원 문서를 함께 */
  createAlliance(a: { name: string; tag: string; flag: string }, me: { name: string; title: string }, wk: string): Promise<string> {
    return this.db(async ({ db, fsMod }, uid) => {
      const ref = fsMod.doc(fsMod.collection(db, 'alliances'));
      const b = fsMod.writeBatch(db);
      b.set(ref, { name: a.name, tag: a.tag, flag: a.flag, leader: uid, count: 1, wk, score: 0, t: Date.now(), v: 1 });
      b.set(fsMod.doc(db, 'alliances', ref.id, 'members', uid), { name: me.name, title: me.title, wk, dmg: 0, war: 0, t: Date.now() });
      await b.commit();
      return ref.id;
    });
  }

  /** 연맹 목록 — 점수 순 */
  alliances(n = 30): Promise<AllyInfo[]> {
    return this.db(async ({ db, fsMod }) => {
      const r = await fsMod.getDocs(fsMod.query(fsMod.collection(db, 'alliances'), fsMod.orderBy('score', 'desc'), fsMod.limit(n)));
      return r.docs.map((d) => toAlly(d.id, d.data()));
    });
  }

  /** 약칭으로 찾기 */
  allianceByTag(tag: string): Promise<AllyInfo[]> {
    return this.db(async ({ db, fsMod }) => {
      const r = await fsMod.getDocs(fsMod.query(fsMod.collection(db, 'alliances'), fsMod.where('tag', '==', tag), fsMod.limit(10)));
      return r.docs.map((d) => toAlly(d.id, d.data()));
    });
  }

  /** 연맹과 연맹원 */
  alliance(id: string): Promise<{ info: AllyInfo; members: AllyMember[] } | null> {
    return this.db(async ({ db, fsMod }) => {
      const [a, m] = await Promise.all([fsMod.getDoc(fsMod.doc(db, 'alliances', id)), fsMod.getDocs(fsMod.collection(db, 'alliances', id, 'members'))]);
      if (!a.exists()) return null;
      const members = m.docs.map((d) => {
        const x = d.data();
        return { uid: d.id, name: str(x.name) || '?', title: str(x.title), wk: str(x.wk), dmg: num(x.dmg), war: num(x.war), t: num(x.t) };
      });
      return { info: toAlly(a.id, a.data()), members };
    });
  }

  /** 연맹 들어가기 — 자리가 있을 때만 (인원과 내 문서를 함께) */
  joinAlliance(id: string, me: { name: string; title: string }, wk: string): Promise<AllyInfo | 'full' | null> {
    return this.db(({ db, fsMod }, uid) =>
      fsMod.runTransaction(db, async (tx) => {
        const ref = fsMod.doc(db, 'alliances', id);
        const a = await tx.get(ref);
        if (!a.exists()) return null;
        const info = toAlly(a.id, a.data());
        if (info.count >= 20) return 'full' as const;
        tx.set(fsMod.doc(db, 'alliances', id, 'members', uid), { name: me.name, title: me.title, wk, dmg: 0, war: 0, t: Date.now() });
        tx.update(ref, { count: info.count + 1 });
        return { ...info, count: info.count + 1 };
      }),
    );
  }

  /** 연맹 나가기 — 연맹장이면 가장 오래된 연맹원에게 넘기고, 혼자면 연맹을 없앰 */
  leaveAlliance(id: string): Promise<void> {
    return this.db(async ({ db, fsMod }, uid) => {
      const m = await fsMod.getDocs(fsMod.collection(db, 'alliances', id, 'members'));
      const others = m.docs.filter((d) => d.id !== uid).sort((p, q) => num(p.data().t) - num(q.data().t));
      await fsMod.runTransaction(db, async (tx) => {
        const ref = fsMod.doc(db, 'alliances', id);
        const a = await tx.get(ref);
        const mine = fsMod.doc(db, 'alliances', id, 'members', uid);
        if (!a.exists()) {
          tx.delete(mine);
          return;
        }
        const info = toAlly(a.id, a.data());
        tx.delete(mine);
        if (info.count <= 1 || !others.length) tx.delete(ref);
        else if (info.leader === uid) tx.update(ref, { count: info.count - 1, leader: others[0].id });
        else tx.update(ref, { count: info.count - 1 });
      });
    });
  }

  /** 연맹장이 내보내기 */
  kickMember(id: string, member: string): Promise<void> {
    return this.db(({ db, fsMod }) =>
      fsMod.runTransaction(db, async (tx) => {
        const ref = fsMod.doc(db, 'alliances', id);
        const a = await tx.get(ref);
        const mref = fsMod.doc(db, 'alliances', id, 'members', member);
        const m = await tx.get(mref);
        if (!a.exists() || !m.exists()) return;
        tx.delete(mref);
        tx.update(ref, { count: Math.max(1, num(a.data().count) - 1) });
      }),
    );
  }

  setAllianceFlag(id: string, flag: string) {
    return this.db(async ({ db, fsMod }) => {
      await fsMod.updateDoc(fsMod.doc(db, 'alliances', id), { flag });
    });
  }

  /**
   * 보스 피해·연맹전 점수 올리기 (주가 바뀌면 새로 셈).
   * 연맹원이 아니면(쫓겨났거나 연맹이 없어짐) 'gone'
   */
  allianceFlush(id: string, me: { name: string; title: string }, wk: string, f: { war: number; dmg: number }): Promise<{ score: number; mine: AllyMember } | 'gone'> {
    return this.db(({ db, fsMod }, uid) =>
      fsMod.runTransaction(db, async (tx) => {
        const ref = fsMod.doc(db, 'alliances', id);
        const mref = fsMod.doc(db, 'alliances', id, 'members', uid);
        const [a, m] = [await tx.get(ref), await tx.get(mref)];
        if (!a.exists() || !m.exists()) return 'gone' as const;
        const md = m.data();
        const same = str(md.wk) === wk;
        const mine: AllyMember = { uid, name: me.name, title: me.title, wk, dmg: (same ? num(md.dmg) : 0) + f.dmg, war: (same ? num(md.war) : 0) + f.war, t: Date.now() };
        tx.update(mref, { name: mine.name, title: mine.title, wk, dmg: mine.dmg, war: mine.war, t: mine.t });
        const ad = a.data();
        let score = str(ad.wk) === wk ? num(ad.score) : 0;
        if (f.war > 0) {
          score += f.war;
          tx.update(ref, { score, wk });
        }
        return { score, mine };
      }),
    );
  }
}

/** 순위표 필드 — 시즌 점수는 시즌이 앞에 붙은 rlp로 줄 세움 */
function boardField(key: BoardKey): string {
  return key === 'lp' ? 'rlp' : key;
}

function toAlly(id: string, d: Record<string, unknown>): AllyInfo {
  return { id, name: str(d.name) || '?', tag: str(d.tag), flag: str(d.flag), leader: str(d.leader), count: num(d.count), wk: str(d.wk), score: num(d.score) };
}
