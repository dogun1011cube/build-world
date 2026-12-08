import type { UI } from './ui';
import type { PlanetScene } from '../render/planet';
import { currentObjective } from '../core/objectives';
import { BUILDINGS } from '../data/buildings';
import { t } from './i18n';

/** 처음 몇 분 — 목표 안내를 따라 눌러야 할 곳을 반짝이는 고리와 말풍선으로 짚어 줌 */
const STEP_NO: Record<string, number> = { gather: 1, build1: 2, wild: 3, wildwait: 3, assign: 4, nest: 5, stage2: 6 };
const STEPS = 6;

interface Target {
  x: number;
  y: number;
  w: number;
  h: number;
  round?: boolean;
}

export class Tutorial {
  private el: HTMLElement;
  private ring: HTMLElement;
  private bubble: HTMLElement;
  private shown = false;
  private lastHTML = '';

  constructor(private ui: UI, root: HTMLElement) {
    this.el = document.createElement('div');
    this.el.id = 'tut';
    this.el.innerHTML = `<div class="tring"><i class="tarrow"></i></div><div class="tbubble frame"></div>`;
    root.appendChild(this.el);
    this.ring = this.el.querySelector('.tring')!;
    this.bubble = this.el.querySelector('.tbubble')!;
    setInterval(() => this.update(), 200);
  }

  private get st() {
    return this.ui.core.state;
  }

  get off(): boolean {
    return (this.st.stats.tutorialOff ?? 0) >= 1;
  }

  skip() {
    this.st.stats.tutorialOff = 1;
    this.hide();
    this.ui.toast({ text: t('튜토리얼을 껐어요. 설정에서 다시 볼 수 있어요'), kind: 'info' });
  }

  restart() {
    this.st.stats.tutorialOff = 0;
    this.shown = false;
    this.ui.toast({ text: t('튜토리얼을 다시 켰어요 — 처음 단계(1~2단계)에서 안내해요'), kind: 'info' });
  }

  private finish() {
    this.st.stats.tutorialOff = 1;
    this.hide();
    if (this.shown) this.ui.toast({ text: t('튜토리얼 끝! 이제 왼쪽 위 목표 안내를 따라가 보세요'), kind: 'good', icon: 'star' });
  }

  private hide() {
    this.el.classList.remove('on');
  }

  private elRect(sel: string): Target | null {
    const e = document.querySelector(sel) as HTMLElement | null;
    if (!e) return null;
    const r = e.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || r.bottom < 0 || r.top > window.innerHeight) return null;
    return { x: r.left, y: r.top, w: r.width, h: r.height };
  }

  private point(kind: 'gather' | 'wild'): Target | null {
    const scene = this.ui.app.game?.scene.getScene('planet') as unknown as PlanetScene | undefined;
    const p = scene?.hintPoint?.(kind);
    return p ? { x: p.x - 22, y: p.y - 22, w: 44, h: 44, round: true } : null;
  }

  private update() {
    if (this.off) return this.hide();
    const app = this.ui.app;
    const blocked = !!app.visit || document.querySelector('#modal.open, #story.open') || document.body.classList.contains('photo') || app.view !== 'planet';
    const obj = currentObjective(this.ui.core);
    const no = obj ? STEP_NO[obj.id] : undefined;
    if (!obj || no === undefined || this.st.stage > 2) {
      // 이미 진행한 세이브 — 조용히 끝냄
      if (this.st.stage >= 2 || (obj && no === undefined)) this.finish();
      return this.hide();
    }
    if (blocked) return this.hide();
    const panel = this.ui.panels.current;
    let target: Target | null = null;
    let text = '';
    const buildStep = (id: 'forager' | 'nest') => {
      const name = t(BUILDINGS[id].name);
      if (app.buildType) {
        text = t('섬의 빈 칸을 눌러 건물을 놓으세요. 초록색이면 놓을 수 있어요');
      } else if (panel !== 'build') {
        target = this.elRect('#dock button[data-v="build"]');
        text = t('건설 메뉴를 열어요');
      } else {
        target = this.elRect(`#panel [data-bid="${id}"] button[data-a="build"]`) ?? this.elRect(`#panel [data-bid="${id}"]`);
        text = id === 'forager' ? t('{name}을(를) 골라요 — 주변에 나무가 많을수록 많이 모아요', { name }) : t('{name}을(를) 지으면 슬라임을 더 맞이할 수 있어요', { name });
      }
    };
    switch (obj.id) {
      case 'gather':
        target = this.point('gather');
        text = t('반짝이는 곳을 눌러 보세요! 나무는 바이오, 바위는 광물을 줘요 ({n}/5)', { n: Math.min(5, this.st.stats.gathers ?? 0) });
        break;
      case 'build1':
        buildStep('forager');
        break;
      case 'wild':
        target = this.point('wild');
        text = t('야생 슬라임이 찾아왔어요! 눌러서 친구로 만들어요');
        break;
      case 'wildwait':
        text = t('야생 슬라임이 곧 찾아와요. 그동안 자원을 모으고 건물을 지어 보세요');
        break;
      case 'assign':
        if (panel !== 'slimes') {
          target = this.elRect('#dock button[data-v="slimes"]');
          text = t('슬라임 메뉴를 열어요');
        } else {
          target = this.elRect('#panel button[data-a="optimize"]');
          text = t('최적 배치를 누르면 슬라임들이 알아서 알맞은 건물로 일하러 가요');
        }
        break;
      case 'nest':
        buildStep('nest');
        break;
      case 'stage2':
        if (panel !== 'civ') {
          target = this.elRect('#dock button[data-v="civ"]');
          text = t('문명 메뉴에서 다음 단계 조건을 확인해요');
        } else {
          const ready = this.ui.core.canAdvance();
          target = ready ? this.elRect('#panel button[data-a="advance"]') : null;
          text = ready ? t('준비 완료! 정착지로 진화해요') : t('조건을 모두 채우면 진화 버튼이 빛나요. 목표 안내를 따라가 보세요');
        }
        break;
    }
    this.shown = true;
    this.el.classList.add('on');
    const html = `<div class="ttl">${t('튜토리얼')} ${no}/${STEPS}</div><div class="ttx">${text}</div><button class="btn tiny ghost" data-a="tutskip">${t('건너뛰기')}</button>`;
    if (html !== this.lastHTML) {
      this.bubble.innerHTML = html;
      this.lastHTML = html;
    }
    const tg = target as Target | null;
    this.ring.style.display = tg ? '' : 'none';
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const bw = Math.min(300, vw - 16);
    this.bubble.style.width = `${bw}px`;
    if (tg) {
      const pad = 6;
      this.ring.style.left = `${tg.x - pad}px`;
      this.ring.style.top = `${tg.y - pad}px`;
      this.ring.style.width = `${tg.w + pad * 2}px`;
      this.ring.style.height = `${tg.h + pad * 2}px`;
      this.ring.classList.toggle('round', !!tg.round);
      const cx = tg.x + tg.w / 2;
      const below = tg.y + tg.h / 2 < vh * 0.5;
      const bh = this.bubble.offsetHeight || 80;
      const left = Math.max(8, Math.min(vw - bw - 8, cx - bw / 2));
      const top = below ? tg.y + tg.h + 22 : tg.y - bh - 26;
      this.bubble.style.left = `${left}px`;
      this.bubble.style.top = `${Math.max(8, Math.min(vh - bh - 8, top))}px`;
      this.ring.classList.toggle('up', !below);
    } else {
      this.bubble.style.left = `${(vw - bw) / 2}px`;
      this.bubble.style.top = `${vh * 0.62}px`;
    }
  }
}
