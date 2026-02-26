
import { WebSocketServer, WebSocket } from 'ws';
import { createServer } from 'http';
import express from 'express';
import cors from 'cors';
import { v4 as uuidv4 } from 'uuid';
import type {
  ClientMessage,
  ServerMessage,
  User,
  Stroke,
  Point,
  ToolType,
} from '../../shared/types';


interface RoomState {
  code: string;
  hostId: string;
  clients: Map<string, { ws: WebSocket; user: User }>;
  strokes: Stroke[];
  activeStrokes: Map<string, { userId: string; color: string; brushSize: number; tool: ToolType; points: Point[] }>;
  clearVotes: Set<string>;
  createdAt: number;
}


const rooms = new Map<string, RoomState>();
const clientRoomMap = new Map<WebSocket, string>();
const clientUserMap = new Map<WebSocket, string>();


function generateRoomCode(): string {
  let code: string;
  do {
    code = Math.floor(100000 + Math.random() * 900000).toString();
  } while (rooms.has(code));
  return code;
}

function broadcastToRoom(roomCode: string, message: ServerMessage, excludeUserId?: string): void {
  const room = rooms.get(roomCode);
  if (!room) return;

  const raw = JSON.stringify(message);
  for (const [, client] of room.clients) {
    if (client.user.id === excludeUserId) continue;
    if (client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(raw);
    }
  }
}

function sendTo(ws: WebSocket, message: ServerMessage): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(message));
  }
}

function cleanupRoom(code: string): void {
  const room = rooms.get(code);
  if (!room) return;
  if (room.clients.size === 0) {
    rooms.delete(code);
    console.log(`[Room ${code}] Deleted (empty)`);
  }
}

const ROOM_TTL_MS = 5 * 60 * 1000;
setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms) {
    if (room.clients.size === 0 && now - room.createdAt > ROOM_TTL_MS) {
      rooms.delete(code);
      console.log(`[Room ${code}] TTL expired, deleted`);
    }
  }
}, 60_000);


function handleCreateRoom(ws: WebSocket, user: User): void {
  const code = generateRoomCode();
  const room: RoomState = {
    code,
    hostId: user.id,
    clients: new Map([[user.id, { ws, user }]]),
    strokes: [],
    activeStrokes: new Map(),
    clearVotes: new Set(),
    createdAt: Date.now(),
  };
  rooms.set(code, room);
  clientRoomMap.set(ws, code);
  clientUserMap.set(ws, user.id);

  sendTo(ws, { type: 'room-created', roomCode: code, users: [user] });
  console.log(`[Room ${code}] Created by ${user.displayName}`);
}

function handleJoinRoom(ws: WebSocket, roomCode: string, user: User): void {
  const room = rooms.get(roomCode);
  if (!room) {
    sendTo(ws, { type: 'error', message: `Room ${roomCode} not found` });
    return;
  }

  const existing = room.clients.get(user.id);
  if (existing) {
    clientRoomMap.delete(existing.ws);
    clientUserMap.delete(existing.ws);
  }

  room.clients.set(user.id, { ws, user });
  clientRoomMap.set(ws, roomCode);
  clientUserMap.set(ws, user.id);

  const users = Array.from(room.clients.values()).map((c) => c.user);
  sendTo(ws, {
    type: 'room-joined',
    roomCode,
    users,
    strokes: room.strokes,
  });

  broadcastToRoom(roomCode, { type: 'user-joined', user }, user.id);
  console.log(`[Room ${roomCode}] ${user.displayName} joined (${room.clients.size} users)`);
}

function handleStrokeBatch(
  ws: WebSocket,
  strokeId: string,
  userId: string,
  color: string,
  brushSize: number,
  tool: ToolType,
  points: Point[],
): void {
  const roomCode = clientRoomMap.get(ws);
  if (!roomCode) return;
  const room = rooms.get(roomCode);
  if (!room) return;

  let active = room.activeStrokes.get(strokeId);
  if (!active) {
    active = { userId, color, brushSize, tool, points: [] };
    room.activeStrokes.set(strokeId, active);
  }
  active.points.push(...points);

  broadcastToRoom(
    roomCode,
    {
      type: 'stroke-batch-broadcast',
      strokeId,
      userId,
      color,
      brushSize,
      tool,
      points,
    },
    userId,
  );
}

