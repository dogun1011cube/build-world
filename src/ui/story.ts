import { STORIES, type StoryLayer, type StoryPanel } from '../data/story';
import { esc, slimeURL, buildingURL, planetURL, shipURL } from './util';

/** 단계 컷신 — 그림 패널 + 한 글자씩 나오는 글 */
export class StoryPlayer {
  private el: HTMLElement | null = null;
  private id = '';
  private panel = 0;
  private line = 0;
  private typing: number | null = null;
  private full = '';
  private onDone: (() => void) | null = null;
  private keyH = (e: KeyboardEvent) => this.onKey(e);

  constructor(private root: HTMLElement, private sfx: (n: string) => void) {}

  get open(): boolean {
    return !!this.el;
  }

  play(id: string, onDone?: () => void) {
    const def = STORIES[id];
    if (!def) {
      onDone?.();
      return;
    }
    this.close(false);
    this.id = id;
    this.onDone = onDone ?? null;
    const el = document.createElement('div');
    el.id = 'story';
    el.innerHTML = `<div class="sbox frame"><div class="sscene"></div><div class="stext"><div class="stitle">${esc(def.title)}</div><p class="sline"></p><div class="snext">▼</div></div><button class="sskip" type="button">건너뛰기 ▶▶</button></div>`;
    this.root.appendChild(el);
    this.el = el;
    el.addEventListener('pointerup', (e) => {
      if ((e.target as HTMLElement).closest('.sskip')) {
        this.close(true);
        return;
      }
      this.advance();
    });
    window.addEventListener('keydown', this.keyH, true);
    this.panel = 0;
    this.line = 0;
    this.showPanel(def.panels[0]);
    requestAnimationFrame(() => el.classList.add('open'));
    this.sfx('open');
  }

  private onKey(e: KeyboardEvent) {
    if (!this.el) return;
    if (e.key === 'Escape') {
      this.close(true);
    } else if (e.key === ' ' || e.key === 'Enter') {
      this.advance();
    } else return;
    e.preventDefault();
    e.stopPropagation();
  }

  private layerHTML(l: StoryLayer, i: number): string {
    const pos = `left:${l.x}%;top:${l.y}%;animation-delay:${(i * 0.15).toFixed(2)}s`;
    switch (l.t) {
      case 'planet':
        return `<img class="sl planet ${l.spin ? 'spin' : ''}" style="${pos}" src="${planetURL(l.biome, l.r, (l.x * 7 + l.y) % 97, 4)}" alt="">`;
      case 'slime':
        return `<img class="sl slime ${l.bob ? 'bob' : ''} ${l.flip ? 'flip' : ''}" style="${pos};width:${l.s * 22}px" src="${slimeURL(l.id, l.evo ?? 0, 4)}" alt="">`;
      case 'building':
        return `<img class="sl bld" style="${pos};width:${l.s * 34}px" src="${buildingURL(l.id, l.tier ?? 1, 3)}" alt="">`;
      case 'ship':
        return `<img class="sl ship fly-${l.fly ?? 'none'}" style="${pos};width:${l.s * 22}px" src="${shipURL(l.id, 4)}" alt="">`;
      case 'glow':
        return `<i class="sl glow" style="${pos};width:${l.r * 2}%;padding-bottom:${l.r * 2}%;background:radial-gradient(circle, ${l.color}88 0%, ${l.color}22 45%, transparent 70%)"></i>`;
    }
  }

  private showPanel(p: StoryPanel) {
    if (!this.el) return;
    const sc = this.el.querySelector('.sscene') as HTMLElement;
    sc.className = `sscene bg-${p.bg}`;
    sc.innerHTML = `<div class="sstars"></div>${p.layers.map((l, i) => this.layerHTML(l, i)).join('')}`;
    // 패널이 바뀔 때 살짝 페이드
    sc.classList.remove('in');
    void sc.offsetWidth;
    sc.classList.add('in');
    this.typeLine(p.lines[0]);
  }

  private typeLine(text: string) {
    if (!this.el) return;
    const p = this.el.querySelector('.sline') as HTMLElement;
    const nx = this.el.querySelector('.snext') as HTMLElement;
    this.full = text;
    let n = 0;
    nx.style.visibility = 'hidden';
    if (this.typing) clearInterval(this.typing);
    this.typing = window.setInterval(() => {
      n += 1;
      p.textContent = text.slice(0, n);
      if (n % 3 === 0) this.sfx('hover');
      if (n >= text.length) this.finishTyping();
    }, 34);
  }

  private finishTyping() {
    if (this.typing) clearInterval(this.typing);
    this.typing = null;
    if (!this.el) return;
    (this.el.querySelector('.sline') as HTMLElement).textContent = this.full;
    (this.el.querySelector('.snext') as HTMLElement).style.visibility = '';
  }

  private advance() {
    if (!this.el) return;
    if (this.typing) {
      this.finishTyping();
      return;
    }
    const def = STORIES[this.id];
    const panel = def.panels[this.panel];
    if (this.line + 1 < panel.lines.length) {
      this.line++;
      this.typeLine(panel.lines[this.line]);
      return;
    }
    if (this.panel + 1 < def.panels.length) {
      this.panel++;
      this.line = 0;
      this.sfx('click');
      this.showPanel(def.panels[this.panel]);
      return;
    }
    this.close(true);
  }

  close(done: boolean) {
    if (this.typing) clearInterval(this.typing);
    this.typing = null;
    window.removeEventListener('keydown', this.keyH, true);
    if (this.el) {
      const el = this.el;
      el.classList.remove('open');
      setTimeout(() => el.remove(), 260);
      this.el = null;
      if (done) this.sfx('close');
    }
    const cb = this.onDone;
    this.onDone = null;
    if (done) cb?.();
  }
}
