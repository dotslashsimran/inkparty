
import { useRef, useEffect } from 'react';
import { useGestureStore } from '../stores';

interface WebcamToggleProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
}

export function WebcamToggle({ videoRef }: WebcamToggleProps) {
  const { gestureEnabled, setGestureEnabled } = useGestureStore();

  return (
    <div className="webcam-toggle">
      <button
        className={`air-draw-btn ${gestureEnabled ? 'active' : ''}`}
        onClick={() => setGestureEnabled(!gestureEnabled)}
        title={gestureEnabled ? 'Disable air drawing' : 'Draw with your hands in the air'}
      >
        <span className="air-draw-dot" />
        <span className="air-draw-label">{gestureEnabled ? 'Air Drawing' : 'Air Draw'}</span>
        <span className="air-draw-hint">{gestureEnabled ? 'ON' : 'OFF'}</span>
      </button>

      {/* Hidden video element for MediaPipe — shown as small preview when active */}
      <video
        ref={videoRef}
        className={`webcam-preview ${gestureEnabled ? 'visible' : ''}`}
        autoPlay
        playsInline
        muted
      />
    </div>
  );
}
