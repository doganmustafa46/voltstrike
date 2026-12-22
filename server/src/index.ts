import express from 'express';
import { sanitizePlayerName, censorProfanity, containsProfanity } from './profanity.js';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import { registerUser, loginUser, getUserByToken } from './authStorage.js';
import { createServer } from 'http';
import { Server } from 'socket.io';

interface PlayerSlot {
  id: string;
  name: string;
  isHost: boolean;
  isAi: boolean;
}

interface Spectator {
  id: string;
  name: string;
}

interface Room {
  code: string;
  name: string;
  mode: '1v1' | '2v2';
  maxPlayers: number;
  status: 'waiting' | 'playing';
  hostId: string;
  players: PlayerSlot[];
  spectators: Spectator[];
}

const app = express();
app.use(cors());
app.use(express.json());

app.post('/api/auth/register', (req, res) => {
  const { username, password } = req.body || {};
  const result = registerUser(String(username || ''), String(password || ''));
  res.status(result.ok ? 200 : 400).json(result);
});

app.post('/api/auth/login', (req, res) => {
  const { username, password } = req.body || {};
  const result = loginUser(String(username || ''), String(password || ''));
  res.status(result.ok ? 200 : 401).json(result);
});

app.get('/api/auth/me', (req, res) => {
  const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const user = getUserByToken(token);
  if (!user) return res.status(401).json({ ok: false });
  res.json({ ok: true, user });
});
app.get('/health', (_req, res) => res.json({ ok: true }));

const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: { origin: '*', methods: ['GET', 'POST'] },
});

interface TournamentPlayer {
  id: string;
  name: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  forfeited: number;
  gf: number;
  ga: number;
  points: number;
}

interface TournamentMatch {
  id: string;
  p1Id: string;
  p1Name: string;
  p2Id: string;
  p2Name: string;
  s1: number;
  s2: number;
  status: 'pending' | 'playing' | 'done';
}

interface Tournament {
  code: string;
  name: string;
  maxPlayers: number;
  hostId: string;
  status: 'waiting' | 'playing' | 'finished';
  players: TournamentPlayer[];
  matches: TournamentMatch[];
}

const rooms = new Map<string, Room>();
const tournaments = new Map<string, Tournament>();
const onlinePlayers = new Map<string, { id: string; name: string; avatar: string; roomCode: string | null }>();

function broadcastTournaments() {
  io.emit(
    'tournaments_update',
    Array.from(tournaments.values()).map((t) => ({
      code: t.code,
      name: t.name,
      players: t.players.length,
      maxPlayers: t.maxPlayers,
      status: t.status,
    }))
  );
}

function broadcastPlayers() {
  for (const id of onlinePlayers.keys()) {
    if (!io.sockets.sockets.has(id)) onlinePlayers.delete(id);
  }
  const list = Array.from(onlinePlayers.values()).map((p) => {
    const rm = p.roomCode ? rooms.get(p.roomCode) : null;
    const status = !rm ? 'Lobide' : rm.status === 'playing' ? 'Maçta' : 'Odada';
    return { ...p, status };
  });
  io.emit('players_update', list);
}

function genCode(): string {
  return Math.random().toString(36).substring(2, 8).toUpperCase();
}

function publicRooms() {
  return Array.from(rooms.values())
    .filter((r) => !(r as any).isPrivate)
    .map((r) => ({
    code: r.code,
    name: r.name,
    mode: r.mode,
    players: r.players.length,
    maxPlayers: r.maxPlayers,
    spectators: r.spectators.length,
    status: r.status,
  }));
}

function broadcastRooms() {
  io.emit('rooms_update', publicRooms());
}

