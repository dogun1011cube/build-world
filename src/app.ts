import type Phaser from 'phaser';
import type { GameCore } from './core/game';
import type { BuildingId } from './data/buildings';
import type { Sfx } from './audio/sfx';
import type { CloudSync } from './cloud/sync';

export type View = 'planet' | 'galaxy';

export type AppEvent = 'view' | 'mode' | 'select' | 'selectNode' | 'focus' | 'panel' | 'hover' | 'visit' | 'galaxyIdx';

/** 다른 사람의 행성을 구경하는 중 */
export interface Visit {
  /** 구경용 임시 코어 — 진행되지도 저장되지도 않음 */
  core: GameCore;
  uid: string;
  name: string;
  code: string;
  stage: number;
  score: number;
  likes: number;
  liked: boolean;
}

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
  /** 은하 지도에서 보고 있는 은하 (0 = 고향) */
  galaxyIdx = 0;
  game!: Phaser.Game;
  /** Firebase 로그인·클라우드 저장 */
  cloud!: CloudSync;
  /** 친구 행성 구경 */
  visit: Visit | null = null;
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

  /** 화면에 그릴 코어 — 구경 중이면 친구 행성 */
  get viewCore(): GameCore {
    return this.visit?.core ?? this.core;
  }

  startVisit(v: Visit) {
    this.setView('planet');
    this.cancelMode();
    this.select(null);
    this.visit = v;
    this.emit('visit', v);
  }

  endVisit() {
    if (!this.visit) return;
    this.visit = null;
    this.select(null);
    this.emit('visit', null);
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

  /** 은하 지도에서 다른 은하로 넘어감 */
  setGalaxy(g: number) {
    if (this.galaxyIdx === g) return;
    this.galaxyIdx = g;
    this.selectNode(null);
    this.emit('galaxyIdx', g);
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
