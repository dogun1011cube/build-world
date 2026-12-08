import type { UI } from './ui';
import { BUILDINGS } from '../data/buildings';
import { MEGASTRUCTURES } from '../data/planets';
import { RESOURCES, RESOURCE_ORDER } from '../data/resources';
import { t } from './i18n';

interface Planned {
  /** 지금부터 몇 초 뒤 */
  at: number;
  title: string;
  body: string;
}

/**
 * 브라우저 알림 — 창을 내려 두면(탭이 숨겨지면) 그때 예정된 일을 미리 계산해 시간 맞춰 알려 줌.
 * 게임은 숨겨진 동안 멈췄다가 돌아오면 한꺼번에 따라잡기 때문에, 숨겨질 때 남은 시간으로 예약해 둠.
 * 서비스 워커가 없으므로 브라우저(탭)가 열려 있는 동안만 동작함.
 */
export class Notifier {
  private timers: number[] = [];

  constructor(private ui: UI) {
    if (typeof document === 'undefined') return;
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.schedule();
      else this.clear();
    });
  }

  static get supported(): boolean {
    return typeof window !== 'undefined' && 'Notification' in window;
  }

  static get permission(): NotificationPermission {
    return Notifier.supported ? Notification.permission : 'denied';
  }

  /** 설정에서 켤 때 — 권한을 묻고 결과를 알려 줌 */
  async enable(): Promise<boolean> {
    if (!Notifier.supported) {
      this.ui.toast({ text: t('이 브라우저는 알림을 지원하지 않아요'), kind: 'warn' });
      return false;
    }
    let p = Notification.permission;
    if (p === 'default') {
      try {
        p = await Notification.requestPermission();
      } catch {
        p = 'denied';
      }
    }
    if (p !== 'granted') {
      this.ui.toast({ text: t('알림이 차단되어 있어요 — 브라우저 사이트 설정에서 허용해 주세요'), kind: 'warn' });
      return false;
    }
    this.ui.toast({ text: t('알림을 켰어요 — 창을 내려 두면 건물 완공·탐사 귀환을 알려 줘요'), kind: 'good' });
    return true;
  }

  private clear() {
    for (const id of this.timers) clearTimeout(id);
    this.timers = [];
  }

  /** 앞으로 일어날 일 — 테스트에서도 쓰려고 공개 */
  plan(): Planned[] {
    const core = this.ui.core;
    const st = core.state;
    const out: Planned[] = [];
    const bm = core.prestige.buildMult();
    for (const p of st.planets) {
      for (const b of p.buildings) {
        if (b.progress >= 1) continue;
        const bt = BUILDINGS[b.type].buildTime * bm;
        if (bt <= 0) continue;
        out.push({ at: (1 - b.progress) * bt, title: t('건물 완공!'), body: t('{p}: {b} 건설이 끝났어요', { p: p.name, b: t(BUILDINGS[b.type].name) }) });
      }
    }
    for (const e of st.expeditions) {
      const left = e.start + e.duration - st.time;
      if (left > 0) out.push({ at: left, title: t('탐사선이 돌아왔어요'), body: t('탐사 결과를 확인해 보세요') });
    }
    for (const m of st.megas) {
      if (m.done) continue;
      const d = MEGASTRUCTURES[m.id];
      out.push({ at: (1 - m.progress) * d.buildTime, title: t('거대 구조물 완성!'), body: t(d.name) });
    }
    // 기본 자원 저장고가 가득 차는 때
    const rates = core.res.theoreticalRates();
    for (const r of RESOURCE_ORDER) {
      if (RESOURCES[r].tier !== 0) continue;
      const net = rates.prod[r] - rates.cons[r];
      const cur = core.res.get(r);
      const cap = core.res.cap(r);
      if (net <= 0 || cur >= cap * 0.98) continue;
      out.push({ at: (cap - cur) / net, title: t('저장고가 가득 찼어요'), body: t('{r}이(가) 가득 찼어요 — 저장고를 늘리거나 써 보세요', { r: t(RESOURCES[r].name) }) });
    }
    // 가까운 일끼리 묶음 (20초 안)
    out.sort((a, b) => a.at - b.at);
    const merged: Planned[] = [];
    for (const n of out) {
      const last = merged[merged.length - 1];
      if (last && n.at - last.at < 20) {
        if (last.title !== n.title) last.title = t('여러 일이 끝났어요');
        last.body += ' · ' + n.body;
        continue;
      }
      merged.push({ ...n });
    }
    return merged.filter((n) => n.at > 5 && n.at < 12 * 3600).slice(0, 8);
  }

  private schedule() {
    this.clear();
    const st = this.ui.core.state;
    if (!st.settings.notify || Notifier.permission !== 'granted' || this.ui.app.visit) return;
    for (const n of this.plan()) {
      const id = window.setTimeout(() => this.show(n), n.at * 1000);
      this.timers.push(id);
    }
  }

  private show(n: Planned) {
    if (!document.hidden) return;
    try {
      const note = new Notification(n.title, { body: n.body.length > 180 ? n.body.slice(0, 177) + '…' : n.body, tag: 'bw-' + n.title, icon: (document.querySelector('link[rel="icon"]') as HTMLLinkElement | null)?.href });
      note.onclick = () => {
        window.focus();
        note.close();
      };
    } catch {
      // 안드로이드 크롬 등은 서비스 워커 없이 new Notification을 막음 — 조용히 무시
    }
  }
}