io.on('connection', (socket) => {
  onlinePlayers.set(socket.id, { id: socket.id, name: `Oyuncu-${socket.id.slice(0, 4)}`, avatar: '⚡', roomCode: null });
  socket.emit('rooms_update', publicRooms());
  broadcastTournaments();
  broadcastPlayers();

  socket.on('set_avatar', (avatar: string) => {
    const op = onlinePlayers.get(socket.id);
    if (op && typeof avatar === 'string' && avatar.trim()) {
      op.avatar = avatar.trim().slice(0, 4);
      broadcastPlayers();
    }
  });

  socket.on('set_cosmetics', (data: { color?: string; style?: string }) => {
    const op = onlinePlayers.get(socket.id) as any;
    if (op && data) {
      op.cosmetics = { color: data.color || '#22d3ee', style: data.style || 'classic' };
    }
  });

  socket.on('ping_check', (ts: number, cb?: (t: number) => void) => {
    cb?.(ts);
  });

  socket.on('create_room', (payload: { name: string; mode: '1v1' | '2v2'; pilotName: string }, cb) => {
    const code = genCode();
    const maxPlayers = payload.mode === '2v2' ? 4 : 2;
    const safePilot = sanitizePlayerName(payload.pilotName);
    const safeRoomName = payload.name ? censorProfanity(payload.name) : `${safePilot} Odası`;
    const room: Room = {
      code,
      name: safeRoomName,
      mode: payload.mode || '1v1',
      maxPlayers,
      status: 'waiting',
      hostId: socket.id,
      players: [{ id: socket.id, name: safePilot, isHost: true, isAi: false }],
      spectators: [],
    };
    rooms.set(code, room);
    socket.join(code);
    broadcastRooms();
    cb?.({ ok: true, room });
  });

  socket.on('join_room', (payload: { code: string; pilotName: string }, cb) => {
    const room = rooms.get(payload.code?.toUpperCase());
    if (!room) return cb?.({ ok: false, error: 'Oda bulunamadı' });
    if (room.players.some((p) => p.id === socket.id)) {
      return cb?.({ ok: true, room });
    }
    if (room.players.length >= room.maxPlayers || room.status === 'playing') {
      return cb?.({ ok: false, error: 'Oda dolu veya maç başladı' });
    }
    const safePilot = sanitizePlayerName(payload.pilotName);
    room.players.push({ id: socket.id, name: safePilot, isHost: false, isAi: false });
    socket.join(room.code);
    io.to(room.code).emit('room_state', room);
    io.to(room.code).emit('chat_message', { sender: 'Sistem', text: `${safePilot} odaya katıldı.` });
    broadcastRooms();
    cb?.({ ok: true, room });
  });

  socket.on('spectate_room', (payload: { code: string; pilotName: string }, cb) => {
    const room = rooms.get(payload.code?.toUpperCase());
    if (!room) return cb?.({ ok: false, error: 'Oda bulunamadı' });
    room.spectators.push({ id: socket.id, name: sanitizePlayerName(payload.pilotName) });
    socket.join(room.code);
    io.to(room.code).emit('room_state', room);
    broadcastRooms();
    cb?.({ ok: true, room, spectator: true });
  });

  socket.on('chat_message', (payload: { code: string; sender: string; text: string }) => {
    io.to(payload.code).emit('chat_message', {
      sender: sanitizePlayerName(payload.sender),
      text: censorProfanity(payload.text),
    });
  });

  socket.on('start_match', (payload: { code: string; fillAi?: boolean }) => {
    const room = rooms.get(payload.code);
    if (!room || room.hostId !== socket.id) return;
    if (payload.fillAi) {
      while (room.players.length < room.maxPlayers) {
        room.players.push({
          id: `ai-${room.players.length}`,
          name: `AI Bot ${room.players.length}`,
          isHost: false,
          isAi: true,
        });
      }
    }
    room.status = 'playing';
    io.to(room.code).emit('match_started', room);
    broadcastRooms();
  });

  socket.on('state_sync', (payload: { code: string; state: unknown }) => {
    socket.to(payload.code).emit('state_sync', payload.state);
  });

  socket.on('paddle_sync', (payload: { code: string; x: number; y: number }) => {
    socket.to(payload.code).emit('paddle_sync', payload);
  });

  socket.on('player:setName', (name: string) => {
    const clean = (name || 'Pilot').trim().slice(0, 16) || 'Pilot';
    socket.data.pilotName = clean;
    const op = onlinePlayers.get(socket.id);
    if (op) {
      op.name = clean;
      broadcastPlayers();
    }
    for (const room of rooms.values()) {
      const p = room.players.find((pl) => pl.id === socket.id);
      if (p) {
        p.name = clean;
        io.to(room.code).emit('room_state', room);
      }
    }
  });

  const removeSocketFromRooms = () => {
    for (const [code, room] of rooms.entries()) {
      const pIdx = room.players.findIndex((p) => p.id === socket.id);
      const sIdx = room.spectators.findIndex((s) => s.id === socket.id);
      if (pIdx !== -1) room.players.splice(pIdx, 1);
      if (sIdx !== -1) room.spectators.splice(sIdx, 1);
      if (pIdx !== -1 || sIdx !== -1) {
        const wasPlaying = pIdx !== -1 && room.status !== 'waiting';
        socket.leave(code);
        if (wasPlaying) {
          io.to(code).emit('opponent_left', { code });
          rooms.delete(code);
        } else if (room.players.filter((p) => !p.isAi).length === 0) {
          rooms.delete(code);
        } else {
          room.status = 'waiting';
          if (room.hostId === socket.id && room.players[0]) {
            room.hostId = room.players[0].id;
            room.players[0].isHost = true;
          }
          io.to(code).emit('room_state', room);
        }
      }
    }
    broadcastRooms();
  };

  socket.on('send_invite', (payload: { targetId: string; roomCode: string }) => {
    const sender = onlinePlayers.get(socket.id);
    io.to(payload.targetId).emit('invite_received', {
      fromName: sender?.name || 'Bir oyuncu',
      roomCode: payload.roomCode,
    });
  });

  socket.on('quick_match', (payload: { pilotName: string }, cb) => {
    const open = Array.from(rooms.values()).find(
      (r) => r.status === 'waiting' && r.players.length < r.maxPlayers && !r.players.some((p) => p.id === socket.id)
    );
    if (open) {
      open.players.push({ id: socket.id, name: payload.pilotName || 'Pilot', isHost: false, isAi: false });
      socket.join(open.code);
      const op = onlinePlayers.get(socket.id);
      if (op) op.roomCode = open.code;
      io.to(open.code).emit('room_state', open);
      broadcastRooms();
      broadcastPlayers();
      return cb?.({ ok: true, room: open });
    }
    const code = genCode();
    const room: Room = {
      code,
      name: `${payload.pilotName || 'Pilot'} Hızlı Maç`,
      mode: '1v1',
      maxPlayers: 2,
      status: 'waiting',
      hostId: socket.id,
      players: [{ id: socket.id, name: payload.pilotName || 'Pilot', isHost: true, isAi: false }],
      spectators: [],
    };
    rooms.set(code, room);
    socket.join(code);
    const op = onlinePlayers.get(socket.id);
    if (op) op.roomCode = code;
    broadcastRooms();
    broadcastPlayers();
    cb?.({ ok: true, room });
  });

  socket.on('create_tournament', (payload: { name: string; maxPlayers: number; pilotName: string }, cb) => {
    const code = genCode();
    const t: Tournament = {
      code,
      name: payload.name || `${payload.pilotName} Ligi`,
      maxPlayers: Math.min(8, Math.max(3, Number(payload.maxPlayers) || 4)),
      hostId: socket.id,
      status: 'waiting',
      players: [
        { id: socket.id, name: payload.pilotName || 'Pilot', played: 0, won: 0, drawn: 0, lost: 0, forfeited: 0, gf: 0, ga: 0, points: 0 },
      ],
      matches: [],
    };
    tournaments.set(code, t);
    socket.join(`T_${code}`);
    broadcastTournaments();
    cb?.({ ok: true, tournament: t });
  });

  socket.on('join_tournament', (payload: { code: string; pilotName: string }, cb) => {
    const t = tournaments.get(payload.code?.toUpperCase());
    if (!t) return cb?.({ ok: false });
    if (t.players.some((p) => p.id === socket.id)) return cb?.({ ok: true, tournament: t });
    if (t.players.length >= t.maxPlayers || t.status !== 'waiting') return cb?.({ ok: false });
    t.players.push({
      id: socket.id,
      name: payload.pilotName || 'Pilot',
      played: 0,
      won: 0,
      drawn: 0,
      lost: 0,
      forfeited: 0,
      gf: 0,
      ga: 0,
      points: 0,
    });
    socket.join(`T_${t.code}`);
    io.to(`T_${t.code}`).emit('tournament_state', t);
    broadcastTournaments();
    cb?.({ ok: true, tournament: t });
  });

  socket.on('start_tournament', (code: string) => {
    const t = tournaments.get(code);
    if (!t || t.hostId !== socket.id || t.players.length < 2) return;
    t.status = 'playing';
    t.matches = [];
    for (let i = 0; i < t.players.length; i++) {
      for (let j = i + 1; j < t.players.length; j++) {
        t.matches.push({
          id: `${i}-${j}`,
          p1Id: t.players[i].id,
          p1Name: t.players[i].name,
          p2Id: t.players[j].id,
          p2Name: t.players[j].name,
          s1: 0,
          s2: 0,
          status: 'pending',
        });
      }
    }
    io.to(`T_${t.code}`).emit('tournament_state', t);
    broadcastTournaments();
  });

  socket.on('report_tournament_match', (payload: { code: string; matchId: string; s1: number; s2: number; forfeitId?: string }) => {
    const t = tournaments.get(payload.code);
    if (!t) return;
    const m = t.matches.find((x) => x.id === payload.matchId);
    if (!m || m.status === 'done') return;
    m.s1 = payload.s1;
    m.s2 = payload.s2;
    m.status = 'done';
    const p1 = t.players.find((p) => p.id === m.p1Id);
    const p2 = t.players.find((p) => p.id === m.p2Id);
    if (p1 && p2) {
      p1.played++;
      p2.played++;
      p1.gf += m.s1;
      p1.ga += m.s2;
      p2.gf += m.s2;
      p2.ga += m.s1;
      if (payload.forfeitId === p1.id) {
        p1.forfeited++;
        p1.points -= 3;
        p2.won++;
        p2.points += 3;
      } else if (payload.forfeitId === p2.id) {
        p2.forfeited++;
        p2.points -= 3;
        p1.won++;
        p1.points += 3;
      } else if (m.s1 > m.s2) {
        p1.won++;
        p1.points += 3;
        p2.lost++;
      } else if (m.s2 > m.s1) {
        p2.won++;
        p2.points += 3;
        p1.lost++;
      } else {
        p1.drawn++;
        p2.drawn++;
        p1.points += 1;
        p2.points += 1;
      }
    }
    if (t.matches.every((x) => x.status === 'done')) {
      t.status = 'finished';
    }
    io.to(`T_${t.code}`).emit('tournament_state', t);
    broadcastTournaments();
  });

  socket.on('match_pause', (code: string) => {
    if (code) io.to(code).emit('match_paused', { by: socket.id });
  });
  socket.on('match_resume', (code: string) => {
    if (code) io.to(code).emit('match_resumed');
  });
  socket.on('leave_room', removeSocketFromRooms);
  socket.on('disconnect', () => {
    onlinePlayers.delete(socket.id);
    removeSocketFromRooms();
    broadcastPlayers();
  });
});

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const clientDistPath = path.join(__dirname, '../../client/dist');
app.use(
  express.static(clientDistPath, {
    setHeaders: (res, filePath) => {
      if (filePath.endsWith('index.html')) {
        res.setHeader('Cache-Control', 'no-store');
      }
    },
  })
);
app.get('*', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.sendFile(path.join(clientDistPath, 'index.html'));
});

