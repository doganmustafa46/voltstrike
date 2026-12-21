import { io, type Socket } from 'socket.io-client';

export interface PublicRoom {
  code: string;
  name: string;
  mode: '1v1' | '2v2';
  players: number;
  maxPlayers: number;
  spectators: number;
  status: 'waiting' | 'playing';
}

export interface RoomState {
  code: string;
  name: string;
  mode: '1v1' | '2v2';
  maxPlayers: number;
  status: 'waiting' | 'playing';
  hostId: string;
  players: { id: string; name: string; isHost: boolean; isAi: boolean }[];
  spectators: { id: string; name: string }[];
}

export interface OnlinePlayer {
  id: string;
  name: string;
  roomCode: string | null;
}

export interface PublicTournament {
  code: string;
  name: string;
  players: number;
  maxPlayers: number;
  status: 'waiting' | 'playing' | 'finished';
}

export interface TournamentState {
  code: string;
  name: string;
  maxPlayers: number;
  hostId: string;
  status: 'waiting' | 'playing' | 'finished';
  players: {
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
  }[];
  matches: {
    id: string;
    p1Id: string;
    p1Name: string;
    p2Id: string;
    p2Name: string;
    s1: number;
    s2: number;
    status: 'pending' | 'playing' | 'done';
  }[];
}

const SERVER_URL = import.meta.env.VITE_SERVER_URL || (import.meta.env.DEV ? 'http://localhost:3001' : window.location.origin);

export class NetClient {
  public socket: Socket;
  public pingMs = 0;
  public connected = false;
  public currentRoom: RoomState | null = null;
  public isSpectator = false;

  public onStatus?: (connected: boolean, pingMs: number) => void;
  public onRoomsUpdate?: (rooms: PublicRoom[]) => void;
  public onTournamentsUpdate?: (list: PublicTournament[]) => void;
  public onTournamentState?: (t: TournamentState) => void;
  public onPlayersUpdate?: (players: OnlinePlayer[]) => void;
  public onInviteReceived?: (inv: { fromName: string; roomCode: string }) => void;
  public onRoomState?: (room: RoomState) => void;
  public onChat?: (msg: { sender: string; text: string }) => void;
  public onMatchStart?: (room: RoomState) => void;
  public onStateSync?: (state: { p1x: number; p1y: number; px: number; py: number; vx: number; vy: number; s1: number; s2: number; t: number }) => void;
  public onPaddleSync?: (pos: { x: number; y: number }) => void;

  constructor() {
    this.socket = io(SERVER_URL, { transports: ['websocket', 'polling'] });

    this.socket.on('opponent_left', () => {
      this.onOpponentLeft?.();
    });
    this.socket.on('match_paused', (data: { by: string }) => {
      this.onMatchPaused?.(data?.by || '');
    });
    this.socket.on('match_resumed', () => {
      this.onMatchResumed?.();
    });
    this.socket.on('connect', () => {
      this.connected = true;
      this.onStatus?.(true, this.pingMs);
    });

    this.socket.on('disconnect', () => {
      this.connected = false;
      this.onStatus?.(false, 0);
    });

    this.socket.on('rooms_update', (list: PublicRoom[]) => {
      this.onRoomsUpdate?.(list);
    });

    this.socket.on('tournaments_update', (list: PublicTournament[]) => {
      this.onTournamentsUpdate?.(list);
    });

    this.socket.on('tournament_state', (t: TournamentState) => {
      this.onTournamentState?.(t);
    });

    this.socket.on('players_update', (list: OnlinePlayer[]) => {
      this.onPlayersUpdate?.(list);
    });

    this.socket.on('invite_received', (inv: { fromName: string; roomCode: string }) => {
      this.onInviteReceived?.(inv);
    });

    this.socket.on('room_state', (room: RoomState) => {
      this.currentRoom = room;
      this.onRoomState?.(room);
    });

    this.socket.on('chat_message', (msg: { sender: string; text: string }) => {
      this.onChat?.(msg);
    });

    this.socket.on('match_started', (room: RoomState) => {
      this.currentRoom = room;
      this.onMatchStart?.(room);
    });

    this.socket.on('state_sync', (state) => {
      this.onStateSync?.(state);
    });

    this.socket.on('paddle_sync', (pos) => {
      this.onPaddleSync?.(pos);
    });

    window.setInterval(() => {
      if (!this.connected) return;
      const t0 = performance.now();
      this.socket.emit('ping_check', t0, () => {
        this.pingMs = Math.round(performance.now() - t0);
        this.onStatus?.(true, this.pingMs);
      });
    }, 3000);
  }

