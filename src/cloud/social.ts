/**
 * 온라인 기능 — Firestore에 공개 프로필·선물·슬라임 교환을 저장합니다.
 *
 *  profiles/{uid}            공개 프로필 + 행성 모습(snap, 문자열)
 *  profiles/{uid}/likes/{me} 좋아요 (한 사람당 하나)
 *  gifts/{id}                친구에게 보낸 선물 (받는 사람이 열면 삭제)
 *  trades/{id}               슬라임 교환 제안
 *  battles/{id}              함대전 기록 (방어한 사람이 확인하면 삭제)
 *
 * 접근 권한은 저장소의 firestore.rules가 지킵니다.
 */
import type { Account, FB } from './account';
import type { GiftKind, PlanetSnap, ProfileSummary, SlimeGift } from '../core/managers/online';
import type { SlimeId } from '../data/slimes';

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
}

/** 프로필과 함께 올리는 함대전 정보 */
export interface PvpPublic {
  def: string;
  dpow: number;
  peace: boolean;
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

export type BoardKey = 'score' | 'seeds' | 'beauty';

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
      const q = fsMod.query(fsMod.collection(db, 'profiles'), fsMod.orderBy(key, 'desc'), fsMod.limit(n));
      const r = await fsMod.getDocs(q);
      return r.docs.map((d) => toProfile(d.id, d.data()));
    });
  }

  /** 내 순위 (나보다 높은 사람 수 + 1) */
  rank(key: BoardKey, value: number): Promise<number> {
    return this.db(async ({ db, fsMod }) => {
      const q = fsMod.query(fsMod.collection(db, 'profiles'), fsMod.where(key, '>', value));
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
}
