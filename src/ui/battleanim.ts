/**
 * 함대전 연출 — 저장된 입력과 시드로 전투를 다시 계산해서 캔버스에 그려요.
 * 다시보기도 같은 함수를 써요.
 */
import type { UI } from './ui';
import type { BattleRecord } from '../core/state';
import { fight, sidePower, captainText, unitName, type BattleResult, type BSide, type BUnit, type Shot } from '../core/battle';
import { FORMATIONS } from '../data/battle';
import { noteText } from '../core/managers/pvp';
import type { Weapon } from '../data/frontier';
import { drawShip } from '../art/space';
import { fmt } from '../data/resources';
import { esc, ic, slimeURL } from './util';
import { PAINTS, type PaintId } from '../data/league';
import { flagImg, titleTag } from './flag';

const W = 480;
const H = 270;
const FLIGHT = 0.32;
const S = 2;

interface Ev {
  t: number;
  side: 'a' | 'd';
  shot: Shot;
  round: number;
}

interface Pop {
  x: number;
  y: number;
  t: number;
  text: string;
  color: string;
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  t: number;
  c: string;
}

const spriteCache = new Map<string, HTMLCanvasElement>();
function sprite(key: string, gen: () => HTMLCanvasElement): HTMLCanvasElement {
  let c = spriteCache.get(key);
  if (!c) {
    c = gen();
    spriteCache.set(key, c);
  }
  return c;
}

function flip(src: HTMLCanvasElement): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = src.width;
  c.height = src.height;
  const g = c.getContext('2d')!;
  g.translate(src.width, 0);
  g.scale(-1, 1);
  g.drawImage(src, 0, 0);
  return c;
}

function pixels(w: number, h: number, draw: (px: (x: number, y: number, ww: number, hh: number, c: string) => void) => void): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w * S;
  c.height = h * S;
  const g = c.getContext('2d')!;
  draw((x, y, ww, hh, col) => {
    g.fillStyle = col;
    g.fillRect(x * S, y * S, ww * S, hh * S);
  });
  return c;
}

/** 방어 포탑 (왼쪽을 겨눔) */
function turret(): HTMLCanvasElement {
  return pixels(18, 16, (p) => {
    p(3, 11, 12, 5, '#4c586c');
    p(3, 11, 12, 1, '#8b9bb0');
    p(5, 6, 8, 6, '#9aa6b8');
    p(5, 6, 8, 2, '#d8dee8');
    p(6, 8, 2, 2, '#7ff0ff');
    p(0, 8, 6, 2, '#c9d5e2');
    p(0, 8, 1, 2, '#ff9a7a');
  });
}

/** 미끼 위성 */
function decoy(): HTMLCanvasElement {
  return pixels(18, 12, (p) => {
    p(0, 3, 6, 6, '#3a5fb8');
    p(1, 4, 4, 4, '#5a8af0');
    p(12, 3, 6, 6, '#3a5fb8');
    p(13, 4, 4, 4, '#5a8af0');
    p(6, 5, 6, 2, '#8b9bb0');
    p(7, 2, 4, 8, '#c9d5e2');
    p(8, 3, 2, 2, '#ffd56a');
    p(8, 0, 2, 2, '#ff5a6a');
  });
}

/** 함선 색 칠하기 — 명암은 그대로 두고 색만 곱해요 */
function dye(src: HTMLCanvasElement, color: string): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = src.width;
  c.height = src.height;
  const g = c.getContext('2d')!;
  g.drawImage(src, 0, 0);
  g.globalCompositeOperation = 'multiply';
  g.fillStyle = color;
  g.fillRect(0, 0, c.width, c.height);
  g.globalCompositeOperation = 'destination-in';
  g.drawImage(src, 0, 0);
  return c;
}

function unitSprite(u: BUnit, right: boolean, paint?: string): HTMLCanvasElement {
  if (u.k === 'tower') return sprite('turret', turret);
  if (u.k === 'decoy') return sprite('decoy', decoy);
  const raw = sprite(`ship:${u.t}`, () => drawShip(u.t as never).toCanvas(S));
  const p = paint && PAINTS[paint as PaintId] ? paint : '';
  const base = p ? sprite(`ship:${u.t}:${p}`, () => dye(raw, PAINTS[p as PaintId].color)) : raw;
  return right ? sprite(`ship:${u.t}:${p}:flip`, () => flip(base)) : base;
}

