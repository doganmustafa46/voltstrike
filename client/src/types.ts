export type GameMode = 'ai' | 'local2p' | 'onlineHost' | 'onlineGuest' | 'spectator';
export type AiDifficulty = 'easy' | 'medium' | 'hard';
export type AiPersona = 'wall' | 'bolt' | 'tactician';
export type PowerUpType = 'boost' | 'bigPaddle' | 'shield' | 'multiPuck' | 'freeze';
export type ArenaTheme = 'classic' | 'cyber' | 'ice';
export type ArenaLayout = 'classic' | 'portal' | 'barrier';
export type SuperPowerId = 'freeze' | 'aegis' | 'expand' | 'ghost' | 'emp' | 'clone';

export interface PlayerUpgrades {
  speed: number;    // 0-5
  power: number;    // 0-5
  spin: number;     // 0-5
  recharge: number; // 0-5
}

export interface MatchAnalysis {
  maxKmh: number;
  shots: number;
  shotsOnTarget: number;
  saves: number;
  defenseSec: number;
  overdriveGoals: number;
}

export interface GameConfig {
  mode: GameMode;
  difficulty: AiDifficulty;
  aiPersona?: AiPersona;
  targetScore: number;
  durationSec: number;
  p1Color: string;
  theme: ArenaTheme;
  arenaLayout?: ArenaLayout;
  loadout?: [SuperPowerId, SuperPowerId];
  upgrades?: PlayerUpgrades;
}

export interface Puck {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  trail: { x: number; y: number }[];
  boostTimer: number;
  spin: number;
}

export interface Paddle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  baseRadius: number;
  bigTimer: number;
  shieldTimer: number;
  dashTimer: number;
  dashCooldown: number;
  freezeTimer: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

export interface PowerUp {
  x: number;
  y: number;
  radius: number;
  type: PowerUpType;
  pulse: number;
}