const PORT = Number(process.env.PORT) || 3001;
httpServer.listen(PORT, () => {
  console.log(`[NeonAirHockey Server] http://localhost:${PORT} üzerinde çalışıyor`);
});

// İzleyici taraf tutma ve tepki yayınları
const roomCheers = new Map<string, { p1: Set<string>; p2: Set<string> }>();
io.on('connection', (sock) => {
  sock.on('spectator_cheer', (payload: { code: string; side: 'p1' | 'p2' }) => {
    const code = String(payload?.code || '').toUpperCase();
    if (!code || (payload?.side !== 'p1' && payload?.side !== 'p2')) return;
    let entry = roomCheers.get(code);
    if (!entry) {
      entry = { p1: new Set(), p2: new Set() };
      roomCheers.set(code, entry);
    }
    entry.p1.delete(sock.id);
    entry.p2.delete(sock.id);
    entry[payload.side].add(sock.id);
    io.to(code).emit('spectator_cheers_update', { p1: entry.p1.size, p2: entry.p2.size });
  });

  sock.on('spectator_react', (payload: { code: string; side: 'p1' | 'p2'; emoji: string }) => {
    const code = String(payload?.code || '').toUpperCase();
    if (!code || (payload?.side !== 'p1' && payload?.side !== 'p2')) return;
    const emoji = ['🔥', '👏', '⚡'].includes(payload?.emoji) ? payload.emoji : '🔥';
    io.to(code).emit('spectator_react_fx', { side: payload.side, emoji });
  });

  sock.on('disconnect', () => {
    roomCheers.forEach((entry, code) => {
      if (entry.p1.delete(sock.id) || entry.p2.delete(sock.id)) {
        io.to(code).emit('spectator_cheers_update', { p1: entry.p1.size, p2: entry.p2.size });
      }
    });
  });
});

