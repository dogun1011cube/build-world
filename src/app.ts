import type Phaser from 'phaser';
import type { GameCore } from './core/game';
import type { BuildingId } from './data/buildings';
import type { Sfx } from './audio/sfx';
import type { CloudSync } from './cloud/sync';

export type View = 'planet' | 'galaxy';

export type AppEvent = 'view' | 'mode' | 'select' | 'selectNode' | 'focus' | 'panel' | 'hover';

type H = (p?: any) => void;

/** 렌더러와 UI 사이를 잇는 공용 상태 */
export class App {
  view: View = 'planet';
  /** 건설 모드: 지을 건물 */
  buildType: BuildingId | null = null;
  /** 이동 모드: 옮길 건물 id */
  moveId: number | null = null;
  /** 꾸미기 모드: 도구('road' 등) 또는 장식물('o:fountain') */
  terraTool: string | null = null;
  selected: number | null = null;
  selectedNode: string | null = null;
  game!: Phaser.Game;
  /** Firebase 로그인·클라우드 저장 */
  cloud!: CloudSync;
  private hs = new Map<AppEvent, Set<H>>();

  constructor(public core: GameCore, public sfx: Sfx) {}

  on(ev: AppEvent, h: H) {
    let s = this.hs.get(ev);
    if (!s) this.hs.set(ev, (s = new Set()));
    s.add(h);
    return () => s!.delete(h);
  }

  emit(ev: AppEvent, p?: unknown) {
    for (const h of [...(this.hs.get(ev) ?? [])]) {
      try {
        h(p);
      } catch (e) {
        console.error(`[app ${ev}]`, e);
      }
    }
  }

  get building(): boolean {
    return this.buildType !== null || this.moveId !== null || this.terraTool !== null;
  }

  setTerra(tool: string | null) {
    this.terraTool = tool;
    this.buildType = null;
    this.moveId = null;
    if (tool) this.select(null);
    if (tool && this.view !== 'planet') this.setView('planet');
    this.emit('mode');
  }

  setBuild(type: BuildingId | null) {
    this.buildType = type;
    this.moveId = null;
    this.terraTool = null;
    if (type) this.select(null);
    if (type && this.view !== 'planet') this.setView('planet');
    this.emit('mode');
  }

  setMove(id: number | null) {
    this.moveId = id;
    this.buildType = null;
    this.terraTool = null;
    this.emit('mode');
  }

  cancelMode() {
    if (!this.building) return false;
    this.buildType = null;
    this.moveId = null;
    this.terraTool = null;
    this.emit('mode');
    return true;
  }

  select(id: number | null) {
    if (this.selected === id) return;
    this.selected = id;
    this.emit('select', id);
  }

  selectNode(id: string | null) {
    this.selectedNode = id;
    this.emit('selectNode', id);
  }

  setView(v: View) {
    if (this.view === v) return;
    this.cancelMode();
    this.select(null);
    this.selectNode(null);
    this.view = v;
    this.emit('view', v);
  }

  /** 행성 화면에서 특정 타일로 카메라 이동 */
  focus(x: number, y: number) {
    this.emit('focus', { x, y });
  }
}
