import type { GameCore } from '../game';
import type { Ship } from '../state';
import { SHIPS } from '../../data/buildings';
import { GROUPS, MODULES, SHIP_LV_BONUS, SHIP_MAX_LV, WEAPON_BEATS, type ModId, type Weapon } from '../../data/frontier';
import type { ResMap, ResourceId } from '../../data/resources';

export interface ShipStats {
  atk: number;
  hp: number;
  shield: number;
  speed: number;
  luck: number;
  weapon: Weapon | null;
}

/** 무기 상성 배수 — a가 b를 상대할 때 */
export function counterMult(a: Weapon | null, b: Weapon | null): number {
  if (!a || !b || a === b) return 1;
  if (WEAPON_BEATS[a] === b) return 1.35;
  if (WEAPON_BEATS[b] === a) return 0.8;
  return 1;
}

/** 함선 강화·모듈·편대 */
export class FleetManager {
  constructor(private core: GameCore) {}

  stats(s: Ship): ShipStats {
    const def = SHIPS[s.type];
    const lv = 1 + SHIP_LV_BONUS * ((s.lv ?? 1) - 1);
    let atk = 0;
    let hp = 0;
    let shield = 0;
    let speed = 0;
    let luck = 0;
    let weapon: Weapon | null = def.combat?.weapon ?? null;
    let weaponSet = false;
    for (const id of s.mods ?? []) {
      const m = MODULES[id];
      if (!m) continue;
      atk += m.atk ?? 0;
      hp += m.hp ?? 0;
      shield += m.shield ?? 0;
      speed += m.speed ?? 0;
      luck += m.luck ?? 0;
      if (m.weapon && !weaponSet && def.combat) {
        weapon = m.weapon;
        weaponSet = true;
      }
    }
    return {
      atk: (def.combat?.atk ?? 0) * lv * (1 + atk),
      hp: (def.combat?.hp ?? 0) * lv * (1 + hp),
      shield: Math.min(0.6, shield),
      speed,
      luck,
      weapon: def.combat ? weapon : null,
    };
  }

  /** 거대 천체·해적 기지를 상대하는 전투력 (강화·모듈이 없으면 예전 공략력과 같음) */
  power(s: Ship, vs: Weapon | null = null): number {
    const def = SHIPS[s.type].combat;
    if (!def) return 0;
    const st = this.stats(s);
    return st.atk * Math.sqrt((st.hp / def.hp) * (1 + st.shield)) * counterMult(st.weapon, vs);
  }

  slots(s: Ship): number {
    const base = SHIPS[s.type].slots;
    if (!base) return 0;
    return base + (this.core.state.stage >= 8 ? 1 : 0);
  }

  get unlocked(): boolean {
    return this.core.mods.features.has('modules');
  }

  upgradeCost(s: Ship): ResMap {
    const lv = s.lv ?? 1;
    const out: ResMap = {};
    for (const [k, v] of Object.entries(SHIPS[s.type].cost)) out[k as ResourceId] = Math.ceil((v as number) * 0.5 * lv);
    return out;
  }

  canUpgrade(s: Ship): string | null {
    if (!this.unlocked) return "연구 '함대 교리' 필요";
    if (!SHIPS[s.type].combat) return '전투함만 강화할 수 있어요';
    if ((s.lv ?? 1) >= SHIP_MAX_LV) return '최고 레벨이에요';
    if (s.status !== 'idle') return '대기 중인 배만 강화할 수 있어요';
    return null;
  }

  upgrade(id: number): boolean {
    const s = this.core.state.ships.find((x) => x.id === id);
    if (!s) return false;
    const err = this.canUpgrade(s);
    if (err) {
      this.core.toast({ text: err, kind: 'warn' });
      return false;
    }
    if (!this.core.res.spend(this.upgradeCost(s))) {
      this.core.toast({ text: '자원이 부족해요', kind: 'warn' });
      return false;
    }
    s.lv = (s.lv ?? 1) + 1;
    this.core.state.stats.shipUpgrades = (this.core.state.stats.shipUpgrades ?? 0) + 1;
    this.core.events.emit('ships');
    this.core.sfx('build');
    this.core.toast({ text: `${SHIPS[s.type].name} 강화! Lv.${s.lv}`, kind: 'good', icon: 'ship' });
    return true;
  }

  canEquip(s: Ship, mod: ModId): string | null {
    if (!this.unlocked) return "연구 '함대 교리' 필요";
    if (!MODULES[mod]) return '잘못된 모듈';
    if (s.status !== 'idle') return '대기 중인 배만 고칠 수 있어요';
    if ((s.mods?.length ?? 0) >= this.slots(s)) return '모듈 칸이 가득 찼어요';
    if (MODULES[mod].weapon && !SHIPS[s.type].combat) return '무기는 전투함에만 달 수 있어요';
    return null;
  }

  equip(id: number, mod: ModId): boolean {
    const s = this.core.state.ships.find((x) => x.id === id);
    if (!s) return false;
    const err = this.canEquip(s, mod);
    if (err) {
      this.core.toast({ text: err, kind: 'warn' });
      return false;
    }
    if (!this.core.res.spend(MODULES[mod].cost)) {
      this.core.toast({ text: '자원이 부족해요', kind: 'warn' });
      return false;
    }
    s.mods = [...(s.mods ?? []), mod];
    this.core.state.stats.modules = (this.core.state.stats.modules ?? 0) + 1;
    this.core.events.emit('ships');
    this.core.sfx('build');
    return true;
  }

  /** 모듈 떼기 — 재료 절반을 돌려받음 */
  unequip(id: number, idx: number): boolean {
    const s = this.core.state.ships.find((x) => x.id === id);
    if (!s || s.status !== 'idle' || !s.mods || !s.mods[idx]) return false;
    const mod = s.mods[idx];
    s.mods = s.mods.filter((_, i) => i !== idx);
    const back: ResMap = {};
    for (const [k, v] of Object.entries(MODULES[mod].cost)) back[k as ResourceId] = Math.floor((v as number) * 0.5);
    this.core.res.add(back);
    this.core.events.emit('ships');
    return true;
  }

  setGroup(id: number, g: number) {
    const s = this.core.state.ships.find((x) => x.id === id);
    if (!s || !SHIPS[s.type].combat) return;
    const v = Math.max(0, Math.min(GROUPS, g | 0));
    if (v) s.group = v;
    else delete s.group;
    this.core.events.emit('ships');
  }

  /** 편대의 대기 중인 전투함 (0이면 모든 전투함) */
  groupShips(g = 0): Ship[] {
    return this.core.exploration.idleShips().filter((s) => this.power(s) > 0 && (!g || s.group === g));
  }
}
