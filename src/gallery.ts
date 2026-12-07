// 개발용 아트 갤러리 — 생성된 픽셀 아트를 확대해 확인합니다.
import { drawSlime } from './art/slimes';
import { SLIME_ORDER } from './data/slimes';
import type { PixelCanvas } from './art/pixel';

const out = document.getElementById('out')!;
const params = new URLSearchParams(location.search);
const section = params.get('s') ?? 'slimes';
const scale = Number(params.get('scale') ?? 4);

function row(title: string, items: PixelCanvas[], bg?: string) {
  const h = document.createElement('h3');
  h.textContent = title;
  out.appendChild(h);
  const r = document.createElement('div');
  r.className = 'row';
  for (const it of items) {
    const c = it.toCanvas(scale);
    if (bg) c.style.background = bg;
    r.appendChild(c);
  }
  out.appendChild(r);
}

async function main() {
  if (section === 'slimes') {
    for (const id of SLIME_ORDER) {
      const items: PixelCanvas[] = [];
      for (let evo = 0; evo < 3; evo++) items.push(drawSlime(id, evo, 0));
      for (let f = 1; f < 5; f++) items.push(drawSlime(id, 0, f));
      row(id, items);
    }
  } else {
    const mod = await import('./gallery-extra');
    mod.render(section, row);
  }
  document.body.dataset.ready = '1';
}
main();
