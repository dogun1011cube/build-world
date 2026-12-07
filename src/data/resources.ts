export type ResourceId =
  | 'minerals'
  | 'energy'
  | 'bio'
  | 'gel'
  | 'research'
  | 'alloy'
  | 'crystal'
  | 'circuits'
  | 'exotic';

export type ResMap = Partial<Record<ResourceId, number>>;

export interface ResourceDef {
  id: ResourceId;
  name: string;
  desc: string;
  color: string;
  baseCap: number;
  /** 0 = 기본, 1 = 고급, 2 = 우주 */
  tier: number;
}

export const RESOURCES: Record<ResourceId, ResourceDef> = {
  minerals: { id: 'minerals', name: '광물', desc: '건설의 기본 재료. 광산과 광물 슬라임이 생산합니다.', color: '#e0975f', baseCap: 250, tier: 0 },
  energy: { id: 'energy', name: '에너지', desc: '대부분의 고급 건물이 소비합니다. 발전소와 에너지 슬라임이 생산합니다.', color: '#ffd34d', baseCap: 250, tier: 0 },
  bio: { id: 'bio', name: '바이오', desc: '생물 자원. 온실과 식물 슬라임이 생산하며 슬라임 부화에 쓰입니다.', color: '#7bdc6a', baseCap: 250, tier: 0 },
  gel: { id: 'gel', name: '젤리', desc: '슬라임이 만들어내는 신비한 젤. 부화·성장·진화에 쓰입니다.', color: '#6fe6ff', baseCap: 150, tier: 0 },
  research: { id: 'research', name: '연구', desc: '연구소가 생산하는 지식. 기술 연구에 소비됩니다.', color: '#b896ff', baseCap: 300, tier: 0 },
  alloy: { id: 'alloy', name: '합금', desc: '공장에서 광물과 에너지를 가공해 만든 고급 재료.', color: '#a9c1d6', baseCap: 150, tier: 1 },
  crystal: { id: 'crystal', name: '크리스탈', desc: '희귀한 연구 재료. 크리스탈 슬라임과 정제소가 생산합니다.', color: '#5ef2e0', baseCap: 80, tier: 1 },
  circuits: { id: 'circuits', name: '회로', desc: '합금과 크리스탈로 만든 첨단 부품. 우주선과 첨단 건물에 필요합니다.', color: '#57e88f', baseCap: 80, tier: 1 },
  exotic: { id: 'exotic', name: '이색물질', desc: '우주 깊은 곳에서만 얻을 수 있는 기묘한 물질. 거대 구조물의 핵심 재료.', color: '#ff74dc', baseCap: 40, tier: 2 },
};

export const RESOURCE_ORDER: ResourceId[] = ['minerals', 'energy', 'bio', 'gel', 'research', 'alloy', 'crystal', 'circuits', 'exotic'];

export function fmt(n: number): string {
  if (!isFinite(n)) return '∞';
  const a = Math.abs(n);
  if (a < 10) return (Math.round(n * 10) / 10).toString();
  if (a < 1000) return Math.floor(n).toString();
  if (a < 1e6) return (n / 1e3).toFixed(a < 1e4 ? 2 : a < 1e5 ? 1 : 0) + 'K';
  if (a < 1e9) return (n / 1e6).toFixed(a < 1e7 ? 2 : 1) + 'M';
  return (n / 1e9).toFixed(2) + 'B';
}

export function fmtRate(n: number): string {
  const s = Math.abs(n) < 0.1 && n !== 0 ? n.toFixed(2) : fmt(n);
  return (n >= 0 ? '+' : '') + s + '/s';
}

export function fmtTime(sec: number): string {
  sec = Math.max(0, Math.ceil(sec));
  if (sec < 60) return `${sec}초`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  if (m < 60) return s ? `${m}분 ${s}초` : `${m}분`;
  const h = Math.floor(m / 60);
  return `${h}시간 ${m % 60}분`;
}
