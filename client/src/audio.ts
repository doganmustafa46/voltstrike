export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private activeNodes: Set<OscillatorNode> = new Set();
  private muted = localStorage.getItem('neon_muted') === '1';
  private isGameActive = false;
  private musicEnabled = localStorage.getItem('neon_bgm') === '1';
  private musicTimer: number | null = null;
  private stepIdx = 0;

  private ensureContext(): void {
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AC) {
        this.ctx = new AC();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.muted ? 0 : 1;
        this.masterGain.connect(this.ctx.destination);
      }
    }
  }

  public setGameActive(active: boolean): void {
    this.isGameActive = active;
    if (!active || this.muted) {
      this.stopAll();
      if (this.ctx && this.ctx.state === 'running') {
        void this.ctx.suspend();
      }
    } else if (active && !this.muted) {
      this.ensureContext();
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      if (this.musicEnabled && this.musicTimer === null && this.ctx) {
        this.startMusicLoop();
      }
    }
  }

  public unlock(): void {
    if (this.muted || !this.isGameActive) return;
    this.ensureContext();
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    if (this.musicEnabled && this.musicTimer === null && this.ctx) {
      this.startMusicLoop();
    }
  }

  public setMuted(m: boolean): void {
    this.muted = m;
    localStorage.setItem('neon_muted', m ? '1' : '0');
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setValueAtTime(m ? 0 : 1, this.ctx.currentTime);
    }
    if (m) {
      this.stopAll();
      if (this.ctx && this.ctx.state === 'running') {
        void this.ctx.suspend();
      }
    } else if (this.isGameActive) {
      this.ensureContext();
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMusicEnabled(enabled: boolean): void {
    this.musicEnabled = enabled;
    localStorage.setItem('neon_bgm', enabled ? '1' : '0');
    if (!enabled && this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    } else if (enabled && this.isGameActive && !this.muted && this.musicTimer === null) {
      this.ensureContext();
      if (this.ctx) this.startMusicLoop();
    }
  }

  public isMusicEnabled(): boolean {
    return this.musicEnabled;
  }

  private startMusicLoop(): void {
    const bassNotes = [110, 110, 130.81, 146.83, 110, 110, 164.81, 146.83];
    this.musicTimer = window.setInterval(() => {
      if (this.muted || !this.musicEnabled || !this.ctx || this.ctx.state !== 'running') return;
      const freq = bassNotes[this.stepIdx % bassNotes.length];
      this.stepIdx++;
      this.tone(freq, freq * 0.98, 0.18, 'sawtooth', 0.035);
    }, 240);
  }

  private tone(
    freq: number,
    endFreq: number,
    dur: number,
    type: OscillatorType = 'sine',
    vol = 0.14
  ): void {
    if (this.muted || !this.isGameActive || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + dur);
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(gain);
    gain.connect(this.masterGain);
    this.activeNodes.add(osc);
    osc.onended = () => {
      this.activeNodes.delete(osc);
    };
    osc.start(now);
    osc.stop(now + dur);
  }

  public playHit(speed = 500): void {
    const ratio = Math.min(1.8, Math.max(0.7, speed / 600));
    this.tone(380 * ratio, 130 * ratio, 0.09, 'triangle', Math.min(0.24, 0.12 * ratio));
  }

  public playWall(): void {
    this.tone(240, 110, 0.06, 'sine', 0.11);
  }

  public playDash(): void {
    this.tone(220, 660, 0.12, 'sawtooth', 0.12);
  }

  public playBoost(): void {
    this.tone(320, 880, 0.14, 'sawtooth', 0.1);
  }

  public playPowerUp(): void {
    this.tone(520, 1040, 0.18, 'triangle', 0.14);
  }

  public playGoal(): void {
    this.tone(280, 560, 0.16, 'square', 0.14);
    setTimeout(() => this.tone(560, 840, 0.22, 'triangle', 0.16), 80);
    setTimeout(() => this.tone(840, 1120, 0.24, 'sine', 0.14), 170);
  }

  public announcerEnabled = true;

  public setAnnouncer(enabled: boolean): void {
    this.announcerEnabled = enabled;
    if (!enabled && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }

  public playFreeze(): void {
    this.tone(1400, 520, 0.22, 'sine', 0.14);
    setTimeout(() => this.tone(980, 320, 0.18, 'triangle', 0.12), 70);
  }

  public playShield(): void {
    this.tone(240, 620, 0.25, 'sine', 0.14);
    setTimeout(() => this.tone(480, 760, 0.2, 'triangle', 0.1), 60);
  }

  public stopAll(): void {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    for (const node of this.activeNodes) {
      try {
        node.stop();
        node.disconnect();
      } catch {
        // already stopped
      }
    }
    this.activeNodes.clear();
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }

  public speak(_text: string): void {
    // Web Speech API spikeri devre dışı bırakıldı
  }
}
