/**
 * 언어 — 한국어(기본)와 영어(베타).
 * 영어일 때: 게임 데이터 이름·설명을 id로 바꿔 넣고(applyDataLang), 화면에 쓰는 HTML의 글자 부분을
 * 사전과 패턴으로 바꿔요(installDomTranslation). 사전에 없는 문장은 한국어로 남아요.
 */
import { DATA, PATTERNS, SENTENCES, UI } from '../data/i18n-en';
import { BUILDINGS, SHIPS } from '../data/buildings';
import { SLIMES } from '../data/slimes';
import { TECHS } from '../data/research';
import { STAGES, BIOMES } from '../data/planets';
import { RESOURCES } from '../data/resources';
import { ACHIEVEMENTS } from '../data/achievements';
import { TRAITS } from '../data/life';

export type Lang = 'ko' | 'en';

let lang: Lang = 'ko';

export function getLang(): Lang {
  return lang;
}

export function setLang(l: Lang) {
  lang = l === 'en' ? 'en' : 'ko';
  if (typeof document !== 'undefined') document.documentElement.lang = lang;
}

/** 코드 안의 한국어 문장 → 현재 언어 ({이름} 자리 채우기) */
export function t(ko: string, vars?: Record<string, string | number>): string {
  let s = lang === 'en' ? SENTENCES[ko] ?? UI[ko] ?? trText(ko) : ko;
  if (vars) s = s.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? ''));
  return lang === 'ko' ? josa(s) : s;
}

/** 받침에 맞춰 을(를)·이(가)·은(는)·와(과)·(으)로 고르기 */
export function josa(s: string): string {
  return s.replace(/([가-힣])(을\(를\)|이\(가\)|은\(는\)|와\(과\)|\(으\)로)/g, (_, ch: string, p: string) => {
    const jong = (ch.charCodeAt(0) - 0xac00) % 28;
    const has = jong !== 0;
    const pick: Record<string, [string, string]> = { '을(를)': ['을', '를'], '이(가)': ['이', '가'], '은(는)': ['은', '는'], '와(과)': ['과', '와'], '(으)로': [jong === 8 || !has ? '로' : '으로', '로'] };
    const [a, b] = pick[p];
    return ch + (has ? a : b);
  });
}

const HANGUL = /[가-힣]/;

/** 글자 한 덩어리 번역 — 앞뒤 공백은 그대로 */
export function trText(raw: string): string {
  if (lang !== 'en' || !HANGUL.test(raw)) return raw;
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(raw)!;
  const s = m[2];
  let out = UI[s] ?? SENTENCES[s];
  if (out === undefined) {
    for (const [re, rep] of PATTERNS) {
      if (re.test(s)) {
        out = typeof rep === 'string' ? s.replace(re, rep) : s.replace(re, rep as (...a: string[]) => string);
        break;
      }
    }
  }
  return out === undefined ? raw : m[1] + out + m[3];
}

/** HTML 문자열의 글자·placeholder·title 번역 */
export function trHTML(html: string): string {
  if (lang !== 'en' || !HANGUL.test(html)) return html;
  return html
    .replace(/>([^<>]+)</g, (all, txt: string) => (HANGUL.test(txt) ? '>' + trText(txt) + '<' : all))
    .replace(/^([^<>]+)(?=<|$)/, (txt: string) => trText(txt))
    .replace(/>([^<>]+)$/, (all, txt: string) => (HANGUL.test(txt) ? '>' + trText(txt) : all))
    .replace(/ (placeholder|title)="([^"]*)"/g, (all, a: string, v: string) => (HANGUL.test(v) ? ` ${a}="${trText(v)}"` : all));
}

let installed = false;

/** 영어일 때 — innerHTML로 쓰는 모든 화면 글자를 번역 */
export function installDomTranslation() {
  if (lang !== 'en' || installed) return;
  installed = true;
  const desc = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
  if (!desc?.set || !desc.get) return;
  Object.defineProperty(Element.prototype, 'innerHTML', {
    configurable: true,
    enumerable: desc.enumerable,
    get() {
      return desc.get!.call(this);
    },
    set(v: string) {
      desc.set!.call(this, trHTML(String(v)));
    },
  });
}

/** 영어일 때 — 게임 데이터의 이름·설명을 바꿔 넣음 (새로고침 전까지 유지) */
export function applyDataLang() {
  if (lang !== 'en') return;
  const put = (obj: { name: string; desc?: string } | undefined, p: [string, string] | string | undefined) => {
    if (!obj || !p) return;
    if (typeof p === 'string') obj.name = p;
    else {
      obj.name = p[0];
      if (p[1] && 'desc' in obj) obj.desc = p[1];
    }
  };
  for (const [id, p] of Object.entries(DATA.b)) put(BUILDINGS[id as keyof typeof BUILDINGS], p);
  for (const [id, p] of Object.entries(DATA.ship)) put((SHIPS as Record<string, { name: string; desc?: string }>)[id], p);
  for (const [id, p] of Object.entries(DATA.s)) put(SLIMES[id as keyof typeof SLIMES], p);
  for (const tch of TECHS) put(tch, DATA.t[tch.id]);
  for (const st of STAGES) put(st as unknown as { name: string; desc?: string }, DATA.st[st.level]);
  for (const [id, n] of Object.entries(DATA.bi)) put(BIOMES[id as keyof typeof BIOMES] as unknown as { name: string }, n);
  for (const [id, n] of Object.entries(DATA.r)) put(RESOURCES[id as keyof typeof RESOURCES] as unknown as { name: string }, n);
  for (const a of ACHIEVEMENTS) put(a, DATA.a[a.id]);
  for (const [id, p] of Object.entries(DATA.tr)) put(TRAITS[id as keyof typeof TRAITS] as unknown as { name: string; desc?: string }, p);
}
