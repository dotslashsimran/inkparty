
import { create } from 'zustand';
import type { User, Stroke, ToolType } from '../../shared/types';


interface ToolState {
  color: string;
  brushSize: number;
  tool: ToolType;
  setColor: (color: string) => void;
  setBrushSize: (size: number) => void;
  setTool: (tool: ToolType) => void;
}

export const useToolStore = create<ToolState>((set) => ({
  color: '#2c2c2c',
  brushSize: 4,
  tool: 'pen',
  setColor: (color) => set({ color }),
  setBrushSize: (brushSize) => set({ brushSize }),
  setTool: (tool) => set({ tool }),
}));


interface RoomState {
  roomCode: string | null;
  users: User[];
  isHost: boolean;
  clearVotes: number;
  clearVotesNeeded: number;
  setRoom: (code: string, users: User[], isHost: boolean) => void;
  addUser: (user: User) => void;
  removeUser: (userId: string) => void;
  setUsers: (users: User[]) => void;
  setClearVotes: (votes: number, needed: number) => void;
  resetClearVotes: () => void;
  leaveRoom: () => void;
}

export const useRoomStore = create<RoomState>((set) => ({
  roomCode: null,
  users: [],
  isHost: false,
  clearVotes: 0,
  clearVotesNeeded: 0,
  setRoom: (roomCode, users, isHost) =>
    set({ roomCode, users, isHost, clearVotes: 0, clearVotesNeeded: 0 }),
  addUser: (user) =>
    set((state) => ({
      users: state.users.some((u) => u.id === user.id) ? state.users : [...state.users, user],
    })),
  removeUser: (userId) =>
    set((state) => ({
      users: state.users.filter((u) => u.id !== userId),
    })),
  setUsers: (users) => set({ users }),
  setClearVotes: (votes, needed) => set({ clearVotes: votes, clearVotesNeeded: needed }),
  resetClearVotes: () => set({ clearVotes: 0, clearVotesNeeded: 0 }),
  leaveRoom: () =>
    set({ roomCode: null, users: [], isHost: false, clearVotes: 0, clearVotesNeeded: 0 }),
}));


interface UserState {
  user: User | null;
  setUser: (user: User) => void;
}

function randomColor(): string {
  const hue = Math.floor(Math.random() * 360);
  return `hsl(${hue}, 70%, 60%)`;
}

export const useUserStore = create<UserState>((set) => ({
  user: null,
  setUser: (user) => set({ user }),
}));


interface ConnectionState {
  isConnected: boolean;
  isReconnecting: boolean;
  setConnected: (connected: boolean) => void;
  setReconnecting: (reconnecting: boolean) => void;
}

export const useConnectionStore = create<ConnectionState>((set) => ({
  isConnected: false,
  isReconnecting: false,
  setConnected: (isConnected) => set({ isConnected }),
  setReconnecting: (isReconnecting) => set({ isReconnecting }),
}));


interface GestureState {
  gestureEnabled: boolean;
  setGestureEnabled: (enabled: boolean) => void;
}

export const useGestureStore = create<GestureState>((set) => ({
  gestureEnabled: false,
  setGestureEnabled: (gestureEnabled) => set({ gestureEnabled }),
}));

export function generateUser(displayName: string): User {
  return {
    id: crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    displayName,
    color: randomColor(),
  };
}
