import type { GameCore } from '../game';
import { ACHIEVEMENTS, type AchCond, type AchievementDef } from '../../data/achievements';
import { SLIMES } from '../../data/slimes';

export class AchievementManager {
  constructor(private core: GameCore) {}

  has(id: string): boolean {
    return this.core.state.achievements.includes(id);
  }

  progress(c: AchCond): { cur: number; need: number } {
    const st = this.core.state;
    switch (c.type) {
      case 'stat': return { cur: st.stats[c.key] ?? 0, need: c.n };
      case 'stage': return { cur: st.stage, need: c.n };
      case 'species': return { cur: st.discovered.length, need: c.n };
      case 'rarity': return { cur: Math.max(0, ...st.discovered.map((d) => SLIMES[d].rarity)), need: c.n };
      case 'building': return { cur: st.planets.reduce((s, p) => s + p.buildings.filter((b) => b.type === c.id && b.progress >= 1).length, 0), need: c.n };
      case 'buildings': return { cur: this.core.buildings.totalCount(), need: c.n };
      case 'slimes': return { cur: st.slimes.length, need: c.n };
      case 'planets': return { cur: st.planets.length, need: c.n };
      case 'connected': return { cur: this.core.galaxy.connectedPlanets().size, need: c.n };
      case 'routes': return { cur: st.routes.length, need: c.n };
      case 'stations': return { cur: this.core.galaxy.stationCount(), need: c.n };
      case 'megas': return { cur: st.megas.filter((m) => m.done).length, need: c.n };
      case 'mega': return { cur: this.core.galaxy.megaDone(c.id as never) ? 1 : 0, need: 1 };
      case 'techs': return { cur: st.techs.length, need: c.n };
      case 'artifacts': return { cur: st.artifacts.length, need: c.n };
      case 'explored': return { cur: st.stats.explored ?? 0, need: c.n };
    }
  }

  check(quiet = false) {
    for (const a of ACHIEVEMENTS) {
      if (this.has(a.id)) continue;
      const p = this.progress(a.cond);
      if (p.cur >= p.need) this.grant(a, quiet);
    }
  }

  private grant(a: AchievementDef, quiet: boolean) {
    this.core.state.achievements.push(a.id);
    this.core.res.add(a.reward, { ignoreCap: true });
    this.core.events.emit('achievement', a);
    if (!quiet) this.core.sfx(a.major ? 'achievementMajor' : 'achievement');
  }
}
