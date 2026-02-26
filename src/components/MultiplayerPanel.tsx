
import { useState } from 'react';
import { useRoomStore } from '../stores';
import type { InkPartyClient } from '../network/InkPartyClient';

interface MultiplayerPanelProps {
  client: InkPartyClient | null;
  onCreateRoom: () => void;
  onJoinRoom: (code: string) => void;
  onLeaveRoom: () => void;
}

export function MultiplayerPanel({
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
}: MultiplayerPanelProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const [mode, setMode] = useState<'menu' | 'join'>('menu');

  const roomCode = useRoomStore((s) => s.roomCode);
  const users = useRoomStore((s) => s.users);

  const handleCopyCode = () => {
    if (roomCode) {
      navigator.clipboard.writeText(roomCode).catch(() => {});
    }
  };

  const handleJoin = () => {
    if (joinCode.length === 6) {
      onJoinRoom(joinCode);
      setMode('menu');
      setJoinCode('');
    }
  };


  if (!isOpen) {
    return (
      <button
        className="mp-ticket"
        onClick={() => setIsOpen(true)}
        title="Multiplayer"
      >
        <span className="mp-ticket-notch mp-ticket-notch-left" />
        <span className="mp-ticket-body">
          <span className="mp-ticket-icon"></span>
          <span className="mp-ticket-text">
            {roomCode ? (
              <>
                <span className="mp-ticket-label">ROOM</span>
                <span className="mp-ticket-code">{roomCode}</span>
              </>
            ) : (
              <>
                <span className="mp-ticket-label">MULTIPLAYER</span>
                <span className="mp-ticket-sub">tap to join</span>
              </>
            )}
          </span>
          {roomCode && <span className="mp-ticket-count">{users.length}</span>}
        </span>
        <span className="mp-ticket-notch mp-ticket-notch-right" />
      </button>
    );
  }


  if (roomCode) {
    return (
      <div className="mp-panel">
        <div className="mp-header">
          <span className="mp-title">ADMIT {users.length}</span>
          <button className="mp-close" onClick={() => setIsOpen(false)}>x</button>
        </div>

        <div className="mp-room-code" onClick={handleCopyCode} title="Click to copy">
          <span className="mp-code-label">ROOM CODE</span>
          <span className="mp-code-value">{roomCode}</span>
          <span className="mp-code-hint">tap to copy</span>
        </div>

        <div className="mp-users">
          {users.map((u) => (
            <div key={u.id} className="mp-user">
              <span className="mp-user-dot" style={{ backgroundColor: u.color }} />
              <span className="mp-user-name">{u.displayName}</span>
            </div>
          ))}
        </div>

        <button className="mp-leave-btn" onClick={onLeaveRoom}>
          Leave Room
        </button>
      </div>
    );
  }


  return (
    <div className="mp-panel">
      <div className="mp-header">
        <span className="mp-title">MULTIPLAYER</span>
        <button className="mp-close" onClick={() => { setIsOpen(false); setMode('menu'); }}>x</button>
      </div>

      {mode === 'menu' ? (
        <div className="mp-menu">
          <p className="mp-desc">Invite friends to draw together in real-time</p>
          <button className="mp-action-btn primary" onClick={onCreateRoom}>
            Create Room
          </button>
          <button className="mp-action-btn secondary" onClick={() => setMode('join')}>
            Join Room
          </button>
        </div>
      ) : (
        <div className="mp-join">
          <input
            type="text"
            placeholder="6-digit code"
            value={joinCode}
            onChange={(e) => setJoinCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            className="mp-join-input"
            maxLength={6}
            autoFocus
          />
          <div className="mp-join-btns">
            <button
              className="mp-action-btn primary"
              onClick={handleJoin}
              disabled={joinCode.length !== 6}
            >
              Join
            </button>
            <button className="mp-action-btn secondary" onClick={() => setMode('menu')}>
              Back
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
