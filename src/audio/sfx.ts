/** WebAudio로 즉석 합성하는 효과음과 잔잔한 배경 음악 */
export class Sfx {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfxGain!: GainNode;
  private musicGain!: GainNode;
  private noiseBuf: AudioBuffer | null = null;
  private musicTimer: number | null = null;
  private musicStep = 0;
  private last = new Map<string, number>();
  sfxVol = 0.6;
  musicVol = 0.35;

  /** 첫 사용자 입력 때 호출 */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.9;
    this.master.connect(this.ctx.destination);
    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = this.sfxVol;
    this.sfxGain.connect(this.master);
    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = this.musicVol * 0.5;
    this.musicGain.connect(this.master);
    const len = this.ctx.sampleRate;
    this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.syncMusic();
  }

  setVolumes(sfx: number, music: number) {
    this.sfxVol = sfx;
    this.musicVol = music;
    if (!this.ctx) return;
    this.sfxGain.gain.setTargetAtTime(sfx, this.ctx.currentTime, 0.05);
    this.musicGain.gain.setTargetAtTime(music * 0.5, this.ctx.currentTime, 0.2);
    this.syncMusic();
  }

  private syncMusic() {
    if (!this.ctx) return;
    if (this.musicVol > 0 && this.musicTimer === null) {
      this.musicTimer = window.setInterval(() => this.musicTick(), 500);
    } else if (this.musicVol <= 0 && this.musicTimer !== null) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  private tone(freq: number, t0: number, dur: number, opts: { type?: OscillatorType; vol?: number; slide?: number; attack?: number; dest?: AudioNode; detune?: number } = {}) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = opts.type ?? 'sine';
    o.frequency.setValueAtTime(freq, t0);
    if (opts.detune) o.detune.value = opts.detune;
    if (opts.slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * opts.slide), t0 + dur);
    const v = opts.vol ?? 0.3;
    const a = opts.attack ?? 0.005;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(v, t0 + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g);
    g.connect(opts.dest ?? this.sfxGain);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
  }

  private noise(t0: number, dur: number, opts: { vol?: number; freq?: number; q?: number; sweep?: number; type?: BiquadFilterType } = {}) {
    const ctx = this.ctx!;
    if (!this.noiseBuf) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = opts.type ?? 'bandpass';
    f.frequency.setValueAtTime(opts.freq ?? 1200, t0);
    if (opts.sweep) f.frequency.exponentialRampToValueAtTime(opts.sweep, t0 + dur);
    f.Q.value = opts.q ?? 1;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(opts.vol ?? 0.2, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f);
    f.connect(g);
    g.connect(this.sfxGain);
    src.start(t0, Math.random() * 0.5);
    src.stop(t0 + dur + 0.05);
  }

  play(name: string) {
    if (!this.ctx || this.sfxVol <= 0) return;
    const now = this.ctx.currentTime;
    // 같은 소리가 너무 겹치지 않게
    const min = name === 'gather' ? 0.04 : 0.06;
    if ((this.last.get(name) ?? 0) > now - min) return;
    this.last.set(name, now);
    const n = (semi: number) => 523.25 * Math.pow(2, semi / 12);
    const r = 1 + (Math.random() - 0.5) * 0.08;
    switch (name) {
      case 'click':
        this.tone(1200 * r, now, 0.05, { type: 'square', vol: 0.06 });
        break;
      case 'hover':
        this.tone(1800, now, 0.03, { type: 'sine', vol: 0.03 });
        break;
      case 'gather':
        this.tone(n(7) * r, now, 0.12, { type: 'triangle', vol: 0.18, slide: 1.5 });
        this.noise(now, 0.05, { vol: 0.05, freq: 3000 });
        break;
      case 'place':
        this.tone(160, now, 0.16, { type: 'sine', vol: 0.4, slide: 0.4 });
        this.noise(now, 0.12, { vol: 0.12, freq: 500, sweep: 200 });
        this.tone(n(12), now + 0.05, 0.1, { type: 'triangle', vol: 0.08 });
        break;
      case 'buildDone':
        this.tone(n(12), now, 0.25, { type: 'triangle', vol: 0.14 });
        this.tone(n(19), now + 0.08, 0.35, { type: 'triangle', vol: 0.12 });
        break;
      case 'upgrade':
        [0, 4, 7, 12].forEach((s, i) => this.tone(n(s + 5), now + i * 0.06, 0.2, { type: 'square', vol: 0.06 }));
        break;
      case 'remove':
        this.tone(300, now, 0.25, { type: 'sawtooth', vol: 0.08, slide: 0.3 });
        this.noise(now, 0.2, { vol: 0.1, freq: 800, sweep: 150 });
        break;
      case 'hatch':
        [0, 5, 9, 14].forEach((s, i) => this.tone(n(s), now + i * 0.07, 0.14, { type: 'sine', vol: 0.18, slide: 1.25 }));
        break;
      case 'evolve':
        this.tone(n(0), now, 0.7, { type: 'sawtooth', vol: 0.05, slide: 4, attack: 0.3 });
        [12, 16, 19, 24].forEach((s, i) => this.tone(n(s), now + 0.45 + i * 0.07, 0.4, { type: 'triangle', vol: 0.12 }));
        break;
      case 'fuse':
        this.tone(n(-5), now, 0.5, { type: 'triangle', vol: 0.12, slide: 2 });
        this.tone(n(19), now, 0.5, { type: 'triangle', vol: 0.12, slide: 0.5 });
        [7, 12, 16, 19, 24].forEach((s, i) => this.tone(n(s), now + 0.5 + i * 0.06, 0.4, { type: 'sine', vol: 0.12 }));
        break;
      case 'stage':
        [0, 4, 7, 12].forEach((s, i) => {
          this.tone(n(s), now + i * 0.14, 0.5, { type: 'square', vol: 0.07 });
          this.tone(n(s - 12), now + i * 0.14, 0.5, { type: 'triangle', vol: 0.12 });
        });
        this.tone(n(16), now + 0.62, 1.2, { type: 'triangle', vol: 0.12 });
        this.tone(n(19), now + 0.62, 1.2, { type: 'sine', vol: 0.1 });
        break;
      case 'discovery':
        [0, 2, 4, 7, 9, 12].forEach((s, i) => this.tone(n(s + 7), now + i * 0.05, 0.3, { type: 'sine', vol: 0.1 }));
        break;
      case 'achievement':
        [7, 12, 16].forEach((s, i) => this.tone(n(s), now + i * 0.1, 0.45, { type: 'square', vol: 0.06 }));
        break;
      case 'launch':
        this.noise(now, 1.4, { vol: 0.25, freq: 200, sweep: 2400, q: 0.8 });
        this.tone(80, now, 1.2, { type: 'sawtooth', vol: 0.06, slide: 3 });
        break;
      case 'error':
        this.tone(150, now, 0.09, { type: 'square', vol: 0.08 });
        this.tone(130, now + 0.11, 0.12, { type: 'square', vol: 0.08 });
        break;
      case 'ready':
        this.tone(n(12), now, 0.6, { type: 'sine', vol: 0.12 });
        this.tone(n(16), now + 0.12, 0.6, { type: 'sine', vol: 0.1 });
        break;
      case 'toast':
        this.tone(n(19), now, 0.08, { type: 'sine', vol: 0.05 });
        break;
      case 'wild':
        this.tone(n(12), now, 0.08, { type: 'sine', vol: 0.12, slide: 1.4 });
        this.tone(n(16), now + 0.1, 0.1, { type: 'sine', vol: 0.12, slide: 1.4 });
        break;
      case 'befriend':
        [0, 4, 7, 11, 14].forEach((s, i) => this.tone(n(s + 5), now + i * 0.05, 0.22, { type: 'triangle', vol: 0.12 }));
        break;
      case 'research':
        [0, 4, 7].forEach((s) => this.tone(n(s), now, 0.8, { type: 'sine', vol: 0.08, attack: 0.05 }));
        this.tone(n(24), now + 0.1, 0.5, { type: 'triangle', vol: 0.06 });
        break;
      case 'open':
        this.tone(n(7), now, 0.06, { type: 'sine', vol: 0.06, slide: 1.3 });
        break;
      case 'close':
        this.tone(n(10), now, 0.06, { type: 'sine', vol: 0.05, slide: 0.75 });
        break;
      case 'coin':
        this.tone(n(19), now, 0.07, { type: 'square', vol: 0.05 });
        this.tone(n(24), now + 0.06, 0.12, { type: 'square', vol: 0.05 });
        break;
      default:
        this.tone(n(12), now, 0.08, { type: 'sine', vol: 0.06 });
    }
  }

  // ───────── 배경 음악: 느린 화음 패드 + 펜타토닉 아르페지오 ─────────
  private musicTick() {
    if (!this.ctx || this.musicVol <= 0 || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime + 0.05;
    const chords = [
      [0, 4, 7, 11],
      [-3, 0, 4, 7],
      [-7, -3, 0, 4],
      [-5, -1, 2, 7],
    ];
    const step = this.musicStep++;
    const chord = chords[Math.floor(step / 16) % chords.length];
    const base = 261.63;
    const f = (s: number) => base * Math.pow(2, s / 12);
    if (step % 16 === 0) {
      for (const s of chord) {
        this.tone(f(s - 12), t, 8.5, { type: 'triangle', vol: 0.05, attack: 2.5, dest: this.musicGain, detune: (Math.random() - 0.5) * 8 });
      }
      this.tone(f(chord[0] - 24), t, 8.5, { type: 'sine', vol: 0.08, attack: 1.5, dest: this.musicGain });
    }
    const penta = [0, 2, 4, 7, 9, 12, 14, 16];
    if (Math.random() < 0.42) {
      const s = penta[Math.floor(Math.random() * penta.length)];
      const v = 0.035 + Math.random() * 0.03;
      this.tone(f(s + 12), t, 1.6, { type: 'sine', vol: v, attack: 0.01, dest: this.musicGain });
      this.tone(f(s + 12), t + 0.38, 1.2, { type: 'sine', vol: v * 0.35, attack: 0.01, dest: this.musicGain });
    }
  }
}
