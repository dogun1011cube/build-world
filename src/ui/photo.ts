import type { UI } from './ui';
import { t, getLang } from './i18n';

/** 사진 모드 — 메뉴를 모두 숨기고 지금 화면을 워터마크와 함께 PNG로 저장 */
export class PhotoMode {
  active = false;
  private bar: HTMLElement;
  private busy = false;

  constructor(private ui: UI, root: HTMLElement) {
    this.bar = document.createElement('div');
    this.bar.id = 'photobar';
    this.bar.className = 'frame';
    root.appendChild(this.bar);
    this.render();
  }

  private render() {
    this.bar.innerHTML = `<span class="phint">${t('드래그·휠로 구도를 잡고 사진 찍기를 누르세요')}</span><button class="btn small gold" data-a="photoshot">${t('사진 찍기')}</button><button class="btn small ghost" data-a="photoexit">${t('나가기')}</button>`;
  }

  toggle() {
    if (this.active) this.exit();
    else this.enter();
  }

  enter() {
    if (this.active) return;
    const app = this.ui.app;
    if (!app.game) return;
    this.ui.panels.close();
    app.cancelMode();
    app.select(null);
    app.selectNode(null);
    this.ui.hideTip();
    this.active = true;
    document.body.classList.add('photo');
    app.sfx.play('open');
  }

  exit() {
    if (!this.active) return;
    this.active = false;
    document.body.classList.remove('photo');
    this.ui.app.sfx.play('close');
  }

  act(a: string): boolean {
    if (a === 'photoshot') this.shoot();
    else if (a === 'photoexit') this.exit();
    else return false;
    return true;
  }

  private shoot() {
    const game = this.ui.app.game;
    if (!game || this.busy) return;
    this.busy = true;
    this.ui.app.sfx.play('discovery');
    const flash = document.createElement('div');
    flash.className = 'pflash';
    document.body.appendChild(flash);
    setTimeout(() => flash.remove(), 500);
    game.renderer.snapshot((img) => {
      try {
        if (img instanceof HTMLImageElement) this.compose(img);
      } finally {
        this.busy = false;
      }
    });
  }

  private compose(img: HTMLImageElement) {
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d');
    if (!g) return;
    g.imageSmoothingEnabled = false;
    g.drawImage(img, 0, 0);
    // 워터마크 — 오른쪽 아래
    const core = this.ui.app.viewCore;
    const planet = core.planets.active;
    const owner = this.ui.app.visit ? this.ui.app.visit.name : '';
    const date = new Date().toLocaleDateString(getLang() === 'en' ? 'en-US' : 'ko-KR');
    const s = Math.max(1, Math.round(Math.min(w, h) / 420));
    const line1 = 'BUILD WORLD';
    const line2 = `${owner ? owner + ' · ' : ''}${planet.name} · ${date}`;
    g.font = `bold ${12 * s}px Galmuri11, monospace`;
    const w1 = g.measureText(line1).width;
    g.font = `${9 * s}px Galmuri11, monospace`;
    const w2 = g.measureText(line2).width;
    const pad = 8 * s;
    const bw = Math.max(w1, w2) + pad * 2;
    const bh = 34 * s;
    const x = w - bw - 10 * s;
    const y = h - bh - 10 * s;
    g.fillStyle = 'rgba(8, 14, 32, 0.72)';
    g.fillRect(x, y, bw, bh);
    g.fillStyle = '#ffd36b';
    g.font = `bold ${12 * s}px Galmuri11, monospace`;
    g.textBaseline = 'top';
    g.fillText(line1, x + pad, y + 5 * s);
    g.fillStyle = '#d8e4ff';
    g.font = `${9 * s}px Galmuri11, monospace`;
    g.fillText(line2, x + pad, y + 20 * s);
    c.toBlob((blob) => {
      if (!blob) return;
      const d = new Date();
      const p2 = (n: number) => String(n).padStart(2, '0');
      const name = `build-world-${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}.png`;
      void this.deliver(blob, name);
    }, 'image/png');
  }

  /** 휴대폰에서는 공유 시트, 그 밖에는 내려받기 */
  private async deliver(blob: Blob, name: string) {
    const coarse = window.matchMedia?.('(pointer: coarse)').matches;
    if (coarse && typeof File !== 'undefined' && navigator.canShare) {
      const file = new File([blob], name, { type: 'image/png' });
      if (navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: 'BUILD WORLD' });
          return;
        } catch (e) {
          if ((e as Error)?.name === 'AbortError') return;
        }
      }
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    this.ui.toast({ text: t('사진을 저장했어요'), kind: 'good', icon: 'star' });
  }
}