function handleStrokeEnd(ws: WebSocket, strokeId: string, userId: string): void {
  const roomCode = clientRoomMap.get(ws);
  if (!roomCode) return;
  const room = rooms.get(roomCode);
  if (!room) return;

  const active = room.activeStrokes.get(strokeId);
  if (active) {
    room.strokes.push({
      id: strokeId,
      userId: active.userId,
      color: active.color,
      brushSize: active.brushSize,
      tool: active.tool,
      points: active.points,
      timestamp: Date.now(),
    });
    room.activeStrokes.delete(strokeId);
  }

  broadcastToRoom(roomCode, { type: 'stroke-end-broadcast', strokeId, userId }, userId);
}

function handleClearVote(ws: WebSocket, userId: string): void {
  const roomCode = clientRoomMap.get(ws);
  if (!roomCode) return;
  const room = rooms.get(roomCode);
  if (!room) return;

  room.clearVotes.add(userId);
  const needed = Math.ceil(room.clients.size / 2);

  if (room.clearVotes.size >= needed) {
    room.strokes = [];
    room.activeStrokes.clear();
    room.clearVotes.clear();
    broadcastToRoom(roomCode, { type: 'canvas-cleared' });
    console.log(`[Room ${roomCode}] Canvas cleared by vote`);
  } else {
    broadcastToRoom(roomCode, {
      type: 'clear-vote-update',
      votes: room.clearVotes.size,
      needed,
    });
  }
}

function handleUndo(ws: WebSocket, userId: string): void {
  const roomCode = clientRoomMap.get(ws);
  if (!roomCode) return;
  const room = rooms.get(roomCode);
  if (!room) return;

  for (let i = room.strokes.length - 1; i >= 0; i--) {
    if (room.strokes[i].userId === userId) {
      const removed = room.strokes.splice(i, 1)[0];
      broadcastToRoom(roomCode, {
        type: 'undo-broadcast',
        userId,
        strokeId: removed.id,
      });
      break;
    }
  }
}

function handleDisconnect(ws: WebSocket): void {
  const roomCode = clientRoomMap.get(ws);
  const userId = clientUserMap.get(ws);
  if (!roomCode || !userId) return;

  const room = rooms.get(roomCode);
  if (room) {
    room.clients.delete(userId);
    room.clearVotes.delete(userId);
    broadcastToRoom(roomCode, { type: 'user-left', userId });
    console.log(`[Room ${roomCode}] User ${userId} disconnected (${room.clients.size} remaining)`);
    cleanupRoom(roomCode);
  }

  clientRoomMap.delete(ws);
  clientUserMap.delete(ws);
}


const app = express();
app.use(cors());
app.get('/health', (_req, res) => res.json({ status: 'ok', rooms: rooms.size }));

const server = createServer(app);
const wss = new WebSocketServer({ server });

wss.on('connection', (ws) => {
  let alive = true;
  ws.on('pong', () => { alive = true; });
  const heartbeat = setInterval(() => {
    if (!alive) {
      ws.terminate();
      return;
    }
    alive = false;
    ws.ping();
  }, 30_000);

  ws.on('message', (data) => {
    let msg: ClientMessage;
    try {
      msg = JSON.parse(data.toString());
    } catch {
      sendTo(ws, { type: 'error', message: 'Invalid JSON' });
      return;
    }

    switch (msg.type) {
      case 'create-room':
        handleCreateRoom(ws, msg.user);
        break;
      case 'join-room':
        handleJoinRoom(ws, msg.roomCode, msg.user);
        break;
      case 'stroke-batch':
        handleStrokeBatch(ws, msg.strokeId, msg.userId, msg.color, msg.brushSize, msg.tool, msg.points);
        break;
      case 'stroke-end':
        handleStrokeEnd(ws, msg.strokeId, msg.userId);
        break;
      case 'clear-vote':
        handleClearVote(ws, msg.userId);
        break;
      case 'undo':
        handleUndo(ws, msg.userId);
        break;
      default:
        sendTo(ws, { type: 'error', message: `Unknown message type` });
    }
  });

  ws.on('close', () => {
    clearInterval(heartbeat);
    handleDisconnect(ws);
  });

  ws.on('error', (err) => {
    console.error('WebSocket error:', err.message);
    clearInterval(heartbeat);
    handleDisconnect(ws);
  });
});

const PORT = parseInt(process.env.PORT || '3001', 10);
server.listen(PORT, () => {
  console.log(`InkParty server listening on port ${PORT}`);
});