  public createRoom(name: string, mode: '1v1' | '2v2', pilotName: string): Promise<RoomState | null> {
    return new Promise((resolve) => {
      this.socket.emit('create_room', { name, mode, pilotName }, (res: { ok: boolean; room?: RoomState }) => {
        if (res?.ok && res.room) {
          this.isSpectator = false;
          this.currentRoom = res.room;
          resolve(res.room);
        } else {
          resolve(null);
        }
      });
    });
  }

  public joinRoom(code: string, pilotName: string): Promise<RoomState | null> {
    return new Promise((resolve) => {
      this.socket.emit('join_room', { code, pilotName }, (res: { ok: boolean; room?: RoomState }) => {
        if (res?.ok && res.room) {
          this.isSpectator = false;
          this.currentRoom = res.room;
          resolve(res.room);
        } else {
          resolve(null);
        }
      });
    });
  }

  public spectateRoom(code: string, pilotName: string): Promise<RoomState | null> {
    return new Promise((resolve) => {
      this.socket.emit('spectate_room', { code, pilotName }, (res: { ok: boolean; room?: RoomState }) => {
        if (res?.ok && res.room) {
          this.isSpectator = true;
          this.currentRoom = res.room;
          resolve(res.room);
        } else {
          resolve(null);
        }
      });
    });
  }

  public setName(name: string): void {
    this.socket.emit('player:setName', name);
  }

  public onOpponentLeft: (() => void) | null = null;
  public onMatchPaused: ((byId: string) => void) | null = null;
  public onMatchResumed: (() => void) | null = null;
  public pauseMatch(): void {
    if (this.currentRoom) this.socket.emit('match_pause', this.currentRoom.code);
  }
  public resumeMatch(): void {
    if (this.currentRoom) this.socket.emit('match_resume', this.currentRoom.code);
  }
  public leaveRoom(): void {
    if (!this.currentRoom) return;
    this.socket.emit('leave_room');
    this.currentRoom = null;
    this.isSpectator = false;
  }

  public sendChat(text: string, sender: string): void {
    if (!this.currentRoom) return;
    this.socket.emit('chat_message', { code: this.currentRoom.code, sender, text });
  }

  public startMatch(fillAi: boolean): void {
    if (!this.currentRoom) return;
    this.socket.emit('start_match', { code: this.currentRoom.code, fillAi });
  }

  public sendInvite(targetId: string, roomCode: string): void {
    this.socket.emit('send_invite', { targetId, roomCode });
  }

  public quickMatch(pilotName: string): Promise<RoomState | null> {
    return new Promise((resolve) => {
      this.socket.emit('quick_match', { pilotName }, (res: { ok: boolean; room?: RoomState }) => {
        if (res?.ok && res.room) {
          this.isSpectator = false;
          this.currentRoom = res.room;
          resolve(res.room);
        } else {
          resolve(null);
        }
      });
    });
  }

  public createTournament(name: string, maxPlayers: number, pilotName: string): Promise<TournamentState | null> {
    return new Promise((resolve) => {
      this.socket.emit('create_tournament', { name, maxPlayers, pilotName }, (res: { ok: boolean; tournament?: TournamentState }) => {
        resolve(res?.ok && res.tournament ? res.tournament : null);
      });
    });
  }

  public joinTournament(code: string, pilotName: string): Promise<TournamentState | null> {
    return new Promise((resolve) => {
      this.socket.emit('join_tournament', { code, pilotName }, (res: { ok: boolean; tournament?: TournamentState }) => {
        resolve(res?.ok && res.tournament ? res.tournament : null);
      });
    });
  }

  public startTournament(code: string): void {
    this.socket.emit('start_tournament', code);
  }

  public sendStateSync(state: { p1x: number; p1y: number; px: number; py: number; vx: number; vy: number; s1: number; s2: number; t: number }): void {
    if (!this.currentRoom) return;
    this.socket.emit('state_sync', { code: this.currentRoom.code, state });
  }

  public sendPaddleSync(x: number, y: number): void {
    if (!this.currentRoom) return;
    this.socket.emit('paddle_sync', { code: this.currentRoom.code, x, y });
  }
}
