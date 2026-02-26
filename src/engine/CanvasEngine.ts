
import type { Point, Stroke, ToolType } from '../../shared/types';

export interface CanvasEngineOptions {
  container: HTMLElement;
  onStrokeBatch: (strokeId: string, points: Point[]) => void;
  onStrokeEnd: (strokeId: string) => void;
}

export class CanvasEngine {
  private committedCanvas: HTMLCanvasElement;
  private activeCanvas: HTMLCanvasElement;
  private committedCtx: CanvasRenderingContext2D;
  private activeCtx: CanvasRenderingContext2D;
  private container: HTMLElement;

  private isDrawing = false;
  private currentStrokeId: string | null = null;
  private currentPoints: Point[] = [];
  private batchBuffer: Point[] = [];
  private batchTimer: ReturnType<typeof setTimeout> | null = null;

  private color = '#000000';
  private brushSize = 4;
  private tool: ToolType = 'pen';

  private remoteActiveStrokes = new Map<
    string,
    { color: string; brushSize: number; tool: ToolType; points: Point[] }
  >();

  private committedStrokes: Stroke[] = [];

  private onStrokeBatch: CanvasEngineOptions['onStrokeBatch'];
  private onStrokeEnd: CanvasEngineOptions['onStrokeEnd'];

  private activeRafId: number | null = null;

  private static readonly BATCH_INTERVAL_MS = 50;
  private static readonly BATCH_POINT_THRESHOLD = 5;

  constructor(options: CanvasEngineOptions) {
    this.container = options.container;
    this.onStrokeBatch = options.onStrokeBatch;
    this.onStrokeEnd = options.onStrokeEnd;

    this.committedCanvas = document.createElement('canvas');
    this.committedCanvas.style.cssText = 'position:absolute;top:0;left:0;width:100%;height:100%;';
    this.committedCtx = this.committedCanvas.getContext('2d', { willReadFrequently: false })!;

    this.activeCanvas = document.createElement('canvas');
    this.activeCanvas.style.cssText =
      'position:absolute;top:0;left:0;width:100%;height:100%;cursor:crosshair;touch-action:none;';
    this.activeCtx = this.activeCanvas.getContext('2d', { willReadFrequently: false })!;

    this.container.appendChild(this.committedCanvas);
    this.container.appendChild(this.activeCanvas);

    this.setupResize();
    this.resize();
    this.bindPointerEvents();
  }


  setTool(tool: ToolType): void {
    this.tool = tool;
  }

  setColor(color: string): void {
    this.color = color;
  }

  setBrushSize(size: number): void {
    this.brushSize = size;
  }

  loadStrokes(strokes: Stroke[]): void {
    this.committedStrokes = [...strokes];
    this.fullRedraw();
  }

  addRemoteStrokeBatch(
    strokeId: string,
    color: string,
    brushSize: number,
    tool: ToolType,
    points: Point[],
  ): void {
    let stroke = this.remoteActiveStrokes.get(strokeId);
    if (!stroke) {
      stroke = { color, brushSize, tool, points: [] };
      this.remoteActiveStrokes.set(strokeId, stroke);
    }
    stroke.points.push(...points);
    this.scheduleActiveRedraw();
  }

  finalizeRemoteStroke(strokeId: string, userId: string): void {
    const active = this.remoteActiveStrokes.get(strokeId);
    if (active) {
      const stroke: Stroke = {
        id: strokeId,
        userId,
        color: active.color,
        brushSize: active.brushSize,
        tool: active.tool,
        points: active.points,
        timestamp: Date.now(),
      };
      this.committedStrokes.push(stroke);
      this.drawStrokeOnCommitted(stroke);
      this.remoteActiveStrokes.delete(strokeId);
      this.scheduleActiveRedraw();
    }
  }

  removeStroke(strokeId: string): void {
    this.committedStrokes = this.committedStrokes.filter((s) => s.id !== strokeId);
    this.fullRedraw();
  }

  undoLastStroke(): string | null {
    if (this.committedStrokes.length === 0) return null;
    const removed = this.committedStrokes.pop()!;
    this.fullRedraw();
    return removed.id;
  }

  clearAll(): void {
    this.committedStrokes = [];
    this.remoteActiveStrokes.clear();
    this.clearCanvas(this.committedCtx);
    this.clearCanvas(this.activeCtx);
  }

  destroy(): void {
    if (this.batchTimer) clearTimeout(this.batchTimer);
    if (this.activeRafId) cancelAnimationFrame(this.activeRafId);
    this.activeCanvas.remove();
    this.committedCanvas.remove();
    window.removeEventListener('resize', this.resizeBound);
  }


