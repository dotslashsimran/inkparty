
import { useToolStore } from '../stores';
import type { ToolType } from '../../shared/types';

const PRESET_COLORS = [
  '#000000', '#ffffff', '#ef4444', '#f97316', '#eab308',
  '#22c55e', '#3b82f6', '#8b5cf6', '#ec4899', '#78716c',
];

const BRUSH_SIZES = [2, 4, 8, 14, 24];

const TOOLS: { type: ToolType; label: string }[] = [
  { type: 'pen', label: 'Pen' },
  { type: 'pencil', label: 'Pencil' },
  { type: 'paintbrush', label: 'Brush' },
  { type: 'ink', label: 'Ink' },
  { type: 'marker', label: 'Marker' },
  { type: 'highlighter', label: 'Highlight' },
  { type: 'eraser', label: 'Eraser' },
];

export function Toolbar() {
  const { color, brushSize, tool, setColor, setBrushSize, setTool } = useToolStore();

  return (
    <div className="toolbar">
      {/* Tool selector */}
      <div className="toolbar-section">
        <span className="toolbar-section-label">Tool</span>
        <div className="tool-grid">
          {TOOLS.map((t) => (
            <button
              key={t.type}
              className={`tool-btn ${tool === t.type ? 'active' : ''}`}
              onClick={() => setTool(t.type)}
              title={t.label}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Color picker */}
      <div className="toolbar-section">
        <span className="toolbar-section-label">Color</span>
        <div className="color-grid">
          {PRESET_COLORS.map((c) => (
            <button
              key={c}
              className={`color-swatch ${color === c ? 'active' : ''}`}
              style={{ backgroundColor: c }}
              onClick={() => setColor(c)}
              title={c}
            />
          ))}
        </div>
        <input
          type="color"
          value={color}
          onChange={(e) => setColor(e.target.value)}
          className="color-custom"
          title="Custom color"
        />
      </div>

      {/* Brush size */}
      <div className="toolbar-section">
        <span className="toolbar-section-label">Size</span>
        <div className="brush-sizes">
          {BRUSH_SIZES.map((size) => (
            <button
              key={size}
              className={`brush-btn ${brushSize === size ? 'active' : ''}`}
              onClick={() => setBrushSize(size)}
              title={`${size}px`}
            >
              <span
                className="brush-preview"
                style={{
                  width: Math.min(size, 20),
                  height: Math.min(size, 20),
                  backgroundColor: tool === 'eraser' ? '#999' : color,
                }}
              />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
