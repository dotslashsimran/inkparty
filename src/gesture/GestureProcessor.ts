
export interface GestureCallbacks {
  onDrawStart: (x: number, y: number) => void;
  onDrawMove: (x: number, y: number) => void;
  onDrawEnd: () => void;
}

const INDEX_TIP = 8;
const INDEX_MCP = 5;
const MIDDLE_TIP = 12;
const MIDDLE_MCP = 9;
const RING_TIP = 16;
const RING_MCP = 13;
const PINKY_TIP = 20;
const PINKY_MCP = 17;


const MEDIAPIPE_CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe';

function loadScript(url: string): Promise<void> {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${url}"]`)) {
      resolve();
      return;
    }
    const script = document.createElement('script');
    script.src = url;
    script.crossOrigin = 'anonymous';
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(`Failed to load script: ${url}`));
    document.head.appendChild(script);
  });
}

async function loadMediaPipe(): Promise<void> {
  await loadScript(`${MEDIAPIPE_CDN}/hands/hands.js`);
  await loadScript(`${MEDIAPIPE_CDN}/camera_utils/camera_utils.js`);
}

declare global {
  interface Window {
    Hands: new (config: { locateFile: (file: string) => string }) => MediaPipeHands;
    Camera: new (
      video: HTMLVideoElement,
      config: { onFrame: () => Promise<void>; width: number; height: number },
    ) => MediaPipeCamera;
  }
}

interface MediaPipeHands {
  setOptions(options: Record<string, unknown>): void;
  onResults(callback: (results: MediaPipeResults) => void): void;
  send(input: { image: HTMLVideoElement }): Promise<void>;
  close(): void;
}

interface MediaPipeCamera {
  start(): Promise<void>;
  stop(): void;
}

interface MediaPipeResults {
  multiHandLandmarks?: { x: number; y: number; z: number }[][];
}

export class GestureProcessor {
  private hands: MediaPipeHands | null = null;
  private camera: MediaPipeCamera | null = null;
  private videoElement: HTMLVideoElement;
  private callbacks: GestureCallbacks;

  private isCurrentlyDrawing = false;
  private running = false;

  private drawingFrameCount = 0;
  private notDrawingFrameCount = 0;
  private static readonly START_DEBOUNCE = 2;
  private static readonly STOP_DEBOUNCE = 3;

  private strokeEndTime = 0;
  private static readonly COOLDOWN_MS = 250;

  private smoothX = 0;
  private smoothY = 0;
  private lastRawX = 0;
  private lastRawY = 0;
  private static readonly SMOOTH_SLOW = 0.18;
  private static readonly SMOOTH_FAST = 0.55;
  private static readonly VELOCITY_SCALE = 12;

  constructor(videoElement: HTMLVideoElement, callbacks: GestureCallbacks) {
    this.videoElement = videoElement;
    this.callbacks = callbacks;
  }

  async start(): Promise<void> {
    if (this.running) return;
    this.running = true;

    console.log('[GestureProcessor] Loading MediaPipe...');
    await loadMediaPipe();
    console.log('[GestureProcessor] MediaPipe loaded');

    this.hands = new window.Hands({
      locateFile: (file: string) => `${MEDIAPIPE_CDN}/hands/${file}`,
    });

    this.hands.setOptions({
      maxNumHands: 1,
      modelComplexity: 1,
      minDetectionConfidence: 0.7,
      minTrackingConfidence: 0.6,
    });

    this.hands.onResults((results: MediaPipeResults) => this.processResults(results));

    this.camera = new window.Camera(this.videoElement, {
      onFrame: async () => {
        if (this.hands && this.running) {
          await this.hands.send({ image: this.videoElement });
        }
      },
      width: 640,
      height: 480,
    });

    await this.camera.start();
    console.log('[GestureProcessor] Started');
  }

