import { Circle, Crosshair, Eraser, Paintbrush, PenLine, Redo2, RotateCcw, Save, Sparkles, Undo2 } from "lucide-react";
import type { ToolType } from "../../lib/paint/types";
import BrushSizeSlider from "./BrushSizeSlider";
import ColorPalette from "./ColorPalette";
import ToolButton from "./ToolButton";

type EditorToolbarProps = {
  activeTool: ToolType;
  color: string;
  brushSize: number;
  canUndo: boolean;
  canRedo: boolean;
  onToolChange: (tool: ToolType) => void;
  onColorChange: (color: string) => void;
  onBrushSizeChange: (size: number) => void;
  onUndo: () => void;
  onRedo: () => void;
  onClear: () => void;
  onExport: () => void;
  onPresetDots: () => void;
  showGuide: boolean;
  onToggleGuide: () => void;
};

export default function EditorToolbar({
  activeTool,
  color,
  brushSize,
  canUndo,
  canRedo,
  onToolChange,
  onColorChange,
  onBrushSizeChange,
  onUndo,
  onRedo,
  onClear,
  onExport,
  onPresetDots,
  showGuide,
  onToggleGuide,
}: EditorToolbarProps) {
  return (
    <aside className="editor-toolbar" aria-label="Editor tools">
      <div className="tool-grid">
        <ToolButton label="Blob" active={activeTool === "blob"} icon={<Circle size={18} />} onClick={() => onToolChange("blob")} />
        <ToolButton label="Stroke" active={activeTool === "stroke"} icon={<Paintbrush size={18} />} onClick={() => onToolChange("stroke")} />
        <ToolButton label="Wiper" active={activeTool === "wiper"} icon={<Eraser size={18} />} onClick={() => onToolChange("wiper")} />
        <ToolButton label="Sign" active={activeTool === "signature"} icon={<PenLine size={18} />} onClick={() => onToolChange("signature")} />
      </div>
      <ColorPalette value={color} onChange={onColorChange} />
      <BrushSizeSlider value={brushSize} onChange={onBrushSizeChange} />
      <div className="tool-grid">
        <ToolButton label="Undo" disabled={!canUndo} icon={<Undo2 size={18} />} onClick={onUndo} />
        <ToolButton label="Redo" disabled={!canRedo} icon={<Redo2 size={18} />} onClick={onRedo} />
        <ToolButton label="Guide" active={showGuide} icon={<Crosshair size={18} />} onClick={onToggleGuide} />
        <ToolButton label="Yellow" icon={<Sparkles size={18} />} onClick={onPresetDots} />
        <ToolButton label="New" icon={<RotateCcw size={18} />} onClick={onClear} />
        <ToolButton label="Export" icon={<Save size={18} />} onClick={onExport} />
      </div>
    </aside>
  );
}
