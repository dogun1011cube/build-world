/**
 * 최대 가중치 배정 — 헝가리안 알고리즘 (직사각형, 행 ≤ 열).
 * value[i][j]: 행 i를 열 j에 배정했을 때의 가치. 각 행은 정확히 하나의 열에, 각 열은 최대 하나의 행에 배정됩니다.
 * 반환: 각 행이 배정된 열 번호.
 */
export function maxAssignment(value: number[][]): number[] {
  const n = value.length;
  if (!n) return [];
  const m = value[0].length;
  if (m < n) throw new Error('열이 행보다 적어요');
  const INF = Number.POSITIVE_INFINITY;
  // 최소 비용 문제로 변환 (1-indexed, e-maxx 방식)
  const cost = (i: number, j: number) => -value[i - 1][j - 1];
  const u = new Float64Array(n + 1);
  const v = new Float64Array(m + 1);
  const p = new Int32Array(m + 1); // p[j] = 열 j에 배정된 행
  const way = new Int32Array(m + 1);
  for (let i = 1; i <= n; i++) {
    p[0] = i;
    let j0 = 0;
    const minv = new Float64Array(m + 1).fill(INF);
    const used = new Uint8Array(m + 1);
    do {
      used[j0] = 1;
      const i0 = p[j0];
      let delta = INF;
      let j1 = 0;
      for (let j = 1; j <= m; j++) {
        if (used[j]) continue;
        const cur = cost(i0, j) - u[i0] - v[j];
        if (cur < minv[j]) {
          minv[j] = cur;
          way[j] = j0;
        }
        if (minv[j] < delta) {
          delta = minv[j];
          j1 = j;
        }
      }
      for (let j = 0; j <= m; j++) {
        if (used[j]) {
          u[p[j]] += delta;
          v[j] -= delta;
        } else minv[j] -= delta;
      }
      j0 = j1;
    } while (p[j0] !== 0);
    do {
      const j1 = way[j0];
      p[j0] = p[j1];
      j0 = j1;
    } while (j0);
  }
  const res = new Array<number>(n).fill(-1);
  for (let j = 1; j <= m; j++) if (p[j]) res[p[j] - 1] = j - 1;
  return res;
}