/** 유닛 자리 — 공격 측은 왼쪽, 방어 측은 오른쪽 */
function layout(side: BSide, right: boolean): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  const ships = side.units.map((u, i) => ({ u, i })).filter((x) => x.u.k === 'ship');
  const towers = side.units.map((u, i) => ({ u, i })).filter((x) => x.u.k === 'tower');
  const decoys = side.units.map((u, i) => ({ u, i })).filter((x) => x.u.k === 'decoy');
  const col = (list: { i: number }[], x: number, top = 58, gap = 50) => {
    const h = (list.length - 1) * gap;
    const y0 = Math.max(top, (H + 30) / 2 - h / 2);
    list.forEach((e, k) => (out[e.i] = { x, y: y0 + k * gap }));
  };
  const rows = Math.max(1, Math.ceil(ships.length / 3));
  const cols: { i: number }[][] = [[], [], []];
  ships.forEach((e, k) => cols[Math.floor(k / rows)].push(e));
  const xs = right ? [290, 340, 390] : [150, 100, 50];
  cols.forEach((c, k) => col(c, xs[k], 54, Math.min(52, 200 / Math.max(1, c.length - 1 || 1))));
  if (right) {
    col(towers, 440, 60, 50);
    col(decoys, 245, 50, 42);
  }
  return out;
}

const WEAPON_COLOR: Record<Weapon, string> = { laser: '#7ff0ff', missile: '#ffb347', fighter: '#b0ff7a' };

export interface PlayOpts {
  /** 내가 공격 측인지 방어 측인지 (결과 문구) */
  role: 'atk' | 'def';
  title?: string;
  /** 끝난 뒤 버튼 (복수 등) */
  extra?: string;
  onAction?: (a: string, v: string) => boolean | void;
  result?: BattleResult;
}

let uid = 0;