// Kapalı Beta Hata/Öneri Bildirim Endpoint'i
const feedbackLogs: any[] = [];
app.post('/api/feedback', async (req, res) => {
  try {
    const { type, username, playerId, rankInfo, tab, device, ping, message, screenshot, meta } = req.body || {};
    if (containsProfanity(String(message || ''))) {
      res.status(400).json({ ok: false, error: 'yavsak düzgün yaz yazacaksan' });
      return;
    }
    const entry = {
      id: `fb-${Date.now()}`,
      type: type === 'Öneri' ? 'Öneri' : 'Hata',
      username: String(username || meta?.pilot || 'Misafir'),
      playerId: String(playerId || ''),
      rankInfo: String(rankInfo || ''),
      tab: String(tab || ''),
      device: String(device || ''),
      ping: String(ping || ''),
      message: String(message || '').slice(0, 2000),
      screenshot: typeof screenshot === 'string' ? screenshot.slice(0, 500000) : '',
      createdAt: new Date().toISOString(),
    };
    feedbackLogs.push(entry);
    if (feedbackLogs.length > 200) feedbackLogs.shift();
    const sheetUrl = process.env.FEEDBACK_SHEET_WEBHOOK_URL || 'https://script.google.com/macros/s/AKfycby8A0jGi2--_EAD0naZngIW5sfdUgdT3THBd-GwyGriVUepXFDbudwzufK0K1QMG1m-EQ/exec';
    fetch(sheetUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: entry.type,
        username: entry.username,
        playerId: entry.playerId,
        rankInfo: entry.rankInfo,
        tab: entry.tab,
        device: entry.device,
        ping: entry.ping,
        message: entry.message,
        screenshot: entry.screenshot,
      }),
    }).catch(() => {});
    const webhookUrl = process.env.FEEDBACK_WEBHOOK_URL;
    if (webhookUrl) {
      fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: `[VOLTSTRIKE ${entry.type}] ${entry.username}: ${entry.message}`,
        }),
      }).catch(() => {});
    }
    res.json({ ok: true, id: entry.id });
  } catch {
    res.status(500).json({ ok: false });
  }
});

// 101 Okey Tarzı Canlı Maç İzleyici Tepki ve Hızlı Mesaj Yayını (2s cooldown + küfür filtresi)
const reactionCooldown = new Map<string, number>();
io.on('connection', (sock) => {
  sock.on('sendReaction', (payload: { roomId: string; username: string; type: 'reaction' | 'text'; text: string }) => {
    const roomId = String(payload?.roomId || '').toUpperCase();
    const rawText = String(payload?.text || '').trim().slice(0, 60);
    if (!roomId || !rawText) return;
    const now = Date.now();
    if (now - (reactionCooldown.get(sock.id) || 0) < 2000) return;
    if (containsProfanity(rawText)) {
      sock.emit('reaction_error', 'yavsak düzgün yaz yazacaksan');
      return;
    }
    reactionCooldown.set(sock.id, now);
    const username = String(payload?.username || 'İzleyici').slice(0, 16);
    io.to(roomId).emit('match_reaction', {
      username,
      type: payload?.type === 'text' ? 'text' : 'reaction',
      text: rawText,
    });
  });
});
