import type { Server, Socket } from 'socket.io';
import { GameEngine } from './GameEngine.js';

const ROOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export class RoomManager {
  private rooms = new Map<string, GameEngine>();
  private socketToRoom = new Map<string, { roomCode: string; playerId: string }>();
  private io: Server | null = null;

  public attachIo(io: Server): void {
    this.io = io;
  }

  private generateRoomCode(): string {
    for (let attempt = 0; attempt < 20; attempt += 1) {
      let code = '';
      for (let i = 0; i < 4; i += 1) {
        code += ROOM_CHARS[Math.floor(Math.random() * ROOM_CHARS.length)];
      }
      if (!this.rooms.has(code)) return code;
    }
    return `M${Date.now().toString(36).slice(-4).toUpperCase()}`;
  }

  public createRoom(): GameEngine {
    const code = this.generateRoomCode();
    const engine = new GameEngine(code, () => this.broadcastRoomState(code));
    this.rooms.set(code, engine);
    return engine;
  }

  public getRoom(rawCode: string): GameEngine | undefined {
    return this.rooms.get(rawCode.trim().toUpperCase());
  }

  public getActiveRoomCount(): number {
    return this.rooms.size;
  }

  public registerSocket(
    socket: Socket,
    roomCode: string,
    playerId: string,
  ): void {
    const previous = this.socketToRoom.get(socket.id);
    if (previous && previous.roomCode !== roomCode) {
      socket.leave(previous.roomCode);
    }
    this.socketToRoom.set(socket.id, { roomCode, playerId });
    socket.join(roomCode);
  }

  public getSocketSession(
    socketId: string,
  ): { roomCode: string; playerId: string; engine: GameEngine } | null {
    const info = this.socketToRoom.get(socketId);
    if (!info) return null;
    const engine = this.rooms.get(info.roomCode);
    if (!engine) return null;
    return { ...info, engine };
  }

  public handleDisconnect(socketId: string): void {
    const info = this.socketToRoom.get(socketId);
    if (!info) return;
    this.socketToRoom.delete(socketId);

    const engine = this.rooms.get(info.roomCode);
    if (!engine) return;
    engine.disconnectSocket(socketId);

    // Schedule cleanup if room stays empty in LOBBY
    if (engine.getConnectedCount() === 0 && engine.getPhase() === 'LOBBY') {
      setTimeout(() => {
        const current = this.rooms.get(info.roomCode);
        if (current && current.getConnectedCount() === 0) {
          current.dispose();
          this.rooms.delete(info.roomCode);
        }
      }, 5 * 60 * 1000);
    }
  }

  public broadcastRoomState(roomCode: string): void {
    if (!this.io) return;
    const engine = this.rooms.get(roomCode);
    if (!engine) return;

    const roomSockets = this.io.sockets.adapter.rooms.get(roomCode);
    if (!roomSockets) return;

    for (const socketId of roomSockets) {
      const session = this.socketToRoom.get(socketId);
      const viewerId = session?.playerId ?? null;
      const snapshot = engine.getSnapshotForPlayer(viewerId);
      this.io.to(socketId).emit('game:state', snapshot);
    }
  }
}
