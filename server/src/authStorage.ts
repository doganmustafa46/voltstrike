import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_FILE = path.join(__dirname, '../data/users.json');

export interface UserRecord {
  username: string;
  passwordHash: string;
  elo: number;
  wins: number;
  losses: number;
  maxKmh: number;
  avatar: string;
  token: string;
}

const ensureDataDir = () => {
  const dir = path.dirname(DATA_FILE);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(DATA_FILE)) fs.writeFileSync(DATA_FILE, '{}', 'utf8');
};

const readUsers = (): Record<string, UserRecord> => {
  ensureDataDir();
  try {
    return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8') || '{}');
  } catch {
    return {};
  }
};

const writeUsers = (users: Record<string, UserRecord>) => {
  ensureDataDir();
  fs.writeFileSync(DATA_FILE, JSON.stringify(users, null, 2), 'utf8');
};

const hashPassword = (pw: string): string =>
  crypto.createHash('sha256').update(`voltstrike:${pw}`).digest('hex');

export const registerUser = (username: string, password: string) => {
  const clean = username.trim();
  if (!clean || clean.length < 2 || !password || password.length < 3) {
    return { ok: false, error: 'Kullanıcı adı en az 2, şifre en az 3 karakter olmalı.' };
  }
  const users = readUsers();
  const key = clean.toLowerCase();
  if (users[key]) {
    return { ok: false, error: 'Bu kullanıcı adı zaten kayıtlı, giriş yapın.' };
  }
  const token = crypto.randomBytes(24).toString('hex');
  const user: UserRecord = {
    username: clean,
    passwordHash: hashPassword(password),
    elo: 1000,
    wins: 0,
    losses: 0,
    maxKmh: 0,
    avatar: '⚡',
    token,
  };
  users[key] = user;
  writeUsers(users);
  return { ok: true, user: { username: user.username, elo: user.elo, wins: user.wins, losses: user.losses, maxKmh: user.maxKmh, avatar: user.avatar, token } };
};

export const loginUser = (username: string, password: string) => {
  const clean = username.trim();
  const users = readUsers();
  const user = users[clean.toLowerCase()];
  if (!user || user.passwordHash !== hashPassword(password)) {
    return { ok: false, error: 'Kullanıcı adı veya şifre hatalı.' };
  }
  user.token = crypto.randomBytes(24).toString('hex');
  users[clean.toLowerCase()] = user;
  writeUsers(users);
  return { ok: true, user: { username: user.username, elo: user.elo, wins: user.wins, losses: user.losses, maxKmh: user.maxKmh, avatar: user.avatar, token: user.token } };
};

export const getUserByToken = (token: string) => {
  if (!token) return null;
  const users = readUsers();
  const found = Object.values(users).find((u) => u.token === token);
  if (!found) return null;
  return { username: found.username, elo: found.elo, wins: found.wins, losses: found.losses, maxKmh: found.maxKmh, avatar: found.avatar, token: found.token };
};