  stop(): void {
    this.running = false;
    this.camera?.stop();
    this.camera = null;
    this.hands?.close();
    this.hands = null;

    if (this.isCurrentlyDrawing) {
      this.endStroke();
    }
    this.drawingFrameCount = 0;
    this.notDrawingFrameCount = 0;
    console.log('[GestureProcessor] Stopped');
  }

  get isRunning(): boolean {
    return this.running;
  }


  private processResults(results: MediaPipeResults): void {
    if (!results.multiHandLandmarks || results.multiHandLandmarks.length === 0) {
      this.drawingFrameCount = 0;
      this.notDrawingFrameCount++;
      if (this.isCurrentlyDrawing && this.notDrawingFrameCount >= GestureProcessor.STOP_DEBOUNCE) {
        this.endStroke();
      }
      return;
    }

    const landmarks = results.multiHandLandmarks[0];
    const isIndexExtended = this.isFingerExtended(landmarks, INDEX_TIP, INDEX_MCP);
    const isMiddleCurled = !this.isFingerExtended(landmarks, MIDDLE_TIP, MIDDLE_MCP);
    const isRingCurled = !this.isFingerExtended(landmarks, RING_TIP, RING_MCP);
    const isPinkyCurled = !this.isFingerExtended(landmarks, PINKY_TIP, PINKY_MCP);

    const othersCurled = [isMiddleCurled, isRingCurled, isPinkyCurled].filter(Boolean).length;
    const isDrawingGesture = isIndexExtended && othersCurled >= 2;

    const rawX = landmarks[INDEX_TIP].x;
    const rawY = landmarks[INDEX_TIP].y;
    const mirroredX = Math.max(0, Math.min(1, 1 - rawX));
    const clampedY = Math.max(0, Math.min(1, rawY));

    if (isDrawingGesture) {
      this.notDrawingFrameCount = 0;
      this.drawingFrameCount++;

      if (!this.isCurrentlyDrawing) {
        const inCooldown = (Date.now() - this.strokeEndTime) < GestureProcessor.COOLDOWN_MS;
        if (this.drawingFrameCount >= GestureProcessor.START_DEBOUNCE && !inCooldown) {
          this.smoothX = mirroredX;
          this.smoothY = clampedY;
          this.lastRawX = mirroredX;
          this.lastRawY = clampedY;
          this.isCurrentlyDrawing = true;
          this.callbacks.onDrawStart(this.smoothX, this.smoothY);
        }
      } else {
        const dx = mirroredX - this.lastRawX;
        const dy = clampedY - this.lastRawY;
        const velocity = Math.sqrt(dx * dx + dy * dy);
        this.lastRawX = mirroredX;
        this.lastRawY = clampedY;

        const t = Math.min(1, velocity * GestureProcessor.VELOCITY_SCALE);
        const factor = GestureProcessor.SMOOTH_SLOW + t * (GestureProcessor.SMOOTH_FAST - GestureProcessor.SMOOTH_SLOW);

        this.smoothX = factor * mirroredX + (1 - factor) * this.smoothX;
        this.smoothY = factor * clampedY + (1 - factor) * this.smoothY;
        this.callbacks.onDrawMove(this.smoothX, this.smoothY);
      }
    } else {
      this.drawingFrameCount = 0;
      this.notDrawingFrameCount++;

      if (this.isCurrentlyDrawing && this.notDrawingFrameCount >= GestureProcessor.STOP_DEBOUNCE) {
        this.endStroke();
      }
    }
  }

  private endStroke(): void {
    this.isCurrentlyDrawing = false;
    this.strokeEndTime = Date.now();
    this.drawingFrameCount = 0;
    this.callbacks.onDrawEnd();
  }

  private isFingerExtended(
    landmarks: { x: number; y: number; z: number }[],
    tipIdx: number,
    mcpIdx: number,
  ): boolean {
    return landmarks[tipIdx].y < landmarks[mcpIdx].y;
  }
}
