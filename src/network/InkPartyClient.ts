
import type {
  ClientMessage,
  ServerMessage,
  User,
  Point,
  ToolType,
} from '../../shared/types';


type EventMap = {
  [K in ServerMessage['type']]: Extract<ServerMessage, { type: K }>;
};

type EventHandler<T> = (data: T) => void;


export class InkPartyClient {
  private ws: WebSocket | null = null;
  private url: string;
  private handlers = new Map<string, Set<EventHandler<any>>>();
  private messageQueue: string[] = [];
  private reconnectAttempts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private intentionallyClosed = false;

  private currentUser: User | null = null;
  private currentRoomCode: string | null = null;

  private readyResolve: (() => void) | null = null;
  private readyPromise: Promise<void>;

  private static readonly MAX_RECONNECT_DELAY_MS = 30_000;
  private static readonly BASE_RECONNECT_DELAY_MS = 1_000;

  constructor(url: string) {
    this.url = url;
    this.readyPromise = new Promise((resolve) => {
      this.readyResolve = resolve;
    });
  }

  whenReady(): Promise<void> {
    return this.readyPromise;
  }


  connect(): void {
    this.intentionallyClosed = false;
    this.createSocket();
  }

  disconnect(): void {
    this.intentionallyClosed = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.ws?.close();
    this.ws = null;
  }

  get isConnected(): boolean {
    return this.ws?.readyState === WebSocket.OPEN;
  }


  on<K extends keyof EventMap>(type: K, handler: EventHandler<EventMap[K]>): () => void {
    if (!this.handlers.has(type)) {
      this.handlers.set(type, new Set());
    }
    this.handlers.get(type)!.add(handler);

    return () => {
      this.handlers.get(type)?.delete(handler);
    };
  }


  createRoom(user: User): void {
    this.currentUser = user;
    this.send({ type: 'create-room', user });
  }

  joinRoom(roomCode: string, user: User): void {
    this.currentUser = user;
    this.currentRoomCode = roomCode;
    this.send({ type: 'join-room', roomCode, user });
  }


  sendStrokeBatch(
    strokeId: string,
    userId: string,
    color: string,
    brushSize: number,
    tool: ToolType,
    points: Point[],
  ): void {
    this.send({
      type: 'stroke-batch',
      strokeId,
      userId,
      color,
      brushSize,
      tool,
      points,
    });
  }

  sendStrokeEnd(strokeId: string, userId: string): void {
    this.send({ type: 'stroke-end', strokeId, userId });
  }

  voteClear(userId: string): void {
    this.send({ type: 'clear-vote', userId });
  }

  sendUndo(userId: string): void {
    this.send({ type: 'undo', userId });
  }


  private send(message: ClientMessage): void {
    const raw = JSON.stringify(message);
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(raw);
    } else {
      this.messageQueue.push(raw);
    }
  }

  private createSocket(): void {
    try {
      this.ws = new WebSocket(this.url);
    } catch {
      this.scheduleReconnect();
      return;
    }

    this.ws.onopen = () => {
      console.log('[InkPartyClient] Connected');
      this.reconnectAttempts = 0;

      if (this.readyResolve) {
        this.readyResolve();
        this.readyResolve = null;
      }

      while (this.messageQueue.length > 0) {
        const msg = this.messageQueue.shift()!;
        this.ws?.send(msg);
      }

      if (this.currentUser && this.currentRoomCode) {
        this.send({
          type: 'join-room',
          roomCode: this.currentRoomCode,
          user: this.currentUser,
        });
      }
    };

    this.ws.onmessage = (event) => {
      try {
        const msg: ServerMessage = JSON.parse(event.data as string);

        if (msg.type === 'room-created') {
          this.currentRoomCode = msg.roomCode;
        }

        const handlers = this.handlers.get(msg.type);
        if (handlers) {
          for (const handler of handlers) {
            handler(msg);
          }
        }
      } catch (err) {
        console.error('[InkPartyClient] Failed to parse message:', err);
      }
    };

    this.ws.onclose = () => {
      console.log('[InkPartyClient] Disconnected');
      if (!this.intentionallyClosed) {
        this.scheduleReconnect();
      }
    };

    this.ws.onerror = (event) => {
      console.error('[InkPartyClient] Error:', event);
    };
  }

  private scheduleReconnect(): void {
    if (this.intentionallyClosed) return;

    const delay = Math.min(
      InkPartyClient.BASE_RECONNECT_DELAY_MS * Math.pow(2, this.reconnectAttempts),
      InkPartyClient.MAX_RECONNECT_DELAY_MS,
    );
    this.reconnectAttempts++;

    console.log(`[InkPartyClient] Reconnecting in ${delay}ms (attempt ${this.reconnectAttempts})`);
    this.reconnectTimer = setTimeout(() => {
      this.createSocket();
    }, delay);
  }
}
