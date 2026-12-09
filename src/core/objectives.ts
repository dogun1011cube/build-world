import type { GameCore } from './game';
import type { BuildingId } from '../data/buildings';
import { TECH_MAP } from '../data/research';

export interface Objective {
  id: string;
  text: string;
  /** 관련 메뉴 */
  menu?: 'build' | 'slimes' | 'research' | 'civ' | 'explore' | 'galaxy';
  focus?: BuildingId;
}

/** 다음에 해볼 만한 목표를 제안합니다 (튜토리얼 겸 가이드). */
export function currentObjective(core: GameCore): Objective | null {
  const st = core.state;
  const has = (id: BuildingId) => st.planets.some((p) => p.buildings.some((b) => b.type === id));
  const home = core.planets.home();
  const assigned = st.slimes.some((s) => s.building != null);

  if ((st.stats.gathers ?? 0) < 5 && st.stage === 1) return { id: 'gather', text: '섬의 나무나 바위를 눌러 자원을 모으세요' };
  if (!has('forager') && !has('miningPit')) return { id: 'build1', text: '건설 메뉴에서 채집 오두막이나 채굴장을 지으세요', menu: 'build', focus: 'forager' };
  if (st.slimes.length < 2) return st.wild ? { id: 'wild', text: '섬에 나타난 야생 슬라임을 눌러 친구로 만드세요!' } : { id: 'wildwait', text: '야생 슬라임이 곧 찾아올 거예요. 그동안 건물을 더 지어보세요' };
  if (!assigned) return { id: 'assign', text: '슬라임 메뉴에서 슬라임을 건물에 배치하면 생산량이 늘어나요', menu: 'slimes' };
  if (!has('nest')) return { id: 'nest', text: '슬라임 둥지를 지어 더 많은 슬라임을 맞이하세요', menu: 'build', focus: 'nest' };
  if (st.stage === 1) return { id: 'stage2', text: "문명 메뉴에서 조건을 확인하고 '정착지'로 진화하세요", menu: 'civ' };
  if (st.stage === 2) {
    if (!has('researchHut')) return { id: 'lab', text: '연구 오두막을 지어 연구를 시작하세요', menu: 'build', focus: 'researchHut' };
    if (!has('windTurbine')) return { id: 'wind', text: '풍력 발전기를 지어 에너지를 생산하세요', menu: 'build', focus: 'windTurbine' };
    if (!has('nursery')) return { id: 'nursery', text: '부화장을 지어 새로운 슬라임을 부화시키세요', menu: 'build', focus: 'nursery' };
    if ((st.stats.hatched ?? 0) < 1) return { id: 'hatch', text: '슬라임 메뉴에서 새 슬라임을 부화시켜 보세요', menu: 'slimes' };
    if (!has('storehouse') && core.res.get('minerals') > core.res.cap('minerals') * 0.9) return { id: 'store', text: '자원이 가득 찼어요! 저장고를 지으세요', menu: 'build', focus: 'storehouse' };
  }
  if (st.stage === 5 && !has('spaceport')) return { id: 'spaceport', text: '우주항을 건설해 우주로 나아가세요', menu: 'build', focus: 'spaceport' };
  if (st.stage >= 5 && has('spaceport') && st.ships.length === 0) return { id: 'ship', text: '탐사 메뉴에서 첫 탐사선을 건조하세요', menu: 'explore' };
  if (st.stage >= 5 && st.ships.length > 0 && (st.stats.launches ?? 0) === 0) return { id: 'launch', text: '은하 지도에서 미지의 좌표를 골라 탐사선을 보내세요', menu: 'galaxy' };
  if (st.stage >= 5 && core.mods.features.has('colonization') && st.planets.length < 2) return { id: 'colony', text: '개척선을 건조해 탐사한 행성에 식민지를 세우세요', menu: 'explore' };
  if (st.stage >= 6 && core.mods.features.has('routes') && st.routes.length === 0 && st.planets.length >= 2) return { id: 'route', text: '두 행성에 교역 터미널을 짓고 수송선으로 항로를 연결하세요', menu: 'galaxy' };

  if (st.stage >= 7 && core.mods.features.has('warp') && !st.warp.galaxies.length && !st.warp.build) return { id: 'warp', text: '탐사 메뉴의 은하 탭에서 워프 게이트를 지어 새 은하를 여세요', menu: 'explore' };
  if (st.stage >= 6 && core.frontier.pirateBases().some((n) => n.pirate!.lv >= 3)) return { id: 'pirateBase', text: '해적 기지가 커지고 있어요! 전투함을 모아 공략하세요', menu: 'galaxy' };

  // 다음 문명 단계 조건
  const reqs = core.stageRequirements();
  const unmet = reqs.find((r) => !r.done);
  if (unmet) {
    if (unmet.req.type === 'tech') {
      const t = TECH_MAP[unmet.req.id];
      return { id: 'tech-' + unmet.req.id, text: `핵심 연구 '${t?.name}'을(를) 향해 연구를 진행하세요`, menu: 'research' };
    }
    if (unmet.req.type === 'galaxies') return { id: 'req-galaxies', text: `워프 게이트로 새 은하를 여세요 (${Math.floor(unmet.cur)}/${unmet.need})`, menu: 'explore' };
    return { id: 'req-' + unmet.req.type, text: `다음 문명 조건: ${unmet.text} (${Math.floor(unmet.cur)}/${unmet.need})`, menu: 'civ' };
  }
  if (core.nextStage()) {
    if (core.canAdvance()) return { id: 'advance', text: `문명 진화 준비 완료! '${core.nextStage()!.name}'(으)로 진화하세요`, menu: 'civ' };
    return { id: 'cost', text: `'${core.nextStage()!.name}' 진화 비용을 모으세요`, menu: 'civ' };
  }
  void home;
  if (!core.galaxy.megaDone('nexusCore')) return { id: 'mega', text: '거대 구조물을 완성해 은하 문명을 이루세요', menu: 'galaxy' };
  return null;
}
