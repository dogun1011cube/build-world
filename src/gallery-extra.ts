import type { PixelCanvas } from './art/pixel';
import { PixelCanvas as PC } from './art/pixel';
import { drawBuilding, drawScaffold, drawBlades, drawRocket } from './art/buildings';
import { BUILDING_LIST } from './data/buildings';
import { drawTile, drawPath, drawCliff, drawDeco, drawDeposit } from './art/terrain';
import type { DecoKind, TerrainKind } from './data/planets';

type Row = (t: string, items: PixelCanvas[], bg?: string) => void;

function withGlow(a: { pc: PixelCanvas; glow: PixelCanvas | null }): PixelCanvas {
  const out = new PC(a.pc.w, a.pc.h);
  out.draw(a.pc, 0, 0);
  if (a.glow) out.draw(a.glow, 0, 0);
  return out;
}

export function render(s: string, row: Row) {
  if (s === 'buildings') {
    const part = new URLSearchParams(location.search).get('part') ?? 'a';
    const list = BUILDING_LIST.filter((_, i) => (part === 'a' ? i < 16 : i >= 16));
    row('tiers 0 / 2', list.flatMap((d) => [drawBuilding(d.id, 0).pc, drawBuilding(d.id, 2).pc]), '#2a3a2a');
    row('extras', [drawScaffold(1).pc, drawScaffold(2).pc, drawBlades(0), drawBlades(1), drawRocket()]);
  } else if (s === 'glow') {
    for (const d of BUILDING_LIST) row(d.id, [0, 2].map((t) => withGlow(drawBuilding(d.id, t))), '#1a1a2a');
  } else if (s === 'terrain') {
    const kinds: TerrainKind[] = ['grass', 'moss', 'dirt', 'rock', 'sand', 'snow', 'ash', 'lava', 'crystalGround', 'metal', 'water'];
    for (const k of kinds) row(k, [0, 1, 2, 3].map((v) => withGlow(drawTile(k, v))));
    row('paths', [0, 1, 2].map((v) => withGlow(drawPath(v, 0))));
    row('cliffs', [drawCliff('verdant', 'L', 20, 0, 'grass'), drawCliff('verdant', 'R', 20, 1, 'grass'), drawCliff('volcanic', 'R', 30, 1, 'ash'), drawCliff('ice', 'L', 26, 2, 'snow')]);
    const decos: DecoKind[] = ['tree', 'pine', 'palm', 'mushroom', 'bush', 'rock', 'crystalCluster', 'iceSpike', 'cactus', 'pipe', 'coral', 'deadTree'];
    row('decos', decos.map((d) => withGlow(drawDeco(d, 1))));
    row('deposits', (['ore', 'crystal', 'vent'] as const).map((d) => withGlow(drawDeposit(d, 1))));
  }
}
