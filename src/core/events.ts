export type GameEvent =
  | 'tick'
  | 'warp'
  | 'pvp'
  | 'resources'
  | 'buildings'
  | 'buildingPlaced'
  | 'buildingRemoved'
  | 'buildingUpgraded'
  | 'buildingDone'
  | 'slimes'
  | 'slimeAdded'
  | 'slimeRemoved'
  | 'slimeEvolved'
  | 'research'
  | 'stage'
  | 'planet'
  | 'planetExpanded'
  | 'galaxy'
  | 'expedition'
  | 'expeditionDone'
  | 'ships'
  | 'achievement'
  | 'toast'
  | 'gather'
  | 'wild'
  | 'mega'
  | 'loaded'
  | 'settings'
  | 'select'
  | 'buildMode'
  | 'discovery'
  | 'weather'
  | 'daynight'
  | 'slimePlay'
  | 'snack'
  | 'fragment'
  | 'expEvent'
  | 'expEventDone'
  | 'missions'
  | 'market'
  | 'rules'
  | 'terrain'
  | 'cosmos'
  | 'raid'
  | 'prestige';

type Handler = (payload?: any) => void;

export class EventBus {
  private handlers = new Map<GameEvent, Set<Handler>>();

  on(ev: GameEvent, h: Handler): () => void {
    let set = this.handlers.get(ev);
    if (!set) {
      set = new Set();
      this.handlers.set(ev, set);
    }
    set.add(h);
    return () => set!.delete(h);
  }

  emit(ev: GameEvent, payload?: unknown): void {
    const set = this.handlers.get(ev);
    if (!set) return;
    for (const h of [...set]) {
      try {
        h(payload);
      } catch (e) {
        console.error(`[event ${ev}]`, e);
      }
    }
  }
}

export interface ToastMsg {
  text: string;
  kind?: 'info' | 'good' | 'warn' | 'epic';
  icon?: string;
}