  pageToNormalized(pageX: number, pageY: number): Point {
    const rect = this.activeCanvas.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (pageX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (pageY - rect.top) / rect.height)),
    };
  }

  private toCanvasCoords(p: Point): { x: number; y: number } {
    const dpr = window.devicePixelRatio || 1;
    return {
      x: p.x * this.committedCanvas.width / dpr,
      y: p.y * this.committedCanvas.height / dpr,
    };
  }

  private toCanvasPixels(p: Point): { x: number; y: number } {
    const dpr = window.devicePixelRatio || 1;
    return {
      x: p.x * this.committedCanvas.width / dpr,
      y: p.y * this.committedCanvas.height / dpr,
    };
  }


  private drawStroke(
    ctx: CanvasRenderingContext2D,
    points: Point[],
    color: string,
    brushSize: number,
    tool: ToolType,
  ): void {
    if (points.length === 0) return;

    switch (tool) {
      case 'eraser':
        this.drawEraser(ctx, points, brushSize);
        break;
      case 'pencil':
        this.drawPencil(ctx, points, color, brushSize);
        break;
      case 'paintbrush':
        this.drawPaintbrush(ctx, points, color, brushSize);
        break;
      case 'ink':
        this.drawInk(ctx, points, color, brushSize);
        break;
      case 'marker':
        this.drawMarker(ctx, points, color, brushSize);
        break;
      case 'highlighter':
        this.drawHighlighter(ctx, points, color, brushSize);
        break;
      case 'pen':
      default:
        this.drawPen(ctx, points, color, brushSize);
        break;
    }
  }


  private drawPen(
    ctx: CanvasRenderingContext2D,
    points: Point[],
    color: string,
    brushSize: number,
  ): void {
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = brushSize;
    ctx.strokeStyle = color;

    this.drawSmoothPath(ctx, points);
    ctx.stroke();
    ctx.restore();
  }


  private drawPencil(
    ctx: CanvasRenderingContext2D,
    points: Point[],
    color: string,
    brushSize: number,
  ): void {
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const size = Math.max(1, brushSize * 0.6);
    ctx.lineWidth = size;
    ctx.globalAlpha = 0.75;
    ctx.strokeStyle = color;

    if (points.length === 1) {
      this.drawDot(ctx, points[0], size, color);
      ctx.restore();
      return;
    }

    for (let pass = 0; pass < 2; pass++) {
      ctx.globalAlpha = pass === 0 ? 0.7 : 0.35;
      ctx.lineWidth = pass === 0 ? size : size * 0.5;
      ctx.beginPath();
      const first = this.toCanvasPixels(points[0]);
      const jx = pass === 0 ? 0 : 0.6;
      const jy = pass === 0 ? 0 : -0.4;
      ctx.moveTo(first.x + jx, first.y + jy);

      for (let i = 1; i < points.length - 1; i++) {
        const curr = this.toCanvasPixels(points[i]);
        const next = this.toCanvasPixels(points[i + 1]);
        const midX = (curr.x + next.x) / 2;
        const midY = (curr.y + next.y) / 2;
        ctx.quadraticCurveTo(curr.x + jx, curr.y + jy, midX + jx, midY + jy);
      }
      const last = this.toCanvasPixels(points[points.length - 1]);
      ctx.lineTo(last.x + jx, last.y + jy);
      ctx.stroke();
    }

    ctx.restore();
  }


  private drawPaintbrush(
    ctx: CanvasRenderingContext2D,
    points: Point[],
    color: string,
    brushSize: number,
  ): void {
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (points.length === 1) {
      this.drawDot(ctx, points[0], brushSize * 1.5, color, 0.5);
      ctx.restore();
      return;
    }

    ctx.globalAlpha = 0.2;
    ctx.lineWidth = brushSize * 2.2;
    ctx.strokeStyle = color;
    this.drawSmoothPath(ctx, points);
    ctx.stroke();

    ctx.globalAlpha = 0.35;
    ctx.lineWidth = brushSize * 1.4;
    this.drawSmoothPath(ctx, points);
    ctx.stroke();

    ctx.globalAlpha = 0.6;
    ctx.lineWidth = brushSize * 0.7;
    this.drawSmoothPath(ctx, points);
    ctx.stroke();

    ctx.restore();
  }


  private drawInk(
    ctx: CanvasRenderingContext2D,
    points: Point[],
    color: string,
    brushSize: number,
  ): void {
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = color;

    if (points.length === 1) {
      this.drawDot(ctx, points[0], brushSize * 0.5, color);
      ctx.restore();
      return;
    }

    for (let i = 0; i < points.length - 1; i++) {
      const curr = this.toCanvasPixels(points[i]);
      const next = this.toCanvasPixels(points[i + 1]);

      const dx = next.x - curr.x;
      const dy = next.y - curr.y;
      const dist = Math.sqrt(dx * dx + dy * dy);

      const speed = Math.min(dist / 8, 1);
      const width = brushSize * (0.3 + (1 - speed) * 1.2);

      const t = points.length > 2 ? i / (points.length - 2) : 0.5;
      const taper = Math.sin(t * Math.PI);
      const finalWidth = Math.max(0.5, width * (0.4 + taper * 0.6));

      ctx.lineWidth = finalWidth;
      ctx.beginPath();
      ctx.moveTo(curr.x, curr.y);
      ctx.lineTo(next.x, next.y);
      ctx.stroke();
    }

    ctx.restore();
  }


  private drawMarker(
    ctx: CanvasRenderingContext2D,
    points: Point[],
    color: string,
    brushSize: number,
  ): void {
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.lineCap = 'square';
    ctx.lineJoin = 'bevel';
    ctx.lineWidth = brushSize * 1.8;
    ctx.globalAlpha = 0.65;
    ctx.strokeStyle = color;

    if (points.length === 1) {
      const p = this.toCanvasPixels(points[0]);
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.65;
      ctx.fillRect(p.x - brushSize * 0.9, p.y - brushSize * 0.9, brushSize * 1.8, brushSize * 1.8);
      ctx.restore();
      return;
    }

    this.drawSmoothPath(ctx, points);
    ctx.stroke();
    ctx.restore();
  }


  private drawHighlighter(
    ctx: CanvasRenderingContext2D,
    points: Point[],
    color: string,
    brushSize: number,
  ): void {
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.lineCap = 'square';
    ctx.lineJoin = 'bevel';
    ctx.lineWidth = brushSize * 3;
    ctx.globalAlpha = 0.25;
    ctx.strokeStyle = color;

    if (points.length === 1) {
      const p = this.toCanvasPixels(points[0]);
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.25;
      ctx.fillRect(p.x - brushSize * 1.5, p.y - brushSize * 1.5, brushSize * 3, brushSize * 3);
      ctx.restore();
      return;
    }

    this.drawSmoothPath(ctx, points);
    ctx.stroke();
    ctx.restore();
  }


  private drawEraser(
    ctx: CanvasRenderingContext2D,
    points: Point[],
    brushSize: number,
  ): void {
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = brushSize;
    ctx.strokeStyle = 'rgba(0,0,0,1)';

    if (points.length === 1) {
      const first = this.toCanvasPixels(points[0]);
      ctx.beginPath();
      ctx.arc(first.x, first.y, brushSize / 2, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0,0,0,1)';
      ctx.fill();
      ctx.restore();
      return;
    }

    this.drawSmoothPath(ctx, points);
    ctx.stroke();
    ctx.restore();
  }


  private drawSmoothPath(ctx: CanvasRenderingContext2D, points: Point[]): void {
    ctx.beginPath();
    const first = this.toCanvasPixels(points[0]);
    ctx.moveTo(first.x, first.y);

    if (points.length === 2) {
      const last = this.toCanvasPixels(points[1]);
      ctx.lineTo(last.x, last.y);
      return;
    }

    for (let i = 1; i < points.length - 1; i++) {
      const curr = this.toCanvasPixels(points[i]);
      const next = this.toCanvasPixels(points[i + 1]);
      const midX = (curr.x + next.x) / 2;
      const midY = (curr.y + next.y) / 2;
      ctx.quadraticCurveTo(curr.x, curr.y, midX, midY);
    }
    const last = this.toCanvasPixels(points[points.length - 1]);
    ctx.lineTo(last.x, last.y);
  }

  private drawDot(
    ctx: CanvasRenderingContext2D,
    point: Point,
    size: number,
    color: string,
    alpha = 1,
  ): void {
    const p = this.toCanvasPixels(point);
    ctx.beginPath();
    ctx.arc(p.x, p.y, size / 2, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.globalAlpha = alpha;
    ctx.fill();
  }

  private drawStrokeOnCommitted(stroke: Stroke): void {
    this.drawStroke(this.committedCtx, stroke.points, stroke.color, stroke.brushSize, stroke.tool);
  }

  private clearCanvas(ctx: CanvasRenderingContext2D): void {
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  }

  private fullRedraw(): void {
    this.clearCanvas(this.committedCtx);
    for (const stroke of this.committedStrokes) {
      this.drawStrokeOnCommitted(stroke);
    }
  }

  private scheduleActiveRedraw(): void {
    if (this.activeRafId !== null) return;
    this.activeRafId = requestAnimationFrame(() => {
      this.activeRafId = null;
      this.redrawActiveLayer();
    });
  }

  private redrawActiveLayer(): void {
    this.clearCanvas(this.activeCtx);

    if (this.currentPoints.length > 0) {
      this.drawStroke(this.activeCtx, this.currentPoints, this.color, this.brushSize, this.tool);
    }

    for (const [, stroke] of this.remoteActiveStrokes) {
      this.drawStroke(this.activeCtx, stroke.points, stroke.color, stroke.brushSize, stroke.tool);
    }
  }


  private bindPointerEvents(): void {
    const canvas = this.activeCanvas;

    canvas.addEventListener('pointerdown', this.handlePointerDown);
    canvas.addEventListener('pointermove', this.handlePointerMove);
    canvas.addEventListener('pointerup', this.handlePointerUp);
    canvas.addEventListener('pointerleave', this.handlePointerUp);
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private handlePointerDown = (e: PointerEvent): void => {
    e.preventDefault();
    this.activeCanvas.setPointerCapture(e.pointerId);
    this.isDrawing = true;
    this.currentStrokeId = crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    this.currentPoints = [];
    this.batchBuffer = [];

    const point = this.pageToNormalized(e.clientX, e.clientY);
    this.currentPoints.push(point);
    this.batchBuffer.push(point);
    this.scheduleActiveRedraw();
    this.startBatchTimer();
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (!this.isDrawing || !this.currentStrokeId) return;
    e.preventDefault();

    const point = this.pageToNormalized(e.clientX, e.clientY);
    this.currentPoints.push(point);
    this.batchBuffer.push(point);
    this.scheduleActiveRedraw();

    if (this.batchBuffer.length >= CanvasEngine.BATCH_POINT_THRESHOLD) {
      this.flushBatch();
    }
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (!this.isDrawing || !this.currentStrokeId) return;
    e.preventDefault();
    this.finalizeCurrentStroke();
  };

  private finalizeCurrentStroke(): void {
    if (!this.currentStrokeId) return;

    this.flushBatch();
    if (this.batchTimer) {
      clearTimeout(this.batchTimer);
      this.batchTimer = null;
    }

    const stroke: Stroke = {
      id: this.currentStrokeId,
      userId: '',
      color: this.color,
      brushSize: this.brushSize,
      tool: this.tool,
      points: this.currentPoints,
      timestamp: Date.now(),
    };
    this.committedStrokes.push(stroke);
    this.drawStrokeOnCommitted(stroke);

    this.onStrokeEnd(this.currentStrokeId);

    this.isDrawing = false;
    this.currentStrokeId = null;
    this.currentPoints = [];
    this.batchBuffer = [];
    this.scheduleActiveRedraw();
  }


  startGestureStroke(): string {
    this.isDrawing = true;
    this.currentStrokeId = crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    this.currentPoints = [];
    this.batchBuffer = [];
    this.startBatchTimer();
    return this.currentStrokeId;
  }

  addGesturePoint(normalizedX: number, normalizedY: number): void {
    if (!this.isDrawing || !this.currentStrokeId) return;
    const point: Point = {
      x: Math.max(0, Math.min(1, normalizedX)),
      y: Math.max(0, Math.min(1, normalizedY)),
    };
    this.currentPoints.push(point);
    this.batchBuffer.push(point);
    this.scheduleActiveRedraw();

    if (this.batchBuffer.length >= CanvasEngine.BATCH_POINT_THRESHOLD) {
      this.flushBatch();
    }
  }

  endGestureStroke(): void {
    if (!this.isDrawing || !this.currentStrokeId) return;
    this.finalizeCurrentStroke();
  }


  private startBatchTimer(): void {
    if (this.batchTimer) return;
    this.batchTimer = setTimeout(() => {
      this.batchTimer = null;
      this.flushBatch();
      if (this.isDrawing) this.startBatchTimer();
    }, CanvasEngine.BATCH_INTERVAL_MS);
  }

  private flushBatch(): void {
    if (this.batchBuffer.length === 0 || !this.currentStrokeId) return;
    this.onStrokeBatch(this.currentStrokeId, [...this.batchBuffer]);
    this.batchBuffer = [];
  }


  private resizeBound = this.resize.bind(this);

  private setupResize(): void {
    window.addEventListener('resize', this.resizeBound);
  }

  resize(): void {
    const dpr = window.devicePixelRatio || 1;
    const rect = this.container.getBoundingClientRect();
    const width = rect.width;
    const height = rect.height;

    for (const canvas of [this.committedCanvas, this.activeCanvas]) {
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      const ctx = canvas.getContext('2d')!;
      ctx.scale(dpr, dpr);
    }

    this.fullRedraw();
    this.redrawActiveLayer();
  }
}
