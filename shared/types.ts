

export interface Point {
  x: number;
  y: number;
}

export type ToolType = 'pen' | 'pencil' | 'paintbrush' | 'ink' | 'marker' | 'highlighter' | 'eraser';

export interface Stroke {
  id: string;
  userId: string;
  color: string;
  brushSize: number;
  tool: ToolType;
  points: Point[];
  timestamp: number;
}

export interface User {
  id: string;
  displayName: string;
  color: string;
}

export interface Room {
  code: string;
  hostId: string;
  users: User[];
  strokes: Stroke[];
  clearVotes: Set<string>;
  createdAt: number;
}


export interface CreateRoomMessage {
  type: 'create-room';
  user: User;
}

export interface JoinRoomMessage {
  type: 'join-room';
  roomCode: string;
  user: User;
}

export interface StrokeBatchMessage {
  type: 'stroke-batch';
  strokeId: string;
  userId: string;
  color: string;
  brushSize: number;
  tool: ToolType;
  points: Point[];
}

export interface StrokeEndMessage {
  type: 'stroke-end';
  strokeId: string;
  userId: string;
}

export interface ClearVoteMessage {
  type: 'clear-vote';
  userId: string;
}

export interface UndoMessage {
  type: 'undo';
  userId: string;
}

export type ClientMessage =
  | CreateRoomMessage
  | JoinRoomMessage
  | StrokeBatchMessage
  | StrokeEndMessage
  | ClearVoteMessage
  | UndoMessage;


export interface RoomCreatedMessage {
  type: 'room-created';
  roomCode: string;
  users: User[];
}

export interface RoomJoinedMessage {
  type: 'room-joined';
  roomCode: string;
  users: User[];
  strokes: Stroke[];
}

export interface UserJoinedMessage {
  type: 'user-joined';
  user: User;
}

export interface UserLeftMessage {
  type: 'user-left';
  userId: string;
}

export interface StrokeBatchBroadcast {
  type: 'stroke-batch-broadcast';
  strokeId: string;
  userId: string;
  color: string;
  brushSize: number;
  tool: ToolType;
  points: Point[];
}

export interface StrokeEndBroadcast {
  type: 'stroke-end-broadcast';
  strokeId: string;
  userId: string;
}

export interface ClearVoteUpdate {
  type: 'clear-vote-update';
  votes: number;
  needed: number;
}

export interface CanvasClearedMessage {
  type: 'canvas-cleared';
}

export interface UndoBroadcast {
  type: 'undo-broadcast';
  userId: string;
  strokeId: string;
}

export interface ErrorMessage {
  type: 'error';
  message: string;
}

export type ServerMessage =
  | RoomCreatedMessage
  | RoomJoinedMessage
  | UserJoinedMessage
  | UserLeftMessage
  | StrokeBatchBroadcast
  | StrokeEndBroadcast
  | ClearVoteUpdate
  | CanvasClearedMessage
  | UndoBroadcast
  | ErrorMessage;
