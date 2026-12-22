import { SoundEngine } from './audio';
import type { ArenaTheme, GameConfig, Paddle, Particle, PowerUp, PowerUpType, Puck } from './types';

export const ARENA_W = 1000;
export const ARENA_H = 560;
const GOAL_H = 190;
const GOAL_TOP = (ARENA_H - GOAL_H) / 2;
const GOAL_BOT = GOAL_TOP + GOAL_H;
const WALL_THICKNESS = 14;
const OUTER_PAD = 4;
const MAX_PUCK_SPEED = 1350;

interface Bumper {
  x: number;
  y: number;
  r: number;
  color: string;
}

export class NeonHockeyGame {
  private ctx: CanvasRenderingContext2D;
  private staticArenaCanvas: HTMLCanvasElement;
  private config: GameConfig;
  private sound: SoundEngine;

  private p1!: Paddle;
  private p2!: Paddle;

  private clampPaddle(p: Paddle, isLeft: boolean): void {
    const pad = WALL_THICKNESS + p.radius + OUTER_PAD;
    const minX = isLeft ? pad : ARENA_W / 2 + p.radius + OUTER_PAD;
    const maxX = isLeft ? ARENA_W / 2 - p.radius - OUTER_PAD : ARENA_W - pad;
    const minY = pad;
    const maxY = ARENA_H - pad;
    const cx = Math.max(minX, Math.min(maxX, p.x));
    const cy = Math.max(minY, Math.min(maxY, p.y));
    if (cx !== p.x) p.vx = 0;
    if (cy !== p.y) p.vy = 0;
    p.x = cx;
    p.y = cy;
  }
  private pucks: Puck[] = [];
  private particles: Particle[] = [];
  private rings: { x: number; y: number; r: number; maxR: number; color: string; life: number }[] = [];
  private powerUps: PowerUp[] = [];
  private hitstopTimer = 0;

  private score1 = 0;
  private score2 = 0;
  private timeLeft = 120;
  private powerUpTimer = 6;
  private goalBannerTimer = 0;
  private goalBannerText = '';
  private countdownTimer = 0;
  private shakeTimer = 0;
  private paused = false;
  private ended = false;

  private keys = new Set<string>();
  private pointerTargets = new Map<number, { side: 1 | 2; x: number; y: number }>();

  private bumpers: Bumper[] = [
    { x: ARENA_W / 2, y: ARENA_H / 2, r: 28, color: '#a855f7' },
    { x: ARENA_W / 2, y: 115, r: 20, color: '#22d3ee' },
    { x: ARENA_W / 2, y: ARENA_H - 115, r: 20, color: '#f472b6' },
  ];

  private boostPads: { x: number; y: number; r: number; dir: number }[] = [];

  private p1Name = 'PLAYER 1';
  private p2Name = 'AI BOT';
  private demoMode = false;
  private lastGoalKmh = 0;
  private goldenGoalAnnounced = false;
  private isSuddenDeath = false;
  private voltSurgeTriggered = false;
  private voltSurgeTimer = 0;
  private comboCount = 0;
  private aiStuckTimer = 0;
  private shotLanes: ('top' | 'mid' | 'bot')[] = [];
  private shotHeatmap: { x: number; y: number }[] = [];
  private lastVoltMindLabel = '';
  private trailStyle: 'fire' | 'ice' | 'lightning' | 'rainbow' = 'fire';

  public setTrailStyle(style: 'fire' | 'ice' | 'lightning' | 'rainbow'): void {
    this.trailStyle = style;
  }

  public onHudUpdate?: (s1: number, s2: number, timeSec: number) => void;
  public onMatchEnd?: (winner: string, s1: number, s2: number) => void;
  public onShotSpeed?: (kmh: number) => void;
  public onPowerHud?: (qCd: number, qMax: number, eCd: number, eMax: number, overdrive: boolean) => void;
  public onAnnounce?: (text: string) => void;
  public onMatchAnalysis?: (analysis: { maxKmh: number; shots: number; shotsOnTarget: number; saves: number; defenseSec: number; overdriveGoals: number; shotHeatmap?: { x: number; y: number }[] }) => void;

  private powerCd: [number, number] = [0, 0];
  private powerMaxCd: [number, number] = [10, 12];
  private overdriveGoals = 0;
  private matchShots = 0;
  private matchSaves = 0;
  private maxMatchKmh = 0;

  private emoteText = '';
  private emoteTimer = 0;

  public triggerEmote(emoji: string): void {
    this.emoteText = emoji;
    this.emoteTimer = 1.5;
  }

  public triggerSuperPower(slot: 0 | 1): void {
    if (this.demoMode || this.ended || this.paused) return;
    if (this.powerCd[slot] > 0) return;
    const loadout = this.config.loadout || ['freeze', 'aegis'];
    const id = loadout[slot];
    const rechargeBonus = 1 - (this.config.upgrades?.recharge || 0) * 0.06;
    const odMult = this.timeLeft <= 15 ? 0.5 : 1;
    const baseCd = id === 'emp' ? 9 : id === 'clone' ? 14 : 11;
    this.powerMaxCd[slot] = baseCd * rechargeBonus * odMult;
    this.powerCd[slot] = this.powerMaxCd[slot];

    if (id === 'freeze') {
      this.p2.freezeTimer = 2.5;
      this.sound.playFreeze();
      this.onAnnounce?.('BUZ KİLİDİ AKTİF!');
    } else if (id === 'aegis') {
      this.p1.shieldTimer = 4.0;
      this.sound.playShield();
      this.onAnnounce?.('KALE KALKANI AKTİF!');
    } else if (id === 'expand') {
      this.p2.bigTimer = 5.0;
      this.onAnnounce?.('DEV KALE AKTİF!');
    } else if (id === 'ghost') {
      if (this.pucks[0]) this.pucks[0].boostTimer = 2.0;
      this.onAnnounce?.('HAYALET DİSK!');
    } else if (id === 'emp') {
      for (const pk of this.pucks) {
        pk.vx = Math.abs(pk.vx) + 420;
        pk.boostTimer = 1.5;
      }
      this.shakeTimer = 0.2;
      this.onAnnounce?.('ŞOK DALGASI!');
    } else if (id === 'clone') {
      if (this.pucks.length < 2 && this.pucks[0]) {
        const p = this.pucks[0];
        this.pucks.push({ ...p, vy: -p.vy, trail: [] });
      }
      this.onAnnounce?.('İKİZ DİSK!');
    }
    this.sound.playPowerUp();
  }

  public setPlayerNames(p1: string, p2: string): void {
    this.p1Name = p1 || 'PLAYER 1';
    this.p2Name = p2 || 'AI BOT';
  }

  public setDemoMode(demo: boolean): void {
    this.demoMode = demo;
    if (demo) {
      this.paused = true;
      this.countdownTimer = 0;
      this.ctx.clearRect(0, 0, ARENA_W, ARENA_H);
    } else {
      this.paused = false;
    }
  }

