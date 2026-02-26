
import { useState, useRef, useCallback } from 'react';
import { InkPartyClient } from './network/InkPartyClient';
import { SplashScreen } from './pages/SplashScreen';
import { CanvasPage } from './pages/RoomPage';
import { useUserStore, useConnectionStore, useRoomStore } from './stores';
import './App.css';

const WS_URL = import.meta.env.VITE_WS_URL || 'ws://localhost:3001';

type AppPage = 'splash' | 'canvas';

export default function App() {
  const [page, setPage] = useState<AppPage>('splash');
  const [client, setClient] = useState<InkPartyClient | null>(null);

  const connectAndDo = useCallback(async (action: (c: InkPartyClient) => void) => {
    if (client?.isConnected) {
      action(client);
      return;
    }

    if (client) {
      client.disconnect();
    }

    const newClient = new InkPartyClient(WS_URL);

    newClient.on('room-created', () => {
      useConnectionStore.getState().setConnected(true);
    });
    newClient.on('room-joined', () => {
      useConnectionStore.getState().setConnected(true);
    });
    newClient.on('error', (msg) => {
      console.error('[App] Server error:', msg.message);
      alert(msg.message);
    });

    newClient.connect();
    await newClient.whenReady();

    setClient(newClient);
    action(newClient);
  }, [client]);


  const handleCreateRoom = useCallback(() => {
    const user = useUserStore.getState().user;
    if (!user) return;
    connectAndDo((c) => c.createRoom(user));
  }, [connectAndDo]);

  const handleJoinRoom = useCallback(
    (code: string) => {
      const user = useUserStore.getState().user;
      if (!user) return;
      connectAndDo((c) => c.joinRoom(code, user));
    },
    [connectAndDo],
  );

  const handleLeaveRoom = useCallback(() => {
    if (client) {
      client.disconnect();
      setClient(null);
    }
    useConnectionStore.getState().setConnected(false);
    useRoomStore.getState().leaveRoom();
  }, [client]);


  const handleStartDrawing = useCallback(() => {
    setPage('canvas');
  }, []);

  if (page === 'splash') {
    return <SplashScreen onStart={handleStartDrawing} />;
  }

  return (
    <CanvasPage
      client={client}
      onCreateRoom={handleCreateRoom}
      onJoinRoom={handleJoinRoom}
      onLeaveRoom={handleLeaveRoom}
    />
  );
}
