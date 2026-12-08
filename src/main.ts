import './style.css';
import Phaser from 'phaser';
import g11 from 'galmuri/dist/Galmuri11.woff2?url';
import g11b from 'galmuri/dist/Galmuri11-Bold.woff2?url';
import g9 from 'galmuri/dist/Galmuri9.woff2?url';
import { GameCore } from './core/game';
import { SaveManager } from './core/save';
import { App } from './app';
import { Sfx } from './audio/sfx';
import { UI } from './ui/ui';
import { setLang, applyDataLang, installDomTranslation } from './ui/i18n';
import { Account } from './cloud/account';
import { CloudSync } from './cloud/sync';
import { initTex } from './render/tex';
import { SkyScene } from './render/sky';
import { PlanetScene } from './render/planet';
import { GalaxyScene } from './render/galaxy';

const loading = document.getElementById('loading')!;
const lbar = loading.querySelector('.lbar i') as HTMLElement;
const lmsg = loading.querySelector('.msg') as HTMLElement;
const progress = (p: number, msg?: string) => {
  lbar.style.width = `${Math.round(p * 100)}%`;
  if (msg) lmsg.textContent = msg;
};

const SFX_MAP: Record<string, string> = {
  build: 'place',
  assign: 'coin',
  feed: 'coin',
  route: 'discovery',
  buildDone: 'buildDone',
};

async function loadFonts() {
  const faces = [
    new FontFace('Galmuri11', `url(${g11})`),
    new FontFace('Galmuri11', `url(${g11b})`, { weight: 'bold' }),
    new FontFace('Galmuri9', `url(${g9})`),
  ];
  let done = 0;
  await Promise.all(
    faces.map((f) =>
      f
        .load()
        .then((ff) => {
          document.fonts.add(ff);
          progress(0.1 + (++done / faces.length) * 0.5, '글꼴을 불러오는 중…');
        })
        .catch(() => undefined),
    ),
  );
}

async function boot() {
  progress(0.05, '세계를 만드는 중…');
  await loadFonts();
  progress(0.65, '저장 데이터를 확인하는 중…');

  const saved = SaveManager.load();
  const core = new GameCore(saved ?? undefined);
  const isNew = !saved;
  const sfx = new Sfx();
  const app = new App(core, sfx);
  core.sfxHandler = (n) => sfx.play(SFX_MAP[n] ?? n);
  sfx.setVolumes(core.state.settings.sfx, core.state.settings.music);

  // 언어 — 영어면 게임 데이터 이름과 화면 글자를 바꿔 넣음
  setLang(core.state.settings.lang);
  applyDataLang();
  installDomTranslation();

  const ui = new UI(app);
  app.cloud = new CloudSync(core, new Account(), ui);
  ui.mount();
  progress(0.8, '섬을 띄우는 중…');

  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game',
    backgroundColor: '#0b1428',
    pixelArt: true,
    roundPixels: true,
    antialias: false,
    banner: false,
    scale: { mode: Phaser.Scale.RESIZE, width: window.innerWidth, height: window.innerHeight },
    input: { activePointers: 3 },
    render: { powerPreference: 'high-performance' },
    fps: { target: 60, smoothStep: true },
  });
  app.game = game;

  await new Promise<void>((res) => game.events.once('ready', () => res()));
  initTex(game);
  game.scene.add('sky', SkyScene, true, { app });
  game.scene.add('planet', PlanetScene, true, { app });
  game.scene.add('galaxy', GalaxyScene, true, { app });
  const planet = game.scene.getScene('planet') as unknown as PlanetScene;
  const galaxy = game.scene.getScene('galaxy') as unknown as GalaxyScene;
  ui.zoomHandler = (f) => (app.view === 'planet' ? planet.zoomBy(f) : galaxy.zoomBy(f));

  // 안전장치 — 화면 상태(app.view)와 실제로 켜진 장면이 어긋나면 바로잡음
  setInterval(() => {
    const ps = planet.sys;
    const gs = galaxy.sys;
    if (!ps.settings || !gs.settings) return;
    if (app.view === 'planet') {
      if (ps.isSleeping()) {
        game.scene.wake('planet');
        planet.cameras.main.resetFX();
      }
      if (!gs.isSleeping()) game.scene.sleep('galaxy');
    } else if (!planet.inTransition()) {
      if (!ps.isSleeping()) game.scene.sleep('planet');
      if (gs.isSleeping()) game.scene.wake('galaxy');
    }
  }, 300);

  // 게임 루프 — Phaser 프레임마다 시뮬레이션 진행
  game.events.on('prestep', (_t: number, delta: number) => core.update(Math.min(delta, 250) / 1000));

  // 오프라인 진행
  if (saved) {
    const away = (Date.now() - saved.lastSaved) / 1000;
    if (away > 30) {
      const r = core.simulate(away);
      ui.offlineModal(r.seconds, r.gained);
    }
  }

  // 저장
  const noSave = () => (window as unknown as { __noSave?: boolean }).__noSave === true;
  const save = () => {
    if (!noSave()) core.save();
  };
  setInterval(() => {
    if (core.state.settings.autosave) save();
  }, 15000);
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      hiddenAt = Date.now();
      save();
    } else if (hiddenAt) {
      // 백그라운드에 있던 시간만큼 진행
      const away = (Date.now() - hiddenAt) / 1000;
      hiddenAt = 0;
      if (away > 2) {
        const r = core.simulate(away);
        if (away > 60) ui.offlineModal(r.seconds, r.gained);
      }
    }
  });
  window.addEventListener('beforeunload', save);
  window.addEventListener('pagehide', save);

  if (isNew) core.save();
  ui.startup(isNew);
  if (new URLSearchParams(location.search).has('debug')) ui.debugPanel();
  // 로그인 상태 확인과 클라우드 동기화 (Firebase 설정이 있을 때만)
  app.cloud.start();

  progress(1, '준비 완료!');
  setTimeout(() => {
    loading.classList.add('hide');
    setTimeout(() => loading.remove(), 600);
  }, 200);

  // 디버그·자동 테스트용 접근점
  (window as unknown as { bw: unknown }).bw = { core, app, game, ui };
}

boot().catch((e) => {
  console.error(e);
  lmsg.textContent = '오류가 발생했어요: ' + (e?.message ?? e);
  lmsg.style.color = '#ff7a7a';
});
