/**
 * Firebase 계정 — 로그인(Google · 이메일)과 클라우드 저장.
 *
 * 기본 설정은 아래 DEFAULT_CONFIG이며 환경 변수(VITE_FB_*)로 바꿀 수 있습니다.
 * Firebase SDK는 계정 기능을 쓸 때 동적으로 불러옵니다.
 */
import type { FirebaseApp } from 'firebase/app';
import type { Auth, User } from 'firebase/auth';
import type { Firestore } from 'firebase/firestore';

const env = import.meta.env;
/**
 * Build World Firebase 프로젝트의 웹 설정 (브라우저에 공개되는 값 — 비밀 아님).
 * 다른 프로젝트를 쓰려면 VITE_FB_* 환경 변수로 덮어씁니다. 데이터 보호는 firestore.rules가 담당.
 */
const DEFAULT_CONFIG = {
  apiKey: 'AIzaSyBZoyUgQJPQGphZ0Pav8WtEBgI6yAgncFQ',
  authDomain: 'build-world-badd9.firebaseapp.com',
  projectId: 'build-world-badd9',
  appId: '1:73472403469:web:4dfb73294d8b1f73b14d44',
};
const CONFIG = {
  apiKey: (env.VITE_FB_API_KEY as string | undefined) || DEFAULT_CONFIG.apiKey,
  authDomain: (env.VITE_FB_AUTH_DOMAIN as string | undefined) || DEFAULT_CONFIG.authDomain,
  projectId: (env.VITE_FB_PROJECT_ID as string | undefined) || DEFAULT_CONFIG.projectId,
  appId: (env.VITE_FB_APP_ID as string | undefined) || DEFAULT_CONFIG.appId,
};

export interface AccountUser {
  uid: string;
  name: string;
  email: string;
  provider: 'google' | 'password' | 'other';
}

export interface CloudSave {
  data: string;
  /** 클라우드에 올린 시각 (ms) */
  t: number;
  stage: number;
}

export interface FB {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
  authMod: typeof import('firebase/auth');
  fsMod: typeof import('firebase/firestore');
}

const ERRORS: Record<string, string> = {
  'auth/email-already-in-use': '이미 가입된 이메일이에요',
  'auth/invalid-email': '이메일 형식이 올바르지 않아요',
  'auth/invalid-credential': '이메일 또는 비밀번호가 틀렸어요',
  'auth/wrong-password': '이메일 또는 비밀번호가 틀렸어요',
  'auth/user-not-found': '가입되지 않은 이메일이에요',
  'auth/weak-password': '비밀번호는 6자 이상이어야 해요',
  'auth/missing-password': '비밀번호를 입력하세요',
  'auth/too-many-requests': '시도가 너무 많아요. 잠시 후 다시 해 주세요',
  'auth/popup-closed-by-user': '로그인 창이 닫혔어요',
  'auth/cancelled-popup-request': '로그인 창이 닫혔어요',
  'auth/network-request-failed': '네트워크에 연결할 수 없어요',
  'auth/unauthorized-domain': '이 사이트 주소가 Firebase 승인 도메인에 없어요',
  'auth/operation-not-allowed': '이 로그인 방식이 Firebase에서 꺼져 있어요',
  'auth/configuration-not-found': 'Firebase Authentication이 아직 켜지지 않았어요',
  'permission-denied': '클라우드 저장 권한이 없어요 (Firestore 보안 규칙 확인)',
  unavailable: '클라우드 서버에 연결할 수 없어요',
};

export function accountError(e: unknown): string {
  const code = (e as { code?: string })?.code ?? '';
  if (code.startsWith('auth/api-key-not-valid') || code === 'auth/invalid-api-key') return 'Firebase 설정(API 키)이 올바르지 않아요';
  return ERRORS[code] ?? (code ? `오류: ${code}` : '알 수 없는 오류가 발생했어요');
}

export class Account {
  readonly configured = !!(CONFIG.apiKey && CONFIG.authDomain && CONFIG.projectId);
  user: AccountUser | null = null;
  /** 첫 로그인 상태 확인이 끝났는지 */
  ready = false;
  busy = false;
  lastCloudSave = 0;
  /** 마지막 클라우드 저장 실패 사유 (성공하면 지워짐) */
  lastError = '';
  private fbP: Promise<FB> | null = null;
  private hs = new Set<(u: AccountUser | null, first: boolean) => void>();

  on(h: (u: AccountUser | null, first: boolean) => void) {
    this.hs.add(h);
    return () => this.hs.delete(h);
  }