export function playBattle(ui: UI, rec: BattleRecord, opts: Partial<PlayOpts> = {}) {
  const role = opts.role ?? rec.role;
  const res = opts.result ?? fight(rec.a, rec.d, rec.seed);
  const a = rec.a;
  const d = rec.d;
  const id = `b${++uid}`;
  const myWin = role === 'atk' ? res.win : !res.win;
  const sideHead = (s: BSide, cls: string) =>
    `<div class="bside ${cls}">${s.cap ? `<img class="sico" src="${slimeURL(s.cap.sp, s.cap.evo, 2)}" alt="" title="${esc(captainText(s.cap))}">` : ''}<div><b>${s.flag ? flagImg(s.flag, 1) + ' ' : ''}${esc(s.name)}</b>${titleTag(s.title)}<div class="meta">${FORMATIONS[s.form].name} · 전력 ${fmt(sidePower(s))}</div></div></div>`;
  const gains = Object.entries(rec.gains)
    .filter(([, v]) => (v as number) > 0)
    .map(([k, v]) => `<span>${ic(k)} +${fmt(v as number)}</span>`)
    .join('');
  const endText =
    res.end === 'empty' ? '방어 병력이 없어 싸움 없이 끝났어요' : res.end === 'wipeD' ? '방어 측이 모두 격파됐어요' : res.end === 'wipeA' ? '공격 함대가 모두 격파됐어요' : `${res.rounds.length}라운드가 끝나 남은 내구도로 판정 (공격 ${Math.round(res.aLeft * 100)}% · 방어 ${Math.round(res.dLeft * 100)}%)`;
  const resultHTML = `<div class="bresult ${myWin ? 'win' : 'lose'}"><b>${myWin ? (role === 'atk' ? '승리!' : '방어 성공!') : role === 'atk' ? '패배…' : '방어 실패…'}</b><div class="meta">${esc(endText)}</div>
    ${gains ? `<div class="costs" style="justify-content:center">${gains}</div>` : rec.friendly ? '<div class="meta">친선전이라 보상은 없어요</div>' : rec.note ? `<div class="meta">${esc(noteText(rec.note))}</div>` : ''}</div>`;

  let speed = 1;
  let now = 0;
  let done = false;
  let finish = () => {};

  ui.modal({
    cls: 'battle',
    html: `<h3>${esc(opts.title ?? (rec.friendly ? 'FRIENDLY MATCH' : 'FLEET BATTLE'))}</h3>
      <div class="bhead">${sideHead(a, 'a')}<span class="vs">VS</span>${sideHead(d, 'd')}</div>
      <canvas class="bcv" id="${id}" width="${W}" height="${H}"></canvas>
      <div class="bfoot" id="${id}r"><div class="meta">${esc(unitCount(a))} vs ${esc(unitCount(d))}</div></div>
      <div class="btnrow" id="${id}b"><button class="btn small" data-a="bspeed">2배속</button><button class="btn small" data-a="bskip">건너뛰기</button><button class="btn small primary" data-a="mclose">닫기</button></div>`,
    onAction: (act, v) => {
      if (act === 'bspeed') {
        speed = speed === 1 ? 2.5 : 1;
        const b = document.querySelector(`#${id}b [data-a="bspeed"]`);
        if (b) b.textContent = speed === 1 ? '2배속' : '보통 속도';
        return false;
      }
      if (act === 'bskip') {
        finish();
        return false;
      }
      return opts.onAction?.(act, v);
    },
  });

  // ── 타임라인 ──
  const evs: Ev[] = [];
  const roundAt: number[] = [];
  let t = 0.7;
  res.rounds.forEach((r, ri) => {
    roundAt.push(t);
    const list: { side: 'a' | 'd'; shot: Shot }[] = [];
    const n = Math.max(r.a.length, r.d.length);
    for (let i = 0; i < n; i++) {
      if (r.a[i]) list.push({ side: 'a', shot: r.a[i] });
      if (r.d[i]) list.push({ side: 'd', shot: r.d[i] });
    }
    const gap = Math.min(0.1, 1.3 / Math.max(1, list.length));
    list.forEach((x, i) => evs.push({ t: t + i * gap, side: x.side, shot: x.shot, round: ri }));
    t += list.length * gap + FLIGHT + 0.35;
  });
  const endAt = t + 0.2;

  const posA = layout(a, false);
  const posD = layout(d, true);
  const hpA = [...res.aMax];
  const hpD = [...res.dMax];
  const hitA: number[] = a.units.map(() => -9);
  const hitD: number[] = d.units.map(() => -9);
  const pops: Pop[] = [];
  const sparks: Spark[] = [];
  let next = 0;
  let healed = -1;

  const stars = document.createElement('canvas');
  stars.width = W;
  stars.height = H;
  {
    const g = stars.getContext('2d')!;
    const grd = g.createLinearGradient(0, 0, 0, H);
    grd.addColorStop(0, '#0b0a22');
    grd.addColorStop(1, '#1a1238');
    g.fillStyle = grd;
    g.fillRect(0, 0, W, H);
    let s = rec.seed || 1;
    const rnd = () => ((s = (s * 1103515245 + 12345) >>> 0) / 4294967296);
    for (let i = 0; i < 90; i++) {
      g.fillStyle = rnd() < 0.15 ? '#ffe9a8' : rnd() < 0.5 ? '#9ab4ff' : '#ffffff';
      g.globalAlpha = 0.3 + rnd() * 0.7;
      const z = rnd() < 0.1 ? 2 : 1;
      g.fillRect(Math.floor(rnd() * W), Math.floor(rnd() * H), z, z);
    }
    g.globalAlpha = 1;
  }

  const land = (e: Ev) => {
    const tgtPos = e.side === 'a' ? posD : posA;
    const hp = e.side === 'a' ? hpD : hpA;
    const hit = e.side === 'a' ? hitD : hitA;
    const p = tgtPos[e.shot.t];
    if (!p) return;
    if (e.shot.m) {
      pops.push({ x: p.x, y: p.y - 18, t: now, text: '빗나감', color: '#a8b0c8' });
      return;
    }
    hp[e.shot.t] = Math.max(0, hp[e.shot.t] - e.shot.d);
    hit[e.shot.t] = now;
    pops.push({ x: p.x + (Math.random() * 10 - 5), y: p.y - 18, t: now, text: `${e.shot.c ? '치명 ' : ''}${fmt(e.shot.d)}`, color: e.shot.c ? '#ffd56a' : '#ff8a7a' });
    if (e.shot.k || hp[e.shot.t] <= 0) {
      for (let i = 0; i < 14; i++) {
        const ang = Math.random() * Math.PI * 2;
        const sp = 30 + Math.random() * 60;
        sparks.push({ x: p.x, y: p.y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, t: now, c: Math.random() < 0.5 ? '#ffb347' : '#ffe680' });
      }
      ui.app.sfx.play('error');
    }
  };

  const heal = (ri: number) => {
    const last = ri === res.rounds.length - 1;
    if (last && (res.end === 'wipeA' || res.end === 'wipeD')) return;
    if (res.aHeal) hpA.forEach((h, k) => h > 0 && (hpA[k] = Math.min(res.aMax[k], Math.round(h + res.aMax[k] * res.aHeal))));
    if (res.dHeal) hpD.forEach((h, k) => h > 0 && (hpD[k] = Math.min(res.dMax[k], Math.round(h + res.dMax[k] * res.dHeal))));
  };

  finish = () => {
    if (done) return;
    done = true;
    now = Math.max(now, endAt);
    for (; next < evs.length; next++) land(evs[next]);
    res.aHp.forEach((h, i) => (hpA[i] = h));
    res.dHp.forEach((h, i) => (hpD[i] = h));
    const r = document.getElementById(`${id}r`);
    if (r) r.innerHTML = resultHTML;
    const b = document.getElementById(`${id}b`);
    if (b) b.innerHTML = `${opts.extra ?? ''}<button class="btn small ${myWin ? 'gold' : 'primary'}" data-a="mclose">확인</button>`;
    ui.app.sfx.play(myWin ? 'ready' : 'close');
  };

  const draw = (g: CanvasRenderingContext2D) => {
    g.imageSmoothingEnabled = false;
    g.drawImage(stars, 0, 0);
    const units = (side: BSide, pos: { x: number; y: number }[], hp: number[], max: number[], hit: number[], right: boolean) => {
      side.units.forEach((u, i) => {
        const p = pos[i];
        if (!p) return;
        const sp = unitSprite(u, right, side.paint ?? undefined);
        const dead = hp[i] <= 0;
        const shake = now - hit[i] < 0.15 ? (Math.random() < 0.5 ? -1 : 1) * 2 : 0;
        g.globalAlpha = dead ? 0.22 : 1;
        g.drawImage(sp, Math.round(p.x - sp.width / 2 + shake), Math.round(p.y - sp.height / 2 + (dead ? 4 : Math.sin(now * 2 + i) * 1.5)));
        g.globalAlpha = 1;
        if (dead) return;
        const bw = 30;
        const f = Math.max(0, hp[i] / max[i]);
        g.fillStyle = '#1a1030';
        g.fillRect(Math.round(p.x - bw / 2) - 1, Math.round(p.y + sp.height / 2 + 2) - 1, bw + 2, 5);
        g.fillStyle = u.k === 'decoy' ? '#7aa8ff' : f > 0.5 ? '#7ee08a' : f > 0.25 ? '#ffd56a' : '#ff6a6a';
        g.fillRect(Math.round(p.x - bw / 2), Math.round(p.y + sp.height / 2 + 2), Math.round(bw * f), 3);
      });
    };
    units(a, posA, hpA, res.aMax, hitA, false);
    units(d, posD, hpD, res.dMax, hitD, true);
    // 날아가는 공격
    for (const e of evs) {
      if (now < e.t || now > e.t + FLIGHT) continue;
      const src = (e.side === 'a' ? posA : posD)[e.shot.s];
      const tg = (e.side === 'a' ? posD : posA)[e.shot.t];
      if (!src || !tg) continue;
      const u = (e.side === 'a' ? a : d).units[e.shot.s];
      const k = (now - e.t) / FLIGHT;
      const ty = tg.y + (e.shot.m ? 16 : 0);
      const x = src.x + (tg.x - src.x) * k;
      const y = src.y + (ty - src.y) * k;
      const c = WEAPON_COLOR[u?.w ?? 'laser'];
      g.fillStyle = c;
      g.strokeStyle = c;
      if (u?.w === 'missile') {
        g.globalAlpha = 0.5;
        g.fillRect(Math.round(x - (tg.x - src.x) * 0.06), Math.round(y - (ty - src.y) * 0.06), 3, 3);
        g.globalAlpha = 1;
        g.fillRect(Math.round(x) - 2, Math.round(y) - 2, 4, 4);
      } else if (u?.w === 'fighter') {
        const wob = Math.sin(k * Math.PI * 3) * 8;
        g.fillRect(Math.round(x), Math.round(y + wob), 4, 2);
        g.fillRect(Math.round(x) + (e.side === 'a' ? 2 : -2), Math.round(y + wob) - 1, 2, 4);
      } else {
        g.lineWidth = 2;
        g.beginPath();
        const back = 0.18;
        g.moveTo(src.x + (tg.x - src.x) * Math.max(0, k - back), src.y + (ty - src.y) * Math.max(0, k - back));
        g.lineTo(x, y);
        g.stroke();
      }
    }
    // 폭발 불꽃
    for (const s of sparks) {
      const age = now - s.t;
      if (age > 0.6 || age < 0) continue;
      g.globalAlpha = 1 - age / 0.6;
      g.fillStyle = s.c;
      g.fillRect(Math.round(s.x + s.vx * age), Math.round(s.y + s.vy * age), 2, 2);
    }
    g.globalAlpha = 1;
    // 피해 숫자
    g.font = 'bold 12px "Galmuri11", monospace';
    g.textAlign = 'center';
    for (const p of pops) {
      const age = now - p.t;
      if (age > 0.9 || age < 0) continue;
      g.globalAlpha = 1 - age / 0.9;
      g.fillStyle = '#140c28';
      g.fillText(p.text, p.x + 1, p.y - age * 24 + 1);
      g.fillStyle = p.color;
      g.fillText(p.text, p.x, p.y - age * 24);
    }
    g.globalAlpha = 1;
    // 라운드 표시
    let ri = -1;
    for (let i = 0; i < roundAt.length; i++) if (now >= roundAt[i]) ri = i;
    g.font = 'bold 13px "Galmuri11", monospace';
    g.fillStyle = '#e6ecf5';
    if (!done) g.fillText(ri >= 0 ? `라운드 ${ri + 1}` : '전투 준비', W / 2, 22);
    if (done) {
      g.fillStyle = 'rgba(10,8,30,0.55)';
      g.fillRect(0, H / 2 - 26, W, 44);
      g.font = 'bold 22px "Galmuri11", monospace';
      g.fillStyle = myWin ? '#ffd56a' : '#ff8a7a';
      g.fillText(myWin ? (role === 'atk' ? '승리!' : '방어 성공!') : role === 'atk' ? '패배' : '방어 실패', W / 2, H / 2 + 4);
    }
  };

  // 모달이 차례를 기다릴 수도 있어서, 캔버스가 나타날 때까지 기다렸다가 시작
  let started = false;
  let last = 0;
  let waitUntil = performance.now() + 10 * 60_000;
  const loop = (ts: number) => {
    const cv = document.getElementById(id) as HTMLCanvasElement | null;
    if (!cv) {
      if (started || ts > waitUntil) return;
      requestAnimationFrame(loop);
      return;
    }
    if (!started) {
      started = true;
      last = ts;
      waitUntil = 0;
      if (ui.core.state.settings.reduceMotion) finish();
    }
    const dt = Math.min(0.05, (ts - last) / 1000);
    last = ts;
    if (!done) {
      now += dt * speed;
      while (next < evs.length && evs[next].t + FLIGHT <= now) land(evs[next++]);
      const ri = evs[next - 1]?.round ?? -1;
      if (ri > healed && (next >= evs.length || evs[next].round > ri)) {
        heal(ri);
        healed = ri;
      }
      if (now >= endAt) finish();
    } else now += dt;
    const g = cv.getContext('2d');
    if (g) draw(g);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

function unitCount(s: BSide): string {
  const n = { ship: 0, tower: 0, decoy: 0 };
  for (const u of s.units) n[u.k]++;
  const parts = [n.ship ? `함선 ${n.ship}` : '', n.tower ? `포탑 ${n.tower}` : '', n.decoy ? `미끼 ${n.decoy}` : ''].filter(Boolean);
  return `${s.name}: ${parts.join(' · ') || '없음'}`;
}

/** 전투 전 정찰 정보 */
export function scoutHTML(mine: BSide, theirs: BSide): string {
  const list = (s: BSide) => {
    const groups = new Map<string, number>();
    for (const u of s.units) {
      const k = unitName(u);
      groups.set(k, (groups.get(k) ?? 0) + 1);
    }
    return [...groups.entries()].map(([k, n]) => `${esc(k)}${n > 1 ? ` ×${n}` : ''}`).join(', ') || '없음';
  };
  return `<div class="bhead"><div class="bside a"><div><b>내 함대</b><div class="meta">전력 ${fmt(sidePower(mine))} · ${FORMATIONS[mine.form].name}</div></div></div><span class="vs">VS</span><div class="bside d"><div><b>${esc(theirs.name)}</b><div class="meta">전력 ${fmt(sidePower(theirs))} · 진형 ?</div></div></div></div>
    <div class="card" style="text-align:left"><div class="ds">내 편: ${list(mine)}</div><div class="ds">상대: ${list(theirs)}</div><div class="meta">${esc(captainText(mine.cap))}</div><div class="meta">상대 진형은 싸워 봐야 알아요. 돌격 &gt; 포위 &gt; 방어 &gt; 돌격</div></div>`;
}