  constructor(private canvas: HTMLCanvasElement, config: GameConfig, sound: SoundEngine) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D context unavailable');
    this.ctx = ctx;
    this.canvas.width = ARENA_W;
    this.canvas.height = ARENA_H;
    const isMobile = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) || window.innerWidth <= 768;
    const dpr = isMobile ? Math.min(window.devicePixelRatio || 1, 1.25) : Math.min(window.devicePixelRatio || 1, 1.5);
    this.canvas.width = ARENA_W * dpr;
    this.canvas.height = ARENA_H * dpr;
    this.staticArenaCanvas = document.createElement('canvas');
    this.staticArenaCanvas.width = ARENA_W;
    this.staticArenaCanvas.height = ARENA_H;
    this.buildStaticArena();
    this.config = config;
    this.sound = sound;
    this.resetMatch(config);
    this.bindInput();
  }

  private buildStaticArena(): void {
    const c = this.staticArenaCanvas.getContext('2d');
    if (!c) return;
    const th = String(this.config?.theme || 'neon').toLowerCase();
    const palettes: Record<string, { c0: string; c1: string; c2: string; line: string; text: string }> = {
      ice: { c0: '#d8f1ff', c1: '#bce5fc', c2: '#a4daf8', line: 'rgba(15, 59, 102, 0.35)', text: 'rgba(15, 59, 102, 0.22)' },
      buz: { c0: '#d8f1ff', c1: '#bce5fc', c2: '#a4daf8', line: 'rgba(15, 59, 102, 0.35)', text: 'rgba(15, 59, 102, 0.22)' },
      cyber: { c0: '#13233f', c1: '#0e1a2f', c2: '#091224', line: 'rgba(56, 189, 248, 0.24)', text: 'rgba(56, 189, 248, 0.14)' },
      emerald: { c0: '#0a634b', c1: '#064030', c2: '#03261c', line: 'rgba(74, 222, 128, 0.26)', text: 'rgba(74, 222, 128, 0.14)' },
      lava: { c0: '#5c1414', c1: '#3b0e0e', c2: '#1f0606', line: 'rgba(251, 146, 60, 0.26)', text: 'rgba(251, 146, 60, 0.14)' },
      carbon: { c0: '#323236', c1: '#222226', c2: '#121215', line: 'rgba(228, 228, 231, 0.22)', text: 'rgba(228, 228, 231, 0.1)' },
      neon: { c0: '#13233f', c1: '#0e1a2f', c2: '#091224', line: 'rgba(56, 189, 248, 0.24)', text: 'rgba(56, 189, 248, 0.14)' },
      klasik: { c0: '#13233f', c1: '#0e1a2f', c2: '#091224', line: 'rgba(56, 189, 248, 0.24)', text: 'rgba(56, 189, 248, 0.14)' },
    };
    const pal = palettes[th] || palettes.neon;

    const grad = c.createRadialGradient(ARENA_W / 2, ARENA_H / 2, 40, ARENA_W / 2, ARENA_H / 2, ARENA_W * 0.65);
    grad.addColorStop(0, pal.c0);
    grad.addColorStop(0.65, pal.c1);
    grad.addColorStop(1, pal.c2);
    c.fillStyle = grad;
    c.fillRect(0, 0, ARENA_W, ARENA_H);

    // Stadyum ışığı
    const spot = c.createRadialGradient(ARENA_W / 2, ARENA_H / 2, 20, ARENA_W / 2, ARENA_H / 2, ARENA_W * 0.45);
    spot.addColorStop(0, 'rgba(56, 189, 248, 0.14)');
    spot.addColorStop(1, 'rgba(0, 0, 0, 0)');
    c.fillStyle = spot;
    c.fillRect(0, 0, ARENA_W, ARENA_H);

    // Hafif saha grid çizgileri
    c.strokeStyle = pal.line;
    c.lineWidth = 1;
    c.save();
    c.globalAlpha = 0.22;
    for (let gx = 60; gx < ARENA_W; gx += 60) {
      c.beginPath();
      c.moveTo(gx, 14);
      c.lineTo(gx, ARENA_H - 14);
      c.stroke();
    }
    for (let gy = 60; gy < ARENA_H; gy += 60) {
      c.beginPath();
      c.moveTo(14, gy);
      c.lineTo(ARENA_W - 14, gy);
      c.stroke();
    }
    c.restore();

    // Orta saha çizgisi, çemberi ve kale yayları
    c.strokeStyle = pal.line;
    c.lineWidth = 2.5;
    c.beginPath();
    c.moveTo(ARENA_W / 2, 14);
    c.lineTo(ARENA_W / 2, ARENA_H - 14);
    c.stroke();

    c.beginPath();
    c.arc(ARENA_W / 2, ARENA_H / 2, 74, 0, Math.PI * 2);
    c.stroke();

    c.save();
    c.fillStyle = 'rgba(56, 189, 248, 0.06)';
    c.beginPath();
    c.arc(12, ARENA_H / 2, 86, -Math.PI / 2, Math.PI / 2);
    c.fill();
    c.stroke();

    c.fillStyle = 'rgba(244, 114, 182, 0.06)';
    c.beginPath();
    c.arc(ARENA_W - 12, ARENA_H / 2, 86, Math.PI / 2, -Math.PI / 2);
    c.fill();
    c.stroke();
    c.restore();

    c.fillStyle = pal.text;
    c.font = '900 18px system-ui, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('VOLTSTRIKE', ARENA_W / 2, ARENA_H / 2);
  }

  public resetMatch(config: GameConfig): void {
    this.config = config;
    this.buildStaticArena();
    this.score1 = 0;
    this.score2 = 0;
    this.timeLeft = config.durationSec;
    this.powerUpTimer = 5;
    this.goalBannerTimer = 0;
    this.shakeTimer = 0;
    this.paused = false;
    this.ended = false;
    this.isSuddenDeath = false;
    this.particles = [];
    this.powerUps = [];
    this.shotHeatmap = [];

    this.p1 = {
      x: 110,
      y: ARENA_H / 2,
      vx: 0,
      vy: 0,
      radius: 30,
      baseRadius: 30,
      bigTimer: 0,
      shieldTimer: 0,
      dashTimer: 0,
      dashCooldown: 0,
      freezeTimer: 0,
    };
    this.p2 = {
      x: ARENA_W - 110,
      y: ARENA_H / 2,
      vx: 0,
      vy: 0,
      radius: 30,
      baseRadius: 30,
      bigTimer: 0,
      shieldTimer: 0,
      dashTimer: 0,
      dashCooldown: 0,
      freezeTimer: 0,
    };
    this.countdownTimer = 2.4;
    this.resetPuck(Math.random() < 0.5 ? 1 : -1);
    this.onHudUpdate?.(this.score1, this.score2, this.timeLeft);
  }

  private resetPuck(dir: number): void {
    const angle = (Math.random() - 0.5) * 0.7;
    const spd = 560;
    this.pucks = [
      {
        x: ARENA_W / 2 + dir * 55,
        y: ARENA_H / 2,
        vx: Math.cos(angle) * spd * dir,
        vy: Math.sin(angle) * spd,
        radius: 16,
        trail: [],
        boostTimer: 0,
        spin: 0,
      },
    ];
  }

  public getSyncState() {
    const pk = this.pucks[0];
    return {
      p1x: this.p1.x,
      p1y: this.p1.y,
      px: pk?.x ?? ARENA_W / 2,
      py: pk?.y ?? ARENA_H / 2,
      vx: pk?.vx ?? 0,
      vy: pk?.vy ?? 0,
      s1: this.score1,
      s2: this.score2,
      t: this.timeLeft,
    };
  }

  public getP2Pos() {
    return { x: this.p2.x, y: this.p2.y };
  }

  public setRemoteP2(x: number, y: number): void {
    this.p2.vx = (x - this.p2.x) * 30;
    this.p2.vy = (y - this.p2.y) * 30;
    this.p2.x = x;
    this.p2.y = y;
  }

  public applyRemoteState(s: {
    p1x: number;
    p1y: number;
    px: number;
    py: number;
    vx: number;
    vy: number;
    s1: number;
    s2: number;
    t: number;
  }): void {
    this.p1.x = s.p1x;
    this.p1.y = s.p1y;
    if (this.pucks[0]) {
      this.pucks[0].x = s.px;
      this.pucks[0].y = s.py;
      this.pucks[0].vx = s.vx;
      this.pucks[0].vy = s.vy;
    }
    this.score1 = s.s1;
    this.score2 = s.s2;
    this.timeLeft = s.t;
    this.onHudUpdate?.(this.score1, this.score2, this.timeLeft);
  }

  public setTheme(theme: ArenaTheme): void {
    this.config.theme = theme;
    this.buildStaticArena();
    this.render();
  }

  public setP1Color(color: string): void {
    this.config.p1Color = color;
    this.render();
  }

  public setPuckSkin(skin: string): void {
    localStorage.setItem('neon_puck', skin);
    this.render();
  }

  public setPaddleStyle(style: string): void {
    localStorage.setItem('neon_paddle_style', style);
  }

  public setPaused(p: boolean): void {
    this.paused = p;
  }

  public isPaused(): boolean {
    return this.paused;
  }

  private bindInput(): void {
    window.addEventListener('keydown', (e) => {
      this.keys.add(e.code);
      this.sound.unlock();
      if (e.code === 'Space' && this.p1.dashCooldown <= 0) {
        this.p1.dashTimer = 0.16;
        this.p1.dashCooldown = 1.1;
        this.sound.playDash();
      }
      if ((e.code === 'ShiftRight' || e.code === 'Enter') && this.p2.dashCooldown <= 0) {
        this.p2.dashTimer = 0.16;
        this.p2.dashCooldown = 1.1;
        this.sound.playDash();
      }
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    const toArena = (clientX: number, clientY: number) => {
      const rect = this.canvas.getBoundingClientRect();
      return {
        x: ((clientX - rect.left) / rect.width) * ARENA_W,
        y: ((clientY - rect.top) / rect.height) * ARENA_H,
      };
    };

    this.canvas.addEventListener('pointerdown', (e) => {
      this.sound.unlock();
      if (this.config.mode === 'spectator') return;
      if ((this.config.mode === 'ai' || this.config.mode === 'onlineHost') && e.button === 0 && this.p1.dashCooldown <= 0) {
        this.p1.dashTimer = 0.16;
        this.p1.dashCooldown = 1.1;
        this.sound.playDash();
      }
      const pt = toArena(e.clientX, e.clientY);
      const side: 1 | 2 =
        this.config.mode === 'onlineGuest'
          ? 2
          : this.config.mode === 'ai' || this.config.mode === 'onlineHost' || pt.x < ARENA_W / 2
            ? 1
            : 2;
      this.pointerTargets.set(e.pointerId, { side, x: pt.x, y: pt.y });
    });

    window.addEventListener('pointermove', (e) => {
      if (this.config.mode === 'spectator') return;
      const mirrorX = (x: number) => (localStorage.getItem('neon_hand_mode') === 'right' ? ARENA_W - x : x);
      if ((this.config.mode === 'ai' || this.config.mode === 'onlineHost') && e.pointerType === 'mouse') {
        const pt = toArena(e.clientX, e.clientY);
        this.pointerTargets.set(-1, { side: 1, x: mirrorX(pt.x), y: pt.y });
        return;
      }
      if (this.config.mode === 'onlineGuest' && e.pointerType === 'mouse') {
        const pt = toArena(e.clientX, e.clientY);
        this.pointerTargets.set(-2, { side: 2, x: mirrorX(pt.x), y: pt.y });
        return;
      }
      const entry = this.pointerTargets.get(e.pointerId);
      if (!entry) return;
      const pt = toArena(e.clientX, e.clientY);
      entry.x = mirrorX(pt.x);
      entry.y = pt.y;
    });

    const clearPtr = (e: PointerEvent) => this.pointerTargets.delete(e.pointerId);
    this.canvas.addEventListener('pointerup', clearPtr);
    this.canvas.addEventListener('pointercancel', clearPtr);
  }

  public step(dt: number): void {
    if (this.paused || this.ended) return;
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      return;
    }

    if (this.countdownTimer > 0) {
      this.countdownTimer = Math.max(0, this.countdownTimer - dt);
      this.stepParticles(dt);
      this.onHudUpdate?.(this.score1, this.score2, this.timeLeft);
      return;
    }

    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.timeLeft <= 0 && this.score1 === this.score2 && !this.goldenGoalAnnounced && !this.demoMode) {
      this.goldenGoalAnnounced = true;
      this.isSuddenDeath = true;
      this.onAnnounce?.('⚡ ANİ ÖLÜM — SONRAKİ GOL KAZANIR!');
    }
    if (this.timeLeft <= 45 && !this.voltSurgeTriggered && !this.demoMode) {
      this.voltSurgeTriggered = true;
      this.voltSurgeTimer = 10;
      const roll = Math.floor(Math.random() * 3);
      if (roll === 0) {
        for (const pk of this.pucks) { pk.vx *= 1.25; pk.vy *= 1.25; }
        this.onAnnounce?.('⚡ VOLT SURGE: TURBO DİSK!');
      } else if (roll === 1 && this.pucks[0]) {
        this.pucks.push({ ...this.pucks[0], vy: -this.pucks[0].vy, trail: [] });
        this.onAnnounce?.('🔮 VOLT SURGE: ÇİFT DİSK!');
      } else {
        this.p1.shieldTimer = 10;
        this.p2.shieldTimer = 10;
        this.onAnnounce?.('🛡️ VOLT SURGE: MİNİ KALE!');
      }
    }
    if (this.voltSurgeTimer > 0) this.voltSurgeTimer = Math.max(0, this.voltSurgeTimer - dt);
    this.powerCd[1] = Math.max(0, this.powerCd[1] - dt);
    this.onPowerHud?.(this.powerCd[0], this.powerMaxCd[0], this.powerCd[1], this.powerMaxCd[1], this.timeLeft <= 15);
    if (this.timeLeft <= 0 && this.score1 !== this.score2) {
      this.finishMatch();
      return;
    }

    if (this.goalBannerTimer > 0) this.goalBannerTimer = Math.max(0, this.goalBannerTimer - dt);
    if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - dt);

    if (this.demoMode) {
      this.updateAiPaddleFor(this.p1, 1, dt);
      this.updateAiPaddleFor(this.p2, 2, dt);
      this.stepPucks(dt);
      this.stepParticles(dt);
      return;
    }

    if (this.config.mode === 'spectator') {
      this.stepParticles(dt);
      return;
    }

    if (this.config.mode === 'onlineGuest') {
      this.updatePaddle(this.p2, 2, dt);
      this.stepParticles(dt);
      return;
    }

    this.updatePaddle(this.p1, 1, dt);
    if (this.config.mode === 'local2p') {
      this.updatePaddle(this.p2, 2, dt);
    } else if (this.config.mode === 'ai') {
      this.updateAiPaddle(dt);
    }

    this.powerUpTimer -= dt;
    if (this.powerUpTimer <= 0 && this.powerUps.length < 2) {
      this.powerUpTimer = 7 + Math.random() * 4;
      const types: PowerUpType[] = ['boost', 'bigPaddle', 'shield', 'multiPuck', 'freeze'];
      this.powerUps.push({
        x: ARENA_W * (0.28 + Math.random() * 0.44),
        y: 80 + Math.random() * (ARENA_H - 160),
        radius: 18,
        type: types[Math.floor(Math.random() * types.length)],
        pulse: 0,
      });
    }

    for (const pu of this.powerUps) pu.pulse += dt * 4;

    this.stepPucks(dt);
    this.stepParticles(dt);
    this.onHudUpdate?.(this.score1, this.score2, this.timeLeft);
  }

  private updatePaddle(p: Paddle, side: 1 | 2, dt: number): void {
    if (p.bigTimer > 0) {
      p.bigTimer = Math.max(0, p.bigTimer - dt);
      p.radius = p.bigTimer > 0 ? p.baseRadius * 1.4 : p.baseRadius;
    }
    if (p.shieldTimer > 0) p.shieldTimer = Math.max(0, p.shieldTimer - dt);
    if (p.dashTimer > 0) p.dashTimer = Math.max(0, p.dashTimer - dt);
    if (p.dashCooldown > 0) p.dashCooldown = Math.max(0, p.dashCooldown - dt);
    if (p.freezeTimer > 0) {
      p.freezeTimer = Math.max(0, p.freezeTimer - dt);
      p.vx = 0;
      p.vy = 0;
      return;
    }

    let dx = 0;
    let dy = 0;
    const speed = p.dashTimer > 0 ? 1150 : 560;

    if (side === 1) {
      if (this.keys.has('KeyW')) dy -= 1;
      if (this.keys.has('KeyS')) dy += 1;
      if (this.keys.has('KeyA')) dx -= 1;
      if (this.keys.has('KeyD')) dx += 1;
    } else {
      if (this.keys.has('ArrowUp')) dy -= 1;
      if (this.keys.has('ArrowDown')) dy += 1;
      if (this.keys.has('ArrowLeft')) dx -= 1;
      if (this.keys.has('ArrowRight')) dx += 1;
    }

    const oldX = p.x;
    const oldY = p.y;

    let ptrTarget: { x: number; y: number } | null = null;
    for (const t of this.pointerTargets.values()) {
      if (t.side === side) ptrTarget = t;
    }

    if (ptrTarget) {
      p.x += (ptrTarget.x - p.x) * Math.min(1, dt * 18);
      p.y += (ptrTarget.y - p.y) * Math.min(1, dt * 18);
    } else if (dx !== 0 || dy !== 0) {
      const len = Math.hypot(dx, dy);
      p.x += (dx / len) * speed * dt;
      p.y += (dy / len) * speed * dt;
    }

    const minX = side === 1 ? p.radius + 14 : ARENA_W / 2 + p.radius + 6;
    const maxX = side === 1 ? ARENA_W / 2 - p.radius - 6 : ARENA_W - p.radius - 14;
    p.x = Math.max(minX, Math.min(maxX, p.x));
    this.clampPaddle(p, p === this.p1);

    p.vx = (p.x - oldX) / Math.max(dt, 0.001);
    p.vy = (p.y - oldY) / Math.max(dt, 0.001);
  }

  private updateAiPaddleFor(p: Paddle, side: 1 | 2, dt: number): void {
    const targetPuck = this.pucks[0];
    const oldX = p.x;
    const oldY = p.y;
    let tx = side === 1 ? 110 : ARENA_W - 110;
    let ty = ARENA_H / 2;
    if (targetPuck) {
      const inHalf = side === 1 ? targetPuck.x < ARENA_W * 0.55 : targetPuck.x > ARENA_W * 0.45;
      if (inHalf) {
        tx = targetPuck.x + (side === 1 ? -22 : 22);
        ty = targetPuck.y;
      } else {
        ty = ARENA_H / 2 + (targetPuck.y - ARENA_H / 2) * 0.6;
      }
    }
    const minX = side === 1 ? p.radius + 14 : ARENA_W / 2 + p.radius + 6;
    const maxX = side === 1 ? ARENA_W / 2 - p.radius - 6 : ARENA_W - p.radius - 14;
    const dx = tx - p.x;
    const dy = ty - p.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 2) {
      const step = Math.min(dist, 540 * dt);
      p.x += (dx / dist) * step;
      p.y += (dy / dist) * step;
    }
    p.x = Math.max(minX, Math.min(maxX, p.x));
    this.clampPaddle(p, p === this.p1);
    p.vx = (p.x - oldX) / Math.max(dt, 0.001);
    p.vy = (p.y - oldY) / Math.max(dt, 0.001);
  }

  private updateAiPaddle(dt: number): void {
    const p = this.p2;
    if (p.bigTimer > 0) {
      p.bigTimer = Math.max(0, p.bigTimer - dt);
      p.radius = p.bigTimer > 0 ? p.baseRadius * 1.4 : p.baseRadius;
    }
    if (p.shieldTimer > 0) p.shieldTimer = Math.max(0, p.shieldTimer - dt);
    if (p.freezeTimer > 0) {
      p.freezeTimer = Math.max(0, p.freezeTimer - dt);
      p.vx = 0;
      p.vy = 0;
      return;
    }

    const targetPuck = this.pucks[0];
    const persona = this.config.aiPersona || 'tactician';
    const baseSpd = this.config.difficulty === 'easy' ? 280 : this.config.difficulty === 'medium' ? 420 : 580;
    const diffSpeed = persona === 'bolt' ? baseSpd * 1.15 : persona === 'wall' ? baseSpd * 0.92 : baseSpd;
    let tx = ARENA_W - 110;
    let ty = ARENA_H / 2;

    if (targetPuck) {
      if (targetPuck.vx > 260 && targetPuck.x > ARENA_W * 0.55 && this.shotLanes.length < 10) {
        const lane = targetPuck.y < ARENA_H * 0.35 ? 'top' : targetPuck.y > ARENA_H * 0.65 ? 'bot' : 'mid';
        this.shotLanes.push(lane);
        if (this.shotLanes.length > 10) this.shotLanes.shift();
        const counts = { top: 0, mid: 0, bot: 0 };
        for (const l of this.shotLanes) counts[l]++;
        const dom = counts.top >= counts.mid && counts.top >= counts.bot ? 'ÜST' : counts.bot >= counts.mid ? 'ALT' : 'ORTA';
        if (this.shotLanes.length >= 4 && this.lastVoltMindLabel !== dom && !this.demoMode) {
          this.lastVoltMindLabel = dom;
          this.onAnnounce?.(`🧠 VOLT-MIND: ${dom} KORİDOR KİLİTLENDİ`);
        }
      }
      const attackThreshold = persona === 'bolt' ? ARENA_W * 0.35 : persona === 'wall' ? ARENA_W * 0.62 : ARENA_W * 0.48;
      if (targetPuck.x > attackThreshold) {
        tx = Math.max(ARENA_W / 2 + p.radius + 10, targetPuck.x + (persona === 'bolt' ? 18 : 28));
        ty = targetPuck.y + (persona === 'tactician' ? targetPuck.vy * 0.08 : 0);
      } else {
        tx = persona === 'wall' ? ARENA_W - 78 : ARENA_W - 100;
        ty = ARENA_H / 2 + (targetPuck.y - ARENA_H / 2) * (persona === 'wall' ? 0.4 : 0.6);
      }
    }
    const pad = p.radius + 28;
    tx = Math.min(ARENA_W - pad, Math.max(ARENA_W / 2 + pad, tx));
    ty = Math.min(ARENA_H - pad, Math.max(pad, ty));
    if (Math.hypot(tx - p.x, ty - p.y) < 4) {
      this.aiStuckTimer += dt;
      if (this.aiStuckTimer > 0.3) {
        p.x = ARENA_W - 110;
        p.y = ARENA_H / 2;
        this.aiStuckTimer = 0;
      }
    } else {
      this.aiStuckTimer = 0;
    }

    const oldX = p.x;
    const oldY = p.y;
    const dx = tx - p.x;
    const dy = ty - p.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 2) {
      const step = Math.min(dist, diffSpeed * dt);
      p.x += (dx / dist) * step;
      p.y += (dy / dist) * step;
    }

    p.x = Math.max(ARENA_W / 2 + p.radius + 6, Math.min(ARENA_W - p.radius - 14, p.x));
    this.clampPaddle(p, p === this.p1);
    p.vx = (p.x - oldX) / Math.max(dt, 0.001);
    p.vy = (p.y - oldY) / Math.max(dt, 0.001);
  }

  private stepPucks(dt: number): void {
    for (let idx = this.pucks.length - 1; idx >= 0; idx--) {
      const puck = this.pucks[idx];
      if (puck.boostTimer > 0) puck.boostTimer = Math.max(0, puck.boostTimer - dt);

      puck.trail.push({ x: puck.x, y: puck.y });
      if (puck.trail.length > 14) puck.trail.shift();

      puck.x += puck.vx * dt;
      puck.y += puck.vy * dt;

      // Falso / Spin etkisi
      if (Math.abs(puck.spin) > 0.01) {
        puck.vx += -puck.vy * puck.spin * dt * 0.45;
        puck.vy += puck.vx * puck.spin * dt * 0.45;
        puck.spin *= 0.992;
      }

      // Hafif sürtünme + minimum hız koruması
      puck.vx *= 0.9985;
      puck.vy *= 0.9985;
      const spd = Math.hypot(puck.vx, puck.vy);
      if (spd > MAX_PUCK_SPEED) {
        puck.vx = (puck.vx / spd) * MAX_PUCK_SPEED;
        puck.vy = (puck.vy / spd) * MAX_PUCK_SPEED;
      } else if (spd < 160 && spd > 0.1) {
        puck.vx = (puck.vx / spd) * 160;
        puck.vy = (puck.vy / spd) * 160;
      }

      // Üst/Alt duvar sekmesi
      if (puck.y - puck.radius < 14) {
        puck.y = 14 + puck.radius;
        puck.vy = Math.abs(puck.vy);
        this.sound.playWall();
        this.spawnSparks(puck.x, puck.y, '#22d3ee', 6);
      } else if (puck.y + puck.radius > ARENA_H - 14) {
        puck.y = ARENA_H - 14 - puck.radius;
        puck.vy = -Math.abs(puck.vy);
        this.sound.playWall();
        this.spawnSparks(puck.x, puck.y, '#f472b6', 6);
      }

      // Sol/Sağ duvar veya Kale
      const inGoalY = puck.y > GOAL_TOP + puck.radius && puck.y < GOAL_BOT - puck.radius;
      if (puck.x - puck.radius < 14) {
        if (inGoalY && this.p1.shieldTimer <= 0) {
          this.scoreGoal(2);
          return;
        }
        puck.x = 14 + puck.radius;
        puck.vx = Math.abs(puck.vx);
        this.sound.playWall();
        this.spawnSparks(puck.x, puck.y, '#22d3ee', 8);
      } else if (puck.x + puck.radius > ARENA_W - 14) {
        if (inGoalY && this.p2.shieldTimer <= 0) {
          this.scoreGoal(1);
          return;
        }
        puck.x = ARENA_W - 14 - puck.radius;
        puck.vx = -Math.abs(puck.vx);
        this.sound.playWall();
        this.spawnSparks(puck.x, puck.y, '#f472b6', 8);
      }

      // Raket çarpışmaları
      this.collidePaddle(puck, this.p1, '#22d3ee');
      this.collidePaddle(puck, this.p2, '#f472b6');

      // Tampon (bumper) çarpışmaları
      for (const b of this.bumpers) {
        const dx = puck.x - b.x;
        const dy = puck.y - b.y;
        const dist = Math.hypot(dx, dy);
        const minD = puck.radius + b.r;
        if (dist < minD && dist > 0.001) {
          const nx = dx / dist;
          const ny = dy / dist;
          puck.x = b.x + nx * (minD + 2);
          puck.y = b.y + ny * (minD + 2);
          const dot = puck.vx * nx + puck.vy * ny;
          puck.vx = (puck.vx - 2 * dot * nx) * 1.08;
          puck.vy = (puck.vy - 2 * dot * ny) * 1.08;
          this.sound.playWall();
          this.spawnSparks(puck.x, puck.y, b.color, 10);
        }
      }

      // Hızlandırıcı (Boost Pad)
      for (const bp of this.boostPads) {
        if (Math.hypot(puck.x - bp.x, puck.y - bp.y) < bp.r + puck.radius && puck.boostTimer <= 0) {
          puck.boostTimer = 0.5;
          puck.vx *= 1.32;
          puck.vy *= 1.32;
          this.sound.playBoost();
          this.spawnSparks(puck.x, puck.y, '#4ade80', 10);
        }
      }

      // Güçlendirmeler
      for (let i = this.powerUps.length - 1; i >= 0; i--) {
        const pu = this.powerUps[i];
        if (Math.hypot(puck.x - pu.x, puck.y - pu.y) < puck.radius + pu.radius) {
          this.applyPowerUp(pu.type, puck);
          this.spawnSparks(pu.x, pu.y, '#fbbf24', 14);
          this.powerUps.splice(i, 1);
          this.sound.playPowerUp();
        }
      }
    }
  }

  private collidePaddle(puck: Puck, p: Paddle, color: string): void {
    const dx = puck.x - p.x;
    const dy = puck.y - p.y;
    const dist = Math.hypot(dx, dy);
    const minD = puck.radius + p.radius;
    if (dist < minD && dist > 0.001) {
      const nx = dx / dist;
      const ny = dy / dist;
      puck.x = p.x + nx * (minD + 2);
      puck.y = p.y + ny * (minD + 2);

      const relVx = puck.vx - p.vx;
      const relVy = puck.vy - p.vy;
      const dot = relVx * nx + relVy * ny;
      if (dot < 0) {
        puck.vx -= 1.85 * dot * nx;
        puck.vy -= 1.85 * dot * ny;
      }
      const dashMult = p.dashTimer > 0 ? 1.45 : 1;
      puck.vx += p.vx * 0.65 * dashMult;
      puck.vy += p.vy * 0.65 * dashMult;
      puck.spin = Math.max(-2.2, Math.min(2.2, (p.vy * nx - p.vx * ny) * 0.0025));
      const hitSpd = Math.hypot(puck.vx, puck.vy);
      this.sound.playHit(hitSpd);
      this.shakeTimer = p.dashTimer > 0 ? 0.16 : 0.09;
      if (p.dashTimer > 0 || hitSpd > 950) {
        this.hitstopTimer = 0.045;
      }
      if (p === this.p1 && !this.demoMode) {
        this.shotHeatmap.push({ x: puck.x / ARENA_W, y: puck.y / ARENA_H });
      }
      if (hitSpd > 620 && (p.x < 150 || p.x > ARENA_W - 150) && !this.demoMode) {
        this.matchSaves++;
        this.onAnnounce?.('🧤 KURTARIŞ!');
        this.spawnSparks(puck.x, puck.y, '#4ade80', 16);
      }
      this.rings.push({ x: puck.x, y: puck.y, r: 10, maxR: 65, color, life: 0.28 });
      this.spawnSparks(puck.x, puck.y, color, 12);
    }
  }

  private applyPowerUp(type: PowerUpType, puck: Puck): void {
    const targetPaddle = puck.vx >= 0 ? this.p1 : this.p2;
    if (type === 'boost') {
      puck.vx *= 1.35;
      puck.vy *= 1.35;
    } else if (type === 'bigPaddle') {
      targetPaddle.bigTimer = 8;
    } else if (type === 'shield') {
      targetPaddle.shieldTimer = 7;
    } else if (type === 'freeze') {
      const opponent = puck.vx >= 0 ? this.p2 : this.p1;
      opponent.freezeTimer = 3.5;
    } else if (type === 'multiPuck' && this.pucks.length < 3) {
      this.pucks.push({
        x: puck.x,
        y: puck.y,
        vx: -puck.vx * 0.9,
        vy: -puck.vy * 0.9,
        radius: 16,
        trail: [],
        boostTimer: 0,
        spin: 0,
      });
    }
  }

  private scoreGoal(scorer: 1 | 2): void {
    const pk = this.pucks[0];
    this.lastGoalKmh = pk ? Math.round(Math.hypot(pk.vx, pk.vy) * 0.14) : 95;
    if (this.lastGoalKmh > this.maxMatchKmh) this.maxMatchKmh = this.lastGoalKmh;
    this.matchShots++;
    if (this.timeLeft <= 15) this.overdriveGoals++;
    this.onShotSpeed?.(this.lastGoalKmh);
    if (!this.demoMode) {
      if (this.lastGoalKmh >= 100) this.comboCount++;
      else this.comboCount = 0;
      if (this.comboCount >= 2) this.onAnnounce?.(`⚡ VOLT KOMBO x${this.comboCount}`);
      else if (this.timeLeft <= 15) this.onAnnounce?.('SON 15 SN');
      // goalBannerText already displays the goal + speed on canvas without overlapping the top badge
    }
    if (this.demoMode) {
      this.spawnSparks(scorer === 1 ? ARENA_W - 20 : 20, ARENA_H / 2, scorer === 1 ? '#22d3ee' : '#f472b6', 20);
      this.resetPuck(scorer === 1 ? -1 : 1);
      return;
    }
    if (scorer === 1) this.score1++;
    else this.score2++;
    this.sound.playGoal();
    this.hitstopTimer = 0.12;
    this.shakeTimer = 0.28;
    this.goalBannerTimer = 1.0;
    const scorerName = scorer === 1 ? this.p1Name : this.p2Name;
    this.goalBannerText = `${scorerName} GOL! • ${this.lastGoalKmh} KM/S`;
    this.spawnSparks(scorer === 1 ? ARENA_W - 20 : 20, ARENA_H / 2, scorer === 1 ? '#22d3ee' : '#f472b6', 28);

    if (this.isSuddenDeath || this.score1 >= this.config.targetScore || this.score2 >= this.config.targetScore || this.timeLeft <= 0) {
      this.finishMatch();
      return;
    }
    this.countdownTimer = 2.8;
    this.p1.shieldTimer = 0;
    this.p2.shieldTimer = 0;
    this.p1.freezeTimer = 0;
    this.p2.freezeTimer = 0;
    this.resetPuck(scorer === 1 ? -1 : 1);
  }

  private finishMatch(): void {
    if (this.demoMode) return;
    this.ended = true;
    const winner =
      this.score1 > this.score2 ? `${this.p1Name} KAZANDI!` : this.score2 > this.score1 ? `${this.p2Name} KAZANDI!` : 'BERABERE!';
    this.onMatchAnalysis?.({
      maxKmh: this.maxMatchKmh,
      shots: Math.max(this.matchShots, this.score1 + this.score2),
      shotsOnTarget: this.score1 + this.score2,
      saves: this.matchSaves,
      defenseSec: Math.round((this.config.durationSec - this.timeLeft) * 0.35),
      overdriveGoals: this.overdriveGoals,
      shotHeatmap: this.shotHeatmap,
    });
    this.onMatchEnd?.(winner, this.score1, this.score2);
  }

  private spawnSparks(x: number, y: number, color: string, count: number): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 80 + Math.random() * 240;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        life: 0.45,
        maxLife: 0.45,
        color,
        size: 2 + Math.random() * 3,
      });
    }
  }

  private stepParticles(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.life -= dt;
      if (pt.life <= 0) this.particles.splice(i, 1);
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const rg = this.rings[i];
      rg.life -= dt;
      rg.r += (rg.maxR - rg.r) * Math.min(1, dt * 14);
      if (rg.life <= 0) this.rings.splice(i, 1);
    }
  }

  public render(): void {
    const c = this.ctx;
    const isMobile = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) || window.innerWidth <= 768;
    const dpr = isMobile ? Math.min(window.devicePixelRatio || 1, 1.25) : Math.min(window.devicePixelRatio || 1, 1.5);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.save();
    if (this.shakeTimer > 0) {
      c.translate((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8);
    }

    c.globalAlpha = 1;
    c.globalCompositeOperation = 'source-over';
    if (localStorage.getItem('neon_hand_mode') === 'right') {
      c.translate(ARENA_W, 0);
      c.scale(-1, 1);
    }
    const activeTheme = String(this.config?.theme || localStorage.getItem('neon_theme') || 'neon').toLowerCase();
    if (activeTheme === 'ice' || activeTheme === 'buz') {
      c.fillStyle = '#c8ebff';
      c.fillRect(0, 0, ARENA_W, ARENA_H);
    } else {
      c.drawImage(this.staticArenaCanvas, 0, 0);
    }
    c.strokeStyle = this.config.theme === 'ice' ? 'rgba(15, 23, 42, 0.08)' : 'rgba(56, 189, 248, 0.08)';
    c.lineWidth = 1;
    for (let x = 40; x < ARENA_W; x += 40) {
      c.beginPath();
      c.moveTo(x, 14);
      c.lineTo(x, ARENA_H - 14);
      c.stroke();
    }
    for (let y = 40; y < ARENA_H; y += 40) {
      c.beginPath();
      c.moveTo(14, y);
      c.lineTo(ARENA_W - 14, y);
      c.stroke();
    }

    // Orta çizgi & daire
    c.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(ARENA_W / 2, 14);
    c.lineTo(ARENA_W / 2, ARENA_H - 14);
    c.stroke();
    c.beginPath();
    c.arc(ARENA_W / 2, ARENA_H / 2, 75, 0, Math.PI * 2);
    c.stroke();

    // Sol (Cyan) ve Sağ (Magenta) çerçeve + ambient glow + kale filesi
    const thName = String(this.config?.theme || 'neon').toLowerCase();
    const isIceTheme = thName === 'ice' || thName === 'buz';
    const borderCol = localStorage.getItem('neon_border_color') || 'cyber';
    const leftCol = isIceTheme ? '#0c2d4d' : (borderCol === 'cyber' ? '#22d3ee' : borderCol);
    const rightCol = isIceTheme ? '#0c2d4d' : (borderCol === 'cyber' ? '#f472b6' : borderCol);
    const leftNetCol = isIceTheme ? 'rgba(2, 132, 199, 0.65)' : 'rgba(34, 211, 238, 0.35)';
    const rightNetCol = isIceTheme ? 'rgba(190, 18, 60, 0.65)' : 'rgba(244, 114, 182, 0.35)';

    c.save();
    c.lineWidth = 5;
    c.strokeStyle = leftCol;
    c.shadowBlur = window.innerWidth < 900 ? 0 : 6;
    c.shadowColor = leftCol;
    c.beginPath();
    c.moveTo(ARENA_W / 2, 12);
    c.lineTo(12, 12);
    c.lineTo(12, GOAL_TOP);
    c.moveTo(12, GOAL_BOT);
    c.lineTo(12, ARENA_H - 12);
    c.lineTo(ARENA_W / 2, ARENA_H - 12);
    c.stroke();

    c.strokeStyle = rightCol;
    c.shadowColor = rightCol;
    c.beginPath();
    c.moveTo(ARENA_W / 2, 12);
    c.lineTo(ARENA_W - 12, 12);
    c.lineTo(ARENA_W - 12, GOAL_TOP);
    c.moveTo(ARENA_W - 12, GOAL_BOT);
    c.lineTo(ARENA_W - 12, ARENA_H - 12);
    c.lineTo(ARENA_W / 2, ARENA_H - 12);
    c.stroke();
    c.restore();

    // Kale fileleri (çapraz ızgara deseni)
    c.save();
    c.lineWidth = isIceTheme ? 1.5 : 1;
    c.strokeStyle = leftNetCol;
    for (let y = GOAL_TOP; y <= GOAL_BOT; y += 12) {
      c.beginPath();
      c.moveTo(2, y);
      c.lineTo(12, y + 6);
      c.moveTo(12, y);
      c.lineTo(2, y + 6);
      c.stroke();
    }
    c.strokeStyle = rightNetCol;
    for (let y = GOAL_TOP; y <= GOAL_BOT; y += 12) {
      c.beginPath();
      c.moveTo(ARENA_W - 12, y);
      c.lineTo(ARENA_W - 2, y + 6);
      c.moveTo(ARENA_W - 2, y);
      c.lineTo(ARENA_W - 12, y + 6);
      c.stroke();
    }
    c.restore();

    // Kalkan çizgileri
    if (this.p1.shieldTimer > 0) {
      c.strokeStyle = '#38bdf8';
      c.lineWidth = 6;
      c.beginPath();
      c.moveTo(14, GOAL_TOP);
      c.lineTo(14, GOAL_BOT);
      c.stroke();
    }
    if (this.p2.shieldTimer > 0) {
      c.strokeStyle = borderCol === 'cyber' ? '#f472b6' : borderCol;
      c.lineWidth = 6;
      c.beginPath();
      c.moveTo(ARENA_W - 14, GOAL_TOP);
      c.lineTo(ARENA_W - 14, GOAL_BOT);
      c.stroke();
    }

    // Hızlandırıcı Oklar (Boost Pads: yanıp sönen >>> / <<<)
    const pulse = 0.55 + 0.45 * Math.sin(performance.now() * 0.008);
    for (const bp of this.boostPads) {
      c.save();
      c.translate(bp.x, bp.y);
      c.strokeStyle = `rgba(74, 222, 128, ${pulse})`;
      c.shadowColor = '#4ade80';
      c.shadowBlur = window.innerWidth < 900 ? 0 : 6;
      c.lineWidth = 3;
      c.beginPath();
      c.arc(0, 0, bp.r, 0, Math.PI * 2);
      c.stroke();
      c.fillStyle = 'rgba(74, 222, 128, 0.14)';
      c.fill();
      c.fillStyle = `rgba(134, 239, 172, ${pulse})`;
      c.font = '900 18px sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(bp.dir > 0 ? '>>>' : '<<<', 0, 1);
      c.restore();
    }

    // Altıgen Tamponlar (Bumpers)
    for (const b of this.bumpers) {
      c.save();
      c.strokeStyle = b.color;
      c.shadowColor = b.color;
      c.shadowBlur = window.innerWidth < 900 ? 0 : 8;
      c.lineWidth = 3.5;
      c.fillStyle = 'rgba(15, 23, 42, 0.92)';
      c.beginPath();
      for (let k = 0; k < 6; k++) {
        const ang = (k * Math.PI) / 3;
        const hx = b.x + Math.cos(ang) * b.r;
        const hy = b.y + Math.sin(ang) * b.r;
        if (k === 0) c.moveTo(hx, hy);
        else c.lineTo(hx, hy);
      }
      c.closePath();
      c.fill();
      c.stroke();
      c.restore();
    }

    // Güçlendirmeler
    for (const pu of this.powerUps) {
      const r = pu.radius + Math.sin(pu.pulse) * 2.5;
      c.fillStyle = 'rgba(251, 191, 36, 0.25)';
      c.strokeStyle = '#fbbf24';
      c.lineWidth = 2;
      c.beginPath();
      c.arc(pu.x, pu.y, r, 0, Math.PI * 2);
      c.fill();
      c.stroke();
      c.fillStyle = '#fef08a';
      c.font = 'bold 11px sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      const label = pu.type === 'boost' ? '⚡' : pu.type === 'bigPaddle' ? '⬌' : pu.type === 'shield' ? '🛡' : '×2';
      c.fillText(label, pu.x, pu.y);
    }

    // Raketler
    this.drawPaddle(this.p1, this.p1.freezeTimer > 0 ? '#93c5fd' : this.config.p1Color || '#22d3ee');
    this.drawPaddle(this.p2, this.p2.freezeTimer > 0 ? '#93c5fd' : '#f472b6');
    for (const pd of [this.p1, this.p2]) {
      const activeTimer = pd.shieldTimer > 0 ? pd.shieldTimer / 4 : pd.bigTimer > 0 ? pd.bigTimer / 5 : 0;
      if (activeTimer > 0) {
        c.save();
        c.strokeStyle = pd.shieldTimer > 0 ? '#4ade80' : '#fbbf24';
        c.lineWidth = 3;
        c.beginPath();
        c.arc(pd.x, pd.y, pd.radius + 5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, activeTimer));
        c.stroke();
        c.restore();
      }
    }
    if (this.emoteTimer > 0) {
      this.emoteTimer = Math.max(0, this.emoteTimer - 0.016);
      c.save();
      c.font = 'bold 20px Inter, sans-serif';
      c.textAlign = 'center';
      c.fillText(this.emoteText, this.p1.x, this.p1.y - this.p1.radius - 16);
      c.restore();
    }
    for (const pd of [this.p1, this.p2]) {
      if (pd.freezeTimer > 0) {
        c.save();
        c.strokeStyle = '#38bdf8';
        c.lineWidth = 3;
        c.beginPath();
        c.arc(pd.x, pd.y, pd.radius + 8, 0, Math.PI * 2);
        c.stroke();
        c.fillStyle = '#e0f2fe';
        c.font = 'bold 12px Inter, sans-serif';
        c.textAlign = 'center';
        c.fillText(`❄️ ${pd.freezeTimer.toFixed(1)}s`, pd.x, pd.y - pd.radius - 12);
        c.restore();
      }
    }

    const puckPalettes: Record<string, { fill: string; shadow: string; rgb: string }> = {
      gold: { fill: '#fbbf24', shadow: '#f97316', rgb: '251, 191, 36' },
      ice: { fill: '#38bdf8', shadow: '#0284c7', rgb: '56, 189, 248' },
      fire: { fill: '#ef4444', shadow: '#f97316', rgb: '239, 68, 68' },
      emerald: { fill: '#4ade80', shadow: '#16a34a', rgb: '74, 222, 128' },
      purple: { fill: '#c084fc', shadow: '#9333ea', rgb: '192, 132, 252' },
      classic: { fill: '#ffffff', shadow: '#94a3b8', rgb: '255, 255, 255' },
    };
    const puckPal = puckPalettes[localStorage.getItem('neon_puck') || 'gold'] || puckPalettes.gold;

    // Diskler + Akıcı Gradient Işık Şeridi (Motion Trail)
    for (const puck of this.pucks) {
      if (puck.trail.length > 1) {
        c.save();
        c.lineCap = 'round';
        for (let i = 1; i < puck.trail.length; i++) {
          const prev = puck.trail[i - 1];
          const curr = puck.trail[i];
          const ratio = i / puck.trail.length;
          const trailColor =
            this.trailStyle === 'ice'
              ? `rgba(56, 189, 248, ${ratio * 0.6})`
              : this.trailStyle === 'lightning'
                ? `rgba(168, 85, 247, ${ratio * 0.65})`
                : this.trailStyle === 'rainbow'
                  ? `hsla(${(i * 28 + performance.now() * 0.2) % 360}, 90%, 60%, ${ratio * 0.65})`
                  : `rgba(${puckPal.rgb}, ${ratio * 0.55})`;
          c.strokeStyle = trailColor;
          c.lineWidth = puck.radius * 1.7 * ratio;
          c.beginPath();
          c.moveTo(prev.x, prev.y);
          c.lineTo(curr.x, curr.y);
          c.stroke();
        }
        c.restore();
      }
      c.fillStyle = puckPal.fill;
      c.shadowColor = puckPal.shadow;
      c.shadowBlur = window.innerWidth < 900 ? 0 : 8;
      c.beginPath();
      c.arc(puck.x, puck.y, puck.radius, 0, Math.PI * 2);
      c.fill();
      c.shadowBlur = 0;
    }

    // Genişleyen Neon Halkalar
    for (const rg of this.rings) {
      c.save();
      c.globalAlpha = Math.max(0, rg.life / 0.28);
      c.strokeStyle = rg.color;
      c.shadowColor = rg.color;
      c.shadowBlur = window.innerWidth < 900 ? 0 : 6;
      c.lineWidth = 3;
      c.beginPath();
      c.arc(rg.x, rg.y, rg.r, 0, Math.PI * 2);
      c.stroke();
      c.restore();
    }

    // Kıvılcımlar
    for (const pt of this.particles) {
      c.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      c.fillStyle = pt.color;
      c.beginPath();
      c.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
      c.fill();
    }
    c.globalAlpha = 1;

    c.restore();

    // Maç başlangıcında kendi raketinin üstünde SEN etiketi ve halka nabzı
    if (this.countdownTimer > 0 || (this.config.durationSec - this.timeLeft) < 3.0) {
      const myPaddle = this.p1;
      const pulse = 1 + 0.18 * Math.sin(performance.now() * 0.008);
      c.save();
      c.strokeStyle = '#22d3ee';
      c.lineWidth = 2.5;
      c.globalAlpha = 0.75;
      c.beginPath();
      c.arc(myPaddle.x, myPaddle.y, (myPaddle.radius + 10) * pulse, 0, Math.PI * 2);
      c.stroke();
      c.globalAlpha = 1;
      c.fillStyle = '#22d3ee';
      c.font = '900 13px sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'bottom';
      c.fillText('SEN', myPaddle.x, myPaddle.y - myPaddle.radius - 12);
      c.restore();
    }

    // Gol Kutlama Yazısı veya Geri Sayım (üst üste binmez, koyu arka planla tampondan ayrışır)
    if (this.goalBannerTimer > 0) {
      c.save();
      c.font = '900 42px sans-serif';
      const boxW = Math.max(400, c.measureText(this.goalBannerText).width + 64);
      c.fillStyle = 'rgba(5, 8, 20, 0.82)';
      c.fillRect(ARENA_W / 2 - boxW / 2, ARENA_H / 2 - 44, boxW, 72);
      c.fillStyle = '#fbbf24';
      c.shadowColor = '#f59e0b';
      c.shadowBlur = window.innerWidth < 900 ? 0 : 8;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(this.goalBannerText, ARENA_W / 2, ARENA_H / 2 - 8);
      c.restore();
    } else if (this.countdownTimer > 0) {
      const n = Math.ceil(this.countdownTimer);
      const label = n > 0 ? String(n) : 'BAŞLA!';
      c.save();
      c.fillStyle = 'rgba(5, 8, 20, 0.75)';
      c.beginPath();
      c.arc(ARENA_W / 2, ARENA_H / 2, 54, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#22d3ee';
      c.shadowColor = '#22d3ee';
      c.shadowBlur = window.innerWidth < 900 ? 0 : 8;
      c.font = '900 58px sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(label, ARENA_W / 2, ARENA_H / 2 + 2);
      c.restore();
    }
  }

  private drawPaddle(p: Paddle, color: string): void {
    const c = this.ctx;
    c.save();
    c.strokeStyle = color;
    c.lineWidth = 4;
    c.shadowColor = color;
    c.shadowBlur = window.innerWidth < 900 ? 0 : 6;
    c.fillStyle = '#0f172a';
    c.beginPath();
    c.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.beginPath();
    c.arc(p.x, p.y, p.radius * 0.42, 0, Math.PI * 2);
    c.stroke();
    // Dash enerji halkası
    const dashReady = Math.max(0, 1 - p.dashCooldown / 1.1);
    c.strokeStyle = dashReady >= 1 ? '#fbbf24' : 'rgba(255,255,255,0.28)';
    c.lineWidth = 2.5;
    c.beginPath();
    c.arc(p.x, p.y, p.radius + 6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * dashReady);
    c.stroke();
    c.restore();
  }
}