  /** Firebase SDK (처음 쓸 때 불러옴) */
  fb(): Promise<FB> {
    if (!this.configured) return Promise.reject(new Error('Firebase가 설정되지 않았어요'));
    this.fbP ??= (async () => {
      const [{ initializeApp }, authMod, fsMod] = await Promise.all([import('firebase/app'), import('firebase/auth'), import('firebase/firestore')]);
      const emu = import.meta.env.DEV && new URLSearchParams(location.search).has('emu');
      const app = initializeApp(emu ? { ...CONFIG, projectId: 'demo-bw' } : CONFIG);
      const auth = authMod.getAuth(app);
      auth.languageCode = 'ko';
      const db = fsMod.getFirestore(app);
      // 개발 서버에서 ?emu=1 — 로컬 Firebase 에뮬레이터 사용 (실제 계정을 만들지 않고 시험). 배포 빌드에서는 빠짐
      if (emu) {
        authMod.connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
        fsMod.connectFirestoreEmulator(db, '127.0.0.1', 8085);
      }
      return { app, auth, db, authMod, fsMod };
    })();
    return this.fbP;
  }

  /** 로그인 상태 감시 시작 (새로고침해도 로그인 유지) */
  async init() {
    if (!this.configured) {
      this.ready = true;
      return;
    }
    try {
      const { auth, authMod } = await this.fb();
      // 팝업이 막혀 리다이렉트로 로그인한 경우 결과 처리
      authMod.getRedirectResult(auth).catch(() => undefined);
      let first = true;
      authMod.onAuthStateChanged(auth, (u) => {
        this.user = u ? toUser(u) : null;
        this.ready = true;
        for (const h of [...this.hs]) h(this.user, first);
        first = false;
      });
    } catch (e) {
      console.warn('Firebase 초기화 실패', e);
      this.ready = true;
    }
  }

  private async run<T>(f: (fb: FB) => Promise<T>): Promise<T> {
    this.busy = true;
    try {
      return await f(await this.fb());
    } finally {
      this.busy = false;
    }
  }

  loginGoogle() {
    return this.run(async ({ auth, authMod }) => {
      const provider = new authMod.GoogleAuthProvider();
      try {
        await authMod.signInWithPopup(auth, provider);
      } catch (e) {
        // 팝업 차단(일부 모바일 브라우저) → 리다이렉트
        if ((e as { code?: string }).code === 'auth/popup-blocked') await authMod.signInWithRedirect(auth, provider);
        else throw e;
      }
    });
  }

  loginEmail(email: string, pw: string) {
    return this.run(({ auth, authMod }) => authMod.signInWithEmailAndPassword(auth, email, pw).then(() => undefined));
  }

  signUpEmail(email: string, pw: string) {
    return this.run(({ auth, authMod }) => authMod.createUserWithEmailAndPassword(auth, email, pw).then(() => undefined));
  }

  resetPassword(email: string) {
    return this.run(({ auth, authMod }) => authMod.sendPasswordResetEmail(auth, email));
  }

  logout() {
    return this.run(({ auth, authMod }) => authMod.signOut(auth));
  }

  /** 클라우드에 저장 — saves/{uid} 문서 하나 */
  cloudSave(data: string, stage: number) {
    const uid = this.user?.uid;
    if (!uid) return Promise.reject(new Error('로그인이 필요해요'));
    return this.run(async ({ db, fsMod }) => {
      const t = Date.now();
      await fsMod.setDoc(fsMod.doc(db, 'saves', uid), { data, t, stage, v: 1 });
      this.lastCloudSave = t;
      this.lastError = '';
    });
  }

  cloudLoad(): Promise<CloudSave | null> {
    const uid = this.user?.uid;
    if (!uid) return Promise.reject(new Error('로그인이 필요해요'));
    return this.run(async ({ db, fsMod }) => {
      const snap = await fsMod.getDoc(fsMod.doc(db, 'saves', uid));
      if (!snap.exists()) return null;
      const d = snap.data();
      if (typeof d.data !== 'string') return null;
      return { data: d.data, t: Number(d.t) || 0, stage: Number(d.stage) || 1 };
    });
  }
}

function toUser(u: User): AccountUser {
  const pid = u.providerData[0]?.providerId;
  return {
    uid: u.uid,
    name: u.displayName || u.email?.split('@')[0] || '모험가',
    email: u.email ?? '',
    provider: pid === 'google.com' ? 'google' : pid === 'password' ? 'password' : 'other',
  };
}
