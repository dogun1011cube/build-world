import type { GameCore } from '../core/game';
import { SaveManager } from '../core/save';
import type { UI } from '../ui/ui';
import { Account, accountError, type AccountUser } from './account';

const AUTO_EVERY = 30_000;
const RETRY_EVERY = 10_000;

/** 로그인한 사용자의 진행을 클라우드와 맞춤 */
export class CloudSync {
  /** 로그인 직후 비교가 끝나기 전에는 자동 저장으로 클라우드를 덮어쓰지 않음 */
  private settled = false;
  private lastAuto = 0;
  private failStreak = 0;

  constructor(private core: GameCore, readonly account: Account, private ui: UI) {}

  start() {
    this.account.on((u, first) => {
      this.ui.refresh();
      if (u) void this.onLogin(u, first);
      else this.settled = false;
    });
    void this.account.init();
    setInterval(() => this.auto(), 5_000);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) void this.auto(true);
    });
    window.addEventListener('pagehide', () => void this.auto(true));
  }

  private noSave() {
    return (window as unknown as { __noSave?: boolean }).__noSave === true;
  }

  private async auto(force = false) {
    if (!this.account.user || !this.settled || this.noSave()) return;
    if (!force && (this.account.busy || Date.now() - this.lastAuto < (this.failStreak ? RETRY_EVERY : AUTO_EVERY))) return;
    this.lastAuto = Date.now();
    // 연속으로 실패하면 조용히 넘어가지 않고 알려 줌
    await this.upload(this.failStreak < 2);
  }

  private async onLogin(u: AccountUser, first: boolean) {
    this.settled = false;
    if (!first) this.core.toast({ text: `${u.name}님, 로그인했어요`, kind: 'good' });
    try {
      const cloud = await this.account.cloudLoad();
      const local = this.core.state.lastSaved;
      if (cloud && cloud.t > local + 10_000) {
        const when = new Date(cloud.t).toLocaleString('ko-KR');
        this.ui.confirm(
          '클라우드 저장 발견',
          `${when}에 저장한 진행(${cloud.stage}단계)이 클라우드에 있어요.<br>불러오면 이 기기의 현재 진행(${this.core.state.stage}단계)을 덮어써요.<br><span class="hint">취소하면 이 기기의 진행이 클라우드에 올라가요.</span>`,
          '클라우드에서 불러오기',
          () => this.apply(cloud.data),
        );
        // 취소한 경우에 대비해, 사용자가 모달을 닫은 뒤부터 자동 저장 허용
        const wait = setInterval(() => {
          if (!document.querySelector('#modal.open')) {
            clearInterval(wait);
            if (!this.noSave()) {
              this.settled = true;
              void this.upload(true);
            }
          }
        }, 500);
      } else {
        this.settled = true;
        await this.upload(true);
      }
    } catch (e) {
      // 클라우드에 닿지 않아도 로그인은 유지 — 다음 자동 저장 때 다시 시도
      this.settled = true;
      this.core.toast({ text: `클라우드 확인 실패: ${accountError(e)}`, kind: 'warn' });
    }
  }

  /** 지금 진행을 클라우드에 올림 */
  async upload(silent = false): Promise<boolean> {
    if (!this.account.user) return false;
    try {
      this.core.save();
      await this.account.cloudSave(SaveManager.serialize(this.core.state), this.core.state.stage);
      if (!silent) this.core.toast({ text: '클라우드에 저장했어요', kind: 'good' });
      this.failStreak = 0;
      this.ui.refresh();
      return true;
    } catch (e) {
      this.failStreak++;
      this.account.lastError = accountError(e);
      this.ui.refresh();
      if (!silent) this.core.toast({ text: `클라우드 저장 실패: ${accountError(e)}`, kind: 'warn' });
      return false;
    }
  }

  /** 클라우드 저장을 불러옴 (확인 후 새로고침) */
  async download() {
    try {
      const cloud = await this.account.cloudLoad();
      if (!cloud) {
        this.core.toast({ text: '클라우드에 저장된 진행이 없어요', kind: 'info' });
        return;
      }
      const when = new Date(cloud.t).toLocaleString('ko-KR');
      this.ui.confirm('클라우드에서 불러오기', `${when}에 저장한 진행(${cloud.stage}단계)으로 바꿀까요?<br>이 기기의 현재 진행은 덮어써져요.`, '불러오기', () => this.apply(cloud.data));
    } catch (e) {
      this.core.toast({ text: `불러오기 실패: ${accountError(e)}`, kind: 'warn' });
    }
  }

  private apply(data: string) {
    const st = SaveManager.parse(data);
    if (!st) {
      this.core.toast({ text: '클라우드 저장이 손상되어 불러올 수 없어요', kind: 'warn' });
      return;
    }
    SaveManager.save(st);
    (window as unknown as { __noSave?: boolean }).__noSave = true;
    location.reload();
  }
}
