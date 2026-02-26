
import { useEffect, useRef, useCallback } from 'react';
import { CanvasEngine } from '../engine/CanvasEngine';
import { GestureProcessor } from '../gesture/GestureProcessor';
import { InkPartyClient } from '../network/InkPartyClient';
import {
  useToolStore,
  useRoomStore,
  useUserStore,
  useGestureStore,
} from '../stores';
import { Toolbar } from '../components/Toolbar';
import { MultiplayerPanel } from '../components/MultiplayerPanel';
import { WebcamToggle } from '../components/WebcamToggle';

interface CanvasPageProps {
  client: InkPartyClient | null;
  onCreateRoom: () => void;
  onJoinRoom: (code: string) => void;
  onLeaveRoom: () => void;
}

export function CanvasPage({ client, onCreateRoom, onJoinRoom, onLeaveRoom }: CanvasPageProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const engineRef = useRef<CanvasEngine | null>(null);
  const gestureRef = useRef<GestureProcessor | null>(null);
  const gestureStrokeIdRef = useRef<string | null>(null);

  const user = useUserStore((s) => s.user);
  const gestureEnabled = useGestureStore((s) => s.gestureEnabled);


  useEffect(() => {
    if (!containerRef.current || !user) return;

    const engine = new CanvasEngine({
      container: containerRef.current,
      onStrokeBatch: (strokeId, points) => {
        if (!client?.isConnected) return;
        const { color, brushSize, tool } = useToolStore.getState();
        client.sendStrokeBatch(strokeId, user.id, color, brushSize, tool, points);
      },
      onStrokeEnd: (strokeId) => {
        if (!client?.isConnected) return;
        client.sendStrokeEnd(strokeId, user.id);
      },
    });

    engineRef.current = engine;

    return () => {
      engine.destroy();
      engineRef.current = null;
    };
  }, [user, client]);


  useEffect(() => {
    return useToolStore.subscribe((state) => {
      const engine = engineRef.current;
      if (!engine) return;
      engine.setColor(state.color);
      engine.setBrushSize(state.brushSize);
      engine.setTool(state.tool);
    });
  }, []);


  useEffect(() => {
    if (!client) return;

    const unsubs: (() => void)[] = [];

    unsubs.push(
      client.on('room-joined', (msg) => {
        useRoomStore.getState().setRoom(msg.roomCode, msg.users, false);
        engineRef.current?.loadStrokes(msg.strokes);
      }),
    );

    unsubs.push(
      client.on('room-created', (msg) => {
        useRoomStore.getState().setRoom(msg.roomCode, msg.users, true);
      }),
    );

    unsubs.push(
      client.on('user-joined', (msg) => {
        useRoomStore.getState().addUser(msg.user);
      }),
    );

    unsubs.push(
      client.on('user-left', (msg) => {
        useRoomStore.getState().removeUser(msg.userId);
      }),
    );

    unsubs.push(
      client.on('stroke-batch-broadcast', (msg) => {
        engineRef.current?.addRemoteStrokeBatch(
          msg.strokeId,
          msg.color,
          msg.brushSize,
          msg.tool,
          msg.points,
        );
      }),
    );

    unsubs.push(
      client.on('stroke-end-broadcast', (msg) => {
        engineRef.current?.finalizeRemoteStroke(msg.strokeId, msg.userId);
      }),
    );

    unsubs.push(
      client.on('clear-vote-update', (msg) => {
        useRoomStore.getState().setClearVotes(msg.votes, msg.needed);
      }),
    );

    unsubs.push(
      client.on('canvas-cleared', () => {
        engineRef.current?.clearAll();
        useRoomStore.getState().resetClearVotes();
      }),
    );

    unsubs.push(
      client.on('undo-broadcast', (msg) => {
        engineRef.current?.removeStroke(msg.strokeId);
      }),
    );

    unsubs.push(
      client.on('error', (msg) => {
        console.error('[Canvas] Server error:', msg.message);
      }),
    );

    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [client]);


  useEffect(() => {
    if (!gestureEnabled || !videoRef.current || !engineRef.current) {
      if (gestureRef.current) {
        gestureRef.current.stop();
        gestureRef.current = null;
      }
      return;
    }

    const engine = engineRef.current;
    const processor = new GestureProcessor(videoRef.current, {
      onDrawStart: (x, y) => {
        const strokeId = engine.startGestureStroke();
        gestureStrokeIdRef.current = strokeId;
        engine.addGesturePoint(x, y);
      },
      onDrawMove: (x, y) => {
        engine.addGesturePoint(x, y);
      },
      onDrawEnd: () => {
        engine.endGestureStroke();
        gestureStrokeIdRef.current = null;
      },
    });

    gestureRef.current = processor;
    processor.start().catch((err) => {
      console.error('[Canvas] Failed to start gesture processor:', err);
      useGestureStore.getState().setGestureEnabled(false);
    });

    return () => {
      processor.stop();
      gestureRef.current = null;
    };
  }, [gestureEnabled]);


  const handleUndo = useCallback(() => {
    if (client?.isConnected && user) {
      client.sendUndo(user.id);
    }
    engineRef.current?.undoLastStroke();
  }, [client, user]);

  const handleClear = useCallback(() => {
    if (client?.isConnected && user) {
      client.voteClear(user.id);
    } else {
      engineRef.current?.clearAll();
    }
  }, [client, user]);

  return (
    <div className="canvas-page">
      {/* Left sidebar: tools */}
      <aside className="canvas-sidebar">
        <div className="sidebar-brand">
          <span className="logo-ink">ink</span><span className="logo-party"><span className="lp-1">p</span><span className="lp-2">a</span><span className="lp-3">r</span><span className="lp-4">t</span><span className="lp-5">y</span></span>
        </div>
        <Toolbar />
        <div className="sidebar-actions">
          <button className="sidebar-btn" onClick={handleUndo} title="Undo last stroke">
            Undo
          </button>
          <button className="sidebar-btn" onClick={handleClear} title="Clear canvas">
            Clear
          </button>
        </div>
        <div className="sidebar-spacer" />
        <WebcamToggle videoRef={videoRef} />
      </aside>

      {/* Main canvas area */}
      <main className="canvas-container" ref={containerRef} />

      {/* Multiplayer panel — top right corner */}
      <div className="mp-corner">
        <MultiplayerPanel
          client={client}
          onCreateRoom={onCreateRoom}
          onJoinRoom={onJoinRoom}
          onLeaveRoom={onLeaveRoom}
        />
      </div>
    </div>
  );
}
